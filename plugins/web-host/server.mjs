// @ts-check
/**
 * 宿主接口：浏览器里的外壳页面（apps/desktop/shell，与桌面同一个构建）对“桌面主进程”的那部分契约，由这里的
 * 路由承接（docs/superpowers 总计划 3.3：会话记录与草稿、附件与引用图、回合转发）。路由挂在 Studio 的插件服务端
 * 扩展口下：`/api/plugins/web-host/…`，与页面同源，密钥与来源检查沿用 Studio 自己的。
 *
 * 本插件带 server.mjs 而没有 `library`，按上游规则由插件宿主进程运行（src/plugins.mjs programIn）；它读写的文件与
 * 桌面端完全一致：会话与回合在项目的 `.openfilm/chat`、`.openfilm/logs`，草稿在 Studio 主目录的 `web-host/chat-drafts`。
 * 回合转发给 Python 智能体服务（apps/agent，AGENT_URL，默认 127.0.0.1:8787），事件流（NDJSON）原样送回页面。
 *
 * 会话记录、草稿、文件变更三个模块从桌面端原样移植在 apps/web-host/lib/（原样：读写同一批文件，契约不变）。
 * 每条路由对应的原 IPC 通道写在注释里（W2-2 的登记）。
 */
import { execFile } from 'node:child_process';
import { createReadStream, statSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { studioHomeDir } from 'openfilm/kernel/locations';
import { HttpError, listProjects, moveToTrash, readJson, sharedHome } from 'openfilm/plugin-server';
import { createChatDrafts } from '@openfilm/web-host/lib/chat-drafts.mjs';
import { changes, dropHold, holdDir, ownChanges, snapshot, turnBefore } from '@openfilm/web-host/lib/file-changes.mjs';
import {
  deleteConversation, describePaths, flushRunningTurn, keepSessions, loadChat, readLog, readSessions,
  saveAttachment, saveRefImage, saveRunningTurn, saveTurn, unsavedTurns,
} from '@openfilm/web-host/lib/chat-store.mjs';
import { navigationSessions } from '@openfilm/web-host/lib/navigation-sessions.mjs';

const run = promisify(execFile);
/** 草稿的存放处：Studio 主目录下（桌面版在应用数据目录，语义一致：属于本安装，不属于项目）。 */
const DRAFTS_DIR = () => join(studioHomeDir() ?? sharedHome(), 'web-host', 'chat-drafts');
/** Python 智能体服务的地址与口令（宿主雏形启动本 Studio 时给）。 */
const AGENT = () => process.env.AGENT_URL ?? 'http://127.0.0.1:8787';
const TOKEN = () => process.env.AGENT_TOKEN ?? '';

/** 路径必须是 Studio 里真实存在的项目文件夹：会话记录写在项目里，不收任意的路径。 */
async function projectFolder(path) {
  if (typeof path !== 'string' || !path) throw new HttpError(400, 'which project?');
  const want = resolve(path);
  const found = (await listProjects()).find((p) => resolve(p.path) === want);
  if (!found) throw new HttpError(403, 'not a project of Studio’s');
  return want;
}

export default (studio) => {
  const drafts = createChatDrafts(DRAFTS_DIR(), { onError: (code) => studio.log.warn('chat drafts:', code) });
  /** 每个进行中回合的快照（桌面端 chat-ipc.mjs 同款：回合开始时留底，结束时算变更）。 */
  const snapshots = new Map();
  /** 改动已交给 Studio 做记录的最近几个回合，等垫片把“它自己的改动”问回来（own-changes）。 */
  const settled = new Map();
  /** 每边各留几个回合的底（桌面端 chat-ipc.mjs 同款）。 */
  const SNAPSHOTS_MAX = 12;
  const forget = (kept, turnId) => { void dropHold(kept.get(turnId)?.hold ?? null); kept.delete(turnId); };

  /** 解析请求体（回合转写的快照可能到几十 MB：整份对话记录每几秒存一次）。 */
  const body = async (req) => /** @type {any} */ (await readJson(req, 64 << 20));

  /** 一回合转发：POST 给 Python 服务，NDJSON 事件流原样送回页面。 */
  const forward = async (path, asked, res) => {
    const said = await fetch(`${AGENT()}${path}`, {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-agent-token': TOKEN() },
      body: JSON.stringify(asked),
    });
    res.writeHead(said.status, { 'content-type': said.headers.get('content-type') ?? 'application/x-ndjson' });
    for await (const chunk of said.body) res.write(chunk);
    res.end();
    return undefined;
  };

  return {
    /** 宿主的健康：ffmpeg 有没有、Python 智能体服务在不在（外壳垫片的 hello 用）。 */
    'GET /health': async () => {
      let ffmpeg = false;
      try { await run(process.platform === 'win32' ? 'where' : 'which', ['ffmpeg']); ffmpeg = true; } catch { /* 没有 */ }
      const agent = await fetch(`${AGENT()}/healthz`, { headers: { 'x-agent-token': TOKEN() } }).then((r) => r.ok).catch(() => false);
      return { ok: true, ffmpeg, agent, home: studioHomeDir() ?? sharedHome() };
    },

    /* ── 会话列表（桌面端 desktop:conversations:list）────────────────────────── */
    'GET /conversations': async ({ url }) => {
      const project = await studio.project(url.searchParams.get('project') ?? '');
      let kept = { sessions: [], last: null };
      try { kept = readSessions(project.path); } catch { /* 读不出的列表先不显示（桌面端同款），下次再读 */ }
      const pending = drafts.list(project.id);
      return navigationSessions(kept.sessions, pending.last ?? kept.last, {}, pending.ids);
    },

    /* ── 会话记录（桌面端 desktop:chat:load / sessions / turn / delete / ref-image / attachment / paths / unsaved / log）── */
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
      /* 进行中的回合随写随存（App.tsx 的快照），结束的整笔同步写（桌面端同款） */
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
      return saveAttachment(await projectFolder(asked.project), asked.name, Buffer.from(asked.bytes ?? '', 'base64'));
    },
    'POST /chat/paths': async ({ req }) => describePaths((await body(req)).paths),
    'POST /chat/unsaved': async ({ req }) => {
      const asked = await body(req);
      return unsavedTurns(await projectFolder(asked.project), { except: Array.isArray(asked.except) ? asked.except : [] });
    },
    /* desktop:chat:log。模型调用的记录（withAgentRecord）只属于外部智能体，Python 智能体的在 W3-8 里自己写 */
    'POST /chat/log': async ({ req }) => {
      const asked = await body(req);
      const dir = await projectFolder(asked.project);
      const at = asked.since && ['events', 'calls', 'callsFile'].every((key) => Number.isFinite(asked.since[key])) ? asked.since : null;
      return readLog(dir, String(asked.turnId ?? ''), { since: at });
    },

    /* ── 草稿（桌面端 desktop:chat:drafts / desktop:chat:draft）────────────────── */
    'POST /chat/drafts': async ({ req }) => drafts.read(String((await body(req)).project ?? '')),
    'POST /chat/draft': async ({ req }) => {
      const asked = await body(req);
      const id = String(asked.project ?? '');
      if (asked.current === true && !drafts.select(id, asked.sessionId)) return false;
      return asked.data === undefined || drafts.write(id, asked.sessionId, asked.data);
    },

    /* ── 文件变更（桌面端 desktop:chat:snapshot / changes / undo；file-changes.mjs）──
       “撤销”的记录在 Studio 的回合历史里（history/turns 路由），那把锁只有 Studio 自己开：
       插件口拿不到 Studio 的密钥。所以快照与差异在这里（文件在磁盘上），而 start/keep/undo
       由外壳垫片（同源、带着 Studio 自己给页面的密钥）去调 Studio 的路由：
         snapshot → 插件留底 + 垫片调 /history/turns/<turn>/start
         changes  → 插件算改动与 before 标记 + 垫片把 before 交给 /history/turns/<turn>（keep）
         own-changes → 插件按 Studio 说的“它自己的改动”收窄 + 垫片标 undoable
         undo     → 垫片直接调 /history/turns/<turn>/undo                                              */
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
      /* 文件被拿去 Studio 做撤销记录（keepTurn）：文本进 hold 目录（Studio 按同名读），其余只交标记 */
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
      const dir = await projectFolder(asked.project);
      const turnId = String(asked.turnId);
      if (!turnId) throw new HttpError(400, 'which turn?');
      forget(settled, turnId);
      /* 撤销本身由 Studio 执行（它的历史合并）：垫片直接调 /history/turns/<turn>/undo。插件只负责放手里的底 */
      await dropHold(null);
      return { ok: true };
    },

    /* ── 一回合：转发给 Python 智能体服务；事件流（NDJSON）原样送回页面 ─────────── */
    'POST /turns': async ({ req, res }) => {
      const asked = await body(req);
      const project = await projectFolder(asked.project);
      return forward('/turns', {
        project, thread: String(asked.thread ?? ''), text: String(asked.text ?? ''),
        ...(Array.isArray(asked.images) && asked.images.length ? { images: asked.images } : {}),
      }, res);
    },
    /* 提问的回答与命令的确认（智能体服务在 interrupt 后由此续跑） */
    'POST /answer': async ({ req, res }) => forward('/answer', await body(req), res),
    'POST /cancel': async ({ req, res }) => {
      const asked = await body(req);
      const said = await fetch(`${AGENT()}/cancel`, {
        method: 'POST', headers: { 'content-type': 'application/json', 'x-agent-token': TOKEN() },
        body: JSON.stringify({ thread: asked.thread }),
      }).catch(() => null);
      return { ok: Boolean(said?.ok) };
    },

    /* ── 取走文件（桌面端 revealPath 的替代：流式回给浏览器下载，W1-6）──────────── */
    'GET /download': async ({ res, url }) => {
      const path = url.searchParams.get('path') ?? '';
      const where = statTarget(path);
      if (!where) throw new HttpError(404, 'no such file');
      res.writeHead(200, {
        'content-type': 'application/octet-stream',
        'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(where.name)}`,
      });
      createReadStream(where.path).pipe(res);
      return undefined;
    },
  };

  /** download 的目标：必须真实存在且是个文件（路径校验在 W2-6 收紧到项目与主目录内）。 */
  function statTarget(path) {
    if (typeof path !== 'string' || !path) return null;
    try { if (!statSync(path).isFile()) return null; } catch { return null; }
    return { path: resolve(path), name: basename(path) };
  }
};
