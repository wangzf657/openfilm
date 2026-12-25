/**
 * 做一片冒烟（docs/superpowers 阶段 0 任务 5 的自动化）：对着正在运行的宿主（apps/web-host/proto.mjs）——
 *   1. 建一个项目（Studio API），把一段 ffmpeg 生成的素材放进项目 assets/；
 *   2. 经插件路由 /api/plugins/web-host/turns 发一句话给 Python 智能体；
 *   3. 逐行记录事件流（docs/phase0/05-turn.ndjson），断言有工具调用、以 done 收尾；
 *   4. 等若干秒后检查项目里出现了成片文件。
 * 用法：先起好 Python 服务与宿主雏形，再
 *   node bench/smoke-turn.mjs "<宿主地址含 key>" <宿主与项目共同的 OPENFILM_HOME>
 * 环境变量：SMOKE_PROMPT（默认导出前 5 秒）、SMOKE_WAIT_MS（默认 8 分钟，等智能体做完）。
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

/* 1. 素材：20 秒 1080p 的彩条（ffmpeg 生成，阶段 0 计划任务 5 同款） */
const smoke = resolve('.dev', 'smoke');
mkdirSync(join(smoke, 'assets'), { recursive: true });
const footage = join(smoke, 'assets', 'demo.mp4');
try { execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=1920x1080:rate=30', '-t', '20', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-crf', '20', '-y', footage], { stdio: 'ignore' }); }
catch { say('ffmpeg 生成失败或已有素材（继续用现成的）'); }
say(`footage at ${footage}`);

/* 2. 项目：Studio 建好后把素材放进它的 assets/ */
const { project } = await api('/api/projects', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'demo' }) });
const assets = join(project.path, 'assets');
mkdirSync(assets, { recursive: true });
copyFileSync(footage, join(assets, 'demo.mp4'));
say(`project ${project.id} at ${project.path}, footage copied in`);

/* 3. 一回合：经插件路由转给 Python 智能体，事件流落盘 */
const prompt = process.env.SMOKE_PROMPT
  ?? '项目的 assets 里有 demo.mp4（20 秒 1080p）。把它的前 5 秒导出成 1080p 的 mp4，放到项目的 exports 文件夹，告诉我文件名。';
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

/* 4. 结论：工具调用、done、项目里出现了成片 */
const events = lines.map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
const toolCalls = events.filter((e) => e.kind === 'tool_call');
const error = events.find((e) => e.kind === 'error');
say(`events: ${lines.length}, tool_calls: ${toolCalls.length}, done: ${done}, error: ${error ? error.error.slice(0, 120) : 'none'}`);
await new Promise((r) => setTimeout(r, 5_000));
const exported = execFileSync('bash', ['-c', `ls -la "${project.path}/exports" 2>/dev/null || true`]).toString().trim();
say(`exports folder:\n${exported || '(empty)'}`);
out('05-turn.md', [
  '# 阶段 0 · 任务 5：浏览器对话做一片（自动化冒烟）',
  '',
  `- 项目：${project.id}（${project.path}）`,
  `- 提示词：${prompt}`,
  `- 事件：${lines.length} 行（05-turn.ndjson），工具调用 ${toolCalls.length} 次（${toolCalls.map((t) => t.title).join(', ') || '—'}）`,
  `- 结束：${done ? 'done' : '未等到 done'}${error ? `；error：${error.error}` : ''}`,
  '', '```', exported || '(exports 空)', '```', '',
].join('\n'));
process.exit(done && toolCalls.length && !error ? 0 : 1);
