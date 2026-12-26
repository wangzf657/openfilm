import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ELSEWHERE, patterns, patternsOf, pytestPaths, testFiles, under, uncovered } from './test-cover.mjs';

test('what a test script hands to node --test: its globs and the test files it names, its flags left out', () => {
  assert.deepEqual(patternsOf('node --test --test-concurrency=1 --test-timeout=600000 src/*.test.mjs scripts/*.test.mjs'), ['src/*.test.mjs', 'scripts/*.test.mjs']);
  assert.deepEqual(patternsOf('node --import tsx --test "src/**/*.test.ts"'), ['src/**/*.test.ts']);
  assert.deepEqual(patternsOf('node --test shell/bridge-web-protocol.test.mjs'), ['shell/bridge-web-protocol.test.mjs']);
  assert.deepEqual(patternsOf('pnpm -r --workspace-concurrency=1 --if-present test'), []);
  assert.deepEqual(patternsOf(undefined), []);
});

test('the testpaths a pyproject names, on one line or across lines; none when it names none', () => {
  assert.deepEqual(pytestPaths('[tool.pytest.ini_options]\ntestpaths = ["tests"]\nasyncio_mode = "auto"\n'), ['tests']);
  assert.deepEqual(pytestPaths('[tool.pytest.ini_options]\ntestpaths = [\n  "tests",\n  "e2e_py",\n]\n'), ['tests', 'e2e_py']);
  assert.deepEqual(pytestPaths('[tool.other]\nx = 1\n'), null);
});

test('a file is under a pattern read from the folder it belongs to, not from another package', () => {
  const all = [{ dir: 'apps/web-host', pattern: 'lib/*.test.mjs' }, { dir: '', pattern: 'scripts/*.test.mjs' }];
  assert.equal(under(all[0], 'apps/web-host/lib/skills.test.mjs'), true);
  assert.equal(under(all[0], 'apps/web-host/lib/nested/x.test.mjs'), false);
  assert.equal(under(all[0], 'apps/desktop/lib/skills.test.mjs'), false);
  assert.deepEqual(uncovered(['apps/web-host/lib/skills.test.mjs', 'scripts/removed-check.test.mjs', 'plugins/film/lib/a.test.mjs'], all), ['plugins/film/lib/a.test.mjs']);
});

test('the tree: every test file is under a test command, or in a folder said to run another way — and each such folder still has one', () => {
  const files = testFiles();
  assert.ok(files.length > 1000, `the test files are read (${files.length})`);
  const bare = uncovered(files, patterns());
  const other = Object.keys(ELSEWHERE);
  assert.deepEqual(bare.filter((file) => !other.some((folder) => file.startsWith(folder))), []);
  for (const folder of other) assert.ok(bare.some((file) => file.startsWith(folder)), `${folder}: nothing under it runs no more, the line can go`);
  /* what this edition added is named by its own package's test */
  for (const file of files.filter((f) => f.startsWith('apps/web-host/') || f.startsWith('plugins/web-host/') || f.startsWith('apps/agent/tests/'))) {
    assert.ok(!bare.includes(file), `${file} is under a test command`);
  }
});
