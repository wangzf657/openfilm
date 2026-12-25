/**
 * The make-a-film smoke (docs/superpowers phase 0 task 5, automated), against a running host
 * (apps/web-host/proto.mjs):
 *   1. make a project (Studio API) and put an ffmpeg-made clip into its assets/;
 *   2. send one line to the Python agent over the plugin route /api/plugins/web-host/turns;
 *   3. record the event stream line by line (docs/phase0/05-turn.ndjson), assert tool calls and a done;
 *   4. check the project for the exported film.
 * Usage: have the Python service and the host running, then
 *   node bench/smoke-turn.mjs "<host address with key>" <the OPENFILM_HOME host and project share>
 * Environment: SMOKE_PROMPT (default: export the first 5 s), SMOKE_WAIT_MS (default 8 min, the agent's time).
 */
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import process from 'node:process';

const [, , address, home] = process.argv;
if (!address || !home) { console.error('usage: node bench/smoke-turn.mjs <address-with-key> <openfilm-home>'); process.exit(2); }
const origin = new URL(address).origin;
const key = new URL(address).searchParams.get('key');
const out = (name, text) => { writeFileSync(join('docs/phase0', name), text); console.log(`[smoke] ${name} written`); };
const say = (line) => console.log(`[smoke] ${line}`);

const api = async (path, init = {}) => {
  const res = await fetch(`${origin}${path}`, { ...init, headers: { 'x-studio-key': key, ...(init.headers ?? {}) } });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${path} → ${res.status} ${JSON.stringify(body).slice(0, 200)}`);
  return body;
};

/* 1. the footage: 20 s of 1080p colour bars (ffmpeg, as phase 0 task 5 writes it) */
const smoke = resolve('.dev', 'smoke');
mkdirSync(join(smoke, 'assets'), { recursive: true });
const footage = join(smoke, 'assets', 'demo.mp4');
try { execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=1920x1080:rate=30', '-t', '20', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-crf', '20', '-y', footage], { stdio: 'ignore' }); }
catch { say('ffmpeg made nothing or the clip is there already (going on with what is)'); }
say(`footage at ${footage}`);

/* 2. the project: made by Studio, the clip copied into its assets/ */
const { project } = await api('/api/projects', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'demo' }) });
const assets = join(project.path, 'assets');
mkdirSync(assets, { recursive: true });
copyFileSync(footage, join(assets, 'demo.mp4'));
say(`project ${project.id} at ${project.path}, footage copied in`);

/* 3. one turn: to the Python agent over the plugin route, the event stream on file */
const prompt = process.env.SMOKE_PROMPT
  ?? "The project's assets has demo.mp4 (20 s, 1080p). Export its first 5 seconds as a 1080p mp4 into the project's exports folder and tell me the file name.";
const waitMs = Number(process.env.SMOKE_WAIT_MS ?? 8 * 60_000);
const said = await fetch(`${origin}/api/plugins/web-host/turns`, {
  method: 'POST', headers: { 'content-type': 'application/json', 'x-studio-key': key },
  body: JSON.stringify({ project: project.path, thread: 'smoke-1', text: prompt }),
});
if (!said.ok) { console.error('[smoke] turn refused:', said.status, await said.text().catch(() => '')); process.exit(1); }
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
  if (value) for (const line of value.split('\n')) if (line.trim()) { lines.push(line); say(line.slice(0, 140)); }
  if (lines.some((l) => l.includes('"kind": "done"') || l.includes('"kind":"done"'))) { done = true; break; }
  if (over) break;
}
out('05-turn.ndjson', lines.join('\n') + '\n');

/* 4. the verdict: tool calls, done, the exported film in the project */
const events = lines.map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
const toolCalls = events.filter((e) => e.kind === 'tool_call');
const error = events.find((e) => e.kind === 'error');
say(`events: ${lines.length}, tool_calls: ${toolCalls.length}, done: ${done}, error: ${error ? error.error.slice(0, 120) : 'none'}`);
await new Promise((r) => setTimeout(r, 5_000));
const exported = execFileSync('bash', ['-c', `ls -la "${project.path}/exports" 2>/dev/null || true`]).toString().trim();
say(`exports folder:\n${exported || '(empty)'}`);
out('05-turn.zh-CN.md', [
  '# Phase 0, task 5: a film made from the browser chat (automated smoke)',
  '',
  `- project: ${project.id} (${project.path})`,
  `- prompt: ${prompt}`,
  `- events: ${lines.length} lines (05-turn.ndjson), ${toolCalls.length} tool calls (${toolCalls.map((t) => t.title).join(', ') || '—'})`,
  `- ended: ${done ? 'done' : 'no done seen'}${error ? `; error: ${error.error}` : ''}`,
  '', '```', exported || '(exports empty)', '```', '',
].join('\n'));
process.exit(done && toolCalls.length && !error ? 0 : 1);
