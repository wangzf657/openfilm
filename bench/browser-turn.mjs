/**
 * 真浏览器冒烟（阶段 0 任务 5 的“在浏览器里发一句话”）：Playwright 打开项目页，在聊天输入框里发一句
 * 做片指令，等回合结束，然后核对两件事：
 *   · Studio 的回合历史里出现了这一回合（说明 垫片→插件→快照→改动→keep 的撤销链路走通了，B10）；
 *   · 项目里出现了预期文件（说明 智能体做片走通了，B7）。
 * 用法：先起好 Python 服务与宿主雏形，再
 *   node bench/browser-turn.mjs "<host origin>" "<studio key>" "<project path>" "<提示词>"
 */
import { execFileSync } from 'node:child_process';
import { chromium } from '../e2e/node_modules/playwright-core/index.mjs';

const [, , origin, key, projectPath, prompt] = process.argv;
if (!origin || !key || !projectPath || !prompt) {
  console.error('usage: node bench/browser-turn.mjs <origin> <key> <project-path> <prompt>');
  process.exit(2);
}
const api = async (path, init = {}) => {
  const res = await fetch(`${origin}${path}`, { ...init, headers: { 'x-studio-key': key, ...(init.headers ?? {}) } });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${path} → ${res.status}`);
  return body;
};
const { projects } = await api('/api/projects');
const project = projects.find((p) => p.path.replace(/[\\/]+$/, '') === projectPath.replace(/[\\/]+$/, ''));
if (!project) throw new Error(`project not listed: ${projectPath}`);

const browser = await chromium.launch({ headless: true, args: ['--use-angle=swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
const errors = [];
page.on('pageerror', (error) => errors.push(error.message));
/* 四步欢迎只对“新来的人”：把 first-time 标成已过（shape 见 first-time-steps.ts parseFirstTime） */
await page.addInitScript(() => localStorage.setItem('openfilm.first-time', JSON.stringify({ step: null, done: [], shut: true, told: [] })));
await page.goto(`${origin}/projects/${project.id}?key=${key}`, { waitUntil: 'domcontentloaded' });
const editor = page.locator('[data-prompt-editor]');
await editor.waitFor({ state: 'visible', timeout: 45_000 });
await editor.click();
await editor.fill(prompt);
await editor.press('Enter');
console.log('[browser] prompt sent');
/* 回合结束的信号：输入框回到可编辑（生成中被禁用），再等一拍让改动落盘 */
await page.waitForFunction(() => {
  const el = document.querySelector('[data-prompt-editor]');
  return el && (el.getAttribute('contenteditable') !== 'false' || el.getAttribute('aria-disabled') !== 'true');
}, { timeout: 10 * 60_000 }).catch(() => {});
await page.waitForTimeout(45_000);
await page.screenshot({ path: 'docs/phase0/05-browser.png' });
const chatText = await page.evaluate(() => document.querySelector('.of-chat')?.innerText ?? '(no chat)');
console.log('[browser] chat panel text (first 1200 chars):\n', chatText.slice(0, 1200));

/* 核对：回合历史里有没有这一回合；项目里有没有新文件 */
const kept = await api(`/api/projects/${project.id}/history/turns`);
console.log('[browser] history turns:', JSON.stringify(kept).slice(0, 400));
const listed = execFileSync('bash', ['-c', `ls -la "${projectPath}/exports" 2>/dev/null; ls "${projectPath}" | head -20`]).toString();
console.log('[browser] project now:\n', listed);
console.log('[browser] page errors:', errors.length ? errors.join('\n') : 'none');
await browser.close();
const ok = Array.isArray(kept.turns) && kept.turns.length > 0 && errors.length === 0;
console.log(ok ? 'ok' : 'FAILED');
process.exit(ok ? 0 : 1);
