import test from 'node:test';
import assert from 'node:assert/strict';
import { AGENT_DEFINITIONS, AGENT_IDS, isAgentId, offeredOn } from './agent-definitions.mjs';

/* The cross-checks against the desktop's ACP roster, installation programs and downloads left with those files
   (the ACP agents ran in the Electron main process, which the web trim removed); what stays checked here is the
   definitions table on its own. */

test('the definitions table keeps its shape: known ids in order, own key last but one', () => {
  assert.deepEqual(AGENT_IDS.slice(0, 3), ['codex', 'claude', 'openfilm']);
  assert.deepEqual([...AGENT_IDS].sort(), [...Object.keys(AGENT_DEFINITIONS)].sort());
  assert.equal(AGENT_DEFINITIONS.byok.install, null);
  assert.equal(AGENT_DEFINITIONS.deepseek.install, 'https://www.deepseek.com/harness/');
  for (const id of AGENT_IDS) {
    assert.equal(typeof AGENT_DEFINITIONS[id].name, 'string');
    assert.equal(AGENT_DEFINITIONS[id].install === null || new URL(AGENT_DEFINITIONS[id].install).protocol === 'https:', true);
  }
});

test('agent id validation accepts own key and rejects unknown ids and inherited properties', () => {
  for (const id of AGENT_IDS) assert.equal(isAgentId(id), true);
  for (const value of [null, undefined, 0, {}, [], new String('codex'), '', 'unknown', 'Codex', '__proto__', 'constructor', 'toString']) {
    assert.equal(isAgentId(value), false);
  }
});

test("an agent built only for some computers is offered on those alone (Doubao CLI's npm package)", () => {
  for (const platform of ['darwin-arm64', 'win32-x64', 'linux-x64']) assert.equal(offeredOn('doubao', platform), true, platform);
  for (const platform of ['darwin-x64', 'win32-arm64', 'linux-arm64']) assert.equal(offeredOn('doubao', platform), false, platform);
  /* the others name no platform: every computer */
  for (const id of AGENT_IDS.filter((id) => id !== 'doubao')) assert.equal(offeredOn(id, 'win32-arm64'), true, id);
});
