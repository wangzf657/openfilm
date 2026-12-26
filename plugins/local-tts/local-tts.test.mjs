import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import local, { parseVoices } from './local-tts.mjs';

/** The real engine, where the plan runs it: Windows (PowerShell 5.1 ships with it). Elsewhere the tests stand down. */
const WINDOWS = process.platform === 'win32';
const POWERSHELL = WINDOWS
  && spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', '$PSVersionTable.PSVersion.Major'],
    { encoding: 'utf8', timeout: 30_000, windowsHide: true }).status === 0;

const ctx = () => ({ root: '/project', signal: new AbortController().signal, say: () => {}, read: async () => undefined });

test('the listed voices, out of PowerShell\'s JSON: an array of one stays one, a description in Chinese comes whole', () => {
  const listed = parseVoices(new TextEncoder().encode('[{"id":"Microsoft Huihui Desktop","name":"Microsoft Huihui Desktop","description":"Huihui","gender":"Female","language":"zh-CN"},{"id":"Microsoft David Desktop","name":"Microsoft David Desktop","description":"David","gender":"Male","language":"en-US"}]'));
  assert.deepEqual(listed, [
    { voiceId: 'Microsoft Huihui Desktop', name: 'Microsoft Huihui Desktop', language: 'zh-CN', gender: 'f', description: 'Huihui' },
    { voiceId: 'Microsoft David Desktop', name: 'Microsoft David Desktop', language: 'en-US', gender: 'm', description: 'David' },
  ]);
  const one = parseVoices(new TextEncoder().encode('{"id":"Microsoft Zira Desktop","name":"Microsoft Zira Desktop","description":"Zira","gender":"Female","language":"en-US"}'));
  assert.equal(one.length, 1);
  assert.equal(one[0].voiceId, 'Microsoft Zira Desktop');
  assert.deepEqual(parseVoices(new TextEncoder().encode('')), []);
  /* a voice of no name is dropped, not kept half */
  const junk = parseVoices(new TextEncoder().encode('[{"id":"","name":"X"}]'));
  assert.deepEqual(junk, []);
});

test('the voice list and a spoken line, the engine of this machine', { skip: !POWERSHELL }, async () => {
  const list = await local.run('voice', { limit: 100 }, ctx());
  assert.equal(list.files.length, 0);
  const voices = list.receipt.voices;
  assert.ok(Array.isArray(voices) && voices.length > 0, 'a Windows machine lists its installed voices');
  for (const v of voices) assert.ok(v.voiceId && v.name);

  const voice = voices.find((/** @type {{ language?: string | null }} */ v) => v.language === 'en-US')?.voiceId ?? voices[0].voiceId;
  const said = await local.run('tts', { out: 'line', text: 'OpenFilm, one two three.', voice }, ctx());
  assert.equal(said.files[0].path, 'assets/audio/vo/line.wav');
  const bytes = said.files[0].bytes;
  assert.ok(bytes.length > 1000, `the WAV is there (${bytes.length} bytes)`);
  assert.equal(Buffer.from(bytes.buffer, bytes.byteOffset, 4).toString('ascii'), 'RIFF');
  assert.equal(said.index[0].src, 'assets/audio/vo/line.wav');
  assert.equal(said.index[0].kind, 'audio');
  assert.ok(said.index[0].dur > 0, `its length is read from the file (${said.index[0].dur} s)`);
  assert.deepEqual(said.index[0].from, { mode: 'synth', text: 'OpenFilm, one two three.', voice, provider: 'local-tts' });
  assert.match(said.receipt.notes[0], /no word timings/);
});

test('a line in the person\'s own words is spoken whole, no word timings said', { skip: !POWERSHELL }, async () => {
  const voices = (await local.run('voice', {}, ctx())).receipt.voices;
  const voice = voices[0].voiceId;
  const said = await local.run('tts', { out: '中文也可以', text: '你好，这是本机的声音。', voice }, ctx());
  assert.equal(said.files[0].path, 'assets/audio/vo/中文也可以.wav');
  assert.ok(said.files[0].bytes.length > 1000);
});

test('a line without its voice or its words is asked for, where it is asked', { skip: !POWERSHELL }, async () => {
  await assert.rejects(local.run('tts', { out: 'x' }, ctx()), /--voice is required/);
  const voices = (await local.run('voice', {}, ctx())).receipt.voices;
  await assert.rejects(local.run('tts', { out: 'x', voice: voices[0].voiceId }, ctx()), /--text is required/);
  await assert.rejects(local.run('sts', {}, ctx()), /does not do sts/);
});

test('the filters work as Azure\'s do: language, gender, and a prompt that matches nothing says so', { skip: !POWERSHELL }, async () => {
  const list = (await local.run('voice', { language: 'xx-YY', gender: 'f', limit: 100 }, ctx())).receipt.voices;
  assert.deepEqual(list, [], 'a locale no machine has leaves none');
  const byGender = (await local.run('voice', { gender: 'm', limit: 100 }, ctx())).receipt.voices;
  for (const v of byGender) assert.equal(v.gender, 'm');
  const missed = await local.run('voice', { prompt: 'no-such-voice-xyz', limit: 100 }, ctx());
  assert.ok(missed.receipt.voices.length > 0, 'the machine\'s own voices are offered instead');
  assert.match(missed.receipt.notes[0], /no voice matched/);
});
