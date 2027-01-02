// @ts-check
/** Small HTTP helpers for Studio's server: JSON in and out, errors as JSON. */
import { AsyncLocalStorage } from 'node:async_hooks';
import { Readable, pipeline } from 'node:stream';
import { brotliCompressSync, createBrotliCompress, createGzip, constants, gzipSync } from 'node:zlib';

/** @typedef {import('node:http').IncomingMessage} Req */
/** @typedef {import('node:http').ServerResponse} Res */

export class HttpError extends Error {
  /** @param {number} status @param {string} message @param {Record<string, unknown>} [extra] */
  constructor(status, message, extra) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

/**
 * What went wrong, as an answer says it to whoever asked: an Error's message, never its stack (CodeQL
 * js/stack-trace-exposure). Nothing of Studio's throws anything else; such a value is the server's log's, not an answer's.
 * @param {unknown} e @returns {string}
 */
export const errorText = (e) => e instanceof Error ? e.message : 'something went wrong';

/** JSON and text answers under this go as they are: the encoding's own bytes would eat the saving (W39). */
export const ZIPPED_MIN = 1 << 10;

/** Brotli's own default quality (11) is a caricature of thorough on multi-MB bodies: 5 packs a fraction larger at a fraction of the time, on the threadpool or once and kept. */
const BROTLI = { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } };

/**
 * The encoding the request offers, br first, then gzip; null when the body goes as it is. Presence, not q-values:
 * the callers here are Studio's own pages, its CLI and the tests — whoever says a word says it because it wants it.
 * @param {Req | undefined} req @returns {'br' | 'gzip' | null}
 */
export function offeredEncoding(req) {
  const accepts = String(req?.headers['accept-encoding'] ?? '').toLowerCase();
  return accepts.includes('br') ? 'br' : accepts.includes('gzip') ? 'gzip' : null;
}

/** A whole buffer, compressed at once (the editor's files: named by their content, so one compression each, kept). */
export function zippedBuffer(/** @type {Buffer} */ file, /** @type {'br' | 'gzip'} */ encoding) {
  return encoding === 'br' ? brotliCompressSync(file, BROTLI) : gzipSync(file);
}

/** @param {Res} res @param {number} status @param {unknown} body */
export function json(res, status, body) {
  const text = JSON.stringify(body);
  const headers = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' };
  if (text.length >= ZIPPED_MIN) {
    const encoding = offeredEncoding(asking.getStore()?.req);
    /* as its bytes, streamed (a multi-MB index compressed on the event loop's own thread would hold every other
       request behind it), so no content-length: the answer goes as chunks. An error on the way out is the
       connection's (a page gone mid-answer), not this answer's. The answer now varies by what the asker accepts,
       said so on every big one, compressed or not. Error answers (the catch outside `asking`) have no request in
       the store and go as they always did */
    if (encoding) {
      res.writeHead(status, { ...headers, vary: 'Accept-Encoding', 'content-encoding': encoding });
      pipeline(Readable.from([text]), encoding === 'br' ? createBrotliCompress(BROTLI) : createGzip(), res, () => {});
      return;
    }
    res.writeHead(status, { ...headers, vary: 'Accept-Encoding' });
    res.end(text);
    return;
  }
  res.writeHead(status, headers);
  res.end(text);
}

/**
 * The API request being answered (server.mjs answers each in it): its method, its path (with its query) and, once
 * readJson has read it, its body. What a share it begins keeps, to begin it again as it was asked when Studio starts
 * again before it ended (community-share.mjs keepShare).
 * @type {AsyncLocalStorage<{ req?: Req, method: string, path: string, body?: unknown }>}
 */
export const asking = new AsyncLocalStorage();

/** The request's JSON body (at most 4 MB: an edit or a project path, never media). */
export async function readJson(/** @type {Req} */ req, limit = 4 << 20) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new HttpError(413, 'request body too large');
    chunks.push(chunk);
  }
  /** @type {any} */
  let body = {};
  if (size) {
    try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); }
    catch { throw new HttpError(400, 'the body is not JSON'); }
  }
  const asked = asking.getStore();
  if (asked?.req === req) asked.body = body;
  return body;
}

/** The value of a cookie on the request; null when it is not there or its % escapes are broken. */
export function cookie(/** @type {Req} */ req, /** @type {string} */ name) {
  const match = new RegExp(`(?:^|;\\s*)${name}=([^;]+)`).exec(req.headers.cookie ?? '');
  if (!match) return null;
  /* a cookie is written by a browser we do not control: a stray % must not throw out of every request */
  try { return decodeURIComponent(match[1]); }
  catch { return null; }
}
