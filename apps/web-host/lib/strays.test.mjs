import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { entryOf, parsePs, pick, strays } from './strays.mjs';

test('the entry file of a command line: quoted with spaces, or bare; nothing when the command names no file', () => {
  assert.equal(entryOf('"C:\\Program Files\\nodejs\\node.exe" "D:\\x\\a b\\studio\\main.mjs" --port 4747'), 'D:\\x\\a b\\studio\\main.mjs');
  assert.equal(entryOf('node D:\\x\\openfilm\\bin\\openfilm.mjs film look 0.5 3'), 'D:\\x\\openfilm\\bin\\openfilm.mjs');
  assert.equal(entryOf('node --inspect-brk=0.0.0.0:9229 main.mjs'), 'main.mjs');
  assert.equal(entryOf('D:\\x\\apps\\agent\\.venv\\Scripts\\python.exe -m uvicorn app.main:app --port 8787'), '');
});

test('ps output: the node and python lines that say openfilm, with when each started; others left out', () => {
  const text = [
    ' 11052 11296 Sat Dec 26 10:24:58 2026 /usr/local/bin/node /home/name/openfilm/packages/openfilm/studio/server/main.mjs',
    '  2316 37812 Sun Dec  6 10:24:58 2026 node /home/name/openfilm/bin/openfilm.mjs film look',
    '  5000     1 Sat Dec 26 10:24:58 2026 /usr/bin/python3.12 -m http.server openfilm-docs',
    '  5001     1 Sat Dec 26 10:24:58 2026 ffmpeg -i openfilm-demo.mp4',
    '  5002     1 Sat Dec 26 10:24:58 2026 /usr/local/bin/node /srv/other/app.mjs',
    '',
  ].join('\n');
  const rows = parsePs(text);
  assert.deepEqual(rows.map((r) => r.pid), [11052, 2316, 5000]);
  assert.deepEqual(rows.map((r) => r.name), ['node', 'node', 'python3.12']);
  assert.equal(rows[0].ppid, 11296);
  assert.equal(rows[0].entry, '/home/name/openfilm/packages/openfilm/studio/server/main.mjs');
  assert.equal(rows[2].entry, '');
  assert.equal(new Date(rows[0].started).getFullYear(), 2026, 'lstart read as a date');
  assert.equal(new Date(rows[0].started).getHours(), 10);
  assert.equal(rows[0].started, new Date(2026, 11, 26, 10, 24, 58).getTime(), 'the local clock, as this machine tells it');
});

test('pick keeps what started since, without the pids skipped', () => {
  const rows = [{ pid: 1, ppid: 0, started: 30, name: 'node', entry: '' }, { pid: 2, ppid: 1, started: 20, name: 'node', entry: '' }, { pid: 3, ppid: 1, started: 40, name: 'node', entry: '' }];
  assert.deepEqual(pick(rows).map((r) => r.pid), [1, 2, 3]);
  assert.deepEqual(pick(rows, { since: 30 }).map((r) => r.pid), [1, 3]);
  assert.deepEqual(pick(rows, { since: 30, skip: [3] }).map((r) => r.pid), [1]);
});

test('the machine asked: a node started just now, with openfilm on its command line, is one of them — by when it started, and not when skipped', async (t) => {
  const began = Date.now();
  const child = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 20000)', 'openfilm-strays-test'], { stdio: 'ignore' });
  t.after(() => { try { child.kill(); } catch { /* gone */ } });
  assert.ok(child.pid, 'the child has a pid');
  /* the list is asked once (PowerShell takes a second to answer): what started since when is read off it */
  const all = await strays();
  const mine = all.filter((p) => p.pid === child.pid);
  assert.equal(mine.length, 1, `the child ${child.pid} is in the list of ${all.length}`);
  assert.equal(mine[0].ppid, process.pid);
  assert.ok(mine[0].started >= began - 2000, 'started about now');
  assert.equal(mine[0].entry, '', 'its command names no file');
  assert.equal(pick(all, { since: began - 2000, skip: [child.pid] }).some((p) => p.pid === child.pid), false);
  assert.equal(pick(all, { since: Date.now() + 60_000 }).length, 0, 'nothing started in the future');
});
