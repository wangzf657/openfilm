/**
 * The measuring stick (docs/phase1/handoff.zh-CN.md 1.2, restated 2027-01-02). Starts the stack on free ports and a
 * private home under .dev/perf/ (OPENFILM_HOME / OPENFILM_AGENT_HOME / OPENFILM_SHARED_HOME), three times, and
 * measures:
 *   出页面地址（热启动）            target ≤ 1.5 s   — when start.mjs prints 打开：
 *   热态整套就绪（Studio＋Python）  target ≤ 5 s     — when it prints Python 服务就绪
 *   真冷启动（重启后第一次）        target ≤ 5 s     — `node e2e/web-host/perf.mjs --cold` right after a reboot (one
 *                                                      start, no median); not runnable from an idle batch
 *   欢迎页首屏（线上传输）          target ≤ 3 MB    — headless Chromium, same-origin requests, wire bytes from CDP
 *                                                      (Network.loadingFinished encodedDataLength), uncompressed
 *                                                      ones from the decoded bodies; per-item top ten
 *   做片回合（20 条评测）           not here — apps/agent/eval/run.py measures that
 *
 * The first screen also lists whether /api/library/voices is in it (4.3's acceptance), and the sizes of
 * /api/library?slim=1, /api/library and /api/library/voices are said as they came over the wire.
 * Exit 0 when every measured number is inside its target, 1 when any is beyond. The stack's tree is killed
 * (taskkill /T /F, handoff 6.16) in a finally and what stayed is said — a leftover ends the verdict too.
 * Addresses with the key are never printed nor kept: every line speaks the origin or key=<hidden>.
 *
 * Usage: node e2e/web-host/perf.mjs [--cold]. Needs Node 22 (as every command here), ffmpeg, the venv; no model
 * key is asked of the model itself (start.mjs reads .env.local as always, nothing calls it).
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..', '..'); // e2e/web-host → e2e → the repo
const START = join(ROOT, 'apps', 'web-host', 'start.mjs');
const PERF_HOME = join(ROOT, '.dev', 'perf');
const HOME = join(PERF_HOME, 'home'); // kept between runs: a warm home is what "hot" means
const AGENT_HOME = join(PERF_HOME, 'agent-home');
const SCRUB = (text) => String(text).replace(/key=[A-Za-z0-9_-]+/g, 'key=<hidden>');

/* the targets (handoff 1.2) */
const TARGET = { address: 1.5, ready: 5.0, cold: 5.0, wire: 3 << 20 };

const say = (text) => console.log(`[perf] ${SCRUB(text)}`);
const median = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];

/** A port below Windows' ephemeral range (49152+): the OS hands those out to outbound connections while we probe. */
async function freePort(base) {
  for (let port = base; port < base + 40; port++) {
    const free = await new Promise((done) => {
      const probe = createServer();
      probe.once('error', () => done(false));
      probe.once('listening', () => probe.close(() => done(true)));
      probe.listen(port, '127.0.0.1');
    });
    if (free) return port;
  }
  throw new Error(`no free port at ${base}…${base + 40}`);
}

/** node.exe/python.exe of ours still running (their command line names this repo), if any. */
function ourStrays() {
  const said = spawnSync('powershell', ['-NoProfile', '-Command',
    `Get-CimInstance Win32_Process -Filter "Name='node.exe' OR Name='python.exe' OR Name='bash.exe' OR Name='pythonw.exe'" | Where-Object { $_.CommandLine -like '*${ROOT.replace(/\\/g, '\\\\')}*' } | Select-Object ProcessId,Name | ConvertTo-Json -Compress`],
    { encoding: 'utf8', windowsHide: true });
  if (!said.stdout?.trim()) return [];
  try { const list = JSON.parse(said.stdout); return Array.isArray(list) ? list : [list]; } catch { return []; }
}

/**
 * One start of the stack. Resolves with { address, tAddress, tReady, close } — the two times in seconds from this
 * process's spawn, `close()` ending the whole tree and waiting until Studio's port answers no more.
 */
function startStack({ studioPort, agentPort }) {
  mkdirSync(HOME, { recursive: true });
  mkdirSync(AGENT_HOME, { recursive: true });
  const began = Date.now();
  const child = spawn(process.execPath, [START], {
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
    env: {
      ...process.env,
      OPENFILM_HOME: HOME,
      OPENFILM_AGENT_HOME: AGENT_HOME,
      OPENFILM_SHARED_HOME: HOME,
      OPENFILM_STUDIO_PORT: String(studioPort),
      OPENFILM_AGENT_PORT: String(agentPort),
      OPENFILM_NO_OPEN: '1',
    },
  });
  const log = [];
  const take = (chunk) => {
    for (const line of SCRUB(chunk.toString('utf8')).split(/\r?\n/)) if (line) log.push(`${((Date.now() - began) / 1000).toFixed(2)} ${line}`);
  };
  child.stdout.on('data', take);
  child.stderr.on('data', take);
  let address = null;
  /** @type {{ tAddress?: number, tReady?: number }} */
  const times = {};
  const seen = new Promise((done, broke) => {
    const deadline = setTimeout(() => { broke(new Error('the stack did not say both 打开 and Python 服务就绪 in 90 s')); }, 90_000);
    const look = (chunk) => {
      const text = chunk.toString('utf8');
      if (times.tAddress === undefined && text.includes('打开：')) times.tAddress = (Date.now() - began) / 1000;
      if (times.tReady === undefined && /Python 服务就绪/.test(text)) times.tReady = (Date.now() - began) / 1000;
      if (times.tAddress !== undefined && times.tReady !== undefined) { clearTimeout(deadline); done(times); }
    };
    child.stdout.on('data', look);
    child.stderr.on('data', look);
    child.once('exit', (code) => {
      clearTimeout(deadline);
      broke(new Error(`start.mjs exited (code ${code}) before being ready (entry ${START}, exists ${existsSync(START)}):\n${log.join('\n')}`));
    });
  });
  const close = async () => {
    if (child.exitCode !== null || child.signalCode !== null) return;
    spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
    for (const end = Date.now() + 15_000; Date.now() < end; await new Promise((r) => setTimeout(r, 250))) {
      const up = await fetch(`http://127.0.0.1:${studioPort}/api/health`, { signal: AbortSignal.timeout(400) }).then(() => true, () => false);
      if (!up) return;
    }
  };
  return { child, log, seen: seen.then((t) => ({ ...t, address: `http://127.0.0.1:${studioPort}` })), close };
}

/**
 * The welcome page over headless Chromium: same-origin requests with their wire bytes (CDP) and decoded sizes
 * (Playwright's response bodies). A fresh headless browser's first navigation costs seconds on its own (handoff
 * 6.9), so /api/health is loaded first and thrown away.
 */
async function firstScreen({ origin, key }) {
  const browser = await chromium.launch({ headless: true, args: ['--use-angle=swiftshader'] });
  try {
    const context = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await cdp.send('Network.enable');
    /** @type {Map<string, { url: string, method: string, status?: number, wire?: number, body?: number }>} */
    const items = new Map();
    let lastAt = Date.now();
    cdp.on('Network.requestWillBeSent', (e) => {
      lastAt = Date.now();
      items.set(e.requestId, { url: e.request.url, method: e.request.method });
    });
    cdp.on('Network.responseReceived', (e) => {
      const item = items.get(e.requestId);
      if (item) item.status = e.response.status;
    });
    cdp.on('Network.loadingFinished', (e) => {
      const item = items.get(e.requestId);
      if (item) { item.wire = e.encodedDataLength; lastAt = Date.now(); }
    });
    page.on('response', async (response) => {
      if (!response.url().startsWith(origin)) return;
      const item = [...items.values()].find((i) => i.url === response.url() && i.body === undefined);
      if (!item) return;
      try { item.body = (await response.body()).length; } catch { /* a redirect, a 304, a stream: no body to take */ }
    });
    await page.goto(`${origin}/open?key=${key}`, { waitUntil: 'domcontentloaded', timeout: 30_000 }).catch(() => {});
    await page.waitForURL(`${origin}/?key=*`, { timeout: 15_000 }).catch(() => {});
    /* the app fetches what the welcome page shows as it mounts; wait for a quiet moment, then read */
    for (const end = Date.now() + 12_000; Date.now() < end;) {
      const quiet = Date.now() - lastAt;
      if (quiet > 2_500) break;
      await new Promise((r) => setTimeout(r, 400));
    }
    await page.screenshot({ path: join(PERF_HOME, 'first-screen.png'), timeout: 10_000 }).catch(() => {});
    const same = [...items.values()].filter((i) => i.url.startsWith(origin) && i.wire !== undefined);
    const wire = (i) => i.wire ?? 0;
    return {
      requests: same.length,
      wireBytes: Math.round(same.reduce((s, i) => s + wire(i), 0)),
      bodyBytes: Math.round(same.reduce((s, i) => s + (i.body ?? 0), 0)),
      top: [...same].sort((a, b) => wire(b) - wire(a)).slice(0, 10)
        .map((i) => ({ at: i.url.replace(origin, '').replace(/key=[^&]+/, 'key=<hidden>'), wire: wire(i), body: i.body ?? 0, status: i.status ?? 0 })),
      voicesAsked: same.some((i) => i.url.startsWith(`${origin}/api/library/voices`)),
      all: [...items.values()].map((i) => ({ at: i.url.replace(origin, ''), method: i.method, status: i.status ?? 0, wire: i.wire ?? 0, body: i.body ?? 0 })),
    };
  } finally {
    await browser.close().catch(() => {});
  }
}

/** One API path's size as the wire saw it (node:http: no auto-decompress), by the studio key header. */
function ask(origin, key, path) {
  return new Promise((done) => {
    import('node:http').then(({ request }) => {
      const up = new URL(origin);
      const call = request({ hostname: up.hostname, port: up.port, path, method: 'GET', headers: { 'x-studio-key': key, 'accept-encoding': 'identity' } }, (res) => {
        let size = 0;
        res.on('data', (c) => { size += c.length; });
        res.on('end', () => done({ path, status: res.statusCode ?? 0, bytes: size, encoding: String(res.headers['content-encoding'] ?? '') }));
      });
      call.on('error', (e) => done({ path, status: 0, bytes: 0, encoding: `error: ${e.message}` }));
      call.end();
    });
  });
}

const mb = (bytes) => `${(bytes / (1 << 20)).toFixed(2)} MB`;
const sec = (s) => `${s.toFixed(2)} s`;

const COLD = process.argv.includes('--cold');
const RUNS = COLD ? 1 : 3;

/* ── the run ─────────────────────────────────────────────────────────────────── */
const studioPort = await freePort(5747);
const agentPort = await freePort(5878);
const results = { starts: [], screen: null, sizes: [] };
let stack = null;
let failed = null;
try {
  for (let i = 1; i <= RUNS; i++) {
    stack = startStack({ studioPort, agentPort });
    try {
      const times = await stack.seen;
      results.starts.push(times);
      say(`start ${i}/${RUNS}: 打开 ${sec(times.tAddress)}，Python 就绪 ${sec(times.tReady)}`);
      if (i === RUNS) break; // the last one stays up for the first screen
      await stack.close();
    } catch (e) { failed = e; break; }
  }
  if (!failed) {
    const origin = `http://127.0.0.1:${studioPort}`;
    /* the key, from run.json (start.mjs prints the address only when it opens a page; OPENFILM_NO_OPEN=1 here) */
    let key = '';
    try { key = String(JSON.parse((await import('node:fs')).readFileSync(join(HOME, 'run.json'), 'utf8')).key ?? ''); } catch { /* none */ }
    if (!key) throw new Error('run.json named no key: the first screen cannot sign in');
    results.screen = await firstScreen({ origin, key });
    for (const path of ['/api/library?slim=1', '/api/library', '/api/library/voices']) results.sizes.push(await ask(origin, key, path));
    for (const said of results.sizes) say(`${said.path} → ${mb(said.bytes)}（${said.status}${said.encoding ? `，content-encoding ${said.encoding}` : ''}）`);
  }
} finally {
  await stack?.close();
}

if (failed) {
  console.error(`[perf] ${SCRUB(failed.message)}`);
  process.exit(1);
}
if (ourStrays().length) { say('收尾之后还有本仓库的 node/python 进程在跑：判不过'); process.exit(1); }

/* ── the verdict ─────────────────────────────────────────────────────────────── */
const tAddress = median(results.starts.map((t) => t.tAddress));
const tReady = median(results.starts.map((t) => t.tReady));
const rows = [
  { name: '出页面地址（热启动）', got: sec(tAddress), target: `≤ ${TARGET.address} s`, ok: tAddress <= TARGET.address, how: `${RUNS} 跑中位` },
  { name: '整套就绪（热态）', got: sec(tReady), target: `≤ ${TARGET.ready} s`, ok: tReady <= TARGET.ready, how: `${RUNS} 跑中位` },
];
if (COLD) rows.unshift({ name: '真冷启动', got: sec(results.starts[0].tAddress), target: `≤ ${TARGET.cold} s`, ok: results.starts[0].tAddress <= TARGET.cold, how: '重启后一跑' });
if (results.screen) {
  rows.push(
    { name: '欢迎页首屏（线上传输）', got: mb(results.screen.wireBytes), target: `≤ ${mb(TARGET.wire)}`, ok: results.screen.wireBytes <= TARGET.wire, how: `未压缩 ${mb(results.screen.bodyBytes)}，${results.screen.requests} 个请求` },
    { name: '/api/library/voices 在欢迎页', got: results.screen.voicesAsked ? '在' : '不在', target: '不在（4.3 后）', ok: !results.screen.voicesAsked, how: '' },
  );
}
say('┌─────────────量尺（handoff 1.2）─────────────');
for (const r of rows) say(`│ ${r.name}：${r.got}（目标 ${r.target}）${r.how ? `，${r.how}` : ''} → ${r.ok ? '达标' : '未达标'}`);
if (results.screen?.top.length) {
  say('│ 首屏前十（线上字节）：');
  for (const t of results.screen.top) say(`│   ${mb(t.wire).padStart(9)}  ${t.status}  ${t.at.slice(0, 110)}`);
}
say(`└─────────────${rows.every((r) => r.ok) ? '全部达标' : '有未达标项'}─────────────`);
writeFileSync(join(PERF_HOME, 'perf.json'), JSON.stringify({
  at: new Date().toISOString(), cold: COLD, starts: results.starts, screen: results.screen && {
    requests: results.screen.requests, wireBytes: results.screen.wireBytes, bodyBytes: results.screen.bodyBytes,
    voicesAsked: results.screen.voicesAsked, top: results.screen.top,
  }, sizes: results.sizes, rows,
}, null, 2));
process.exit(rows.every((r) => r.ok) ? 0 : 1);
