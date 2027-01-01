/**
 * The agent turn's NDJSON streams over the host API, side-effect free (the shell's tests run it under
 * node:test, the same way A2's protocol tests do). The bridge hands in its fetch, its session map and
 * its event emit; this module drives the streams and carries their one subtlety:
 *
 * A turn stops at a question or a command confirmation: the service ends that stream (`suspended`) and
 * the answer continues the turn on a second one. A browser has no process to stay alive across the two
 * the way the desktop's agent process does, so the prompt's promise is held here from the suspension on
 * and resolves only when the turn's last stream ends (or a cancel releases it). A return at the
 * suspension instead would end the page's run with the question still open — its seal clears the card,
 * and it is gone before anyone could answer it (W37's b8 probe: the card lived 294 ms).
 */
import { createLineSplitter, parseEvent, toShellEvent } from './bridge-web-protocol.mjs';

/** @typedef {Record<string, unknown> & { key: string, kind: string }} AgentEvent */
/** @typedef {{ thread: string, cwd: string, turn?: string, awaiting?: boolean, pending?: AgentEvent }} AgentSession */
/** @typedef {{ api: string, fetch?: typeof fetch, sessions: Map<string, AgentSession>, emit: (event: AgentEvent) => void, keep?: () => void }} AgentStreamsOptions */

/** Creates the turn/answer/cancel drivers over the host API.
    @param {AgentStreamsOptions} options the host API base (`/api/plugins/web-host`), the bridge's fetch
    (a test's stub takes its place), the session map, the page's listeners fanned out, and `keep` —
    said after every session change, so the bridge can carry the sessions over a reload */
export function createAgentStreams(options) {
  const { api, fetch: doFetch = fetch, sessions, emit, keep } = options;
  const kept = () => { try { keep?.(); } catch { /* the bridge decides what a keep failure means */ } };
  /** The prompt promises held at a suspension, by session key: one per turn, joined by every
      continuation (an answer that asks again chains onto the same hold). */
  const held = new Map();
  const hold = (key) => {
    const one = held.get(key);
    if (one) return one.joined;
    let resolve;
    const joined = new Promise((done) => { resolve = done; });
    held.set(key, { resolve, joined });
    return joined;
  };
  /** Resolves the turn's held promise with `result` and returns it (no hold: the result as it is). */
  const releaseHeld = (key, result) => {
    const one = held.get(key);
    if (one) { held.delete(key); one.resolve(result); }
    return result;
  };

  /** Reads the service's NDJSON event stream and tells it to the page as the shell's events. */
  async function pump(key, res, turnId) {
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    let failure;
    let sawDone = false; // the service's own done: this stream's turn really finished (a suspend ends without one)
    let heldPromise = null;
    const lines = createLineSplitter((line) => {
      const e = parseEvent(line);
      if (!e) return;
      // the plain event as the shell says it (the same mapping the C6 fixture holds the shim to)
      const said = toShellEvent(key, e);
      if (said.sawDone) sawDone = true;
      if (said.failure !== undefined) failure = said.failure;
      const session = sessions.get(key);
      for (const one of said.emit) {
        /* a question or a confirmation the turn stops at is stashed on the session: the page's card
           holds the turn live, and after a reload `running` hands the stashed event back so the card
           comes back with it (the desktop's shell replays its process's events the same way) */
        if (one.kind === 'question' || one.kind === 'permission') {
          if (session) { session.pending = one; kept(); }
        }
        emit(one);
      }
      if (said.awaiting) {
        // the turn stopped at a question or a confirmation: the answer resumes it on the same session
        // key, and the done comes only when that continuation ends (the desktop's process stays alive
        // through a question — this is the same lifetime, over two HTTP streams). The hold goes up
        // already here, so an answer that races the stream's end finds it: a release before the hold
        // would hang the run.
        if (session) session.awaiting = true;
        heldPromise = hold(key);
      }
      if (session) kept();
    });
    let broke;
    for (;;) {
      const { done, value } = await reader.read().catch((e) => { broke = e; return { done: true, value: undefined }; });
      if (done) break;
      if (value) lines.push(value);
    }
    const session = sessions.get(key);
    /* a stream that broke (the connection dropped, the service gone) is a failed turn, not a quiet end:
       without this the page saw `done ok` and kept the turn as if it had finished. A turn already holding
       at a question stays held — its answer's stream continues it. */
    if (failure === undefined && broke !== undefined && !(session?.awaiting && !sawDone)) {
      failure = broke instanceof Error ? broke.message : String(broke ?? 'the stream broke');
    }
    if (failure !== undefined) {
      if (session) { session.awaiting = undefined; session.pending = undefined; kept(); }
      emit({ key, kind: 'done', turnId: turnId ?? '', ok: false, error: failure });
      return releaseHeld(key, { ok: false, error: failure });
    }
    /* suspended (this stream stopped at a question): no done — the answer's stream ends the turn, and
       the held promise above is what keeps the page's turn (and its card) alive until then */
    if (session?.awaiting && !sawDone) return heldPromise ?? hold(key);
    if (session) session.awaiting = undefined;
    emit({ key, kind: 'done', turnId: turnId ?? '', ok: true, stopReason: 'end_turn' });
    return releaseHeld(key, { ok: true, stopReason: 'end_turn' });
  }

  /** One turn to the agent, through the host. `text` may be '' when an answer resumes a question.
      `turnId`: the chat's turn — the model-call log lands beside that turn's journal (W3-8). */
  async function turn(key, text, images, turnId) {
    const session = sessions.get(key);
    if (!session) return { ok: false, error: 'no session' };
    /* a new message supersedes whatever question the thread still held: its card is gone either way */
    if (session.pending) { session.pending = undefined; kept(); }
    /* the ask itself may fail (the host gone, the network down): the page sees a failed turn, not an
       exception nothing answers — the same shape an answer's failure takes */
    const said = await doFetch(`${api}/turns`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ project: session.cwd, thread: session.thread, text, ...(images?.length ? { images } : {}), ...(turnId ? { turn: turnId } : {}) }),
    }).catch((e) => e);
    if (!(said instanceof Response) || !said.ok) {
      const detail = said instanceof Response ? await said.json().catch(() => ({})) : {};
      const error = detail.error ?? (said instanceof Response ? `the agent service answered ${said.status}` : String(said?.message ?? 'the turn did not go out'));
      emit({ key, kind: 'done', turnId: session.turn ?? '', ok: false, error });
      return { ok: false, error };
    }
    return pump(key, said, session.turn ?? null);
  }

  /** An answer (or a command confirmation) to the interrupted turn: the service resumes it. The page's
      turn marker does not move — the resumed stream's events carry the same session key. The POST is
      what the page waits for (its card clears at once); the continuation streams in the background, and
      the held prompt's promise resolves when that stream ends (W37: it used to end the turn instead). */
  async function answer(key, rest) {
    const session = sessions.get(key);
    if (!session) return { ok: false, error: 'no session' };
    const said = await doFetch(`${api}/answer`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ thread: session.thread, ...rest }),
    }).catch((e) => e);
    if (!(said instanceof Response) || !said.ok) {
      const detail = said instanceof Response ? await said.json().catch(() => ({})) : {};
      const error = detail.error ?? (said instanceof Response ? `the agent service answered ${said.status}` : String(said?.message ?? 'the answer did not go out'));
      emit({ key, kind: 'done', turnId: session.turn ?? '', ok: false, error });
      return releaseHeld(key, { ok: false, error });
    }
    if (session.pending) { session.pending = undefined; kept(); } // the card is answered; the continuation's events speak for it
    void pump(key, said, session.turn ?? null);
    return { ok: true };
  }

  /** An interrupted turn ends without a done (the answer continues it); leaving or stopping it must
      still resolve the run waiting on it, as the desktop's stop does. */
  function releaseAwaiting(key, stopReason) {
    const session = sessions.get(key);
    if (!session?.awaiting) return;
    session.awaiting = undefined;
    session.pending = undefined;
    kept();
    emit({ key, kind: 'done', turnId: session.turn ?? '', ok: true, stopReason });
    releaseHeld(key, { ok: true, stopReason });
  }

  /** Stop the turn the session holds: the service cancels it, the held prompt's promise resolves. */
  async function cancel(key) {
    const session = sessions.get(key);
    if (session) {
      void doFetch(`${api}/cancel`, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ thread: session.thread }),
      }).catch(() => {});
      releaseAwaiting(key, 'cancelled');
    }
    return { ok: true };
  }

  return { turn, answer, cancel, releaseAwaiting };
}
