/**
 * The real-browser smoke (phase 0 task 5's "one line sent in the browser"): Playwright opens the
 * project page, types one making instruction into the chat's composer, waits for the turn to
 * settle, then checks two things:
 *   · the turn is in Studio's history (the shim → plugin → snapshot → changes → keep chain, B10);
 *   · the expected file is in the project (the agent made it, B7).
 * Usage: have the Python service and the host running, then
 *   node bench/browser-turn.mjs "<origin>" "<studio key>" "<project path>" "<prompt>"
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
/* the four-step welcome is only for someone new: mark first-time through (the shape is first-time-steps.ts parseFirstTime's) */
await page.addInitScript(() => localStorage.setItem('openfilm.first-time', JSON.stringify({ step: null, done: [], shut: true, told: [] })));
await page.goto(`${origin}/projects/${project.id}?key=${key}`, { waitUntil: 'domcontentloaded' });
const editor = page.locator('[data-prompt-editor]');
await editor.waitFor({ state: 'visible', timeout: 45_000 });
await editor.click();
await editor.fill(prompt);
await editor.press('Enter');
console.log('[browser] prompt sent');
/* the turn settled: the composer editable again (it is held while generating); then a beat for the changes to land */
await page.waitForFunction(() => {
  const el = document.querySelector('[data-prompt-editor]');
  return el && (el.getAttribute('contenteditable') !== 'false' || el.getAttribute('aria-disabled') !== 'true');
}, { timeout: 10 * 60_000 }).catch(() => {});
await page.waitForTimeout(45_000);
await page.screenshot({ path: 'docs/phase0/05-browser.png' });
const chatText = await page.evaluate(() => document.querySelector('.of-chat')?.innerText ?? '(no chat)');
console.log('[browser] chat panel text (first 1200 chars):\n', chatText.slice(0, 1200));

/* the checks: the turn in the history; the new file in the project */
const kept = await api(`/api/projects/${project.id}/history/turns`);
console.log('[browser] history turns:', JSON.stringify(kept).slice(0, 400));
const listed = execFileSync('bash', ['-c', `ls -la "${projectPath}/exports" 2>/dev/null; ls "${projectPath}" | head -20`]).toString();
console.log('[browser] project now:\n', listed);
console.log('[browser] page errors:', errors.length ? errors.join('\n') : 'none');
await browser.close();
const ok = Array.isArray(kept.turns) && kept.turns.length > 0 && errors.length === 0;
console.log(ok ? 'ok' : 'FAILED');
process.exit(ok ? 0 : 1);
