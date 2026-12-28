// The registry of what this branch removed from upstream, read against the tree (docs/removed-paths.txt).
// Lists the files deleted since the base that no line of the registry covers; exit 1 when there are any. Run after
// every batch of deletions (W0-4, W0-6) and on every upstream merge. The first half of phase 2's upstream
// difference report (W5-4).
//
//   node scripts/removed-check.mjs [--base <rev>]
//
// The base is where upstream was left: `git merge-base baseline HEAD`, unless given.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(import.meta.dirname, '..');
const REGISTRY = 'docs/removed-paths.txt';

/** The registry's lines: a path, a folder (`dir/`) or a glob, a space, and the class (architecture notes §3.1). */
export function readRegistry(text) {
  return text.split(/\r?\n/).flatMap((line, at) => {
    const said = line.trim();
    if (!said || said.startsWith('#')) return [];
    const m = /^(\S+)\s+(\S+)$/.exec(said);
    if (!m) throw new Error(`${REGISTRY}:${at + 1}: a line is a path, a space and a class, not "${said}"`);
    return [{ pattern: m[1], klass: m[2] }];
  });
}

/** Whether `path` is under a registry pattern: itself, a folder, or a glob (two stars and a slash cross folders or are none, two stars are anything, a star and a question mark are one name's characters). */
export function covers(pattern, path) {
  if (!/[*?]/.test(pattern)) return pattern.endsWith('/') ? path.startsWith(pattern) : pattern === path;
  const body = pattern.replace(/\*\*\/|\*\*|[.+^${}()|[\]\\*?]/g, (c) => c === '**/' ? '(?:.*/)?' : c === '**' ? '.*' : c === '*' ? '[^/]*' : c === '?' ? '[^/]' : `\\${c}`);
  const m = new RegExp(`^${body}`).exec(path);
  return !!m && (m[0].length === path.length || path[m[0].length] === '/'); // a folder's, or the file itself
}

/** Deleted paths no line covers, and lines under which nothing deleted lies (a typo, or what they named came back). */
export function against(deleted, lines) {
  return {
    missed: deleted.filter((path) => !lines.some(({ pattern }) => covers(pattern, path))),
    bare: lines.filter(({ pattern }) => !deleted.some((path) => covers(pattern, path))),
  };
}

/** The files git says were deleted between `base` and HEAD. */
export function deletedSince(base) {
  return execFileSync('git', ['diff', '--name-only', '--diff-filter=D', '-z', base, 'HEAD', '--'], { cwd: ROOT, encoding: 'utf8' })
    .split('\0').filter(Boolean);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const at = process.argv.indexOf('--base');
  const base = at > 0 && process.argv[at + 1]
    ? process.argv[at + 1]
    : execFileSync('git', ['merge-base', 'baseline', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim();
  const lines = readRegistry(readFileSync(resolve(ROOT, REGISTRY), 'utf8'));
  const deleted = deletedSince(base);
  const { missed, bare } = against(deleted, lines);
  console.log(`removed-check: ${deleted.length} deleted since ${base.slice(0, 8)}, ${deleted.length - missed.length} in ${REGISTRY}`);
  if (bare.length) console.log(`Registered, with nothing deleted under it (${bare.length}):\n${bare.map(({ pattern, klass }) => `  ${pattern} ${klass}`).join('\n')}`);
  if (missed.length) {
    console.log(`Deleted, and under no line of ${REGISTRY} (${missed.length}):\n${missed.map((path) => `  ${path}`).join('\n')}`);
    process.exitCode = 1;
  }
}
