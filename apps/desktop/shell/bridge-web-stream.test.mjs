/**
 * The agent turn's stream lifetime over HTTP (W37): a suspension holds the prompt's promise until the
 * answer's stream (or a cancel) ends the turn — a return at the suspension would seal the page's turn
 * with the question still open and the card gone before anyone could answer it. Runs under node:test
 * the way the protocol's tests do; the fetch is a stub.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createAgentStreams } from './bridge-web-stream.mjs';

const ndjson = (lines) => new Response(new TextEncoder().encode(lines.map((l) => `${JSON.stringify(l)}\n`).join('')));

/** A fetch stub: answers per URL in order, records what it was asked. */
function stubFetch(routes) {
  const calls = [];
  const fetch = (input, init) => {
    const path = String(new URL(input, 'http://x').pathname);
    calls.push({ path, body: JSON.parse(init?.body ?? '{}') });
    const route = routes.get(path)?.shift();
    if (!route) return Promise.reject(new Error(`no route for ${path}`));
    return Promise.resolve(route);
  };
  return { fetch, calls };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** Whether `promise` is still pending after a short wait (a held turn must not resolve on its own). */
const stillPending = async (promise) => {
  let settled = false;
  void promise.then(() => { settled = true; }, () => { settled = true; });
  await sleep(80);
  return !settled;
};

function harness(routes) {
  const sessions = new Map([['k', { thread: 't1', cwd: 'C:/proj', turn: 'turn-1' }]]);
  const events = [];
  const streams = createAgentStreams({
    api: '/api/plugins/web-host',
    fetch: stubFetch(routes).fetch,
    sessions,
    emit: (e) => events.push(e),
  });
  return { sessions, events, streams };
}

test('a suspension holds the prompt; the answer’s stream ends the turn', async () => {
  const routes = new Map([
    ['/api/plugins/web-host/turns', [ndjson([
      { kind: 'tool_call', id: 'c1', title: 'ask_person', tool: 'ask' },
      { kind: 'question', requestId: 'r1', message: '横屏还是竖屏？', toolCallId: null, questions: [{ id: 'q1', question: '横屏还是竖屏？' }] },
      { kind: 'suspended' },
    ])]],
    ['/api/plugins/web-host/answer', [ndjson([
      { kind: 'text', text: '好的' },
      { kind: 'done', ok: true },
    ])]],
  ]);
  const { events, streams } = harness(routes);
  const run = streams.turn('k', '问一下', undefined, 'turn-1');
  assert.equal(await stillPending(run), true, 'the prompt must stay pending at the suspension');
  const said = events.find((e) => e.kind === 'question');
  assert.equal(said?.requestId, 'r1', 'the question reached the page');
  assert.equal(events.some((e) => e.kind === 'done'), false, 'no done while the question holds');

  const answered = await streams.answer('k', { requestId: 'r1', answers: { q1: { text: '横屏' } } });
  assert.equal(answered.ok, true, 'the answer POST is what the page waits for');
  assert.deepEqual(await run, { ok: true, stopReason: 'end_turn' }, 'the continuation’s end is the turn’s end');
  const done = events.at(-1);
  assert.equal(done?.kind, 'done');
  assert.equal(done?.ok, true);
});

test('a cancel releases the held prompt with stopReason cancelled', async () => {
  const routes = new Map([
    ['/api/plugins/web-host/turns', [ndjson([
      { kind: 'question', requestId: 'r1', message: '？', questions: [{ id: 'q1', question: '？' }] },
      { kind: 'suspended' },
    ])]],
  ]);
  const { events, streams } = harness(routes);
  const run = streams.turn('k', '问一下', undefined, 'turn-1');
  assert.equal(await stillPending(run), true);
  await streams.cancel('k');
  assert.deepEqual(await run, { ok: true, stopReason: 'cancelled' });
  assert.equal(events.some((e) => e.kind === 'done' && e.ok && e.stopReason === 'cancelled'), true);
});

test('a broken stream (not at a question) fails the turn as before', async () => {
  const routes = new Map([
    ['/api/plugins/web-host/turns', [new Response(new TextEncoder().encode('{"kind":"text","text":"hi"}\n'))]],
  ]);
  const { events, streams } = harness(routes);
  // a body that errors mid-stream: a stub ReadableStream that fails
  const failing = new Response(new ReadableStream({
    start(controller) { controller.enqueue(new TextEncoder().encode('{"kind":"text","text":"hi"}\n')); controller.error(new Error('connection dropped')); },
  }));
  routes.set('/api/plugins/web-host/turns', [failing]);
  const run = streams.turn('k', 'hi', undefined, 'turn-1');
  assert.deepEqual(await run, { ok: false, error: 'connection dropped' });
  assert.equal(events.some((e) => e.kind === 'done' && e.ok === false), true, 'the page sees a failed turn, not a quiet end');
});

test('a broken stream at a question stays held for the answer', async () => {
  /* an async generator, not a ReadableStream errored in start(): an error there discards the chunks
     already queued, and nothing but the error would arrive (the service's chunks come first, the
     drop later — the generator is the same order) */
  const enc = new TextEncoder();
  const broken = async function* () {
    yield enc.encode(`${JSON.stringify({ kind: 'question', requestId: 'r1', questions: [{ id: 'q1', question: '？' }] })}\n`);
    yield enc.encode(`${JSON.stringify({ kind: 'suspended' })}\n`);
    throw new Error('connection dropped');
  };
  const routes = new Map([
    ['/api/plugins/web-host/turns', [new Response(broken())]],
    ['/api/plugins/web-host/answer', [ndjson([{ kind: 'done', ok: true }])]],
  ]);
  const { streams } = harness(routes);
  const run = streams.turn('k', '问一下', undefined, 'turn-1');
  assert.equal(await stillPending(run), true, 'a turn holding at a question survives a dropped stream');
  await streams.answer('k', { requestId: 'r1', answers: { q1: { text: '横屏' } } });
  assert.deepEqual(await run, { ok: true, stopReason: 'end_turn' });
});

test('the answer’s own failure fails the held turn', async () => {
  const routes = new Map([
    ['/api/plugins/web-host/turns', [ndjson([
      { kind: 'question', requestId: 'r1', message: '？', questions: [{ id: 'q1', question: '？' }] },
      { kind: 'suspended' },
    ])]],
    ['/api/plugins/web-host/answer', [new Response(JSON.stringify({ error: 'no such thread' }), { status: 404 })]],
  ]);
  const { events, streams } = harness(routes);
  const run = streams.turn('k', '问一下', undefined, 'turn-1');
  assert.equal(await stillPending(run), true);
  const said = await streams.answer('k', { requestId: 'r1', answers: { q1: { text: '横屏' } } });
  assert.equal(said.ok, false);
  assert.deepEqual(await run, { ok: false, error: "no such thread" });
  assert.equal(events.some((e) => e.kind === 'done' && e.ok === false), true);
});

test('an answer that asks again chains the hold to the turn’s real end', async () => {
  const routes = new Map([
    ['/api/plugins/web-host/turns', [ndjson([
      { kind: 'question', requestId: 'r1', message: '？', questions: [{ id: 'q1', question: '？' }] },
      { kind: 'suspended' },
    ])]],
    ['/api/plugins/web-host/answer', [
      ndjson([
        { kind: 'question', requestId: 'r2', message: '确定？', questions: [{ id: 'q1', question: '确定？' }] },
        { kind: 'suspended' },
      ]),
      ndjson([{ kind: 'done', ok: true }]),
    ]],
  ]);
  const { streams } = harness(routes);
  const run = streams.turn('k', '问一下', undefined, 'turn-1');
  const first = await streams.answer('k', { requestId: 'r1', answers: { q1: { text: '横屏' } } });
  assert.equal(first.ok, true);
  assert.equal(await stillPending(run), true, 'the second question holds the turn still');
  await streams.answer('k', { requestId: 'r2', answers: { q1: { text: '确定' } } });
  assert.deepEqual(await run, { ok: true, stopReason: 'end_turn' }, 'the last stream’s end resolves the whole chain');
});

test('a held question is stashed on the session and cleared when it is settled', async () => {
  const routes = new Map([
    ['/api/plugins/web-host/turns', [ndjson([
      { kind: 'question', requestId: 'r1', message: '？', questions: [{ id: 'q1', question: '？' }] },
      { kind: 'suspended' },
    ])]],
    ['/api/plugins/web-host/answer', [ndjson([{ kind: 'done', ok: true }])]],
  ]);
  const sessions = new Map([['k', { thread: 't1', cwd: 'C:/proj', turn: 'turn-1' }]]);
  const kept = [];
  const events = [];
  const streams = createAgentStreams({
    api: '/api/plugins/web-host',
    fetch: stubFetch(routes).fetch,
    sessions,
    emit: (e) => events.push(e),
    keep: () => kept.push([...sessions.entries()].filter(([, s]) => s.awaiting && s.pending)),
  });
  const run = streams.turn('k', '问一下', undefined, 'turn-1');
  await new Promise((r) => setTimeout(r, 50));
  const held = sessions.get('k');
  assert.equal(held?.awaiting, true, 'the session holds at the question');
  assert.equal(held?.pending?.kind, 'question', 'the question is stashed for a reload to rebuild the card from');
  assert.equal(held?.pending?.requestId, 'r1');
  assert.ok(kept.length > 0, 'the bridge was told to carry the held session over a reload');

  await streams.answer('k', { requestId: 'r1', answers: { q1: { text: '横屏' } } });
  await run;
  assert.equal(sessions.get('k')?.pending, undefined, 'answered: the stash clears');
  assert.equal(sessions.get('k')?.awaiting, undefined);
});

test('a cancel clears the stash; a failed stream clears it too', async () => {
  const failing = async function* () {
    const enc = new TextEncoder();
    yield enc.encode(`${JSON.stringify({ kind: 'question', requestId: 'r1', questions: [{ id: 'q1', question: '？' }] })}\n`);
    yield enc.encode(`${JSON.stringify({ kind: 'suspended' })}\n`);
    throw new Error('connection dropped');
  };
  const sessions = new Map([['k', { thread: 't1', cwd: 'C:/proj', turn: 'turn-1' }]]);
  const streams = createAgentStreams({
    api: '/api/plugins/web-host',
    fetch: async () => new Response(failing()),
    sessions,
    emit: () => {},
    keep: () => {},
  });
  const run = streams.turn('k', '问一下', undefined, 'turn-1');
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(sessions.get('k')?.pending?.kind, 'question');
  // a stream that broke while already holding stays held (the answer may still resume it)
  assert.equal(sessions.get('k')?.awaiting, true);
  await streams.cancel('k');
  assert.equal(sessions.get('k')?.pending, undefined, 'cancelled: the stash clears with the hold');
  await run;
});
