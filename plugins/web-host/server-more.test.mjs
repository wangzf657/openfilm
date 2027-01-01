/**
 * The web host plugin's routes that server.test.mjs leaves: the chat's turn log (/chat/log), the
 * export-completed bell, the undo chain's second half (/chat/own-changes), path descriptions, the
 * skills surface, a finished turn round-tripping, and the refusals that keep foreign paths out of
 * the agent service. Same harness as there: a real Studio and a fake Python agent, so what is
 * asserted is what actually crossed (`pnpm --filter @openfilm/web-host-plugin test`).
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startStudio } from 'openfilm/server';

const TOKEN = 'test-agent-token';
let studio;
/** the fake Python agent (closed in after; an open handle would keep the test process alive) */
let fake;
/** what the fake agent service received: one entry per request */
const agentSaw = [];
/** what the plugin's code emitted to the project's pages, seen where Studio hands it out */
const pluginEvents = [];

before(async () => {
  const scratch = mkdtempSync(join(tmpdir(), 'of-webhost-more-'));
  process.env.OPENFILM_HOME = join(scratch, 'home');
  process.env.OPENFILM_LIBRARY = join(scratch, 'library');

  /* the fake Python agent: records the request, answers one NDJSON line */
  fake = createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      agentSaw.push({ path: req.url, token: req.headers['x-agent-token'], body: raw ? JSON.parse(raw) : null });
      res.writeHead(200, { 'content-type': 'application/x-ndjson' });
      res.end(JSON.stringify({ kind: 'done', ok: true }) + '\n');
    });
  });
  await new Promise((up) => fake.listen(0, '127.0.0.1', up));
  process.env.AGENT_URL = `http://127.0.0.1:${fake.address().port}`;
  process.env.AGENT_TOKEN = TOKEN;
  studio = await startStudio({ port: 0, openBrowser: () => {}, onPluginEvent: (event) => pluginEvents.push(event) });

  /* one demo project with a file and a folder to describe (node:test runs top-level befores
     concurrently — everything that must come first stays in this one hook) */
  const made = await fetch(`${studio.origin}/api/projects`, {
    method: 'POST', headers: { 'x-studio-key': studio.key, 'content-type': 'application/json' }, body: JSON.stringify({ name: 'plugin-more' }),
  }).then((r) => r.json());
  project = made.project;
  mkdirSync(join(project.path, 'exports'), { recursive: true });
  writeFileSync(join(project.path, 'exports', 'film.mp4'), 'fake film bytes');
  /* a turn journal on the disk, the way the agent service writes it */
  mkdirSync(join(project.path, '.openfilm', 'logs'), { recursive: true });
  writeFileSync(join(project.path, '.openfilm', 'logs', 't-log.jsonl'), [
    JSON.stringify({ kind: 'prompt', text: 'make a film', meta: { turnId: 't-log' } }),
    JSON.stringify({ kind: 'text', text: 'working on it' }),
  ].join('\n') + '\n');
});

after(async () => {
  await studio.close();
  fake.close();
});

const api = async (path, { method = 'GET', body, headers = {} } = {}) => {
  const res = await fetch(`${studio.origin}/api/plugins/web-host${path}`, {
    method, headers: { 'x-studio-key': studio.key, ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...headers },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  return res;
};
const apiJson = async (...args) => (await api(...args)).json();

let project;

test('/health says ffmpeg is on the PATH (looked for in the PATH\'s folders, no process) and the agent service answers', async () => {
  const said = await apiJson('/health');
  assert.equal(said.ok, true);
  assert.equal(said.ffmpeg, true, 'ffmpeg is on this machine\'s PATH, as the tests need it to be');
  assert.equal(said.agent, true, 'the fake agent service answers /healthz');
  assert.equal(typeof said.home, 'string');
});

test('/chat/log reads a turn journal, and a matching since says same', async () => {
  const said = await apiJson('/chat/log', { method: 'POST', body: { project: project.path, turnId: 't-log' } });
  assert.equal(said.file, join(project.path, '.openfilm', 'logs', 't-log.jsonl'));
  assert.deepEqual(said.events.map((e) => e.kind), ['prompt', 'text']);
  assert.ok(said.at.events > 0, 'the byte size to read on from');
  assert.deepEqual(said.calls, []);

  const again = await apiJson('/chat/log', { method: 'POST', body: { project: project.path, turnId: 't-log', since: said.at } });
  assert.deepEqual(again, { same: true });
  /* a turn with no record reads as nothing (the wire gives it as {}) */
  const none = await apiJson('/chat/log', { method: 'POST', body: { project: project.path, turnId: 't-nothing' } });
  assert.deepEqual(none, {});
});

test('/export-completed rings the project\'s pages, and a foreign project is refused', async () => {
  const said = await apiJson('/export-completed', { method: 'POST', body: { project: project.path } });
  assert.equal(said.ok, true);
  /* the film queue names the project by its id (plugins/film/server/exports.mjs): the same bell by id.
     The emit crosses processes as the plugin host tells Studio (fire and forget), so the ring is
     waited for, not assumed to have landed by the time the ask answers. */
  const byId = await apiJson('/export-completed', { method: 'POST', body: { project: project.id } });
  assert.equal(byId.ok, true);
  const rang = async (/** @type {number} */ want) => {
    for (let end = Date.now() + 5000; Date.now() < end;) {
      if (pluginEvents.filter((e) => e.type === 'plugin' && e.plugin === 'web-host' && e.data?.type === 'export-completed').length >= want) return true;
      await new Promise((wait) => setTimeout(wait, 25));
    }
    return false;
  };
  assert.ok(await rang(2), `both asks rang: ${JSON.stringify(pluginEvents)}`);
  /* this test caught the bell dead (2026-12-28): the route called projectFolder() and read .path/.name off the
     folder STRING it hands back — both undefined — and the film queue's job names the project by id
     (plugins/film/server/exports.mjs) while the route only took a path. Fixed (W33): an id, a path or a folder
     name may ask, and the emit names the project it says. */
  const event = pluginEvents.find((e) => e.type === 'plugin' && e.plugin === 'web-host' && e.data?.type === 'export-completed');
  assert.ok(event, `the pages were told: ${JSON.stringify(pluginEvents)}`);
  assert.equal(event.data.project, project.name);
  assert.ok(Math.abs(event.data.at - Date.now()) < 60_000, 'the bell is dated now');

  const refused = await api('/export-completed', { method: 'POST', body: { project: join(tmpdir(), 'nowhere') } });
  assert.ok(refused.status >= 400, `a foreign project answered ${refused.status}`);
});

test('/chat/own-changes narrows the turn\'s files to what Studio said was its own (undo chain)', async () => {
  const snap = await apiJson('/chat/snapshot', { method: 'POST', body: { project: project.path, turnId: 't-own' } });
  assert.equal(snap.ok, true);
  writeFileSync(join(project.path, 'own-a.txt'), 'from the turn');
  writeFileSync(join(project.path, 'own-b.txt'), 'also the turn');
  const changes = await apiJson('/chat/changes', { method: 'POST', body: { project: project.path, turnId: 't-own' } });
  assert.ok(Array.isArray(changes.before), 'the marks for Studio\'s record ride along');
  const paths = changes.files.map((f) => f.path);
  assert.ok(paths.some((p) => p.endsWith('own-a.txt')) && paths.some((p) => p.endsWith('own-b.txt')), JSON.stringify(paths));

  /* Studio named one file not the turn's own (as: 'none'): it falls out of the undoable list */
  const dropped = changes.files.find((f) => f.path.endsWith('own-a.txt'));
  const narrowed = await apiJson('/chat/own-changes', { method: 'POST', body: { project: project.path, turnId: 't-own', own: [{ path: dropped.path, as: 'none' }] } });
  assert.deepEqual(narrowed.files.map((f) => f.path), paths.filter((p) => !p.endsWith('own-a.txt')));

  /* a turn the chain never took narrows to nothing (the wire gives null as {}) */
  const unknown = await apiJson('/chat/own-changes', { method: 'POST', body: { project: project.path, turnId: 't-unknown', own: [] } });
  assert.deepEqual(unknown, {});
});

test('/chat/paths says what each path is, and a relative one is no file', async () => {
  const said = await apiJson('/chat/paths', { method: 'POST', body: { paths: [
    join(project.path, 'exports', 'film.mp4'),
    join(project.path, 'exports'),
    join(project.path, 'gone.mp4'),
    'x.mp4',
  ] } });
  assert.deepEqual(said, [
    { path: join(project.path, 'exports', 'film.mp4'), folder: false, size: 'fake film bytes'.length },
    { path: join(project.path, 'exports'), folder: true },
    { path: join(project.path, 'gone.mp4'), error: 'That file is not there any more.' },
    { path: 'x.mp4', error: 'That is not a file.' },
  ]);
});

test('/skills/list shows the usable skills for a project, the person\'s folder with them', async () => {
  const said = await apiJson('/skills/list', { method: 'POST', body: { project: project.path } });
  assert.ok(Array.isArray(said.openfilm), JSON.stringify(said).slice(0, 200));
  /* the web edition filters out what needs an MCP server or a command line, and keeps no own-agent skills */
  assert.deepEqual(said.own, { agent: 'openfilm', filtered: true, skills: [] });
  assert.equal(typeof said.mine, 'string');
  assert.ok(said.mine.length > 0);

  const refused = await api('/skills/list', { method: 'POST', body: { project: join(tmpdir(), 'nowhere') } });
  assert.ok(refused.status >= 400, `a foreign project answered ${refused.status}`);
});

test('a finished turn saved by /chat/turn comes back with /chat/load', async () => {
  const said = await apiJson('/chat/turn', { method: 'POST', body: {
    project: project.path,
    turn: { id: 't-done', sessionId: 's-more', status: 'done', createdAt: '2026-12-28T00:00:00Z' },
    items: [{ id: 'i-more', text: 'the film is exported' }],
  } });
  assert.equal(said.ok, true);
  /* the record keeps the turn whole (sessions carry counts, the record's turns the entries) */
  const load = await apiJson('/chat/load', { method: 'POST', body: { project: project.path } });
  const entry = load.turns.find((e) => e.turn?.id === 't-done');
  assert.ok(entry, 'the finished turn is in the record');
  assert.deepEqual(entry.items.map((i) => i.text), ['the film is exported']);
  const session = load.sessions.find((s) => s.id === 's-more');
  assert.ok(session, 'the turn\'s session came back onto the list');
  assert.ok(session.turns >= 1, 'its session counts it');
});

test('a turn for a path that is no project of Studio\'s never reaches the agent service', async () => {
  const before = agentSaw.length;
  const res = await api('/turns', { method: 'POST', body: { project: join(tmpdir(), 'not-a-project'), thread: 'x1', text: 'hello' } });
  assert.equal(res.status, 403, `a foreign project answered ${res.status}`);
  assert.equal(agentSaw.length, before, 'nothing was forwarded');
});

test('/conversations names several projects at once: what one at a time says, and only those asked for', async () => {
  const second = (await fetch(`${studio.origin}/api/projects`, {
    method: 'POST', headers: { 'x-studio-key': studio.key, 'content-type': 'application/json' }, body: JSON.stringify({ name: 'plugin-more-second' }),
  }).then((r) => r.json())).project;
  const one = await apiJson(`/conversations?project=${project.id}`);
  assert.ok(one && typeof one === 'object', 'one project answers its list');
  const said = await apiJson(`/conversations?projects=${project.id},${second.id},no-such-project`);
  assert.deepEqual(Object.keys(said).sort(), [project.id, second.id].sort(), 'the projects asked for, not the id that is none');
  assert.deepEqual(said[project.id], one, 'the same as one at a time says');
  assert.deepEqual(said[second.id], await apiJson(`/conversations?project=${second.id}`));
});

test('a turn asked while the agent service is still coming up waits for it, and is delivered once', async () => {
  /* the host starts the service beside Studio and the page opens first: for a moment the connection is refused */
  const port = fake.address().port;
  const before = agentSaw.length;
  await new Promise((done) => fake.close(done));
  try {
    const began = Date.now();
    const asked = api('/turns', { method: 'POST', body: { project: project.path, thread: 'x-coming', text: 'hello' } });
    await new Promise((up) => setTimeout(up, 700));
    await new Promise((up) => fake.listen(port, '127.0.0.1', up));
    const res = await asked;
    assert.equal(res.status, 200, `the turn answered ${res.status} once the service was up`);
    assert.equal((await res.text()).trim(), JSON.stringify({ kind: 'done', ok: true }), 'the service\'s stream, as it came');
    assert.ok(Date.now() - began >= 650, 'the turn waited for the service');
    assert.equal(agentSaw.length, before + 1, 'asked once: a refused connection is not a delivery');
  } finally {
    if (!fake.listening) await new Promise((up) => fake.listen(port, '127.0.0.1', up));
  }
});

test('/download takes a Range (W33): a stopped download goes on where it stopped', async () => {
  const file = join(project.path, 'exports', 'film.mp4');
  const at = `/download?path=${encodeURIComponent(file)}`;
  const whole = await api(at);
  assert.equal(whole.status, 200);
  assert.equal(whole.headers.get('accept-ranges'), 'bytes');
  assert.equal(await whole.text(), 'fake film bytes');

  const part = await api(at, { headers: { range: 'bytes=5-9' } });
  assert.equal(part.status, 206);
  assert.equal(part.headers.get('content-range'), 'bytes 5-9/15');
  assert.equal(await part.text(), 'film ');

  const tail = await api(at, { headers: { range: 'bytes=-5' } });
  assert.equal(tail.status, 206);
  assert.equal(tail.headers.get('content-range'), 'bytes 10-14/15');
  assert.equal(await tail.text(), 'bytes');

  /* a start past the end says so (416); the end clamps to the file; several ranges read as the whole file */
  const past = await api(at, { headers: { range: 'bytes=99-' } });
  assert.equal(past.status, 416);
  assert.equal(past.headers.get('content-range'), 'bytes */15');
  const clamped = await api(at, { headers: { range: 'bytes=12-99' } });
  assert.equal(clamped.status, 206);
  assert.equal(clamped.headers.get('content-range'), 'bytes 12-14/15');
  const several = await api(at, { headers: { range: 'bytes=1-3,5-7' } });
  assert.equal(several.status, 200);
  assert.equal(await several.text(), 'fake film bytes');

  const refused = await api(`/download?path=${encodeURIComponent(join(tmpdir(), 'outside.txt'))}`);
  assert.ok(refused.status >= 400, `a foreign project answered ${refused.status}`);
});
