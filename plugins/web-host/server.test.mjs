/**
 * The web host plugin's routes, against a real Studio (node:test; run by `pnpm --filter @openfilm/web-host-plugin test`).
 *
 * Studio loads the plugin's server.mjs in the plugin host (its own process, Studio's env minus the provider-key
 * names) — so the test sets AGENT_URL at a fake agent it runs here, and asserts what actually reaches that fake.
 * The routes mirror the desktop's IPC contract; /answer must carry the thread (A2 #1)
 * and /download only gives out files inside a project (A2 #5).
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startStudio } from 'openfilm/server';

const TOKEN = 'test-agent-token';
let studio;
/** the fake Python agent (closed in after; an open handle would keep the test process alive) */
let fake;
/** what the fake agent service received: one entry per request */
const agentSaw = [];

before(async () => {
  const scratch = mkdtempSync(join(tmpdir(), 'of-webhost-'));
  process.env.OPENFILM_HOME = join(scratch, 'home');
  process.env.OPENFILM_LIBRARY = join(scratch, 'library');

  /* the fake Python agent: records the request, answers one NDJSON line */
  fake = createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      agentSaw.push({ path: req.url, token: req.headers['x-agent-token'], body: raw ? JSON.parse(raw) : null });
      res.writeHead(200, { 'content-type': 'application/x-ndjson' });
      res.end([
        JSON.stringify({ kind: 'text', text: 'echo ' + (raw ? (JSON.parse(raw).text ?? '') : '') }),
        JSON.stringify({ kind: 'done', ok: true }),
      ].join('\n') + '\n');
    });
  });
  await new Promise((up) => fake.listen(0, '127.0.0.1', up));
  process.env.AGENT_URL = `http://127.0.0.1:${fake.address().port}`;
  process.env.AGENT_TOKEN = TOKEN;
  studio = await startStudio({ port: 0, openBrowser: () => {} });

  /* one demo project with a file to download (node:test runs top-level befores concurrently —
     everything that must come first stays in this one hook) */
  const made = await fetch(`${studio.origin}/api/projects`, {
    method: 'POST', headers: { 'x-studio-key': studio.key, 'content-type': 'application/json' }, body: JSON.stringify({ name: 'plugin-test' }),
  }).then((r) => r.json());
  project = made.project;
  mkdirSync(join(project.path, 'exports'), { recursive: true });
  writeFileSync(join(project.path, 'exports', 'film.mp4'), 'fake film bytes');
});

after(async () => {
  await studio.close();
  fake.close();
});

const api = async (path, { method = 'GET', body } = {}) => {
  const res = await fetch(`${studio.origin}/api/plugins/web-host${path}`, {
    method, headers: { 'x-studio-key': studio.key, ...(body !== undefined ? { 'content-type': 'application/json' } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  return res;
};
const apiJson = async (...args) => (await api(...args)).json();

let project;

test('GET /health reports ffmpeg and the agent service', async () => {
  const said = await apiJson('/health');
  assert.equal(said.ok, true);
  assert.equal(said.agent, true);
  assert.equal(said.ffmpeg, true);
});

test('/turns goes to the agent service with project and thread, the stream comes back', async () => {
  const res = await api('/turns', { method: 'POST', body: { project: project.path, thread: 'th1', text: 'make a film' } });
  assert.equal(res.status, 200);
  const text = await res.text();
  assert.match(text, /"kind":\s*"done"/);
  const saw = agentSaw.at(-1);
  assert.equal(saw.path, '/turns');
  assert.equal(saw.token, TOKEN);
  assert.equal(saw.body.thread, 'th1');
  assert.equal(saw.body.text, 'make a film');
  assert.equal(saw.body.project, project.path);
});

test('/answer carries the thread of the interrupted turn (A2 #1)', async () => {
  const res = await api('/answer', { method: 'POST', body: { thread: 'th1', requestId: 'q1', answers: { q1: { text: 'blue' } } } });
  assert.equal(res.status, 200);
  assert.equal(agentSaw.at(-1).body.thread, 'th1');
  assert.equal(agentSaw.at(-1).path, '/answer');
});

test('/cancel reaches the agent service', async () => {
  const said = await apiJson('/cancel', { method: 'POST', body: { thread: 'th1' } });
  assert.equal(said.ok, true);
  assert.equal(agentSaw.at(-1).path, '/cancel');
  assert.equal(agentSaw.at(-1).body.thread, 'th1');
});

test('conversations: the record round-trips (sessions, drafts, unsaved)', async () => {
  const saved = await apiJson('/chat/sessions', { method: 'POST', body: { project: project.path, sessions: [{ id: 's1', title: 'first' }], last: 's1' } });
  assert.equal(saved.ok, true);
  const listed = await apiJson('/conversations?project=' + encodeURIComponent(project.id));
  assert.equal(listed.current, 's1');
  assert.equal(listed.sessions[0].id, 's1');

  const load = await apiJson('/chat/load', { method: 'POST', body: { project: project.path } });
  assert.ok(load.sessions.some((s) => s.id === 's1'));

  const draft = await apiJson('/chat/draft', { method: 'POST', body: { project: project.id, sessionId: 's1', data: { text: 'wip' } } });
  assert.equal(draft, true);
  const drafts = await apiJson('/chat/drafts', { method: 'POST', body: { project: project.id } });
  assert.equal(drafts.mine?.s1?.text ?? drafts.s1?.text ?? JSON.stringify(drafts).includes('wip'), true);
});

test('a running turn is saved as it goes; a turn journal the chat never kept is unsaved', async () => {
  const said = await apiJson('/chat/turn', { method: 'POST', body: {
    project: project.path,
    turn: { id: 't9', sessionId: 's1', status: 'generating' },
    items: [{ id: 'i1', text: 'working…' }],
  } });
  assert.equal(said.ok, true);
  /* the running snapshot is on the disk under .openfilm/chat (the chat re-reads it after a reload) */
  const found = (() => { try { return readdirSync(join(project.path, '.openfilm', 'chat'), { recursive: true }); } catch { return []; } })();
  assert.ok(found.some((f) => String(f).includes('t9')), `the running turn is on the disk: ${found.join(', ')}`);
  /* the unsaved list reads the agent's turn journals (.openfilm/logs/<turn>.jsonl) — a turn whose
     record never reached the conversation (a crash) is recoverable from one */
  mkdirSync(join(project.path, '.openfilm', 'logs'), { recursive: true });
  writeFileSync(join(project.path, '.openfilm', 'logs', 'j-t9.jsonl'), JSON.stringify({ kind: 'prompt', text: 'hi', meta: { turnId: 't-journal' } }) + '\n');
  const unsaved = await apiJson('/chat/unsaved', { method: 'POST', body: { project: project.path, except: [] } });
  assert.ok(unsaved.some((u) => u.turnId === 't-journal'), `the journal turn is unsaved: ${JSON.stringify(unsaved).slice(0, 200)}`);
});

test('attachments and reference pictures land in the project', async () => {
  const att = await apiJson('/chat/attachment', { method: 'POST', body: { project: project.path, name: 'clip.mp4', bytes: Buffer.from('clip-bytes').toString('base64') } });
  assert.ok(att.path, JSON.stringify(att));
  /* the references are JPEGs on the desktop (the same sniffing) */
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]);
  const ref = await apiJson('/chat/ref-image', { method: 'POST', body: { project: project.path, turnId: 't9', n: 1, bytes: jpeg.toString('base64') } });
  assert.ok(ref.path, JSON.stringify(ref));
});

test('a big attachment arrives in parts, lands whole, and a wrong id is refused (C3)', async () => {
  const parts = ['first-part-', 'second-part-', 'third-part'];
  const upload = 'upload-c3-test-01';
  const seen = [];
  for (const [part, piece] of parts.entries()) {
    seen.push(await apiJson('/chat/attachment', { method: 'POST', body: { project: project.path, name: 'big.mp4', part, parts: parts.length, upload, bytes: Buffer.from(piece).toString('base64') } }));
  }
  const said = seen.at(-1);
  assert.ok(said?.path, JSON.stringify(seen));
  assert.match(said.path, /big( \d+)?\.mp4$/);
  assert.deepEqual(readFileSync(join(project.path, said.path)), Buffer.from(parts.join('')));
  assert.equal(existsSync(join(project.path, '.openfilm', 'attachments', `.staging-${upload}`)), false, 'the staging file is gone');
  /* an id that is not an id is refused before it reaches the disk */
  const bad = await apiJson('/chat/attachment', { method: 'POST', body: { project: project.path, name: 'x.mp4', part: 1, parts: 2, upload: '../escape', bytes: '' } });
  assert.equal(bad.error ?? '', 'which upload?', JSON.stringify(bad));
});

test('file changes: snapshot sees the change, undo lets go (A2 chain)', async () => {
  const snap = await apiJson('/chat/snapshot', { method: 'POST', body: { project: project.path, turnId: 't-change' } });
  assert.equal(snap.ok, true);
  writeFileSync(join(project.path, 'made-by-turn.txt'), 'new file');
  const changes = await apiJson('/chat/changes', { method: 'POST', body: { project: project.path, turnId: 't-change' } });
  assert.ok(changes.files.some((f) => (f.path ?? f.file ?? '').includes('made-by-turn')), JSON.stringify(changes));
  const undo = await apiJson('/chat/undo', { method: 'POST', body: { project: project.path, turnId: 't-change' } });
  assert.equal(undo.ok, true);
});

test('/download gives a project file with a content-disposition (A2 #5)', async () => {
  const res = await api(`/download?project=${encodeURIComponent(project.id)}&path=${encodeURIComponent('exports/film.mp4')}`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-disposition') ?? '', /film\.mp4/);
  assert.equal(await res.text(), 'fake film bytes');
  /* asked first (`ask`): only that it is there and how big — the page takes nothing it would have to refuse */
  const asked = await apiJson(`/download?project=${encodeURIComponent(project.id)}&path=${encodeURIComponent('exports/film.mp4')}&ask`);
  assert.deepEqual(asked, { size: 'fake film bytes'.length });
});

test('/download refuses paths that leave the project, and folders (A2 #5)', async () => {
  const escape = await api(`/download?project=${encodeURIComponent(project.id)}&path=${encodeURIComponent('..\\.openfilm\\prefs.json')}`);
  assert.equal(escape.status, 403, `an escape answered ${escape.status}`);
  const absolute = await api(`/download?project=${encodeURIComponent(project.id)}&path=${encodeURIComponent('C:\\Windows\\win.ini')}`);
  assert.equal(absolute.status, 403, `an absolute path answered ${absolute.status}`);
  const folder = await api(`/download?project=${encodeURIComponent(project.id)}&path=${encodeURIComponent('exports')}`);
  assert.equal(folder.status, 404, `a folder answered ${folder.status}`);
  const askedFolder = await api(`/download?project=${encodeURIComponent(project.id)}&path=${encodeURIComponent('exports')}&ask`);
  assert.equal(askedFolder.status, 404, `a folder asked for answered ${askedFolder.status}`);
  const missing = await api(`/download?project=${encodeURIComponent(project.id)}&path=${encodeURIComponent('no-such.mp4')}`);
  assert.equal(missing.status, 404, `a missing file answered ${missing.status}`);
});

test('GET /context gives the whole <openfilm_context> of the project (A3)', async () => {
  const said = await apiJson(`/context?project=${encodeURIComponent(project.id)}`);
  assert.match(said.text, /<openfilm_context>/);
  assert.ok(said.text.includes(project.path), 'the project folder is named');
  assert.equal(said.whole, true);
});

test('/turns rides the context along to the agent service (A3)', async () => {
  await api('/turns', { method: 'POST', body: { project: project.path, thread: 'th-ctx', text: 'hi' } });
  assert.ok(agentSaw.at(-1).body.context?.includes('<openfilm_context>'), 'the context is on the forwarded body');
});

test('/download takes an absolute path inside a project, never one outside (A9)', async () => {
  const inside = await api(`/download?path=${encodeURIComponent(join(project.path, 'exports', 'film.mp4'))}`);
  assert.equal(inside.status, 200);
  assert.equal(await inside.text(), 'fake film bytes');
  const outside = await api(`/download?path=${encodeURIComponent('C:/Windows/win.ini')}`);
  assert.equal(outside.status, 403);
  const home = await api(`/download?path=${encodeURIComponent(join(process.env.USERPROFILE ?? process.env.HOME ?? 'C:', '.openfilm', 'prefs.json'))}`);
  assert.equal(home.status, 403);
});

test('/chat/reveal names the turn\'s record for the page to download (A9)', async () => {
  const none = await apiJson('/chat/reveal', { method: 'POST', body: { project: project.path, turnId: 't-nothing' } });
  assert.equal(none.none, true);
  writeFileSync(join(project.path, '.openfilm', 'logs', 't-journal.jsonl'), '{"kind":"prompt"}\n');
  const said = await apiJson('/chat/reveal', { method: 'POST', body: { project: project.path, turnId: 't-journal' } });
  assert.equal(said.file, join(project.path, '.openfilm', 'logs', 't-journal.jsonl'));
});
