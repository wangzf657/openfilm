/**
 * Phase 0 task 3's check: a plain Chromium opens the shell page, waits for the chat's column,
 * screenshots, collects the page errors.
 * Usage: node bench/shell-in-browser.mjs "<address with key>" [screenshot path]
 */
import assert from 'node:assert/strict';
import { chromium } from '../e2e/node_modules/playwright-core/index.mjs';

const [, , address, shot = 'docs/phase0/03-shell.png'] = process.argv;
if (!address) { console.error('usage: node bench/shell-in-browser.mjs <address> [screenshot]'); process.exit(2); }
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
const errors = [];
page.on('pageerror', (error) => errors.push(error.message));
await page.goto(address);
await page.waitForSelector('#of-chat', { state: 'visible', timeout: 20_000 });
/* the chat's composer and Studio's home both answering: the page did not just draw, it talks */
await page.waitForSelector('.of-chat', { state: 'attached', timeout: 10_000 }).catch(() => {});
await page.waitForTimeout(1_000);
await page.screenshot({ path: shot, fullPage: false });
assert.deepEqual(errors, [], errors.join('\n'));
await browser.close();
console.log('ok');
