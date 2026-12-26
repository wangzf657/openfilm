/**
 * The web edition's one command: checks the environment, starts the Python agent service, starts Studio the way the
 * desktop does and opens the page. Ctrl+C closes Studio first, then the Python service's whole process tree.
 * What it needs is in the repository's README (启动).
 *
 * Usage: `node start.mjs` (see `--help`). Environment: OPENFILM_STUDIO_PORT (4747), OPENFILM_AGENT_PORT
 * (8787), OPENFILM_NO_OPEN=1 (print the address, do not open a browser), OPENFILM_NODE22 (a Node 22 node.exe, or
 * its folder, for the re-exec when this file was started on another major; else one under .dev/node22). Secrets come
 * from the repo root's `.env.local` (MODEL, MODEL_BASE_URL, MODEL_KEY required; AGENT_TOKEN generated when absent).
 *
 * `--smoke` leaves nothing running. The openfilm command starts a Studio of its own in the background when it finds
 * none (studio/client.mjs ensureStudio), outside this process's tree, and takes over run.json; so, under `--smoke`
 * only, the Studio run.json names at the end — when it is not this one, and started since this process did — is
 * asked to stop, and the smoke fails when a process that says openfilm and started since then is still running
 * (lib/strays.mjs). A Studio there from before is never touched. A smoke opens no page, and the address it says
 * carries no key: its output is read from a log.
 *
 * `--walk` runs the mainline walkthrough (e2e/web-host/walk-mainline.mjs) the same way: one command brings the stack
 * up, drives a browser through the B1–B17 rows, and closes everything; the exit status carries the walk's verdict,
 * its screenshots stay under .dev/walk/, and the address it says carries no key.
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';
import { strays } from './lib/strays.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = dirname(dirname(HERE)); // apps/web-host → apps → the repo
const SHELL_DIST = join(ROOT, 'apps', 'desktop', 'shell', 'dist');
const AGENT_DIR = join(ROOT, 'apps', 'agent');
const VENV_PY = join(AGENT_DIR, ...(process.platform === 'win32'
  ? ['.venv', 'Scripts', 'python.exe'] : ['.venv', 'bin', 'python']));
const CLI_BIN = join(ROOT, 'apps', 'web-host', 'node_modules', '.bin'); // the openfilm command's shims (the sandbox's PATH)
const PORT = { studio: Number(process.env.OPENFILM_STUDIO_PORT ?? 4747), agent: Number(process.env.OPENFILM_AGENT_PORT ?? 8787) };
const SMOKE = process.argv.includes('--smoke');
const WALK = process.argv.includes('--walk');
/** When this process began (ms): what the smoke may not leave running is what says openfilm and started since then */
const BEGAN = performance.timeOrigin;

const say = (text) => console.log(`[start] ${text}`);
const die = (text) => { console.error(`[start] ${text}`); process.exit(1); };

if (process.argv.includes('--help')) {
  console.log(`用法：node start.mjs [--smoke|--walk]
  --smoke   起服务后跑一次“做一片”冒烟（e2e/web-host/smoke-turn.mjs），结束收掉所有服务；
            冒烟自己起的另一个 Studio 会收掉，结束后还有本次起的进程在跑就判不过
  --walk    起服务后跑一遍主线走查（e2e/web-host/walk-mainline.mjs，B1–B17 每行一次往返），
            结束同样收掉所有服务；截图与 walk.json 落在 .dev/walk/
  环境变量：OPENFILM_STUDIO_PORT（默认 4747）、OPENFILM_AGENT_PORT（默认 8787）、
            OPENFILM_NO_OPEN=1（只打印地址不开浏览器）、OPENFILM_NODE22（Node 22 的 node.exe 或它所在的目录）
  密钥：仓库根 .env.local（MODEL、MODEL_BASE_URL、MODEL_KEY 必填，AGENT_TOKEN 缺了自动生成）`);
  process.exit(0);
}

/* ── .env.local: the values are never printed ─────────────────────────────────── */
function loadEnvFile() {
  const file = join(ROOT, '.env.local');
  if (!existsSync(file)) die(`缺 ${file}：新建一个，至少写 MODEL、MODEL_BASE_URL、MODEL_KEY 三行（见仓库根 README 的“启动”）`);
  const read = {};
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = /^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/.exec(line.trim());
    if (m && !(m[1] in process.env)) read[m[1]] = m[2].trim().replace(/^['"]|['"]$/g, '');
  }
  const missing = ['MODEL', 'MODEL_BASE_URL', 'MODEL_KEY'].filter((k) => !read[k] && !process.env[k]);
  if (missing.length) die(`.env.local 缺变量：${missing.join('、')}（智能体的模型端点；不猜值）`);
  for (const [k, v] of Object.entries(read)) process.env[k] = v;
  if (!process.env.AGENT_TOKEN) {
    process.env.AGENT_TOKEN = randomBytes(24).toString('hex');
    say('AGENT_TOKEN 不在 .env.local：本次已生成随机值（宿主与 Python 服务共用，不落盘）');
  }
  process.env.AGENT_URL ??= `http://127.0.0.1:${PORT.agent}`;
}

/* ── checks, in the doctor's spirit (src/doctor.mjs, bin/openfilm.mjs) ─────────── */
function reexecToNode22() {
  const major = Number(process.versions.node.split('.')[0]);
  if (major === 22) return;
  const dirs = [process.env.OPENFILM_NODE22, join(ROOT, '.dev', 'node22')].filter(Boolean);
  const nodeExe = process.platform === 'win32' ? 'node.exe' : 'node';
  const found = dirs
    .flatMap((dir) => {
      if (!existsSync(dir)) return [];
      if (!statSync(dir).isDirectory()) return [dir]; // OPENFILM_NODE22 pointed at the binary itself
      return readdirSync(dir, { withFileTypes: true })
        .filter((e) => e.isDirectory())
        .map((e) => join(dir, e.name, nodeExe))
        .filter((p) => existsSync(p));
    })
    .find(Boolean);
  if (!found) die(`本命令要 Node 22 跑（现在是 ${process.versions.node}；Node 24 在 Windows 上 fs.watch 会崩）。装一个 Node 22，把 OPENFILM_NODE22 指到它的 node.exe（或放它的目录），或者把它放到 .dev/node22 下`);
  say(`Node ${process.versions.node} → 用 ${found} 重起`);
  const again = spawnSync(found, [fileURLToPath(import.meta.url), ...process.argv.slice(2)], { stdio: 'inherit', env: { ...process.env, OPENFILM_NODE22_REEXEC: '1' } });
  process.exit(again.status ?? 1);
}

function checkBinaries() {
  for (const bin of ['ffmpeg', 'ffprobe']) {
    const r = spawnSync(bin, ['-version'], { stdio: 'ignore', windowsHide: true });
    if (r.error) die(`缺 ${bin}：装上并放进 PATH（Windows: winget install ffmpeg）`);
  }
  if (!existsSync(VENV_PY)) die(`缺 ${VENV_PY}：在 apps/agent 下跑一次 python -m uv sync（Python 3.12）`);
}

async function checkChromium() {
  const { launch } = await import('openfilm/browser');
  try {
    const browser = await launch();
    await browser.close();
  } catch (e) {
    if (/Executable doesn't exist|looks like Playwright/i.test(String(e?.message))) {
        die(`渲染用的 Chromium 没装：node e2e/node_modules/playwright-core/cli.js install chromium-headless-shell（或跑一次 openfilm open 让它自己下）`);
    }
    throw e;
  }
}

/** Who is on the port already (Windows: netstat + tasklist; elsewhere: try lsof). */
function whoOccupies(port) {
  if (process.platform === 'win32') {
    const line = spawnSync('netstat', ['-ano'], { encoding: 'utf8', windowsHide: true }).stdout
      ?.split(/\r?\n/).find((l) => l.includes(`:${port} `) && /LISTENING/.test(l));
    const pid = line?.trim().split(/\s+/).pop();
    const name = pid ? spawnSync('tasklist', ['/FI', `PID eq ${pid}`], { encoding: 'utf8', windowsHide: true }).stdout?.split(/\r?\n/)[3]?.split(/\s+/)[0] : null;
    return name ? `${name} (pid ${pid})` : pid ? `pid ${pid}` : '一个进程';
  }
  const out = spawnSync('lsof', ['-i', `:${port}`], { encoding: 'utf8' }).stdout?.trim();
  return out ? out.split(/\r?\n/).slice(-1)[0] : '一个进程';
}
async function occupied(port) {
  return new Promise((done) => {
    const probe = createServer();
    probe.once('error', () => done(true));
    probe.once('listening', () => probe.close(() => done(false)));
    probe.listen(port, '127.0.0.1');
  });
}

/* ── the two services ─────────────────────────────────────────────────────────── */
let agent = null;
let studio = null;
let closing = false;

function startAgentService() {
  const env = {
    ...process.env,
    PATH: `${CLI_BIN}${process.platform === 'win32' ? ';' : ':'}${process.env.PATH ?? ''}`, // openfilm on the command PATH
    OPENFILM_AGENT: 'app:openfilm', // the agent id the turn journal records (decisions X4)
  };
  agent = spawn(VENV_PY, ['-m', 'uvicorn', 'app.main:app', '--host', '127.0.0.1', '--port', String(PORT.agent)],
    { cwd: AGENT_DIR, env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  agent.stdout.on('data', (c) => process.stdout.write(`[agent] ${c}`));
  agent.stderr.on('data', (c) => process.stderr.write(`[agent] ${c}`));
  agent.once('exit', (code) => { if (!closing && code !== 0) say(`Python 服务退出了（code ${code}）`); });
}

async function waitAgentHealthy() {
  const deadline = Date.now() + 60_000;
  for (;;) {
    const ok = await fetch(`${process.env.AGENT_URL}/healthz`, { headers: { 'x-agent-token': process.env.AGENT_TOKEN } })
      .then((r) => r.ok).catch(() => false);
    if (ok) return;
    if (agent.exitCode !== null) die(`Python 服务起不来（exit ${agent.exitCode}），看上面的输出`);
    if (Date.now() > deadline) die('Python 服务 60 秒内没就绪（/healthz 不通），看上面的输出');
    await new Promise((r) => setTimeout(r, 500));
  }
}

function killAgentTree() {
  if (!agent || agent.exitCode !== null) return;
  if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(agent.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
  else { try { process.kill(-agent.pid, 'SIGTERM'); } catch { agent.kill('SIGTERM'); } }
}

/** The status this process ends with: the smoke's verdict lowers it, and so does what the smoke left running. */
let exitStatus = 0;

/**
 * `--smoke` only: the Studio run.json names, when it is not this one, was started by a command of the smoke (the
 * openfilm command starts one in the background when it finds none: studio/client.mjs ensureStudio), and it took over
 * run.json — which is why this process's own Studio, closed just before, left the file. Asked to stop the way that
 * command asks an older one (client.mjs replace); its supervisor and plugin host go with it. One that was there
 * before the smoke is left alone: only a process started since this one did (strays.mjs) is the smoke's to end.
 */
async function quitStrayStudio() {
  /** @type {{ pid?: number, origin?: string, key?: string } | null} */
  let run = null;
  try { run = JSON.parse(readFileSync(runFile(), 'utf8')); } catch { return; /* names this one (removed with it), or nothing */ }
  if (typeof run?.pid !== 'number' || typeof run.origin !== 'string' || run.pid === process.pid || run.origin === studio?.origin) return;
  if (!(await strays({ since: BEGAN })).some((p) => p.pid === run.pid)) {
    say(`run.json 指着另一个 Studio（pid ${run.pid}），它早于这次冒烟：不动它`);
    return;
  }
  const up = () => fetch(`${run.origin}/api/health`, { signal: AbortSignal.timeout(500) }).then((r) => r.ok, () => false);
  const said = await fetch(`${run.origin}/api/quit`, {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-studio-key': String(run.key ?? '') }, body: '{}', signal: AbortSignal.timeout(3000),
  }).then((r) => r.ok, () => false);
  for (const end = Date.now() + 10_000; said && Date.now() < end && await up(); await new Promise((r) => setTimeout(r, 250))) { /* until it is gone */ }
  say(said ? `冒烟里另起的 Studio（${run.origin}）已收掉` : `run.json 指着的 Studio（${run.origin}）没答应退出，看下面还在跑的进程`);
}

/**
 * `--smoke` only: whether a process that says openfilm and started since this one is still running. Said when so —
 * its start time and its entry file, never the rest of its command line — and the smoke fails on it.
 * @returns {Promise<boolean>}
 */
async function reportStrays() {
  /** @type {import('./lib/strays.mjs').Stray[]} */
  let running;
  try { running = await strays({ since: BEGAN, skip: [process.pid, process.ppid] }); }
  catch (e) { say(`清点进程失败（${/** @type {Error} */ (e).message}）：没法确认冒烟没留进程，判不过`); return true; }
  if (!running.length) return false;
  say(`冒烟之后还有 ${running.length} 个进程在跑（这次冒烟判不过；用任务管理器结束它们）：`);
  for (const p of running) say(`  pid ${p.pid}（父 ${p.ppid}）${new Date(p.started).toLocaleTimeString('zh-CN', { hour12: false })} ${p.name} ${p.entry || '（入口文件没认出来）'}`);
  return true;
}

async function close() {
  if (closing) return;
  closing = true;
  say('收尾：先关 Studio，再结束 Python 服务');
  try { await studio?.close(); } catch { /* it was already gone */ }
  killAgentTree();
  if (SMOKE || WALK) {
    await quitStrayStudio();
    if (await reportStrays()) exitStatus = 1;
  }
  process.exit(exitStatus);
}

/* ── main ─────────────────────────────────────────────────────────────────────── */
if (process.env.OPENFILM_NODE22_REEXEC !== '1') reexecToNode22();
loadEnvFile();
checkBinaries();
await checkChromium();
for (const [name, port] of [['Studio', PORT.studio], ['Python 服务', PORT.agent]]) {
  if (await occupied(port)) die(`端口 ${port} 已被占用（${whoOccupies(port)}）：结束它，或用 OPENFILM_${name === 'Studio' ? 'STUDIO' : 'AGENT'}_PORT 换一个`);
}
say('环境检查过了：Node 22、ffmpeg、Chromium、Python 虚拟环境都在');
startAgentService();
await waitAgentHealthy();
say(`Python 服务就绪：${process.env.AGENT_URL}`);

const { startStudio, runFile } = await import('openfilm/server');
const { watchExportActivity } = await import('./lib/export-watch.mjs');
studio = await startStudio({
  port: PORT.studio,
  advertise: true, // the desktop's own choice: run.json tells the openfilm commands where Studio is
  stays: true,
  indexMedia: true,
  openBrowser: () => {}, // the address is opened below instead
  openPath: () => {}, // a browser has no "open with the system's app"
  editorDir: SHELL_DIST, // an absolute path is required: a relative one 404s the assets (02-facts 14)
  /* the film queue watched (C4): a finished export is pushed to that project's pages, which the
     shell turns into the notice; the desktop's keep-awake and Dock progress have no browser answer */
  onPluginEvent: watchExportActivity(
    (active) => { if (active) say('导出进行中（film 队列有活）'); },
    (project) => {
      fetch(`${studio.origin}/api/plugins/web-host/export-completed`, {
        method: 'POST', headers: { 'content-type': 'application/json', 'x-studio-key': studio.key },
        body: JSON.stringify({ project }),
      }).catch(() => {});
    },
  ),
  /* Studio's own model work (subtitle translation; the desktop's studio-process.mjs:107), one shot
     to the Python service's /ask, the pieces as they come (C5) */
  askAgent: (text, signal, model, images, onText, { light = false } = {}) => new Promise((resolve, reject) => {
    const stop = new AbortController();
    const done = () => { signal?.removeEventListener('abort', cancel); };
    const cancel = () => { stop.abort(); done(); reject(signal?.reason ?? new Error('stopped')); };
    signal?.addEventListener('abort', cancel, { once: true });
    fetch(`${process.env.AGENT_URL}/ask`, {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-agent-token': process.env.AGENT_TOKEN ?? '' },
      body: JSON.stringify({ text, light, ...(model?.effort ? { effort: model.effort } : {}), ...(Array.isArray(images) && images.length ? { images } : {}) }),
      signal: stop.signal,
    }).then(async (res) => {
      if (!res.ok || !res.body) throw new Error(`the agent service answered ${res.status}`);
      let whole = '';
      for await (const chunk of res.body.pipeThrough(new TextDecoderStream())) {
        for (const line of chunk.split('\n')) {
          if (!line.trim()) continue;
          let said;
          try { said = JSON.parse(line); } catch { continue; }
          if (said.kind === 'text') { whole += said.text; onText?.(said.text); }
          if (said.kind === 'error') throw new Error(String(said.error ?? 'the agent did not answer'));
        }
      }
      done();
      resolve(whole);
    }).catch((e) => { done(); reject(signal?.aborted ? signal?.reason ?? new Error('stopped') : e); });
  }),
});
const address = `${studio.origin}/open?key=${studio.key}`;
/* a smoke's or a walk's output is written to a log, and nobody is at a page: the key stays out of what it says, and no page is opened */
const shown = SMOKE || WALK ? `${studio.origin}/open?key=<hidden>` : address;
say(`打开：${shown}`);
if (!SMOKE && !WALK && process.env.OPENFILM_NO_OPEN !== '1') {
  const opener = process.platform === 'win32'
    ? spawn('cmd', ['/c', 'start', '', address], { stdio: 'ignore', windowsHide: true })
    : spawn(process.platform === 'darwin' ? 'open' : 'xdg-open', [address], { stdio: 'ignore' });
  opener.once('error', () => say(`请手动打开 ${shown}`));
}
for (const name of ['SIGINT', 'SIGTERM']) process.on(name, () => void close());
process.on('uncaughtException', (e) => { console.error(e); void close(); });

/* the smoke (A4): one command — start everything, make a film through the agent, collect.
   The walkthrough (A5) runs the same way, its rows instead of a single turn */
if (SMOKE) {
  const { smoke } = await import('../../e2e/web-host/smoke-turn.mjs');
  try {
    const said = await smoke({ address });
    exitStatus = said.ok ? 0 : 1;
  } catch (e) {
    console.error('[start] the smoke failed:', e?.message ?? e);
    exitStatus = 1;
  }
  await close(); // ends the process: with the verdict above, lowered further if it left something running
}
if (WALK) {
  const { walk } = await import('../../e2e/web-host/walk-mainline.mjs');
  try {
    const said = await walk({ address, say: (text) => console.log(`[walk] ${text}`) });
    exitStatus = said.ok ? 0 : 1;
  } catch (e) {
    console.error('[start] the walk failed:', e?.message ?? e);
    exitStatus = 1;
  }
  await close();
}
