import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Writable } from 'node:stream';
import { brotliDecompressSync, gunzipSync } from 'node:zlib';
import { ZIPPED_MIN, asking, cookie, errorText, json, offeredEncoding } from './http.mjs';

/** Only the headers are read: a plain object stands in for an IncomingMessage. */
const withCookie = (value) => ({ headers: value === undefined ? {} : { cookie: value } });

test('a cookie is read as it was written, or left alone when its % escapes are broken', () => {
  assert.equal(cookie(withCookie('studio=ok'), 'studio'), 'ok');
  assert.equal(cookie(withCookie('studio=hello%20world; other=1'), 'studio'), 'hello world');
  assert.equal(cookie(withCookie('other=1; studio=ok'), 'studio'), 'ok');
  for (const broken of ['studio=%ZZ', 'studio=abc%', 'studio=%E0%A4%A', 'studio=%', 'studio=%zz; other=1']) {
    assert.equal(cookie(withCookie(broken), 'studio'), null, broken);
  }
  assert.equal(cookie(withCookie(), 'studio'), null, 'no cookie header');
  assert.equal(cookie(withCookie('other=1'), 'studio'), null, 'another cookie only');
});

test('an answer says what went wrong by the error\'s message, never its stack', () => {
  const e = new Error('the project is gone');
  assert.equal(errorText(e), 'the project is gone');
  assert.doesNotMatch(errorText(e), /\bat\b.*\.mjs/);
  for (const thrown of [e.stack, { stack: e.stack }, 42, null, undefined]) assert.equal(errorText(thrown), 'something went wrong');
});

/* ── what gets compressed (W39) ─────────────────────────────────────────────── */

test('an encoding is read off the request, br first, or there is none', () => {
  const forEncoding = (accept) => offeredEncoding({ headers: accept === undefined ? {} : { 'accept-encoding': accept } });
  assert.equal(forEncoding('gzip, deflate, br, zstd'), 'br', 'br wins when it is there');
  assert.equal(forEncoding('gzip, deflate'), 'gzip');
  assert.equal(forEncoding('deflate'), null);
  assert.equal(forEncoding('identity'), null);
  assert.equal(forEncoding(), null, 'no header');
  assert.equal(forEncoding('br;q=0.8, gzip;q=0.4'), 'br', 'presence, not the q-values (the callers here say what they mean)');
});

/** A response that keeps what it was told, and what a pipeline gave it (a Writable: an answer may be piped into it). */
function capture() {
  const chunks = [];
  const said = { status: null, headers: null };
  const res = new Writable({ write(chunk, enc, cb) { chunks.push(Buffer.from(chunk)); cb(); } });
  res.writeHead = (status, headers) => { said.status = status; said.headers = headers; return res; };
  const given = new Promise((done) => res.once('finish', () => done(Buffer.concat(chunks))));
  return { res, said, given };
}

/** json() with a request in the asking store (an API answer) or without one (an error answer). */
function answer(body, accept, withStore = true) {
  const { res, said, given } = capture();
  const req = accept === undefined ? undefined : { headers: accept === null ? {} : { 'accept-encoding': accept } };
  const send = () => json(res, 200, body);
  if (withStore) asking.run({ req, method: 'GET', path: '/api/x' }, send);
  else send();
  return said ? { said, given } : { said, given };
}

const BIG = { words: 'Once upon a time '.repeat(200) }; // over ZIPPED_MIN once stringified

test('a big JSON answer goes as the request\'s bytes, and says it varies by that', async () => {
  assert.ok(JSON.stringify(BIG).length > ZIPPED_MIN, 'the body is over the threshold');
  const gzip = answer(BIG, 'gzip, deflate');
  assert.equal(gzip.said.status, 200);
  assert.equal(gzip.said.headers['content-encoding'], 'gzip');
  assert.equal(gzip.said.headers.vary, 'Accept-Encoding');
  assert.equal(gzip.said.headers['content-type'], 'application/json; charset=utf-8', 'the type is as it always was');
  assert.equal(gzip.said.headers['cache-control'], 'no-store', 'the caching is as it always was');
  assert.equal(gzip.said.headers['content-length'], undefined, 'streamed, so no length');
  const bytes = await gzip.given;
  assert.equal(gunzipSync(bytes).toString('utf8'), JSON.stringify(BIG), 'and what it carries is the answer');

  const br = answer(BIG, 'br');
  assert.equal(br.said.headers['content-encoding'], 'br');
  assert.equal(brotliDecompressSync(await br.given).toString('utf8'), JSON.stringify(BIG));
});

test('a big answer to a request that accepts nothing goes as it is, still saying it varies', async () => {
  const plain = answer(BIG, null);
  assert.equal(plain.said.headers['content-encoding'], undefined);
  assert.equal(plain.said.headers.vary, 'Accept-Encoding', 'an identity ask may be a cache\'s: it varies just the same');
  assert.equal((await plain.given).toString('utf8'), JSON.stringify(BIG));
});

test('a small answer, and one with no request in the store, go as they always did', async () => {
  const small = answer({ ok: true }, 'gzip');
  assert.equal(small.said.headers['content-encoding'], undefined);
  assert.equal(small.said.headers.vary, undefined, 'under the threshold nothing varies');
  assert.deepEqual({ ...small.said.headers }, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  assert.equal((await small.given).toString('utf8'), '{"ok":true}');

  const stray = answer(BIG, 'gzip', false); // an error answer: no store, so no request, so no encoding
  assert.equal(stray.said.headers['content-encoding'], undefined);
  assert.equal((await stray.given).toString('utf8'), JSON.stringify(BIG));
});

