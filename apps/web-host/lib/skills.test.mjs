/**
 * The web host's skills surface (C2; run by `pnpm --filter @openfilm/web-host test`). The same flow as the desktop's
 * skills-ipc test: a folder looked at, then kept among the person's own, its cover carried through; plus what the
 * browser edition says instead — the folder dialog cancelled, an address refused when it is not https, and the skills
 * of plugins that need an MCP server or a command line left out of the list.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createSkills } from './skills.mjs';
import { readSkill } from 'openfilm/skills';

const COVER = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=';

test('a folder looked at is kept among the person\'s own, its cover carried through', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'of-web-skills-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const source = join(root, 'source');
  const mine = join(root, 'mine');
  mkdirSync(source);
  writeFileSync(join(source, 'SKILL.md'), '---\nname: picture\ndescription: A picture\n---\nSteps.');
  const skills = createSkills({ projects: async () => [], dataDir: join(root, 'data'), mine });
  const look = await skills.previewFolder({ folder: source });
  assert.equal(look.ok, true);
  assert.deepEqual(look.skills.map((s) => ({ name: s.name, description: s.description })), [{ name: 'picture', description: 'A picture' }]);
  const kept = await skills.commit({ id: look.id, covers: { picture: COVER } });
  assert.equal(kept.ok, true);
  const installed = readSkill(join(mine, 'picture'), 'mine');
  assert.ok(installed.cover);
  assert.deepEqual(readFileSync(join(installed.folder, installed.cover)), Buffer.from(COVER.split(',')[1], 'base64'));
  /* let go: the waiting folder is gone, a commit on the same id says so */
  const gone = await skills.previewFolder({ folder: source });
  await skills.discard({ id: gone.id });
  const again = await skills.commit({ id: gone.id });
  assert.equal(again.ok, false);
});

test('a browser drops no folder: the dialog comes back cancelled; an address must be https', async () => {
  const skills = createSkills({ projects: async () => [], dataDir: '.', mine: '.' });
  const cancelled = await skills.previewFolder({ folder: null, words: { title: 'Pick', button: 'Add' } });
  assert.deepEqual(cancelled, { ok: false, cancelled: true });
  const plain = await skills.preview({ url: 'example.com/skill' });
  assert.equal(plain.ok, false);
  assert.match(plain.error, /https/);
});

test('the list is the whole SkillListing shape; skills of plugins that need an MCP server or a command line are not in it', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'of-web-skills-list-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const project = join(root, 'project');
  mkdirSync(project, { recursive: true });
  const skills = createSkills({ projects: async () => [project], dataDir: join(root, 'data'), mine: join(root, 'mine'), prefsHome: join(root, 'home') });
  const listing = await skills.list(project, 'openfilm');
  assert.equal(listing.own.agent, 'openfilm');
  assert.equal(listing.own.filtered, true);
  assert.deepEqual(listing.own.skills, []); // the web agent brings none of its own (no terminal CLIs this round)
  const names = listing.openfilm.map((s) => s.name);
  /* the composer lists the optional ones (OpenFilm's own core skills go to the agent's context): an
     empty project and no skills of the person's own give an empty list — and never one of the
     plugins whose server does not run in a browser (blender, a connector…) */
  assert.deepEqual(names, names.filter((n) => !['blender', 'davinci-resolve', 'jianying', 'box', 'shopify'].includes(n)));
  assert.ok(Array.isArray(listing.openfilm));
});
