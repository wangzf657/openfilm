/**
 * The skills-install route when the network is slow to fail (handoff 4.8 #1): a transport that hangs —
 * the firewall drops instead of refusing — must not leave the page without an answer. The download's
 * own clock (skill-catalog.mjs FETCH_IDLE_MS) stops it, and the route says why in the words the CLI
 * would: 503, code `not-fetched`. Measured live 2027-01-02 (W39): the route answered in 30.0 s with
 * that error, here and on the real stack (`.dev/probe-skill-hang.mjs`); nobody cuts the connection at
 * ~60 s any more, and the page shows this text (lib/install-error.ts, by the code).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { startStudio } from './server.mjs';
import { setRepositoryNetwork } from './repository-network.mjs';

const A = 'a'.repeat(40);
const skill = {
  'skills/demo/SKILL.md': '---\nname: demo\ndescription: A demo film\n---\n\nSlow to fail.\n',
  'skills/demo/openfilm.json': JSON.stringify({ version: '1.0.0', title: { en: 'Demo' }, summary: { en: 'One line.' } }),
};

test('a skill whose download hangs is said clearly by the install route, not a dead connection', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'of-skill-hang-'));
  t.after(() => { rmSync(root, { recursive: true, force: true }); setRepositoryNetwork(undefined); });
  const before = { OPENFILM_HOME: process.env.OPENFILM_HOME, OPENFILM_SHARED_HOME: process.env.OPENFILM_SHARED_HOME, OPENFILM_SKILLS_INDEX: process.env.OPENFILM_SKILLS_INDEX };
  t.after(() => { for (const [key, value] of Object.entries(before)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; } });
  process.env.OPENFILM_HOME = join(root, 'home');
  process.env.OPENFILM_SHARED_HOME = join(root, 'home');
  const catalogDir = join(root, 'home', 'skill-catalog');
  mkdirSync(catalogDir, { recursive: true });
  /* the cache's shape (readCatalog): `entries`, the raw entry objects, and `read`, when it was read last */
  writeFileSync(join(catalogDir, 'index.json'), JSON.stringify({ read: new Date().toISOString(), entries: [{
    name: 'demo', repo: 'https://github.com/openfilm/skill-demo', path: 'skills/demo', version: '1.0.0', commit: A,
    files: Object.entries(skill).map(([path, text]) => ({ path: path.slice('skills/demo/'.length), size: Buffer.byteLength(text), sha256: createHash('sha256').update(text).digest('hex') })),
  }] }));
  /* a transport that accepts and then says nothing, as a firewall's drop does. It honors the abort the
     way a real fetch does — that is what lets the download's clock stop it (a transport that ignores
     the abort would hang the route forever; nothing in the code can stop that one). */
  setRepositoryNetwork({ fetch: (url, opts = {}) => new Promise((_, reject) => {
    opts.signal?.addEventListener('abort', () => reject(Object.assign(new Error('This operation was aborted'), { name: 'AbortError' })), { once: true });
  }), gitEnv: {} });
  const studio = await startStudio({ port: 0, openBrowser: () => {} });
  t.after(() => studio.close());
  const began = Date.now();
  const res = await fetch(`${studio.origin}/api/skills/${encodeURIComponent('openfilm/demo')}/installed`, {
    method: 'PUT', headers: { 'x-studio-key': studio.key, 'content-type': 'application/json' }, body: JSON.stringify({ installed: true }),
  });
  const said = await res.json();
  const took = Date.now() - began;
  assert.equal(res.status, 503);
  assert.equal(said.code, 'not-fetched');
  assert.match(String(said.error), /could not be downloaded/);
  assert.ok(took >= 25_000 && took < 60_000, `the route answered in ${took} ms, the download clock's 30 s`);
});
