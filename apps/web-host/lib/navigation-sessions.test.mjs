/**
 * navigationSessions: the sidebar's view of a project's conversations (the desktop's session-navigation.mjs,
 * ported unchanged; the caller changed from Electron IPC to the plugin route). Its listing rules in one
 * function, so the whole contract is tested here without a Studio: `pnpm --filter @openfilm/web-host test`.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { navigationSessions } from './navigation-sessions.mjs';

test('an empty project lists nothing and keeps the current id', () => {
  assert.deepEqual(navigationSessions([], null), { current: null, sessions: [] });
  assert.deepEqual(navigationSessions([], 's1'), { current: 's1', sessions: [] });
});

test('a conversation with no turns is not listed; one without a turns count still is', () => {
  const said = navigationSessions([
    { id: 'empty', title: 'never used', turns: 0 },
    { id: 'minus', title: 'negative', turns: -1 },
    { id: 'kept', title: 'talked', turns: 2 },
    { id: 'no-count', title: 'no count' },
  ], null);
  assert.deepEqual(said.sessions.map((s) => s.id), ['kept', 'no-count']);
});

test('each entry is normalized: title, flags only when set, updatedAt as a string', () => {
  const said = navigationSessions([
    { id: 'a', title: 'plain' },
    { id: 'b', title: 42, pinned: 1, unread: true, archived: true, updatedAt: '2026-01-02T00:00:00Z' },
    { id: 'c', title: 'flagged off', pinned: false, unread: false, archived: false, updatedAt: 7 },
  ], null);
  const byId = new Map(said.sessions.map((s) => [s.id, s]));
  assert.deepEqual(byId.get('a'), { id: 'a', title: 'plain', pinned: false, updatedAt: '' });
  assert.deepEqual(byId.get('b'), { id: 'b', title: '', pinned: true, unread: true, archived: true, updatedAt: '2026-01-02T00:00:00Z' });
  assert.deepEqual(byId.get('c'), { id: 'c', title: 'flagged off', pinned: false, updatedAt: '' });
});

test('pinned first, then by updatedAt, newest first', () => {
  const said = navigationSessions([
    { id: 'old', title: 'old', updatedAt: '2026-01-01T00:00:00Z' },
    { id: 'pin', title: 'pinned', pinned: true, updatedAt: '2026-01-01T00:00:00Z' },
    { id: 'new', title: 'newest', updatedAt: '2026-01-03T00:00:00Z' },
    { id: 'mid', title: 'middle', updatedAt: '2026-01-02T00:00:00Z' },
  ], null);
  assert.deepEqual(said.sessions.map((s) => s.id), ['pin', 'new', 'mid', 'old']);
});

test('a draft id with history marks its session hasDraft; one without is listed draft-only', () => {
  const said = navigationSessions(
    [{ id: 's', title: 'kept', updatedAt: '' }],
    's',
    {},
    ['d1', '   ', 's'],
  );
  assert.deepEqual(said.sessions, [
    { id: 'd1', title: '', hasDraft: true, draftOnly: true },
    { id: 's', title: 'kept', pinned: false, hasDraft: true, updatedAt: '' },
  ]);
});

test('the live state crosses only for running and waiting', () => {
  const said = navigationSessions([
    { id: 'run', title: 'working', updatedAt: '' },
    { id: 'wait', title: 'asked', updatedAt: '' },
    { id: 'idle', title: 'idle', updatedAt: '' },
    { id: 'junk', title: 'junk', updatedAt: '' },
  ], null, { run: 'running', wait: 'waiting', idle: 'idle', junk: 'done' });
  const byId = new Map(said.sessions.map((s) => [s.id, s]));
  assert.equal(byId.get('run').state, 'running');
  assert.equal(byId.get('wait').state, 'waiting');
  assert.equal('state' in byId.get('idle'), false);
  assert.equal('state' in byId.get('junk'), false);
});
