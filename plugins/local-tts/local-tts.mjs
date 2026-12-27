// @ts-check
/**
 * The voices already on this computer: voice-over with no key, no account and no network. Windows speaks through its
 * System.Speech (SpeechSynthesizer), asked over PowerShell, where the engine and its installed voices live; the WAV it
 * writes is read back for its length, the same as a cloud's.
 *
 * A machine has few voices (Windows ships a handful, by its own locales) and says a whole line at once, so there are
 * no word timings: Studio spreads the words over the line, the same as with Azure. macOS and Linux have engines of
 * their own; they are to come (the web edition's plan C10 takes Windows first, where it runs).
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { clamp, landing, needed, notes, number, service, text, wavSeconds } from 'openfilm/service';

/** @typedef {import('openfilm/service').Provider} Provider */

const NAME = 'Local voices';
const ONLY_WINDOWS = `${NAME} speaks on Windows for now (its System.Speech voices); macOS and Linux are to come.`;
/** A listing comes back at once; a spoken line can take a while. */
const LIST_WAIT = 20_000, SAY_WAIT = 4 * 60_000;

/** The scripts, ASCII only: the words themselves go over as UTF-8 files, so no quoting reaches PowerShell. */
const SCRIPTS = {
  list: `$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.Speech
$s = New-Object System.Speech.Synthesis.SpeechSynthesizer
$all = @()
foreach ($v in $s.GetInstalledVoices()) {
  $i = $v.VoiceInfo
  $lang = ''
  if ($i.Culture) { $lang = $i.Culture.Name }
  $all += [ordered]@{ id = $i.Name; name = $i.Name; description = $i.Description; gender = [string]$i.Gender; language = $lang }
}
ConvertTo-Json -InputObject @($all) -Compress -Depth 3
$s.Dispose()
`,
  say: `param([string]$TextFile, [string]$Voice, [string]$Out)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.Speech
$s = New-Object System.Speech.Synthesis.SpeechSynthesizer
try {
  $s.SelectVoice($Voice)
  $s.SetOutputToWaveFile($Out)
  $s.Speak([System.IO.File]::ReadAllText($TextFile, [System.Text.Encoding]::UTF8))
} finally {
  $s.Dispose()
}
`,
};

/**
 * One PowerShell script, run to its end or said plainly. The script file sits in a folder of its own and is removed
 * after; `-File` keeps every path out of the command line's quoting.
 */
function runScript(/** @type {keyof typeof SCRIPTS} */ script, /** @type {string[]} */ argv, /** @type {number} */ wait) {
  if (process.platform !== 'win32') throw new Error(ONLY_WINDOWS);
  const dir = mkdtempSync(join(tmpdir(), 'openfilm-local-tts-'));
  try {
    const file = join(dir, `openfilm-${script}.ps1`);
    writeFileSync(file, SCRIPTS[script], 'utf8');
    const run = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', file, ...argv],
      { encoding: 'buffer', timeout: wait, windowsHide: true, maxBuffer: 4 << 20 });
    if (run.signal) throw new Error(`${NAME} took more than ${Math.round(wait / 1000)} s: split the line into shorter ones.`);
    if (run.error) throw new Error(`${NAME} could not start PowerShell: ${run.error.message}`);
    if (run.status !== 0) {
      const said = (run.stderr?.toString('utf8') ?? '').split(/\r?\n/).filter((l) => l && !/^\s*\+\s+(CategoryInfo|FullyQualifiedErrorId)/.test(l));
      throw new Error(`${NAME}: ${said.slice(0, 4).join(' ').trim() || `PowerShell exited ${run.status}`}`);
    }
    return run.stdout ?? Buffer.alloc(0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** The listed voices, shaped as a `voice` run says them: the voice's id is its own name in System.Speech. */
function parseVoices(/** @type {Uint8Array} */ stdout) {
  const listed = JSON.parse(new TextDecoder('utf8').decode(stdout) || '[]');
  return (Array.isArray(listed) ? listed : [listed]).map((/** @type {any} */ v) => {
    const sex = text(v.gender).toLowerCase();
    return {
      voiceId: text(v.id) ?? '',
      name: text(v.name) || text(v.id) || '',
      language: text(v.language) || null,
      gender: sex === 'male' ? 'm' : sex === 'female' ? 'f' : null,
      description: text(v.description) || null,
    };
  }).filter((/** @type {{ voiceId: string }} */ v) => v.voiceId);
}

/** The voices installed on this machine. */
function voices() {
  return parseVoices(runScript('list', [], LIST_WAIT));
}

/** A line, spoken into a WAV in a folder of its own (16 kHz, 16 bits, mono), read back as bytes. */
function speak(/** @type {string} */ voice, /** @type {string} */ said) {
  const dir = mkdtempSync(join(tmpdir(), 'openfilm-local-tts-'));
  try {
    const textFile = join(dir, 'line.txt'), wav = join(dir, 'line.wav');
    writeFileSync(textFile, said, 'utf8');
    runScript('say', ['-TextFile', textFile, '-Voice', voice, '-Out', wav], SAY_WAIT);
    if (!existsSync(wav)) throw new Error(`${NAME} wrote no sound with the voice "${voice}".`);
    return new Uint8Array(readFileSync(wav));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** @type {Provider} */
const definition = {
  id: 'local-tts',
  name: NAME,
  env: '',
  /* it takes no key, so none goes anywhere */
  key: { hosts: [] },
  keysUrl: '',
  /* local Windows voices take no account, so there is no page to top one up at */
  billingUrl: '',
  verbs: ['voice', 'tts'],
  keyless: true,
  async run(verb, args) {
    if (process.platform !== 'win32') throw new Error(ONLY_WINDOWS);
    if (verb === 'voice') {
      const limit = clamp(Math.round(number(args.limit) ?? 5), 1, 100);
      const language = text(args.language).toLowerCase();
      const gender = text(args.gender).toLowerCase().slice(0, 1);
      const prompt = text(args.prompt).toLowerCase();
      const said = [];
      const match = (/** @type {ReturnType<typeof parseVoices>[number]} */ v) =>
        [v.voiceId, v.name, v.language, v.description].some((field) => text(field).toLowerCase().includes(prompt));
      const all = voices();
      let found = all.filter((v) => !prompt || match(v));
      if (prompt && !found.length) { found = all; said.push(`no voice matched "${prompt}"; these are the ones the machine has`); }
      const list = found.filter((v) => (!language || (v.language ?? '').toLowerCase().startsWith(language)) && (!gender || v.gender === gender));
      return { files: [], index: [], receipt: { provider: 'local-tts', voices: list.slice(0, limit), ...notes(said) } };
    }
    if (verb === 'tts') {
      const voice = needed(args, 'voice');
      const said = needed(args, 'text');
      const path = landing('audio/vo', args.out, 'wav');
      const bytes = speak(voice, said);
      const dur = wavSeconds(bytes);
      return {
        files: [{ path, bytes }],
        index: [{ src: path, kind: 'audio', ...(dur !== null ? { dur } : {}), text: said, voice, from: { mode: 'synth', text: said, voice, provider: 'local-tts' } }],
        receipt: { provider: 'local-tts', src: path, dur, voice, ...notes(['The voice on this machine speaks a whole line at once: no word timings, the subtitles spread the words over the line']) },
      };
    }
    throw new Error(`${NAME} does not do ${verb}.`);
  },
};

export default service(definition);
export { parseVoices };
