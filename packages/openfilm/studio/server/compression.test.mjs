// The compression (W39) against a real server: the editor's page and chunks as the bytes the asker accepts, a
// big JSON index the same, and a Range answer still a 206 exactly as it was — the compression lives in the
// answers json() and sendEditor make, it wraps no response it does not own. Byte-exactness goes over node:http
// (no auto-decompress there: what came is the wire's), transparency over fetch (undici decodes as a page does).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { brotliDecompressSync, gunzipSync } from 'node:zlib';

const scratch = realpathSync(mkdtempSync(join(tmpdir(), 'of-zip-')));
const places = { HOME: 'home', SHARED_HOME: 'shared', LIBRARY: 'projects', SKILLS: 'skills', TRASH_DIR: 'trash', PLUGINS: 'plugins', BUILT_IN_LIBRARY: 'things' };
for (const [name, folder] of Object.entries(places)) {
  process.env[`OPENFILM_${name}`] = join(scratch, folder);
  mkdirSync(join(scratch, folder), { recursive: true });
}
process.env.OPENFILM_NO_UPDATE_CHECK = '1';

/* the editor, built here: a page, a big chunk, a small one, and a picture (already its own packing) */
const editor = join(scratch, 'editor');
mkdirSync(join(editor, 'assets'), { recursive: true });
const CHUNK = 'the editor at work '.repeat(6_000);
const PAGE = '<!doctype html><title>zip</title>' + '<p>the page itself </p>'.repeat(400);
writeFileSync(join(editor, 'index.html'), PAGE);
writeFileSync(join(editor, 'assets', 'big.js'), CHUNK);
writeFileSync(join(editor, 'assets', 'small.js'), 'tiny;');
writeFileSync(join(editor, 'assets', 'pic.png'), Buffer.from('89504e47', 'hex') + Buffer.alloc(2048, 7));

/* a plugin with an icon, for the Range answer (sendMedia, which the compression does not touch) */
mkdirSync(join(scratch, 'plugins', 'maker'), { recursive: true });
writeFileSync(join(scratch, 'plugins', 'maker', 'plugin.json'), JSON.stringify({ $schema: 'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json', name: 'maker', extensions: { 'dev.openfilm': { title: { en: 'maker' } } } }));
writeFileSync(join(scratch, 'plugins', 'maker', 'icon.svg'), '<svg>'.padEnd(2048, 'x') + '</svg>');

/* a library whose index is big enough to be compressed (3,000 songs): the API's JSON as a page pulls it */
const items = Array.from({ length: 3_000 }, (_, n) => ({ id: `songs/${n}.mp3`, cid: `music/${n}`, cat: 'music', kind: 'audio', name: { en: `Song number ${n} of a big library` } }));
mkdirSync(join(scratch, 'things'), { recursive: true });
writeFileSync(join(scratch, 'things', 'index.json'), JSON.stringify({ version: 1, groups: {}, items }));

const { startStudio } = await import('./server.mjs');
/** @type {Awaited<ReturnType<typeof startStudio>>} */
let studio;
before(async () => { studio = await startStudio({ port: 0, editorDir: editor, openBrowser: () => {} }); });
after(async () => { await studio.close(); rmSync(scratch, { recursive: true, force: true }); });

/** A GET as the wire sees it (node:http: nothing decodes behind our back). */
const wire = (/** @type {string} */ path, /** @type {Record<string, string>} */ headers = {}) =>
  new Promise((done, broke) => {
    import('node:http').then(({ request }) => {
      const up = new URL(studio.origin);
      const call = request({ hostname: up.hostname, port: up.port, path, method: 'GET', headers: { 'x-studio-key': studio.key, ...headers } }, (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => done({ status: res.statusCode ?? 0, headers: { ...res.headers }, bytes: Buffer.concat(chunks) }));
      });
      call.on('error', broke);
      call.end();
    });
  });

test('a chunk goes as the bytes its asker accepts, compressed once and kept', async () => {
  const gzip = await wire('/assets/big.js', { 'accept-encoding': 'gzip' });
  assert.equal(gzip.status, 200);
  assert.equal(gzip.headers['content-encoding'], 'gzip');
  assert.equal(gzip.headers.vary, 'Accept-Encoding');
  assert.equal(gzip.headers['cache-control'], 'public, max-age=31536000, immutable', 'the caching is as it always was');
  assert.equal(Number(gzip.headers['content-length']), gzip.bytes.length, 'a length, now of the compressed bytes');
  assert.ok(gzip.bytes.length < CHUNK.length / 2, `packed well (${gzip.bytes.length} of ${CHUNK.length})`);
  assert.equal(gunzipSync(gzip.bytes).toString('utf8'), CHUNK);
  /* and the same again: the second ask takes the compression kept, not a new one */
  const again = await wire('/assets/big.js', { 'accept-encoding': 'gzip' });
  assert.equal(gunzipSync(again.bytes).toString('utf8'), CHUNK);
  assert.equal(again.headers['content-encoding'], 'gzip');

  const br = await wire('/assets/big.js', { 'accept-encoding': 'br' });
  assert.equal(br.headers['content-encoding'], 'br');
  assert.equal(brotliDecompressSync(br.bytes).toString('utf8'), CHUNK);
});

test('a chunk to a request that accepts nothing goes as it is, still saying it varies', async () => {
  const raw = await wire('/assets/big.js');
  assert.equal(raw.headers['content-encoding'], undefined);
  assert.equal(raw.headers.vary, 'Accept-Encoding');
  assert.equal(raw.bytes.toString('utf8'), CHUNK);
});

test('fetch reads it as a page does: undici decodes, the test sees the answer', async () => {
  const res = await fetch(`${studio.origin}/assets/big.js`, { headers: { 'x-studio-key': studio.key, 'accept-encoding': 'gzip, deflate, br, zstd' } });
  assert.equal(res.headers.get('content-encoding'), 'br', 'br first');
  assert.equal(await res.text(), CHUNK);
});

test('a picture and a small file go as they are, whatever the asker accepts', async () => {
  for (const [path, accept] of [['/assets/pic.png', 'gzip, br'], ['/assets/small.js', 'gzip, br']]) {
    const said = await wire(path, { 'accept-encoding': accept });
    assert.equal(said.headers['content-encoding'], undefined, path);
    assert.equal(said.headers.vary, undefined, path);
    assert.equal(said.status, 200);
  }
});

test('the page itself goes compressed too, though not kept (it may be rebuilt while running)', async () => {
  const gzip = await wire(`/?key=${studio.key}`, { 'accept-encoding': 'gzip' });
  assert.equal(gzip.status, 200);
  assert.equal(gzip.headers['content-encoding'], 'gzip');
  assert.equal(gunzipSync(gzip.bytes).toString('utf8'), PAGE);
  const raw = await wire(`/?key=${studio.key}`);
  assert.equal(raw.headers['content-encoding'], undefined);
  assert.equal(raw.bytes.toString('utf8'), PAGE);
  assert.equal(raw.headers.vary, 'Accept-Encoding');
});

test('a big JSON answer goes as the bytes its asker accepts', async () => {
  const said = await wire('/api/library?slim=1');
  const index = JSON.parse(said.bytes.toString('utf8'));
  assert.equal(said.headers['content-encoding'], undefined);
  assert.equal(said.headers.vary, 'Accept-Encoding', 'big enough to vary, though this asker wants it as it is');
  assert.equal(index.items.length, 3_000);
  assert.equal(index.packs.length, 0, 'slim: what the home\'s cards look up by');

  const gzip = await wire('/api/library?slim=1', { 'accept-encoding': 'gzip' });
  assert.equal(gzip.headers['content-encoding'], 'gzip');
  assert.ok(gzip.bytes.length < said.bytes.length / 2, `packed well (${gzip.bytes.length} of ${said.bytes.length})`);
  const back = JSON.parse(gunzipSync(gzip.bytes).toString('utf8'));
  assert.deepEqual(back, index, 'and what it carries is the same index');

  const res = await fetch(`${studio.origin}/api/library?slim=1`, { headers: { 'x-studio-key': studio.key, 'accept-encoding': 'br' } });
  assert.equal(res.headers.get('content-encoding'), 'br');
  assert.equal((await res.json()).items.length, 3_000, 'undici decodes as a page does');
});

test('a Range answer is a 206 exactly as it was: uncompressed, ranged, no vary of the compression\'s', async () => {
  const whole = await wire('/api/plugin-icon/maker');
  assert.equal(whole.status, 200);
  assert.equal(whole.headers['content-encoding'], undefined);
  const part = await wire('/api/plugin-icon/maker', { range: 'bytes=0-9' });
  assert.equal(part.status, 206);
  assert.equal(part.headers['content-encoding'], undefined);
  assert.equal(part.headers['content-range'], `bytes 0-9/${whole.bytes.length}`);
  assert.equal(part.bytes.length, 10);
});
