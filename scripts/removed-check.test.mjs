import { test } from 'node:test';
import assert from 'node:assert/strict';
import { against, covers, readRegistry } from './removed-check.mjs';

test('a registry line is a path, a folder or a glob, and its class; comments and blank lines are none', () => {
  const lines = readRegistry(['# Removed paths', '', '.changeset/ 3.6', 'apps/desktop/src/hevc-*.test.mjs 3.4', '  e2e/src/actions.test.mjs 3.4  '].join('\n'));
  assert.deepEqual(lines, [
    { pattern: '.changeset/', klass: '3.6' },
    { pattern: 'apps/desktop/src/hevc-*.test.mjs', klass: '3.4' },
    { pattern: 'e2e/src/actions.test.mjs', klass: '3.4' },
  ]);
  assert.throws(() => readRegistry('plugins/x/'), /removed-paths.txt:1: a line is a path, a space and a class/);
});

test('what a line covers: the file itself, a folder with all under it, and the globs as a shell would read them', () => {
  assert.equal(covers('apps/desktop/CHANGELOG.md', 'apps/desktop/CHANGELOG.md'), true);
  assert.equal(covers('apps/desktop/CHANGELOG.md', 'apps/desktop/CHANGELOG.md.bak'), false);
  assert.equal(covers('.changeset/', '.changeset/config.json'), true);
  assert.equal(covers('.changeset/', 'docs/.changeset/config.json'), false);
  assert.equal(covers('plugins/*/README.md', 'plugins/box/README.md'), true);
  assert.equal(covers('plugins/*/README.md', 'plugins/box/skill/README.md'), false);
  assert.equal(covers('plugins/**/node_modules/', 'plugins/x/y/node_modules/'), true);
  assert.equal(covers('plugins/*/docs/**', 'plugins/x/docs/a/b.md'), true);
  assert.equal(covers('plugins/*/docs/**', 'plugins/x/docs/'), true);
  assert.equal(covers('plugins/*/docs/**', 'plugins/x/src/a/b.md'), false);
  assert.equal(covers('src/a.b(+)-*.mjs', 'src/a.b(+)-1.mjs'), true);
  assert.equal(covers('src/a.b(+)-*.mjs', 'src/aXbY+Z1.mjs'), false, 'a dot, a plus and brackets are themselves, not any character');
  assert.equal(covers('src/?.mjs', 'src/ab.mjs'), false, 'a question mark is one character');
});

test('the deleted paths no line covers, and the lines with nothing deleted under them', () => {
  const lines = [{ pattern: 'skills/', klass: '3.4' }, { pattern: 'apps/desktop/CHANGELOG.md', klass: '3.6' }];
  const { missed, bare } = against(['skills/film/SKILL.md', 'plugins/box/plugin.json', 'README.md'], lines);
  assert.deepEqual(missed, ['plugins/box/plugin.json', 'README.md']);
  assert.deepEqual(bare.map(({ pattern }) => pattern), ['apps/desktop/CHANGELOG.md']);
  assert.deepEqual(against(['skills/a', 'apps/desktop/CHANGELOG.md'], lines), { missed: [], bare: [] });
});
