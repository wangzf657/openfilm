/**
 * The web shim's event protocol, side-effect free (A2's tests run it under node:test; the desktop
 * tests come from `node --test … shell/*.test.mjs`). The Python service's plain JSON events go in;
 * the chat's ACP `session/update` shapes come out (desktop-bridge.ts `LocalAgentEvent`'s update).
 * The NDJSON stream's line splitting lives here too.
 */

/** One plain event → one ACP update; null for kinds the chat has no shape for. */
export function toAcpUpdate(e) {
  switch (e.kind) {
    case 'text': return { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: String(e.text ?? '') } };
    case 'thinking': return { sessionUpdate: 'agent_thought_chunk', content: { type: 'text', text: String(e.text ?? '') } };
    case 'tool_call': return {
      sessionUpdate: 'tool_call', toolCallId: String(e.id), title: String(e.title ?? e.id), kind: String(e.tool ?? 'execute'),
      status: 'in_progress', ...(e.input != null ? { rawInput: e.input } : {}),
    };
    case 'tool_result': return {
      sessionUpdate: 'tool_call_update', toolCallId: String(e.id),
      status: e.status === 'failed' ? 'failed' : 'completed',
      ...(e.output != null ? { content: [{ type: 'text', text: String(e.output) }], rawOutput: { content: [{ type: 'text', text: String(e.output) }] } } : {}),
    };
    case 'plan': return { sessionUpdate: 'plan', entries: Array.isArray(e.entries) ? e.entries : [] };
    case 'notice': return { sessionUpdate: 'notice', message: String(e.text ?? '') };
    default: return null;
  }
}

/**
 * One plain event as the shell says it to the page — the desktop's `LocalAgentEvent`
 * (chat/src/lib/desktop-bridge.ts:100-108), the contract the C6 fixture holds the shim to. The
 * turn's own bookkeeping (done seen, a failure said, a question holding the turn) comes back as
 * flags: the stream's end synthesizes the `done` event itself.
 * @returns {{ emit: object[], sawDone?: boolean, failure?: string, awaiting?: boolean }}
 */
export function toShellEvent(key, e) {
  if (e.kind === 'done') return { emit: [], sawDone: true };
  if (e.kind === 'error') return { emit: [], failure: String(e.error ?? 'the agent failed') };
  if (e.kind === 'suspended') return { emit: [], awaiting: true };
  if (e.kind === 'exit') return { emit: [{ key, kind: 'exit', code: e.code ?? 0, stderr: String(e.stderr ?? '') }] };
  if (e.kind === 'question') {
    return { emit: [{ key, kind: 'question', requestId: String(e.requestId), message: String(e.message ?? ''), toolCallId: e.toolCallId ?? null, questions: e.questions ?? [] }] };
  }
  if (e.kind === 'permission') {
    return { emit: [{ key, kind: 'permission', requestId: String(e.requestId), params: e.params ?? { options: [] } }] };
  }
  const update = toAcpUpdate(e);
  return update ? { emit: [{ key, kind: 'update', update }] } : { emit: [] };
}

/**
 * The stream arrives in arbitrary chunks: one JSON event per line. Feed the bytes' text in, get a
 * call per whole line (partial lines wait for their rest; junk lines are dropped, as before).
 */
export function createLineSplitter(onLine) {
  let buffer = '';
  return {
    push(text) {
      buffer += text;
      let at;
      while ((at = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, at).trim();
        buffer = buffer.slice(at + 1);
        if (line) onLine(line);
      }
    },
    get leftover() { return buffer; },
  };
}

/** One whole line's text → its event object, or null when it was not JSON. */
export function parseEvent(line) {
  try { return JSON.parse(line); } catch { return null; }
}
