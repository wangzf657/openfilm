// @ts-check
/**
 * The web host's API: what the desktop app's main process does for the shell page, done over HTTP for a page in a
 * plain browser (conversations and drafts, attachments and reference pictures, agent
 * turns). The routes sit on Studio's plugin-server extension: `/api/plugins/web-host/…`, same origin as the page, so
 * the key and origin checks are Studio's own.
 *
 * The plugin has a `server.mjs` and no `library`, so by the upstream rule its code runs in the plugin host
 * (src/plugins.mjs programIn). It reads and writes exactly the files the desktop does: conversations and turns in the
 * project's `.openfilm/chat` and `.openfilm/logs`, drafts under Studio home's `web-host/chat-drafts`. A chat turn goes
 * to the Python agent service (apps/agent, AGENT_URL, default 127.0.0.1:8787) and its NDJSON event stream is piped
 * back to the page untouched.
 *
 * chat-store, chat-drafts and file-changes are ported unchanged from apps/desktop/src into apps/web-host/lib (same
 * files on disk, same contracts). Undo keeps the desktop's split: the plugin holds the files (snapshot, changes, the
 * hold folder Studio reads by the same name), and the page — same origin, Studio's own key — carries the small
 * messages to `/api/projects/<id>/history/turns/…` (start, keep, undo).
 */
import http from 'node:http';
import { appendFileSync, createReadStream, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, join, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { studioHomeDir } from 'openfilm/kernel/locations';
import { HttpError, listProjects, moveToTrash, readJson, sharedHome } from 'openfilm/plugin-server';
import { createChatDrafts } from '@openfilm/web-host/lib/chat-drafts.mjs';
import { attachmentsDir, fileOf, logsDir } from '@openfilm/web-host/lib/chat-store.mjs';
import { changes, dropHold, holdDir, ownChanges, snapshot, turnBefore } from '@openfilm/web-host/lib/file-changes.mjs';
import {
  deleteConversation, describePaths, flushRunningTurn, keepSessions, loadChat, readLog, readSessions,
  saveAttachment, saveRefImage, saveRunningTurn, saveTurn, unsavedTurns,
} from '@openfilm/web-host/lib/chat-store.mjs';
import { navigationSessions } from '@openfilm/web-host/lib/navigation-sessions.mjs';
import { catalogueLib, contextFor, linkedMedia, whoIsKept, whoIsWorn } from '@openfilm/web-host/lib/agent-context.mjs';
import { createSkills } from '@openfilm/web-host/lib/skills.mjs';

const require_ = createRequire(import.meta.url);
/* by its file URL: import() takes no Windows path (`D:\...`) */
const skillsLib = () => import(pathToFileURL(require_.resolve('openfilm/skills')).href);

/** What the Python agent is told of the project with a session's first message (the desktop's
    agents.mjs contextNow, over HTTP; A3): the folder, the skills given in full, the person's skills
    folder, their roles and brands, the linked media. Connectors stay empty in the web edition (no
    MCP this round) and the project-instructions part is Pi-only. */
async function contextNow(cwd) {
  const { givenCatalogue, mySkillsDir } = await skillsLib();
  const mine = mySkillsDir();
  const home = sharedHome();
  return {
    cwd,
    skills: await givenCatalogue({ project: cwd, mine, home }),
    mine,
    connectors: [],
    instructions: [],
    linked: linkedMedia(cwd),
    roles: await whoIsKept(home).catch(() => []),
    brands: await whoIsWorn(home).catch(() => []),
  };
}
/** Where the drafts live: under Studio home (the desktop keeps them in its data folder; the same idea — the
    installation's, not a project's). */
const DRAFTS_DIR = () => join(studioHomeDir() ?? sharedHome(), 'web-host', 'chat-drafts');
/** The skills surface (C2), made once: the person's own folder where openfilm/skills puts it, the on/off
    prefs of the shared home, Studio's projects. */
let skillsOnce = null;
const skills = async () => (skillsOnce ??= await createSkills({
  projects: async () => (await listProjects()).map((p) => p.path),
  dataDir: join(studioHomeDir() ?? sharedHome(), 'web-host'),
  mine: (await skillsLib()).mySkillsDir(),
  prefsHome: sharedHome(),
}));
/** The Python agent service's address and token (the host start gives them). */
const AGENT = () => process.env.AGENT_URL ?? 'http://127.0.0.1:8787';
const TOKEN = () => process.env.AGENT_TOKEN ?? '';

/** The path must be a project folder Studio really has: the chat record lives in the project, so no arbitrary path. */
async function projectFolder(path) {
  if (typeof path !== 'string' || !path) throw new HttpError(400, 'which project?');
  const want = resolve(path);
  const found = (await listProjects()).find((p) => resolve(p.path) === want);
  if (!found) throw new HttpError(403, 'not a project of Studio’s');
  return want;
}

/** A big attachment's staging file (C3): the name is the upload's own id, nothing else reaches it. */
const stagingName = (upload) => {
  if (typeof upload !== 'string' || !/^[A-Za-z0-9-]{8,64}$/.test(upload)) throw new HttpError(400, 'which upload?');
  return `.staging-${upload}`;
};
/** Staging files of uploads that never finished (the page closed mid-way): gone after a day. */
function sweepStaging(dir) {
  try {
    for (const file of readdirSync(dir)) {
      if (!file.startsWith('.staging-')) continue;
      const kept = statSync(join(dir, file));
      if (Date.now() - kept.mtimeMs > 24 * 60 * 60 * 1000) rmSync(join(dir, file), { force: true });
    }
  } catch { /* no folder yet, or one file held: the next upload sweeps again */ }
}

export default (studio) => {
  const drafts = createChatDrafts(DRAFTS_DIR(), { onError: (code) => studio.log.warn('chat drafts:', code) });
  /** Each running turn's snapshot (the desktop's chat-ipc.mjs: taken when the turn starts, compared when it settles). */
  const snapshots = new Map();
  /** The last few turns whose changes were handed to Studio's record, until the page asks back what was its own. */
  const settled = new Map();
  /** How many turns' snapshots are kept at once (the desktop's chat-ipc.mjs). */
  const SNAPSHOTS_MAX = 12;
  const forget = (kept, turnId) => { void dropHold(kept.get(turnId)?.hold ?? null); kept.delete(turnId); };

  /** The request's JSON body (a running turn's snapshot may be tens of MB: the whole transcript every few seconds). */
  const body = async (req) => /** @type {any} */ (await readJson(req, 64 << 20));

  /**
   * One turn forwarded: POST to the Python service, its NDJSON event stream piped back untouched.
   * A plain `node:http` request, not `fetch`: undici's default bodyTimeout (300 s) drops a stream that
   * sends nothing that long, and a turn can sit silent for minutes inside one long command (a render,
   * a transcription) — the desktop's in-process agent never crosses that gap, this hop does.
   * A connection refused is the service still coming up (the host starts it beside Studio, and the page opens
   * first): nothing was sent, so it is asked again, for as long as `COMING_UP_MS`, before it is the error it is.
   */
  const COMING_UP_MS = 10_000;
  const forward = async (path, asked, res) => {
    const up = new URL(`${AGENT()}${path}`);
    const first = Date.now();
    let said;
    for (;;) {
      try {
        said = await new Promise((done, broke) => {
          const call = http.request(
            {
              hostname: up.hostname, port: up.port, path: `${up.pathname}${up.search}`, method: 'POST',
              headers: { 'content-type': 'application/json', 'x-agent-token': TOKEN() },
            },
            done,
          );
          call.on('error', broke);
          call.end(JSON.stringify(asked));
        });
        break;
      } catch (e) {
        if (e?.code !== 'ECONNREFUSED' || Date.now() - first > COMING_UP_MS) throw e;
        await new Promise((again) => setTimeout(again, 250));
      }
    }
    res.writeHead(said.statusCode ?? 502, { 'content-type': said.headers['content-type'] ?? 'application/x-ndjson' });
    for await (const chunk of said) res.write(chunk);
    res.end();
    return undefined;
  };

  /** A project's conversations as its pages list them: those kept on the disk, the drafts not saved yet beside them. */
  const conversationsOf = async (/** @type {{ id: string, path: string }} */ project) => {
    let kept = { sessions: [], last: null };
    try { kept = readSessions(project.path); } catch { /* a list that cannot be read shows none, read next time */ }
    const pending = drafts.list(project.id);
    return navigationSessions(kept.sessions, pending.last ?? kept.last, {}, pending.ids);
  };

  /**
   * Whether a program is on the PATH: looked for in the PATH's folders, as `where`/`which` would say of it, without
   * a process each time (one was a quarter second of every hello, a second cold). The plain executable is what is
   * looked for (`.exe` on Windows): what ffmpeg is everywhere OpenFilm runs.
   * @param {string} program @returns {boolean}
   */
  const onPath = (program) => {
    const win = process.platform === 'win32';
    const named = win ? `${program}.exe` : program;
    return (process.env.PATH ?? '').split(win ? ';' : ':').some((entry) => {
      const dir = entry.trim().replace(/^"|"$/g, '');
      if (!dir) return false;
      try { return statSync(join(dir, named)).isFile(); } catch { return false; }
    });
  };
  /** Whether the agent service answers (`/healthz`); asked every time, it is what may have just come up or gone. @returns {Promise<boolean>} */
  const agentHere = () => fetch(`${AGENT()}/healthz`, { headers: { 'x-agent-token': TOKEN() } }).then((r) => r.ok, () => false);

  return {
    /** The host's health: ffmpeg on the PATH, the agent service reachable (the shell shim's hello). */
    'GET /health': async () => ({ ok: true, ffmpeg: onPath('ffmpeg'), agent: await agentHere(), home: studioHomeDir() ?? sharedHome() }),

    /* ── a project's conversations (desktop: desktop:conversations:list). `?projects=a,b,c`: several at once, by id —
       the shell's listMany, which asked for each project in turn (a request per project in a line on every page load,
       each listing every project to find its own) ── */
    'GET /conversations': async ({ url }) => {
      const many = url.searchParams.get('projects');
      if (!many) return conversationsOf(await studio.project(url.searchParams.get('project') ?? ''));
      const wanted = new Set(many.split(',').filter(Boolean));
      /** @type {Record<string, unknown>} */
      const out = {};
      await Promise.all((await listProjects()).filter((p) => wanted.has(p.id)).map(async (project) => { out[project.id] = await conversationsOf(project); }));
      return out;
    },

    /* ── the chat record (desktop: desktop:chat:load / sessions / turn / delete / ref-image / attachment / paths / unsaved / log) ── */
    'POST /chat/load': async ({ req }) => loadChat(await projectFolder((await body(req)).project)),
    'POST /chat/sessions': async ({ req }) => {
      const asked = await body(req);
      keepSessions(await projectFolder(asked.project), { sessions: asked.sessions, last: asked.last });
      return { ok: true };
    },
    'POST /chat/turn': async ({ req }) => {
      const asked = await body(req);
      const dir = await projectFolder(asked.project);
      const { turn, items } = asked;
      /* a running turn is saved as it goes (App.tsx's snapshots), a finished one whole and sync (the desktop's way) */
      if (turn?.status === 'generating' || turn?.status === 'failing' || turn?.status === 'canceling') {
        await saveRunningTurn(dir, { turn, items });
      } else {
        await flushRunningTurn(dir, turn?.id);
        saveTurn(dir, { turn, items });
      }
      return { ok: true };
    },
    'POST /chat/delete': async ({ req }) => {
      const asked = await body(req);
      const dir = await projectFolder(asked.project);
      if (typeof asked.sessionId !== 'string' || !asked.sessionId) throw new HttpError(400, 'which conversation?');
      return deleteConversation(dir, asked.sessionId, moveToTrash);
    },
    'POST /chat/ref-image': async ({ req }) => {
      const asked = await body(req);
      return saveRefImage(await projectFolder(asked.project), asked.turnId, asked.n, Buffer.from(asked.bytes ?? '', 'base64'));
    },
    'POST /chat/attachment': async ({ req }) => {
      const asked = await body(req);
      const project = await projectFolder(asked.project);
      const data = Buffer.from(asked.bytes ?? '', 'base64');
      /* a big drop comes in parts (C3; the browser File has no path, so every drop takes the bytes
         road, and this route's JSON cap holds each request well below Studio's): the parts append
         to a staging file beside the attachments, the last one lands as the file would. A part
         left behind (the page closed mid-upload) is swept when the next upload starts */
      const parts = Number(asked.parts ?? 0);
      if (Number.isInteger(asked.part) && asked.part >= 0 && Number.isInteger(parts) && parts > 0) {
        const staging = join(attachmentsDir(project), stagingName(asked.upload));
        if (asked.part === 0) {
          mkdirSync(attachmentsDir(project), { recursive: true });
          sweepStaging(attachmentsDir(project));
          writeFileSync(staging, data);
        } else if (existsSync(staging)) {
          appendFileSync(staging, data);
        } else throw new HttpError(400, 'which upload?');
        if (asked.part >= parts - 1) {
          const said = saveAttachment(project, asked.name, readFileSync(staging));
          rmSync(staging, { force: true });
          return said;
        }
        return { uploading: asked.part };
      }
      return saveAttachment(project, asked.name, data);
    },
    'POST /chat/paths': async ({ req }) => describePaths((await body(req)).paths),
    'POST /chat/unsaved': async ({ req }) => {
      const asked = await body(req);
      return unsavedTurns(await projectFolder(asked.project), { except: Array.isArray(asked.except) ? asked.except : [] });
    },
    /* the host watched the film queue finish: the pages showing the project hear it here, as
     * `{type:'plugin', plugin:'web-host', data:{type:'export-completed', project}}` */
    'POST /export-completed': async ({ req }) => {
      const asked = await body(req);
      const named = typeof asked.project === 'string' ? asked.project : '';
      if (!named) throw new HttpError(400, 'which project?');
      /* who may ask under `project`: the film queue's finished job names it by id (exports.mjs), the
         page's calls by path. Any of the three may name it, but it must be a project Studio has. */
      const want = resolve(named);
      const found = (await listProjects()).find((p) => p.id === named || resolve(p.path) === want || p.name === named);
      if (!found) throw new HttpError(403, 'not a project of Studio’s');
      studio.emit(found.path, { type: 'export-completed', project: found.name, at: Date.now() });
      return { ok: true };
    },

    /* the turn's record, for the chat's "in the file manager" — which a browser has none of: the page
       gets the file's place and takes it as a download. No record of that turn: `{ none: true }`, and
       nothing is taken */
    'POST /chat/reveal': async ({ req }) => {
      const asked = await body(req);
      const dir = await projectFolder(asked.project);
      const turnId = String(asked.turnId ?? '');
      if (turnId && /^[:\w-]{1,120}$/.test(turnId)) {
        const file = join(logsDir(dir), `${fileOf(turnId)}.jsonl`);
        try { if (statSync(file).isFile()) return { file }; } catch { /* no record of it */ }
      }
      mkdirSync(logsDir(dir), { recursive: true });
      return { none: true };
    },

    /* desktop:chat:log. The model-call record (withAgentRecord) belongs to the outside agents; the Python agent's
       comes with W3-8 */
    'POST /chat/log': async ({ req }) => {
      const asked = await body(req);
      const dir = await projectFolder(asked.project);
      const at = asked.since && ['events', 'calls', 'callsFile'].every((key) => Number.isFinite(asked.since[key])) ? asked.since : null;
      return readLog(dir, String(asked.turnId ?? ''), { since: at });
    },

    /* ── drafts (desktop: desktop:chat:drafts / desktop:chat:draft) ── */
    'POST /chat/drafts': async ({ req }) => drafts.read(String((await body(req)).project ?? '')),
    'POST /chat/draft': async ({ req }) => {
      const asked = await body(req);
      const id = String(asked.project ?? '');
      if (asked.current === true && !drafts.select(id, asked.sessionId)) return false;
      return asked.data === undefined || drafts.write(id, asked.sessionId, asked.data);
    },

    /* ── file changes (desktop: desktop:chat:snapshot / changes / undo; file-changes.mjs). Undo's record lives in
       Studio's history (its history/turns routes), whose key only Studio holds — the plugin cannot call them. So the
       files are this side's (they are on this disk) and the page carries the small messages:
         snapshot → the plugin takes the snapshot, the page POSTs /history/turns/<turn>/start
         changes  → the plugin diffs and marks the before, the page hands the marks to /history/turns/<turn> (keep)
         own-changes → the plugin narrows to what Studio said was the turn's own; the page marks undoable
         undo     → the page calls /history/turns/<turn>/undo straight                                    */
    'POST /chat/snapshot': async ({ req }) => {
      const asked = await body(req);
      const dir = await projectFolder(asked.project);
      const hold = holdDir(dir, asked.turnId);
      const taken = await snapshot(dir, { hold, kept: true });
      snapshots.set(String(asked.turnId), { dir, taken, hold });
      return { ok: true };
    },
    'POST /chat/changes': async ({ req }) => {
      const asked = await body(req);
      const dir = await projectFolder(asked.project);
      const turnId = String(asked.turnId);
      const kept = snapshots.get(turnId);
      snapshots.delete(turnId);
      if (!kept || kept.dir !== dir) { await dropHold(kept?.hold ?? null); return null; }
      const found = await changes(dir, kept.taken);
      if (!found.files.length || found.cut) { await dropHold(kept.hold); return { ...found, before: [] }; }
      /* the files go into Studio's record (keepTurn): texts into the hold folder (Studio reads them there by the same
         name), the rest as marks only */
      const before = await turnBefore(kept.taken, kept.hold, found.files);
      settled.set(turnId, kept);
      while (settled.size > SNAPSHOTS_MAX) forget(settled, settled.keys().next().value);
      return { ...found, before };
    },
    'POST /chat/own-changes': async ({ req }) => {
      const asked = await body(req);
      const turnId = String(asked.turnId);
      const kept = settled.get(turnId);
      if (!kept) return null;
      const found = await changes(kept.dir, kept.taken).catch(() => null);
      if (!found) return null;
      const done = ownChanges(found, asked.own, kept.taken);
      return { files: done.files, cut: done.cut };
    },
    'POST /chat/undo': async ({ req }) => {
      const asked = await body(req);
      await projectFolder(asked.project);
      const turnId = String(asked.turnId);
      if (!turnId) throw new HttpError(400, 'which turn?');
      forget(settled, turnId);
      /* Studio does the undo itself (its three-way merge); the page calls /history/turns/<turn>/undo. The plugin only
         lets go of what it holds */
      return { ok: true };
    },

    /* ── the agent's context of the project (A3): what a session's first message carries ── */
    'GET /context': async ({ url }) => {
      const project = await studio.project(url.searchParams.get('project') ?? '');
      const now = await contextNow(project.path);
      return contextFor(null, now, await catalogueLib());
    },

    /* ── the skills the chat shows (C2; desktop: desktop:skills:* and desktop:agents:skills). The
       person's own live where openfilm/skills puts them, adding from an address fetches beside
       them; the list leaves out the skills of plugins that need an MCP server or an outside
       command line (nothing shows as usable that is not, this round) ── */
    'POST /skills/list': async ({ req }) => {
      const asked = await body(req);
      return (await skills()).list(String(asked.project ?? ''), String(asked.agent ?? 'openfilm'));
    },
    'POST /skills/texts': async ({ req }) => {
      const asked = await body(req);
      return (await skills()).texts(String(asked.project ?? ''), String(asked.agent ?? 'openfilm'), asked.names);
    },
    'POST /skills/preview': async ({ req }) => (await skills()).preview(await body(req)),
    'POST /skills/preview-folder': async ({ req }) => (await skills()).previewFolder(await body(req)),
    'POST /skills/commit': async ({ req }) => (await skills()).commit(await body(req)),
    'POST /skills/discard': async ({ req }) => (await skills()).discard(await body(req)),
    'POST /skills/allow': async ({ req }) => (await skills()).allow(await body(req)),
    'POST /skills/changed': async () => (await skills()).changed(),

    /* ── a turn: forwarded to the Python agent service; its event stream (NDJSON) back to the page
       untouched. The context rides along every time and the service puts it in a thread's first
       message only (it sees the checkpoint; the plugin cannot) ── */
    'POST /turns': async ({ req, res }) => {
      const asked = await body(req);
      const project = await projectFolder(asked.project);
      let context;
      try { context = contextFor(null, await contextNow(project.path), await catalogueLib()).text; } catch { context = undefined; }
      return forward('/turns', {
        project, thread: String(asked.thread ?? ''), text: String(asked.text ?? ''),
        ...(Array.isArray(asked.images) && asked.images.length ? { images: asked.images } : {}),
        ...(context ? { context } : {}),
        /* the chat's turn id (the model-call log lands beside that turn's journal) and its effort */
        ...(asked.turn ? { turn: String(asked.turn) } : {}),
        ...(asked.effort ? { effort: String(asked.effort) } : {}),
      }, res);
    },
    /* a question's answer and a command's confirmation (the service resumes the interrupted turn) */
    'POST /answer': async ({ req, res }) => forward('/answer', await body(req), res),
    'POST /cancel': async ({ req }) => {
      const asked = await body(req);
      const said = await fetch(`${AGENT()}/cancel`, {
        method: 'POST', headers: { 'content-type': 'application/json', 'x-agent-token': TOKEN() },
        body: JSON.stringify({ thread: asked.thread }),
      }).catch(() => null);
      return { ok: Boolean(said?.ok) };
    },

    /* ── taking a file away (the desktop's revealPath, replaced by a download to the browser). Only a
       file of a project Studio really has: `project` (an id) with a relative path, or an absolute path
       that resolves inside one — a bare path would hand out anything this user can read. Asked with
       `ask`, only whether it can be taken ({ size }), so the page does not take a refusal as a file ── */
    'GET /download': async ({ req, res, url }) => {
      const given = url.searchParams.get('path') ?? '';
      if (!given) throw new HttpError(400, 'which file?');
      const named = url.searchParams.get('project') ?? '';
      const projects = await listProjects();
      const root = named ? (await studio.project(named)).path
        : projects.map((p) => resolve(p.path)).find((r) => { const w = resolve(given); return w === r || w.startsWith(r + sep); });
      if (!root) throw new HttpError(403, 'only a file of a project may be taken');
      const wanted = downloadTarget(root, given);
      if (!wanted) throw new HttpError(403, 'the path must stay inside the project');
      let stat;
      try { stat = statSync(wanted); } catch { throw new HttpError(404, 'no such file in the project'); }
      if (!stat.isFile()) throw new HttpError(404, 'not a file');
      if (url.searchParams.has('ask')) return { size: stat.size };
      const head = {
        'content-type': 'application/octet-stream',
        'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(basename(wanted))}`,
        'accept-ranges': 'bytes',
      };
      /* a Range request (RFC 7233): a stopped download goes on where it stopped, and a long film
         starts arriving without starting over. One range is honored; several, or none of the
         shapes below, read as the whole file. */
      const range = byteRange(req.headers.range, stat.size);
      if (range && range[1] < range[0]) {
        res.writeHead(416, { 'content-range': `bytes */${stat.size}`, 'accept-ranges': 'bytes' });
        res.end();
        return undefined;
      }
      if (range) {
        const [from, to] = range;
        res.writeHead(206, { ...head, 'content-range': `bytes ${from}-${to}/${stat.size}`, 'content-length': String(to - from + 1) });
        createReadStream(wanted, { start: from, end: to }).pipe(res);
        return undefined;
      }
      res.writeHead(200, { ...head, 'content-length': String(stat.size) });
      createReadStream(wanted).pipe(res);
      return undefined;
    },
  };
};

/** The real file a download may give: project folder + the relative path, and the resolve must stay
    inside the project (a `..` or an absolute path is refused, not followed). */
function downloadTarget(projectPath, rel) {
  if (typeof rel !== 'string' || !rel) return null;
  const root = resolve(projectPath);
  const wanted = resolve(root, rel);
  if (wanted !== root && !wanted.startsWith(root + sep)) return null;
  return wanted;
}

/** One byte range off a Range header (`bytes=start-end`, `bytes=start-`, `bytes=-last`), clamped to
    a file of `size`: [from, to], `[size, -1]` when it starts past the end (unsatisfiable, 416), and
    null for anything else — no header, several ranges, a shape not listed — meaning the whole file. */
function byteRange(header, size) {
  if (!Number.isInteger(size) || size < 1) return null;
  const said = /^bytes=(\d*)-(\d*)$/i.exec(String(header ?? '').trim());
  if (!said || (said[1] === '' && said[2] === '')) return null;
  if (said[1] === '') {
    const last = Number(said[2]);
    return last >= 1 ? [Math.max(0, size - last), size - 1] : [size, -1];
  }
  const from = Number(said[1]);
  if (from >= size) return [size, -1];
  return [from, said[2] === '' ? size - 1 : Math.min(Number(said[2]), size - 1)];
}
