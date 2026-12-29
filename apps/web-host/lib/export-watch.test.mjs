/**
 * watchExportActivity: Studio's export queue watched from the host (the desktop's keep-awake.mjs, C4).
 * Only active-state changes and newly completed jobs may cross, so the watcher's whole contract is a
 * pure event fold: `pnpm --filter @openfilm/web-host test`.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { watchExportActivity } from './export-watch.mjs';

/** a film plugin export notice, the shape the film plugin emits */
const filmExport = (job) => ({ type: 'plugin', plugin: 'film', data: { type: 'export', job } });

/** a watcher with its calls recorded, so each test says what crossed */
function watched() {
  const calls = { changed: [], completed: [] };
  const handle = watchExportActivity((active) => calls.changed.push(active), (project) => calls.completed.push(project));
  return { calls, handle };
}

test('nothing crosses for events that are not a film export notice', () => {
  const { calls, handle } = watched();
  handle({ type: 'files' });
  handle({ type: 'plugin', plugin: 'cut', data: { type: 'export', job: { id: 'j1', status: 'waiting' } } });
  handle({ type: 'plugin', plugin: 'film', data: { type: 'render', job: { id: 'j1', status: 'waiting' } } });
  handle({ type: 'plugin', plugin: 'film', data: { type: 'export', job: { status: 'waiting' } } }); // no id
  handle({ type: 'plugin', plugin: 'film' }); // no data
  handle({});
  assert.deepEqual(calls, { changed: [], completed: [] });
});

test('a job status the queue does not know is ignored, not counted', () => {
  const { calls, handle } = watched();
  handle(filmExport({ id: 'j1', status: 'queued' }));
  assert.deepEqual(calls, { changed: [], completed: [] });
  /* and it never becomes active later work could hinge on */
  handle(filmExport({ id: 'j1', status: 'done', project: 'demo' }));
  assert.deepEqual(calls, { changed: [], completed: [] });
});

test('the queue taking work says active once; a second job adds no second word', () => {
  const { calls, handle } = watched();
  handle(filmExport({ id: 'j1', status: 'waiting' }));
  handle(filmExport({ id: 'j2', status: 'running' }));
  assert.deepEqual(calls.changed, [true]);
  assert.deepEqual(calls.completed, []);
});

test('the last job finishing says idle and names the project once', () => {
  const { calls, handle } = watched();
  handle(filmExport({ id: 'j1', status: 'running' }));
  handle(filmExport({ id: 'j1', status: 'done', project: 'demo' }));
  assert.deepEqual(calls.changed, [true, false]);
  assert.deepEqual(calls.completed, ['demo']);
  /* done for a job already gone says nothing again */
  handle(filmExport({ id: 'j1', status: 'done', project: 'demo' }));
  assert.deepEqual(calls.completed, ['demo']);
});

test('a failure or a cancel frees the queue without a completed word', () => {
  for (const status of ['failed', 'cancelled']) {
    const { calls, handle } = watched();
    handle(filmExport({ id: 'j1', status: 'running' }));
    handle(filmExport({ id: 'j1', status }));
    assert.deepEqual(calls.changed, [true, false], status);
    assert.deepEqual(calls.completed, [], status);
  }
});

test('one job done while another still runs keeps the queue active', () => {
  const { calls, handle } = watched();
  handle(filmExport({ id: 'j1', status: 'running' }));
  handle(filmExport({ id: 'j2', status: 'waiting' }));
  handle(filmExport({ id: 'j1', status: 'done', project: 'first' }));
  assert.deepEqual(calls.changed, [true]);
  assert.deepEqual(calls.completed, ['first']);
  handle(filmExport({ id: 'j2', status: 'failed' }));
  assert.deepEqual(calls.changed, [true, false]);
});
