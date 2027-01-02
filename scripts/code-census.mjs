/**
 * The code census (handoff 4.7, goal 2): tracked code files by top directory, tests split from
 * sources, sizes in bytes — and the branch's own share of the whole. A file is the upstream's when
 * the `baseline` tree has it (`git cat-file -e baseline:<path>` is AGENTS.md's rule; the tree list
 * does the same in one call). Census counts tracked files only: build output and .dev are not code.
 *
 *   node scripts/code-census.mjs
 */
import { execFileSync } from 'node:child_process';
import { statSync } from 'node:fs';
import { relative, resolve, sep } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const CODE = /\.(mts|cts|tsx?|[cm]?js|py)$/;

const tracked = execFileSync('git', ['ls-files', '-z'], { cwd: ROOT }).toString('utf8').split('\0').filter(Boolean);
const upstream = new Set(execFileSync('git', ['ls-tree', '-r', '--name-only', '-z', 'baseline'], { cwd: ROOT })
  .toString('utf8').split('\0').filter(Boolean));

/* a test file the way every suite here names them */
const isTest = (file) => /(^|[./\\-])(test|spec)\.?[mx]?[jt]s$|\.test\.|\.spec\./.test(file);

const dirs = new Map(); // top two path segments → counts
for (const file of tracked) {
  if (!CODE.test(file)) continue;
  const rel = file.replaceAll('\\', '/'); /* git paths are ROOT-relative with forward slashes */
  const parts = rel.split('/');
  const dir = parts.length >= 2 ? `${parts[0]}/${parts[1]}` : parts[0];
  const row = dirs.get(dir) ?? { own: { files: 0, bytes: 0 }, upstream: { files: 0, bytes: 0 }, tests: 0, testBytes: 0 };
  let size = 0;
  try { size = statSync(resolve(ROOT, file)).size; } catch { continue; }
  const side = upstream.has(rel) ? 'upstream' : 'own';
  row[side].files += 1;
  row[side].bytes += size;
  if (isTest(rel)) { row.tests += 1; row.testBytes += size; }
  dirs.set(dir, row);
}

const mb = (n) => `${(n / (1 << 20)).toFixed(2)} MB`;
const pad = (s, n) => String(s).padEnd(n);
console.log(`${pad('directory', 30)}${pad('own', 12)}${pad('upstream', 12)}${pad('origin', 10)}tests of the dir`);
let all = { files: 0, bytes: 0 }, own = { files: 0, bytes: 0 };
for (const [dir, row] of [...dirs.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
  const flag = row.own.files && row.upstream.files ? 'mixed' : row.own.files ? 'own' : 'upstream';
  console.log(`${pad(dir, 30)}${pad(`${row.own.files} / ${mb(row.own.bytes)}`, 12)}${pad(`${row.upstream.files} / ${mb(row.upstream.bytes)}`, 12)}${pad(flag, 10)}${row.tests} (${mb(row.testBytes)})`);
  all.files += row.own.files + row.upstream.files;
  all.bytes += row.own.bytes + row.upstream.bytes;
  own.files += row.own.files;
  own.bytes += row.own.bytes;
}
console.log(`${pad('total', 30)}${pad(`${own.files} / ${mb(own.bytes)}`, 12)}${pad(`${all.files - own.files} / ${mb(all.bytes - own.bytes)}`, 12)}`);
console.log(`own share of code-class bytes: ${(100 * own.bytes / all.bytes).toFixed(2)}% (target ≤ 7%)`);
