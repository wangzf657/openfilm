/**
 * The make-a-film smoke (docs/superpowers phase-0 task 5, upgraded by phase-1 A4): the agent must go
 * through OpenFilm's own chain — read the film skill, build film.html, render — not ffmpeg-cut the
 * footage. One function, used two ways:
 *   - `node bench/smoke-turn.mjs <address-with-key> <openfilm-home>` against a running host;
 *   - `node apps/web-host/start.mjs --smoke`, which starts everything, runs this, and collects.
 *
 * Steps:
 *   1. make a project (Studio API) and put an ffmpeg-made clip into its assets/;
 *   2. send one line to the Python agent over the plugin route /api/plugins/web-host/turns;
 *   3. record the event stream line by line (docs/phase0/05-turn.ndjson), assert the openfilm commands,
 *      the done, and the exported film;
 *   4. run the film skill's own check (`openfilm film look`) in the project and require it green.
 * Environment: SMOKE_PROMPT, SMOKE_WAIT_MS (default 10 min — a render takes a while).
 */
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(import.meta.url), '..', '..');
/** the openfilm command, as a node entry (works without a shell) */
const CLI = join(ROOT, 'apps', 'web-host', 'node_modules', 'openfilm', 'bin', 'openfilm.mjs');

export async function smoke({ address, home, say = (line) => console.log(`[smoke] ${line}`), outDir = 'docs/phase0', keepNdjson = true }) {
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
  const said = await fetch(`${origin}/api/plugins/web-host/turns`, {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-studio-key': key },
    body: JSON.stringify({ project: project.path, thread: `smoke-${Date.now()}`, text: prompt }),
  });
  if (!said.ok) { console.error('[smoke] turn refused:', said.status, await said.text().catch(() => '')); throw new Error('the turn did not start'); }
  const lines = [];
  const reader = said.body.pipeThrough(new TextDecoderStream()).getReader();
  const clock = Date.now();
  let done = false;
  for (;;) {
    if (Date.now() - clock > waitMs) { say('waited too long for the stream'); break; }
    const { value, done: over } = await Promise.race([
      reader.read().then((r) => ({ value: r.value, done: r.done })),
      new Promise((doneAt) => setTimeout(() => doneAt({ value: undefined, done: false }), 60_000)),
    ]);
    if (value) for (const line of value.split('\n')) if (line.trim()) { lines.push(line); say(line.slice(0, 160)); }
    if (lines.some((l) => /"kind":\s*"(done|suspended)"/.test(l))) { done = true; break; }
    if (over) break;
  }
  if (keepNdjson) { writeFileSync(join(outDir, '05-turn.ndjson'), lines.join('\n') + '\n'); say('05-turn.ndjson written'); }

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

  let look = null;
  if (exportsList.length || built) {
    const run = spawnSync(process.execPath, [CLI, 'film', 'look', '0.5', '3'], { cwd: project.path, encoding: 'utf8', timeout: 5 * 60_000 });
    look = { code: run.status, tail: `${run.stdout}\n${run.stderr}`.trim().split(/\r?\n/).slice(-4).join(' | ') };
    say(`film look: exit ${look.code} — ${look.tail}`);
  }
  const ok = done && throughOpenfilm && exportsList.length > 0 && (look?.code === 0);
  say(ok ? 'SMOKE OK' : 'SMOKE FAILED');
  return { ok, project, prompt, lines, events, exportsList, look, built, rendered, looked, done, error };
}

/* the CLI form (the phase-0 way: against a running host) */
const [, , address, home] = process.argv;
if (address && process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const said = await smoke({ address, home });
  const toolCalls = said.events.filter((e) => e.kind === 'tool_call');
  const out = (name, text) => { writeFileSync(join('docs/phase0', name), text); console.log(`[smoke] ${name} written`); };
  out('05-turn.zh-CN.md', [
    '# 阶段 0 · 任务 5：浏览器对话做一片（自动化冒烟，A4 升级版）',
    '',
    `- 项目：${said.project.id}（${said.project.path}）`,
    `- 提示词：${said.prompt}`,
    `- 事件：${said.lines.length} 行（05-turn.ndjson），工具调用 ${toolCalls.length} 次`,
    `- openfilm 链：建片 ${said.built ? '✓' : '✗'}，render ${said.rendered ? '✓' : '✗'}，look ${said.looked ? '✓' : '✗'}`,
    `- 结束：${said.done ? 'done' : '无 done'}${said.error ? `；error: ${said.error.error}` : ''}`,
    `- 成片：${said.exportsList.join(', ') || '（无）'}`,
    `- 渲染检查（openfilm film look 0.5 3）：exit ${said.look?.code ?? '未跑'}`,
    '', '```', said.look?.tail ?? '(no look output)', '```', '',
  ].join('\n'));
  process.exit(said.ok ? 0 : 1);
}
