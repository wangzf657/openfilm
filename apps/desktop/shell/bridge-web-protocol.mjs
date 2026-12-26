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
