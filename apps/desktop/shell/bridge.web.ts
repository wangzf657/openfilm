/**
 * The shell's bridge in a plain browser. The page's code (bridge.desktop.ts, unchanged) reads one thing: the preload's
 * `window.openfilmNative`. In a browser there is no preload — this file puts a shim there instead, the same members
 * with the app's IPC swapped for the same-origin host API (`/api/plugins/web-host/…`, served by the web-host plugin)
 * and for what a browser can do itself. Then the desktop bridge is imported, so every page behaviour — the chat's
 * column, the conversations, references in both directions — is the desktop's own code. The contract copied, the
 * transport replaced (docs/phase0/02-facts.zh-CN.md, item 1 lists the calls covered).
 *
 * What a browser cannot do is answered the way Studio already expects (its own fallbacks take over):
 * `capture` → null (a reference goes without a picture), `pickFiles` → 'no-dialog' (Studio's own "none here": its
 * imports open the page's file picker instead), `pickFolder` → null (a cancelled pick: no folder of a computer
 * can be named from a page), `pathForFile` → '' (its bytes are uploaded instead). Nor are there tabs: a project
 * asked for from another page (the home page's, the sidebar's) opens in this page, by its address, which is
 * what Studio does wherever there are no tabs.
 */
import type { HostAgent, HostConversationEdit, HostConversationList, HostProjectConversations } from 'openfilm/studio-ui/lib/host.ts';
import { createLineSplitter, parseEvent, toShellEvent } from './bridge-web-protocol.mjs';

type Listener<T> = (value: T) => void;
type Stop = () => void;
type Theme = 'light' | 'dark';

/* ── small helpers over the same-origin host API ─────────────────────────────── */

const API = '/api/plugins/web-host';

async function call<T = unknown>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${API}${path}`, body === undefined ? undefined : {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  });
  if (!res.ok) {
    const said = await res.json().catch(() => ({})) as { error?: string };
    throw new Error(said.error ?? `host answered ${res.status}`);
  }
  return res.json() as Promise<T>;
}

/** Studio's own API, this page's origin with its key (the cookie): only Studio writes the undo record. */
async function studioProjectCall(projectPath: string, suffix: string, body: unknown): Promise<unknown> {
  const id = await projectIdOf(projectPath);
  const res = await fetch(`/api/projects/${encodeURIComponent(id)}/history${suffix}`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`Studio answered ${res.status}`);
  return res.json();
}

/** A project path → Studio's project id (one list, remembered; the list changes, so asked again on a miss). */
let projectsKnown: Promise<Array<{ id: string; path: string }>> | null = null;
async function projectIdOf(projectPath: string): Promise<string> {
  const want = projectPath.replace(/[\\/]+$/, '');
  projectsKnown ??= fetch(`/api/projects`).then((r) => r.json()).then((b) => b.projects ?? []);
  let list = await projectsKnown;
  let found = list.find((p) => p.path.replace(/[\\/]+$/, '') === want);
  if (!found) {
    projectsKnown = null;
    projectsKnown = fetch(`/api/projects`).then((r) => r.json()).then((b) => b.projects ?? []);
    list = await projectsKnown;
    found = list.find((p) => p.path.replace(/[\\/]+$/, '') === want);
  }
  if (!found) throw new Error('not a project of Studio’s');
  return found.id;
}

/** A value that tells its listeners when it changes. */
function signal<T>(value: T) {
  const listeners = new Set<Listener<T>>();
  return {
    get: () => value,
    set(next: T) { value = next; for (const listener of listeners) listener(next); },
    on(listener: Listener<T>): Stop { listeners.add(listener); return () => { listeners.delete(listener); }; },
  };
}
const events = <T,>() => signal<T>(undefined as T);

/* kept where a browser keeps its own: the app's layout, theme and language, its prefs */
const kept = {
  read<T>(key: string, fallback: T): T {
    try { const v = localStorage.getItem(`openfilm:${key}`); return v === null ? fallback : JSON.parse(v) as T; } catch { return fallback; }
  },
  write(key: string, value: unknown) {
    try { localStorage.setItem(`openfilm:${key}`, JSON.stringify(value)); } catch { /* private mode: it just is not kept */ }
  },
};

/* ── the app's state, as the desktop keeps it (main.mjs) ─────────────────────── */
const LAYOUT = { chatOpen: true, chatWidth: 420, chatMin: 340, studioMin: 640 };
let ffmpeg: unknown = null;
const version = kept.read('version', '');

const theme = signal<Theme>(document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');
const language = signal(document.documentElement.lang || 'zh-CN');
new MutationObserver(() => {
  theme.set(document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');
  language.set(document.documentElement.lang || 'zh-CN');
}).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'lang'] });
/** the person's prefs (desktop: src/main.mjs readPreferences), kept in the page */
const prefsSignal = signal<Record<string, unknown>>(kept.read('prefs', { developer: false, changes: true } as Record<string, unknown>));

/* ── the conversations of each project, as the app holds them for its tabs ───── */
/* one page in a browser: the published list of the project shown IS the freshest one; `list` reads the record on
   disk through the host, so a second browser tab sees what this one saved */
const published = new Map<string, HostProjectConversations>();
const conversationSelect = events<{ projectId: string; sessionId: string | null; message?: unknown }>();
const conversationEditBus = events<{ projectId: string; sessionId: string; edit: HostConversationEdit }>();
const conversationChanged = events<{ projectId: string }>();

/* ── the agents: one, the app's own (the Python service), under the id 'openfilm' ── */
const roster = [{
  id: 'openfilm',
  name: 'Agent',
  shown: true,
  status: 'ready',
} as const];
const rosterSignal = signal<readonly unknown[]>(roster);

/* ── the agent sessions and their events (desktop: local-agents-ipc.mjs) ─────── */
type AgentEvent = Record<string, unknown> & { key: string; kind: string };
/** the chat's slash menu reads own.skills, so the shape must be whole (app-bridge.ts SkillListing) */
type SkillListingLike = { openfilm: unknown[]; own: { agent: string; filtered: boolean; skills: unknown[] }; mine: string };
const agentEvents = new Set<Listener<AgentEvent>>();
/** sessions opened here, by key: the thread the Python service resumes, the turn running, if any;
    `awaiting` when the turn stopped at a question (the answer continues it — no done until then) */
const sessions = new Map<string, { thread: string; cwd: string; turn?: string; awaiting?: boolean }>();

/** Reads the Python service's NDJSON event stream and tells it to the page as the shell's events. */
async function pump(key: string, res: Response, turnId: string | null): Promise<{ ok: boolean; stopReason?: string; error?: string }> {
  const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
  let failure: string | undefined;
  let sawDone = false; // the service's own done: this stream's turn really finished (a suspend ends without one)
  const lines = createLineSplitter((line: string) => {
    const e = parseEvent(line) as Record<string, unknown> | null;
    if (!e) return;
    // the plain event as the shell says it (the same mapping the C6 fixture holds the shim to)
    const said = toShellEvent(key, e);
    if (said.sawDone) sawDone = true;
    if (said.failure !== undefined) failure = said.failure;
    if (said.awaiting) {
      // the turn stopped at a question or a confirmation: the answer resumes it on the same session
      // key, and the done comes only when that continuation ends (the desktop's process stays alive
      // through a question — this is the same lifetime, over two HTTP streams)
      const session = sessions.get(key);
      if (session) session.awaiting = true;
    }
    for (const one of said.emit) for (const listener of [...agentEvents]) listener(one as AgentEvent);
  });
  let broke: unknown;
  for (;;) {
    const { done, value } = await reader.read().catch((e: unknown) => { broke = e; return { done: true, value: undefined as string | undefined }; });
    if (done) break;
    if (value) lines.push(value);
  }
  const session = sessions.get(key);
  /* a stream that broke (the connection dropped, the service gone) is a failed turn, not a quiet end:
     without this the page saw `done ok` and kept the turn as if it had finished. A turn already holding
     at a question stays held — its answer's stream continues it. */
  if (failure === undefined && broke !== undefined && !(session?.awaiting && !sawDone)) {
    failure = broke instanceof Error ? broke.message : String(broke ?? 'the stream broke');
  }
  if (failure !== undefined) {
    if (session) session.awaiting = undefined;
    for (const listener of [...agentEvents]) listener({ key, kind: 'done', turnId: turnId ?? '', ok: false, error: failure });
    return { ok: false, error: failure };
  }
  /* suspended (this stream stopped at a question): no done — the answer's stream ends the turn */
  if (session?.awaiting && !sawDone) return { ok: true as const, stopReason: 'end_turn' };
  if (session) session.awaiting = undefined;
  for (const listener of [...agentEvents]) listener({ key, kind: 'done', turnId: turnId ?? '', ok: true, stopReason: 'end_turn' });
  return { ok: true, stopReason: 'end_turn' };
}

/** One turn to the agent, through the host. `text` may be '' when an answer resumes a question.
    `turnId`: the chat's turn — the model-call log lands beside that turn's journal (W3-8). */
async function turn(key: string, text: string, images?: Array<{ data: string; mimeType: string }> | undefined, resume?: Record<string, unknown>, turnId?: string) {
  const session = sessions.get(key);
  if (!session) return { ok: false as const, error: 'no session' };
  /* the ask itself may fail (the host gone, the network down): the page sees a failed turn, not an
     exception nothing answers — the same shape an answer's failure takes */
  const said = await fetch(`${API}/turns`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ project: session.cwd, thread: session.thread, text, ...(images?.length ? { images } : {}), ...(resume ?? {}), ...(turnId ? { turn: turnId } : {}) }),
  }).catch((e) => e);
  if (!(said instanceof Response) || !said.ok) {
    const detail = said instanceof Response ? await said.json().catch(() => ({})) as { error?: string } : {};
    const error = detail.error ?? (said instanceof Response ? `the agent service answered ${said.status}` : String((said as Error)?.message ?? 'the turn did not go out'));
    for (const listener of [...agentEvents]) listener({ key, kind: 'done', turnId: session.turn ?? '', ok: false, error });
    return { ok: false as const, error };
  }
  return pump(key, said, session.turn ?? null);
}

/** An interrupted turn ends without a done (the answer continues it); leaving or stopping it must
    still resolve the run waiting on it, as the desktop's stop does. */
function releaseAwaiting(key: string, stopReason: string) {
  const session = sessions.get(key);
  if (!session?.awaiting) return;
  session.awaiting = undefined;
  for (const listener of [...agentEvents]) listener({ key, kind: 'done', turnId: session.turn ?? '', ok: true, stopReason });
}

/** An answer (or a command confirmation) to the interrupted turn: the service resumes it. The page's
    turn marker does not move — the resumed stream's events carry the same session key. */
async function answer(key: string, rest: Record<string, unknown>): Promise<{ ok: boolean; error?: string }> {
  const session = sessions.get(key);
  if (!session) return { ok: false, error: 'no session' };
  const said = await fetch(`${API}/answer`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ thread: session.thread, ...rest }),
  }).catch((e) => e);
  if (!(said instanceof Response) || !said.ok) {
    const detail = said instanceof Response ? await said.json().catch(() => ({})) as { error?: string } : {};
    const error = detail.error ?? (said instanceof Response ? `the agent service answered ${said.status}` : String(said?.message ?? 'the answer did not go out'));
    for (const listener of [...agentEvents]) listener({ key, kind: 'done', turnId: session.turn ?? '', ok: false, error });
    return { ok: false, error };
  }
  return pump(key, said, session.turn ?? null);
}

/* ── the preload shim ─────────────────────────────────────────────────────────── */

const platform = 'web';
const readyPromise = call<{ version?: string; ffmpeg?: unknown }>('/health')
  .then((h) => {
    if (typeof h.version === 'string') { kept.write('version', h.version); }
    ffmpeg = h.ffmpeg ?? null;
    return h;
  })
  .catch(() => ({ version: '', ffmpeg: null }));

const native = {
  platform,
  onPausePreview: (_listener: () => void): Stop => () => {},
  previewResumed: () => {},
  hello: async () => {
    await readyPromise;
    return {
      previewPaused: false, flavor: 'web', version, ffmpeg, update: null,
      chatOpen: kept.read('chatOpen', LAYOUT.chatOpen), chatWidth: kept.read('chatWidth', LAYOUT.chatWidth),
      chatMin: LAYOUT.chatMin, studioMin: LAYOUT.studioMin, fullScreen: false,
    };
  },
  pathForFile: (_file: File) => '', // no path on a browser File: its bytes are uploaded instead
  /* "show in the file manager" has no browser answer: the file is taken as a download instead. The route
     only gives files of Studio's own projects — anything else it refuses, and the click does nothing, as a
     reveal that found nothing would */
  revealPath: (path: string) => download(path),
  pickFolder: async () => null, // a folder of this computer cannot be named from a page: as a pick cancelled
  /* 'no-dialog' is what Studio's server answers where it has no picker, and the page's code takes over from
     there: the media pane's import and the library's open the page's file picker, and the bytes are uploaded */
  pickFiles: async () => 'no-dialog',
  capture: async () => null, // a reference goes without a picture: no screenshot of a browser page
  /* no `social` and no `connectors` members: the desktop bridge then builds a host without them
     (the same spread it uses for `library`), and Studio hides the creator and connector entries
     (C1; the desktop's markers decide, upstream code unchanged) */
  appFocused: async () => !document.hidden,
  agents: {
    list: async () => roster,
    connect: async () => ({ ok: true }),
    onChange: (listener: Listener<unknown>) => rosterSignal.on(listener as never),
    refreshModels: async () => ({ ok: true }),
    copyReport: async () => ({ ok: true }),
  },
  conversations: {
    list: async (projectId: string): Promise<HostConversationList> => {
      const mine = published.get(projectId);
      if (mine) return mine;
      try { return await call<HostConversationList>(`/conversations?project=${encodeURIComponent(projectId)}`); }
      catch { return { current: null, sessions: [] }; }
    },
    /* several at once: one request names them all (`?projects=`), where one per project in a line was a request per
       project on every page load. What this page published is its own; one the host did not answer for has none */
    listMany: async (projectIds: string[]) => {
      const out: Record<string, HostConversationList> = {};
      const asked = projectIds.filter((id) => {
        const mine = published.get(id);
        if (mine) out[id] = mine;
        return !mine;
      });
      if (asked.length) {
        try {
          Object.assign(out, await call<Record<string, HostConversationList>>(`/conversations?projects=${asked.map(encodeURIComponent).join(',')}`));
        } catch { /* none answered: each has none, as `list` would say */ }
      }
      for (const id of asked) out[id] ??= { current: null, sessions: [] };
      return out;
    },
    /* one page: opening a conversation switches this page's chat, as the app would another tab's. Another project's
       (or none, from the home page): its page is gone to first, as the app opens its tab, and the conversation is
       picked once that page is there to hear it */
    open: async (projectId: string, sessionId: string | null, message?: unknown) => {
      const request = { projectId, sessionId, ...(message ? { message } : {}) };
      if (atProject(projectId)) { conversationSelect.set(request); return true; }
      go(`/projects/${encodeURIComponent(projectId)}`);
      untilShown(projectId).then(() => conversationSelect.set(request));
      return true;
    },
    switching: () => {},
    edit: async (projectId: string, sessionId: string, edit: HostConversationEdit) => {
      conversationEditBus.set({ projectId, sessionId, edit });
      return true;
    },
    onEdit: (listener: Listener<{ projectId: string; sessionId: string; edit: HostConversationEdit }>): Stop => conversationEditBus.on(listener),
    publish: (projectId: string, list: HostProjectConversations | null) => {
      if (list) published.set(projectId, list); else published.delete(projectId);
      conversationChanged.set({ projectId });
    },
    onChanged: (listener: Listener<{ projectId: string }>): Stop => conversationChanged.on(listener),
    onSelect: (listener: Listener<{ projectId: string; sessionId: string | null; message?: unknown }>): Stop => conversationSelect.on(listener),
  },
  repositoryProxy: undefined,
  /* no tabs in a plain browser: a project is opened and shown by going to its page in this one, and so is whatever
     the app would have opened in a tab (`openfilm open`, Studio's own "go somewhere" with tabs: lib/navigate).
     A project taken off the sidebar stays hidden in this browser (localStorage), the way the desktop keeps its
     offSidebar list (src/tabs.mjs); the project itself stays on disk and shows again when the list is cleared */
  tabs: (() => {
    const OFF = 'openfilm.off-sidebar';
    const read = (): string[] => {
      try { const got: unknown = JSON.parse(localStorage.getItem(OFF) ?? '[]'); return Array.isArray(got) ? got.filter((x): x is string => typeof x === 'string') : []; }
      catch { return []; }
    };
    const write = (ids: string[]) => { try { localStorage.setItem(OFF, JSON.stringify(ids)); } catch { /* storage refused: the hiding lasts this page only */ } };
    const listeners = new Set<(tabs: unknown[], offSidebar: string[]) => void>();
    /* the host contract hands tabs and offSidebar as two arguments (host.ts tabs.onChange) */
    const tell = () => { const offSidebar = read(); for (const listener of listeners) listener([], offSidebar); };
    const reopen = (projectId: string) => { const now = read(); if (now.includes(projectId)) { write(now.filter((x) => x !== projectId)); tell(); } };
    return {
      list: async () => ({ self: null, tabs: [] as unknown[], offSidebar: read() }),
      onChange: (listener: (tabs: unknown[], offSidebar: string[]) => void): Stop => { listeners.add(listener); return () => { listeners.delete(listener); }; },
      show: (projectId: string) => { reopen(projectId); go(`/projects/${encodeURIComponent(projectId)}`); },
      close: () => {},
      removeFromSidebar: (projectId: string) => {
        const now = read();
        if (now.includes(projectId)) return;
        write([...now, projectId]);
        tell();
      },
      open: (projectId: string) => { reopen(projectId); go(`/projects/${encodeURIComponent(projectId)}`); },
      move: () => {}, report: () => {},
      openRequest: (to: string) => go(to), onPick: (_listener: () => void): Stop => () => {},
    };
  })(),
  localAgents: {
    list: async () => [{
      id: 'openfilm', label: 'Agent', cli: null, signedIn: true, install: '', setupRequired: false as const,
    }],
    disconnect: async () => ({ ok: true }),
    signIn: async () => ({ ok: false as const, error: 'the web agent signs in nowhere: the model key is the host service to configure' }),
    probe: async () => ({ ok: true as const, info: {
      sessionId: '', agentInfo: { name: 'Agent' }, authMethods: [], mcp: false, models: null, modes: null, configOptions: null,
    } }),
    start: async (_agent: string, cwd: string, resume?: string | null) => {
      const key = crypto.randomUUID();
      const thread = resume ?? crypto.randomUUID();
      sessions.set(key, { thread, cwd });
      return { ok: true as const, key, info: {
        sessionId: thread, resumed: Boolean(resume), steering: false, /* A2: the Python service takes no mid-turn steering; messages sent while it works wait for the turn's end */
        agentInfo: { name: 'Agent' }, authMethods: [], mcp: false, models: null, modes: null, configOptions: null,
      } };
    },
    prompt: async (key: string, text: string, meta?: { turnId?: string }, images?: Array<{ data: string; mimeType: string }>) => {
      const session = sessions.get(key);
      if (session && meta?.turnId) session.turn = meta.turnId;
      return turn(key, text, images, undefined, meta?.turnId);
    },
    running: async () => [],
    ack: async () => ({ ok: true }),
    adopt: async () => ({ ok: true }),
    cancel: async (key: string) => {
      const session = sessions.get(key);
      if (session) {
        void call('/cancel', { thread: session.thread }).catch(() => {});
        releaseAwaiting(key, 'cancelled');
      }
      return { ok: true };
    },
    setOption: async () => ({ ok: false, error: 'the web edition has no session options yet' }),
    /* the answers name their thread: the service keeps the interrupted turn under it and resumes (A2 #1 —
       without it /answer answered 422 and the failure was swallowed) */
    answerPermission: async (key: string, requestId: string, optionId: string | null) => answer(key, { requestId, permission: optionId }),
    answerQuestion: async (key: string, requestId: string, answers: Record<string, unknown> | null) => answer(key, { requestId, answers }),
    close: async (key: string) => { releaseAwaiting(key, 'cancelled'); sessions.delete(key); return { ok: true }; },
    onEvent: (cb: (e: AgentEvent) => void): Stop => { agentEvents.add(cb); return () => { agentEvents.delete(cb); }; },
  },
  chat: {
    loadDrafts: (projectId: string) => call(`/chat/drafts`, { project: projectId }),
    saveDraft: (projectId: string, sessionId: string, data: unknown, current: boolean) => call(`/chat/draft`, { project: projectId, sessionId, data, current }),
    onDraftError: (_listener: Listener<string>): Stop => () => {},
    load: (project: string) => call(`/chat/load`, { project }),
    saveSessions: (project: string, sessions: unknown[], last: string | null) => call(`/chat/sessions`, { project, sessions, last }),
    deleteSession: (project: string, sessionId: string) => call(`/chat/delete`, { project, sessionId }),
    saveTurn: (project: string, turn: unknown, items: unknown[]) => call(`/chat/turn`, { project, turn, items }),
    log: (project: string, turnId: string, since?: unknown) => call(`/chat/log`, { project, turnId, since }),
    reveal: async (project: string, turnId?: string) => {
      const said = await call<{ file?: string; none?: boolean }>(`/chat/reveal`, { project, turnId });
      if (said.file) download(said.file);
      return said;
    },
    saveRefImage: (project: string, turnId: string, n: number, bytes: ArrayBuffer) => call(`/chat/ref-image`, { project, turnId, n, bytes: b64(bytes) }),
    saveAttachment: async (project: string, name: string, bytes: ArrayBuffer) => {
      /* a browser File has no path, so every drop takes the bytes road; one request stays small
         (C3): a bigger file goes in parts the host appends to a staging file, the last of which
         lands as the file would. The measured 20 s 1080p clip is 20.3 MB, so it takes three parts */
      const whole = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
      if (whole.length <= ATTACH_PART_BYTES) return call(`/chat/attachment`, { project, name, bytes: b64(whole) });
      const upload = crypto.randomUUID();
      const parts = Math.ceil(whole.length / ATTACH_PART_BYTES);
      let said: unknown = null;
      for (let part = 0; part < parts; part++) {
        said = await call(`/chat/attachment`, {
          project, name, part, parts, upload,
          bytes: b64(whole.subarray(part * ATTACH_PART_BYTES, Math.min((part + 1) * ATTACH_PART_BYTES, whole.length))),
        });
      }
      return said as { path: string };
    },
    describePaths: (paths: string[]) => call(`/chat/paths`, { paths }),
    unsaved: (project: string, except?: string[]) => call(`/chat/unsaved`, { project, except }),
    /* the undo chain, the way the desktop splits it (chat-ipc.mjs): the plugin keeps the files on disk, Studio keeps
       the record (its history merge), and this page — same origin, Studio's own key with it — carries the small
       messages between the two */
    snapshot: async (project: string, turnId: string, recover?: boolean, session?: string) => {
      await call(`/chat/snapshot`, { project, turnId, recover, session });
      await studioProjectCall(project, `/turns/${encodeURIComponent(turnId)}/start`, session ? { session } : {}).catch(() => {});
      return { ok: true };
    },
    changes: async (project: string, turnId: string, by?: { agent?: string; session?: string }) => {
      const found = await call<{ files?: unknown[]; cut?: boolean; before?: unknown[] }>(`/chat/changes`, { project, turnId });
      if (!found || !Array.isArray(found.files) || !found.files.length || found.cut) return found as never;
      const record = await studioProjectCall(project, `/turns/${encodeURIComponent(turnId)}`, {
        files: found.before ?? [], ...(by?.agent ? { agent: by.agent } : {}), ...(by?.session ? { session: by.session } : {}),
      }).catch(() => null) as { own?: unknown } | null;
      if (!record) return found as never;
      const done = await call<{ files: unknown[]; cut: boolean }>(`/chat/own-changes`, { project, turnId, own: record.own });
      return { ...done, ...(done.files.length ? { undoable: true } : {}) } as never;
    },
    undo: async (project: string, turnId: string) => {
      await call(`/chat/undo`, { project, turnId }).catch(() => {});
      return studioProjectCall(project, `/turns/${encodeURIComponent(turnId)}/undo`, {}) as never;
    },
  },
  skills: {
    /* the host reads the same files as the desktop's skills-ipc (C2); the list leaves out the skills
       of plugins that need an MCP server or an outside command line (nothing shows as usable that is
       not, this round), and the folder dialog's words come back cancelled (a browser drops no folder) */
    list: (project: string, agent: string) => call<SkillListingLike>(`/skills/list`, { project, agent }),
    texts: (project: string, agent: string, names: string[]) => call<Array<{ name: string; text: string }>>(`/skills/texts`, { project, agent, names }),
    allow: (agent: string, name: string, allowed: boolean) => call<{ ok: boolean }>(`/skills/allow`, { agent, name, allowed }),
    changed: () => call<{ ok: boolean }>(`/skills/changed`, {}),
    preview: (url: string) => call<{ ok: boolean; id?: string; skills?: unknown[]; error?: string }>(`/skills/preview`, { url }),
    previewFolder: (path: string | null, _words?: { title: string; button: string }) => call<{ ok: boolean; id?: string; skills?: unknown[]; error?: string; cancelled?: boolean }>(`/skills/preview-folder`, { folder: path }),
    commit: (id: string, covers?: Record<string, string>) => call<{ ok: boolean; skills?: unknown[]; error?: string }>(`/skills/commit`, { id, covers }),
    discard: (id: string) => call<{ ok: boolean }>(`/skills/discard`, { id }),
  },
  prefs: {
    get: async () => prefsSignal.get(),
    set: (next: Partial<Record<string, unknown>>) => {
      const merged = { ...prefsSignal.get(), ...next };
      kept.write('prefs', merged);
      prefsSignal.set(merged);
      return Promise.resolve(merged);
    },
    onChange: (listener: Listener<Record<string, unknown>>): Stop => prefsSignal.on(listener),
  },
  saveLayout: (layout: { chatOpen: boolean; chatWidth: number }) => {
    kept.write('chatOpen', layout.chatOpen);
    kept.write('chatWidth', layout.chatWidth);
  },
  setTheme: (value: Theme) => { kept.write('theme', value); },
  setLanguage: (value: string) => { kept.write('language', value); },
  onFullScreen: (_listener: Listener<boolean>): Stop => () => {},
  zoomFactor: () => 1,
  zoomed: () => {},
  onToggleChat: (_listener: Listener<void>): Stop => () => {},
  onOpenSettings: (_listener: Listener<void>): Stop => () => {},
  takeLink: async () => null,
  onOpenLink: (_listener: Listener<unknown>): Stop => () => {},
  onStudioBrowser: (_listener: Listener<unknown>): Stop => () => {},
  onFfmpeg: (listener: Listener<unknown>): Stop => {
    void readyPromise.then(() => listener(ffmpeg));
    return () => {};
  },
  onUpdate: (_listener: Listener<unknown>): Stop => () => {},
  restartToUpdate: async () => ({ ok: false, error: 'the web edition does not update itself' }),
  updateState: async () => null,
  checkForUpdate: async () => null,
};

/** One file of the machine, taken to the browser's downloads folder: the anchor carries the page's
    own cookie, so Studio's key check is the same one every request here passes. Asked first: a path
    the route refuses (not a file of a project) is not saved as a file holding the refusal. */
async function download(path: string) {
  const query = `path=${encodeURIComponent(path)}`;
  if (!await call(`${API}/download?${query}&ask`).then(() => true, () => false)) return;
  const a = document.createElement('a');
  a.href = `${API}/download?${query}`;
  a.download = '';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

/** Gone to an address of the app's in this page, the way Studio goes without tabs (its lib/navigate `go`): the
    address is the state, so it is changed and the page told. This page's key stays in it. */
function go(to: string) {
  const at = new URL(to, location.origin);
  const key = new URLSearchParams(location.search).get('key');
  if (key) at.searchParams.set('key', key);
  if (at.pathname !== location.pathname) history.pushState(null, '', at.pathname + at.search);
  window.dispatchEvent(new PopStateEvent('popstate'));
}

/** Whether this page shows that project. */
function atProject(projectId: string): boolean {
  return location.pathname === `/projects/${encodeURIComponent(projectId)}`;
}

/** Resolved when the project's page is laid out (`data-project-shown`, what Studio's own page change waits for). */
function untilShown(projectId: string): Promise<void> {
  const laid = `[data-project-shown="${CSS.escape(projectId)}"]`;
  return new Promise((resolve) => {
    const end = Date.now() + 30_000;
    const tick = () => { if (document.querySelector(laid) || Date.now() > end) resolve(); else setTimeout(tick, 100); };
    tick();
  });
}

/** ArrayBuffer → base64, for the chat's pictures and attachments (fetch carries JSON only). */
function b64(bytes: ArrayBuffer | Uint8Array): string {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let out = '';
  for (let i = 0; i < view.length; i += 0x8000) out += String.fromCharCode(...view.subarray(i, i + 0x8000));
  return btoa(out);
}

/** One attachment request carries at most this many bytes (C3): the route's JSON cap is far above,
   and the parts append on the host. */
const ATTACH_PART_BYTES = 8 << 20;

(window as unknown as { openfilmNative: unknown }).openfilmNative = native;

/* the desktop bridge builds both globals (window.openfilmHost and window.openfilmDesktop) from the shim */
const bridge = await import('./bridge.desktop');
/* A browser keeps six connections to Studio, whatever the desktop's host object says of the app's: said here, the
   marker would let the library's pictures go twenty-four at a time (Studio's lib/media-queue) and hold every
   connection the editor's own requests need. A page shows a file as a download on the same ground — by the shim's
   `platform`, `web` — never in a file manager (plugins/film lib/export-jobs, the cut plugin's export tray) */
delete bridge.host.manyConnections;
export const host = bridge.host;
export const ownWindow = bridge.ownWindow;
export const ready = bridge.ready;
export type { HostAgent };
