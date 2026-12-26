/**
 * The make-a-film smoke (docs/phase0/05-turn.zh-CN.md): the agent must go through OpenFilm's own
 * chain — read the film skill, build film.html, render — not ffmpeg-cut the footage. One function,
 * used two ways:
 *   - `node e2e/web-host/smoke-turn.mjs <address-with-key> <openfilm-home>` against a running host;
 *   - `node apps/web-host/start.mjs --smoke`, which starts everything, runs this, and collects.
 *
 * Steps:
 *   1. make a project (Studio API) and put an ffmpeg-made clip into its assets/;
 *   2. send one line to the Python agent over the plugin route /api/plugins/web-host/turns;
 *   3. record the event stream line by line (.dev/smoke/turn.ndjson, local: not kept in the repository),
 *      assert the openfilm commands, the done, and the exported film;
 *   4. run the film skill's own check (`openfilm film look`) in the project and require it green.
 * Environment: SMOKE_PROMPT, SMOKE_WAIT_MS (default 10 min — a render takes a while).
 */
import { spawn, spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { join, resolve } from 'node:path';
import { StringDecoder } from 'node:string_decoder';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(import.meta.url), '..', '..', '..');
/** the openfilm command, as a node entry (works without a shell) */
const CLI = join(ROOT, 'apps', 'web-host', 'node_modules', 'openfilm', 'bin', 'openfilm.mjs');
/** An address carries the Studio's key: hidden wherever this file says or keeps one. */
const hidden = (text) => text.replace(/key=[^&\s]+/g, 'key=<hidden>');

export async function smoke({ address, home, say = (line) => console.log(`[smoke] ${line}`), outDir = join(ROOT, '.dev', 'smoke'), keepNdjson = true }) {
  const origin = new URL(address).origin;
  const key = new URL(address).searchParams.get('key');
  const api = async (path, init = {}) => {
    const res = await fetch(`${origin}${path}`, { ...init, headers: { 'x-studio-key': key, ...(init.headers ?? {}) } });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`${path} → ${res.status} ${JSON.stringify(body).slice(0, 200)}`);
    return body;
  };

  /* 1. the footage: 20 s of 1080p colour bars (ffmpeg, made once and reused) */
  const smokeDir = resolve(home ?? join(ROOT, '.dev'), 'smoke');
  mkdirSync(join(smokeDir, 'assets'), { recursive: true });
  const footage = join(smokeDir, 'assets', 'demo.mp4');
  try { spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=1920x1080:rate=30', '-t', '20', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-crf', '20', '-y', footage], { stdio: 'ignore' }); }
  catch { say('ffmpeg made nothing or the clip is there already (going on with what is)'); }
  say(`footage at ${footage}`);

  /* 2. the project: made by Studio, the clip copied into its assets/ */
  const { project } = await api('/api/projects', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'demo' }) });
  const assets = join(project.path, 'assets');
  mkdirSync(assets, { recursive: true });
  copyFileSync(footage, join(assets, 'demo.mp4'));
  say(`project ${project.id} at ${project.path}, footage copied in`);

  /* 3. one turn: a real film job, the way the film skill teaches it */
  const prompt = process.env.SMOKE_PROMPT
    ?? '项目的 assets 里有 demo.mp4（20 秒，1080p）。请给它建一部片子（film.html）：只保留素材的前 5 秒，加一行标题「Demo 片」，然后导出 1080p 的 mp4 到项目的 exports 文件夹，告诉我文件名。';
  const waitMs = Number(process.env.SMOKE_WAIT_MS ?? 10 * 60_000);
  /* the turn: through the plugin route, its stream read as it comes over node:http (postStream below). A question or
     a confirmation ends this HTTP stream ('suspended'): the harness answers as the person would and reads on — the
     same lifetime the desktop shows */
  const lines = [];
  const thread = `smoke-${Date.now()}`;
  const deadline = Date.now() + waitMs;
  let done = false;
  let route = '/turns';
  let payload = { project: project.path, thread, text: prompt };
  for (;;) {
    /** @type {{ requestId?: string, permission?: boolean, answers?: Record<string, unknown> } | null} */
    let asked = null;
    const status = await postStream(`${origin}/api/plugins/web-host${route}`, { 'content-type': 'application/json', 'x-studio-key': key }, JSON.stringify(payload), deadline, (raw) => {
      const line = hidden(raw); // an address an event repeats carries the Studio's key: not for the log, nor the record
      lines.push(line);
      say(line.slice(0, 160));
      let e = null;
      try { e = JSON.parse(line); } catch { /* junk line */ }
      if (!e) return;
      if (e.kind === 'done') done = true;
      if (e.kind === 'question') asked = e;
      if (e.kind === 'permission') asked = { requestId: e.requestId, permission: true };
    });
    if (status !== 200) { console.error('[smoke] turn refused:', status); throw new Error('the turn did not start'); }
    if (!asked || Date.now() >= deadline) break; // the stream ended without one: the turn is over
    route = '/answer';
    payload = asked.permission
      ? { thread, requestId: asked.requestId, permission: null } // no options arrived yet: refuse politely
      : { thread, requestId: asked.requestId, answers: { q1: { text: process.env.SMOKE_ANSWER ?? '好，继续吧。' } } };
    say(`→ answering the agent (${asked.permission ? 'permission' : 'question'}) and reading on`);
  }
  if (keepNdjson) { mkdirSync(outDir, { recursive: true }); writeFileSync(join(outDir, 'turn.ndjson'), lines.join('\n') + '\n'); say('turn.ndjson written'); }

  /* 4. the verdict: the commands the tools saw, the film, the skill's own check */
  const events = lines.map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
  const commands = events.filter((e) => e.kind === 'tool_call')
    .map((e) => JSON.stringify(e.input ?? {}))
    .join(' ');
  const built = /film\.html/.test(commands); // the film was built (film.html read or written)
  const rendered = /film render/.test(commands);
  const looked = /film look/.test(commands);
  const throughOpenfilm = built && (rendered || looked); // past the skill list and ffmpeg
  const error = events.find((e) => e.kind === 'error');
  await new Promise((r) => setTimeout(r, 3_000));
  let exportsList = [];
  try { exportsList = readdirSync(join(project.path, 'exports')).filter((f) => f.endsWith('.mp4')); } catch { /* none */ }
  say(`events: ${lines.length}, done: ${done}, built: ${built}, render/look: ${rendered || looked}, error: ${error ? error.error.slice(0, 120) : 'none'}`);
  say(`exports: ${exportsList.join(', ') || '(empty)'}`);

  /* the skill's own check, run the way a person at a terminal does — while this process keeps serving. Under
     `start.mjs --smoke` the Studio the host runs is this process's own, and it is the one the command must find
     (run.json): waited for synchronously, this process could not answer the command's first question
     (client.mjs running, /api/health), the command found no Studio, started one of its own in the background, and
     that one outlived the smoke — six runs, eighteen processes (docs/phase0/05-turn.zh-CN.md, S2) */
  let look = null;
  if (exportsList.length || built) {
    const run = await runCommand(['film', 'look', '0.5', '3'], project.path, 5 * 60_000);
    look = { code: run.code, tail: `${hidden(run.out)}\n${hidden(run.err)}`.trim().split(/\r?\n/).slice(-4).join(' | ') };
    /* it did not find the host's Studio and started another (client.mjs ensureStudio; main.mjs on the port taken) */
    look.elsewhere = /Starting OpenFilm Studio|is not free; Studio takes another/.test(run.out + run.err);
    say(`film look: exit ${look.code} — ${look.tail}`);
    if (look.elsewhere) say('film look did not find the host\'s Studio and started one of its own: this run does not pass (the host collects the other Studio)');
  }
  const ok = done && throughOpenfilm && exportsList.length > 0 && (look?.code === 0) && !look?.elsewhere;
  say(ok ? 'SMOKE OK' : 'SMOKE FAILED');
  return { ok, project, prompt, lines, events, exportsList, look, built, rendered, looked, done, error };
}

/**
 * The openfilm command, run and waited for while this process's loop stays free (never spawnSync: under the host,
 * Studio serves from this very process). `code` -1 when it could not be started.
 * @param {string[]} args @param {string} cwd @param {number} waitMs
 * @returns {Promise<{ code: number, out: string, err: string }>}
 */
function runCommand(args, cwd, waitMs) {
  return new Promise((done) => {
    const child = spawn(process.execPath, [CLI, ...args], { cwd, windowsHide: true });
    const timer = setTimeout(() => child.kill(), waitMs);
    let out = '';
    let err = '';
    child.stdout.on('data', (c) => { out += c; });
    child.stderr.on('data', (c) => { err += c; });
    const end = (code) => { clearTimeout(timer); done({ code, out, err }); };
    child.once('error', (e) => { err += `\n${e.message}`; end(-1); });
    child.once('close', (code) => end(code ?? -1)); // close, not exit: the last of what it said has been read
  });
}

/**
 * A POST whose answer is read as it comes, each of its lines to `onLine`, over node:http — not fetch: undici gives
 * up on a body that sends nothing for 300 seconds, and a turn can sit silent that long inside one long command (the
 * host's own hop learned it: docs/web-patches.md W17). At `until` the stream is let go of and what came is kept.
 * Resolves with the status; rejects when the route could not be reached or cut the stream.
 * @param {string} url @param {Record<string, string>} headers @param {string} payload @param {number} until
 * @param {(line: string) => void} onLine
 * @returns {Promise<number>}
 */
function postStream(url, headers, payload, until, onLine) {
  return new Promise((done, broke) => {
    const up = new URL(url);
    let letGo = false;
    const call = request({ hostname: up.hostname, port: up.port, path: `${up.pathname}${up.search}`, method: 'POST', headers }, (said) => {
      const decoder = new StringDecoder('utf8'); // a character cut across two chunks is read whole
      let rest = '';
      const take = (text) => {
        const at = text.lastIndexOf('\n');
        if (at < 0) { rest += text; return; }
        for (const line of `${rest}${text.slice(0, at)}`.split('\n')) onLine(line);
        rest = text.slice(at + 1);
      };
      said.on('data', (chunk) => take(decoder.write(chunk)));
      said.on('end', () => { take(decoder.end()); if (rest) onLine(rest); done(said.statusCode ?? 0); });
      said.on('aborted', () => (letGo ? done(said.statusCode ?? 0) : broke(new Error(`the stream was cut (${said.statusCode ?? 'no status'})`))));
      said.on('error', broke);
    });
    call.on('error', broke);
    const timer = setTimeout(() => { letGo = true; call.destroy(); }, Math.max(0, until - Date.now()));
    call.once('close', () => clearTimeout(timer));
    call.end(payload);
  });
}

/* the CLI form (against a running host): what it says is kept beside its project, under .dev/ — a run's record is local, not a document */
const [, , address, home] = process.argv;
if (address && process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const said = await smoke({ address, home });
  const toolCalls = said.events.filter((e) => e.kind === 'tool_call');
  const outDir = join(ROOT, '.dev', 'smoke');
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, 'turn.md'), [
    '# 做一片冒烟（一次运行）',
    '',
    `- 项目：${said.project.id}（${said.project.path}）`,
    `- 提示词：${said.prompt}`,
    `- 事件：${said.lines.length} 行（turn.ndjson），工具调用 ${toolCalls.length} 次`,
    `- openfilm 链：建片 ${said.built ? '✓' : '✗'}，render ${said.rendered ? '✓' : '✗'}，look ${said.looked ? '✓' : '✗'}`,
    `- 结束：${said.done ? 'done' : '无 done'}${said.error ? `；error: ${said.error.error}` : ''}`,
    `- 成片：${said.exportsList.join(', ') || '（无）'}`,
    `- 渲染检查（openfilm film look 0.5 3）：exit ${said.look?.code ?? '未跑'}`,
    '', '```', said.look?.tail ?? '(no look output)', '```', '',
  ].join('\n'));
  console.log(`[smoke] ${join(outDir, 'turn.md')} written`);
  process.exit(said.ok ? 0 : 1);
}
