/**
 * The node and python processes whose command line says openfilm — what the smoke (`start.mjs --smoke`) must not
 * leave running. Each is told by its pid, its parent, when it started and its entry file; never the rest of its
 * command line, where a Studio's key and the agent service's token ride (docs/phase0/02-facts.zh-CN.md).
 *
 * The listing is taken with a synchronous call: nothing this process serves may be asked meanwhile (the smoke asks
 * once its Studio is closed).
 */
import { spawnSync } from 'node:child_process';

/** The file a command line runs: the first word ending in a script's extension, quoted or bare. Empty when none. */
export function entryOf(/** @type {string} */ commandLine) {
  const m = /"([^"]+\.(?:mjs|cjs|js|py))"(?=\s|$)|(\S+\.(?:mjs|cjs|js|py))(?=\s|$)/.exec(commandLine);
  return m ? (m[1] ?? m[2]) : '';
}

/** Windows: asked of WMI; the command lines are read there, and only what is named of them comes back. */
const ASKED = String.raw`
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Get-CimInstance Win32_Process | Where-Object { $_.Name -match '^(node|python|pythonw|py)\.exe$' -and $_.CommandLine -match 'openfilm' } | ForEach-Object {
  $entry = ''
  if ($_.CommandLine -match '"([^"]+\.(mjs|cjs|js|py))"(\s|$)') { $entry = $Matches[1] }
  elseif ($_.CommandLine -match '(\S+\.(mjs|cjs|js|py))(\s|$)') { $entry = $Matches[1] }
  @{ pid = [int]$_.ProcessId; ppid = [int]$_.ParentProcessId; started = ([DateTimeOffset]$_.CreationDate).ToUnixTimeMilliseconds(); name = $_.Name; entry = $entry } | ConvertTo-Json -Compress
}`;

/** @typedef {{ pid: number, ppid: number, started: number, name: string, entry: string }} Stray */

/** @returns {Stray[]} @throws {Error} when PowerShell could not be asked */
function windows() {
  const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', Buffer.from(ASKED, 'utf16le').toString('base64')],
    { encoding: 'utf8', windowsHide: true, timeout: 60_000 });
  if (r.error || r.status !== 0) throw new Error(`the process list could not be read: ${r.error?.message ?? `powershell exit ${r.status}`}`);
  return r.stdout.split(/\r?\n/).filter((l) => l.startsWith('{')).map((l) => JSON.parse(l));
}

/**
 * `ps -axo pid=,ppid=,lstart=,command=` as the same rows: a line is "pid ppid <started, 24 characters> command".
 * @returns {Stray[]}
 */
export function parsePs(/** @type {string} */ text) {
  /** @type {Stray[]} */
  const rows = [];
  for (const line of text.split('\n')) {
    const m = /^\s*(\d+)\s+(\d+)\s+(.{24})\s+(.+)$/.exec(line);
    if (!m) continue;
    const command = m[4];
    const name = command.split(/\s/)[0].replace(/^.*[\\/]/, '').toLowerCase();
    if (!/^(node|python[\d.]*|pythonw[\d.]*)$/.test(name) || !/openfilm/i.test(command)) continue;
    rows.push({ pid: Number(m[1]), ppid: Number(m[2]), started: Date.parse(m[3]), name, entry: entryOf(command) });
  }
  return rows;
}

/** @returns {Stray[]} @throws {Error} when ps could not be asked */
function posix() {
  const r = spawnSync('ps', ['-axo', 'pid=,ppid=,lstart=,command='], { encoding: 'utf8', timeout: 60_000 });
  if (r.error || r.status !== 0) throw new Error(`the process list could not be read: ${r.error?.message ?? `ps exit ${r.status}`}`);
  return parsePs(r.stdout);
}

/** Those of `rows` started at or after `since` (ms), without the pids in `skip`. @returns {Stray[]} */
export const pick = (/** @type {Stray[]} */ rows, { since = 0, skip = [] } = {}) =>
  rows.filter((p) => p.started >= since && !skip.includes(p.pid));

/**
 * The processes of this machine whose command line says openfilm, started since `since` (ms) and not among `skip`
 * (the caller's own). @param {{ since?: number, skip?: number[] }} [options] @returns {Promise<Stray[]>}
 */
export async function strays({ since = 0, skip = [] } = {}) {
  return pick(process.platform === 'win32' ? windows() : posix(), { since, skip });
}
