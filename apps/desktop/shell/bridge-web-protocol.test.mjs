/**
 * The web shim's protocol and its member coverage, under node:test (A2 #6; run by
 * `pnpm --filter @openfilm/desktop test`).
 *
 * The membership rule: bridge.desktop.ts (upstream page code, untouched) reads `window.openfilmNative`
 * and calls its members. Every member it calls must exist on the shim in bridge.web.ts. The list comes
 * from the source, the same as this command:
 *
 *     grep -o 'native\.[A-Za-z_$][A-Za-z0-9_$]*' apps/desktop/shell/bridge.desktop.ts | sed 's/native\.//' | sort -u
 *
 * When upstream starts calling a new member, this test names it; rerun the grep above to see the call sites.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createLineSplitter, parseEvent, toAcpUpdate, toShellEvent } from './bridge-web-protocol.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));

test('a plain event becomes the chat\'s ACP update, kind by kind', () => {
  assert.deepEqual(toAcpUpdate({ kind: 'text', text: '你好' }),
    { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: '你好' } });
  assert.deepEqual(toAcpUpdate({ kind: 'thinking', text: 'hmm' }),
    { sessionUpdate: 'agent_thought_chunk', content: { type: 'text', text: 'hmm' } });
  const call = toAcpUpdate({ kind: 'tool_call', id: 't1', title: 'execute', tool: 'execute', input: { command: 'ls' } });
  assert.equal(call.sessionUpdate, 'tool_call');
  assert.equal(call.status, 'in_progress');
  assert.deepEqual(call.rawInput, { command: 'ls' });
  const done = toAcpUpdate({ kind: 'tool_result', id: 't1', output: 'ok' });
  assert.equal(done.sessionUpdate, 'tool_call_update');
  assert.equal(done.status, 'completed');
  assert.equal(toAcpUpdate({ kind: 'tool_result', id: 't1', status: 'failed', output: 'x' }).status, 'failed');
  assert.deepEqual(toAcpUpdate({ kind: 'plan', entries: [{ a: 1 }] }), { sessionUpdate: 'plan', entries: [{ a: 1 }] });
  assert.deepEqual(toAcpUpdate({ kind: 'notice', text: 'note' }), { sessionUpdate: 'notice', message: 'note' });
  assert.equal(toAcpUpdate({ kind: 'suspended' }), null); // the shim handles the turn lifetime itself
  assert.equal(toAcpUpdate({ kind: 'done' }), null);
});

test('the line splitter keeps partial lines and drops junk', () => {
  const seen = [];
  const lines = createLineSplitter((line) => { const e = parseEvent(line); if (e) seen.push(e); });
  lines.push('{"kind": "text", "text": "你');
  assert.deepEqual(seen, []); // the line is not whole yet
  lines.push('好"}\n{"kind": "te');
  assert.deepEqual(seen, [{ kind: 'text', text: '你好' }]);
  lines.push('xt"}\nnot json\n{"kind": "notice"}\n');
  assert.deepEqual(seen, [{ kind: 'text', text: '你好' }, { kind: 'text' }, { kind: 'notice' }]);
  assert.equal(lines.leftover, '');
  assert.equal(parseEvent('also not json'), null);
});

/** The shim's member names, out of the `native` object literal's source (brace-aware, strings skipped). */
function shimMembers(source) {
  const at = source.indexOf('const native = {');
  assert.ok(at > 0, 'bridge.web.ts keeps the shim in `const native = {...}`');
  let depth = 0;
  let i = at + 'const native = '.length;
  const members = [];
  for (; i < source.length; i++) {
    const c = source[i];
    if (c === '"' || c === "'" || c === '`') { i = skipString(source, i, c); continue; }
    if (c === '/' && source[i + 1] === '/') { i = source.indexOf('\n', i); if (i < 0) break; continue; }
    if (c === '/' && source[i + 1] === '*') { i = source.indexOf('*/', i); if (i < 0) break; i++; continue; }
    if (c === '{') depth++;
    else if (c === '}') { depth--; if (depth === 0) break; }
    else if (depth === 1 && c === ':') {
      const name = /^\s*([A-Za-z_$][\w$]*)\s*$/.exec(source.slice(source.lastIndexOf('\n', i) + 1, i));
      if (name && !members.includes(name[1])) members.push(name[1]);
    }
  }
  return members;
}
function skipString(source, i, quote) {
  for (i++; i < source.length; i++) {
    if (source[i] === '\\') { i++; continue; }
    if (source[i] === quote) return i;
  }
  return i;
}

test('the shim answers every openfilmNative member the desktop bridge calls', () => {
  const desktop = readFileSync(join(HERE, 'bridge.desktop.ts'), 'utf8');
  // the desktop bridge holds the shim once (`const native = window.openfilmNative`); a member counts
  // when the bridge reaches through it — `native.x.y` or `native.x(...)` — without `?.` in between
  const called = [...new Set([...desktop.matchAll(/\bnative\.([A-Za-z_$][\w$]*)(\?)?(?=[.()])/g)]
    .filter((m) => m[2] !== '?').map((m) => m[1]))];
  assert.ok(called.length > 15, `the desktop bridge calls ${called.length} members; the pattern broke if fewer`);
  /* members the web edition does not have, on purpose (the desktop's own code guards each one with
     truthiness before reaching through: `if (native.windows)`, `native.web ? … : {}`):
       windows   — a browser page cannot open workbench windows
       web       — the built-in browser and its page-looker are not in the web edition (master plan 0.3)
       library   — the account's asset library (no accounts this round)
       extension — the browser-extension bridge depends on Electron
       social    — the creator platforms are not in the web edition (master plan 0.3)
       connectors— MCP connectors are not (their management is the desktop's)           */
  const absentOnPurpose = ['windows', 'web', 'library', 'extension', 'social', 'connectors'];
  const shim = shimMembers(readFileSync(join(HERE, 'bridge.web.ts'), 'utf8'));
  const missing = called.filter((name) => !shim.includes(name) && !absentOnPurpose.includes(name));
  assert.deepEqual(missing, [], 'members the shim lacks (add them to bridge.web.ts, or to absentOnPurpose with the reason)');
  /* the allowlist stays honest: a member may be absent only where the desktop never calls it bare —
     it guards with truthiness (`native.x ?`, `if (native.x)`), reaches through it only with `?.` or
     `!`, or merely passes the value through (`x: native.x`) */
  for (const name of absentOnPurpose) {
    assert.doesNotMatch(desktop, new RegExp(`native\\.${name}\\(`), `native.${name}() is called bare in bridge.desktop.ts — the shim needs it`);
    assert.match(desktop, new RegExp(`native\\.${name}\\s*[?!]|if \\(native\\.${name}\\)|: native\\.${name}[,}]`),
      `native.${name} has no guard or pass-through in bridge.desktop.ts — the shim needs it`);
  }
});

/* ── the contract fixture (bridge-web-protocol.fixture.json, beside this test): every event kind the desktop's
   shell says to the page, the shim says too, same required fields (types per
   chat/src/lib/desktop-bridge.ts:100-108). Built from the desktop's source — no official installer
   to record offline (the A6 deviation) ── */
test('the contract fixture holds: each desktop event kind, the shim says the same in the same situation', () => {
  const fixture = JSON.parse(readFileSync(join(HERE, 'bridge-web-protocol.fixture.json'), 'utf8'));
  const kinds = new Set(fixture.situations.filter((s) => !s.absent).map((s) => s.kind.replace(/ \(.+\)$/, '')));
  for (const wanted of fixture.contract.kinds) {
    assert.ok(kinds.has(wanted) || fixture.situations.some((s) => s.absent && s.kind === wanted),
      `the contract's ${wanted} is in the fixture, or said absent with a why`);
  }
  for (const situation of fixture.situations) {
    if (situation.absent) continue; // `stalled`: no web situation, its why is in the fixture
    const said = toShellEvent('s1', situation.service);
    const done = situation.kind.startsWith('done');
    const failure = situation.kind.includes('failure');
    const shim = done
      ? (failure ? { key: 's1', kind: 'done', turnId: 'turn-1', ok: false, error: said.failure } : { key: 's1', kind: 'done', turnId: 'turn-1', ok: true, stopReason: 'end_turn' })
      : said.emit[0];
    assert.deepEqual(shim, situation.shim, `${situation.kind}${situation.sessionUpdate ? ` (${situation.sessionUpdate})` : ''}: the shim's shape`);
    /* the required fields' types, as the contract says them */
    if (shim.kind === 'permission') {
      assert.equal(typeof shim.requestId, 'string');
      assert.ok(Array.isArray(shim.params.options) && shim.params.options.every((o) => typeof o.optionId === 'string' && typeof o.name === 'string' && typeof o.kind === 'string'));
    }
    if (shim.kind === 'question') {
      assert.equal(typeof shim.requestId, 'string');
      assert.equal(typeof shim.message, 'string');
      assert.equal(shim.toolCallId === null || typeof shim.toolCallId === 'string', true);
      assert.ok(Array.isArray(shim.questions));
    }
    if (shim.kind === 'update') assert.equal(typeof shim.update.sessionUpdate, 'string');
  }
});
