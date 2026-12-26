// Which test files no test command names. A test file runs when a pattern has it under it: one of a workspace
// package's `test` script (the root's `pnpm test` is each of them in turn), one of scripts/ci-quick.mjs, or pytest's
// (the Python service: its testpaths, else its default discovery under the package). The rest are listed — a test
// nothing runs stopped guarding what it tests — and the check fails on them, outside the folders ELSEWHERE names.
//
//   node scripts/test-cover.mjs
//
// A folder under ELSEWHERE is run another way, said there; the check passes over what is under it while the line
// stands, and says when nothing is any more.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { covers } from './removed-check.mjs';
import { quickTests } from './ci-quick.mjs';

const ROOT = resolve(import.meta.dirname, '..');
const WORKSPACES = ['packages', 'apps', 'plugins', 'e2e'];
/** Test files no command here runs, and why: a folder, and what runs its tests instead (empty: every test file is under a command). */
export const ELSEWHERE = {};

/** What a `test` script hands to node --test: its words with a glob in them, or naming a test file. */
export const patternsOf = (script = '') => (script.match(/"[^"]+"|'[^']+'|\S+/g) ?? [])
  .map((word) => word.replace(/^["']|["']$/g, ''))
  .filter((word) => !word.startsWith('-') && (/[*?]/.test(word) || /\.(test|spec)\.(mjs|cjs|js|ts|tsx)$/.test(word)));

/** The folders of a workspace kind that are packages: the kind itself when it is one (e2e), else each of its own — a package.json or a pyproject.toml makes one. */
function packagesOf(root, base) {
  const is = (dir) => existsSync(join(root, dir, 'package.json')) || existsSync(join(root, dir, 'pyproject.toml'));
  if (is(base)) return [base];
  try {
    return readdirSync(join(root, base), { withFileTypes: true }).filter((e) => e.isDirectory() && is(`${base}/${e.name}`)).map((e) => `${base}/${e.name}`);
  } catch { return []; } // no such kind here
}

/** pytest's testpaths where a package's pyproject.toml names them: the folder, and the paths as written. */
export function pytestPaths(text) {
  const section = text.split(/^\[tool\.pytest\.ini_options\]\s*$/m)[1]?.split(/^\[/m)[0] ?? '';
  return /testpaths\s*=\s*\[([^\]]*)\]/.exec(section)?.[1].match(/"[^"]+"|'[^']+'/g)?.map((p) => p.slice(1, -1)) ?? null;
}

/** The patterns that run tests, each with the folder it is read from ('' for the root). @param {string} root */
export function patterns(root = ROOT) {
  /** @type {{ dir: string, pattern: string }[]} */
  const all = [];
  for (const base of WORKSPACES) {
    for (const dir of packagesOf(root, base)) {
      /** @type {any} */
      let pkg = null;
      try { pkg = JSON.parse(readFileSync(join(root, dir, 'package.json'), 'utf8')); } catch { /* unreadable: named by no pattern */ }
      for (const pattern of patternsOf(pkg?.scripts?.test)) all.push({ dir, pattern });
      /* the Python service's tests: where pytest is told to look, else wherever under the package it looks by default */
      let testpaths = null;
      try { testpaths = pytestPaths(readFileSync(join(root, dir, 'pyproject.toml'), 'utf8')); } catch { /* no pyproject */ }
      for (const path of testpaths ?? ['']) {
        for (const name of ['test_*.py', '*_test.py']) all.push({ dir, pattern: path ? `${path}/**/${name}` : `**/${name}` });
      }
    }
  }
  for (const pattern of quickTests(undefined)) all.push({ dir: '', pattern }); // ci-quick.mjs names them from the root
  return all;
}

/** Whether `file` (from the repo's root) is under a pattern read from `dir`. */
export const under = ({ dir, pattern }, file) => file.startsWith(dir ? `${dir}/` : '') && covers(pattern, file.slice(dir ? dir.length + 1 : 0));

/** The test files under none of the patterns. */
export const uncovered = (files, all) => files.filter((file) => !all.some((p) => under(p, file)));

/** A file under one of the folders run another way. */
const elsewhere = (file) => Object.keys(ELSEWHERE).find((folder) => file.startsWith(folder));

/** The repo's test files, as git tracks them: `*.test.*`/`*.spec.*` scripts, pytest's `test_*.py` and `*_test.py`. */
export const testFiles = (root = ROOT) => execFileSync('git', ['ls-files'], { cwd: root, encoding: 'utf8' }).split('\n')
  .filter((file) => /\.(test|spec)\.(mjs|cjs|js|ts|tsx)$/.test(file) || /(^|\/)(test_[^/]*|[^/]*_test)\.py$/.test(file));

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const files = testFiles();
  const bare = uncovered(files, patterns());
  const loose = bare.filter((file) => !elsewhere(file));
  console.log(`test-cover: ${files.length} test files, ${files.length - bare.length} under a test command, ${bare.length - loose.length} run another way`);
  for (const [folder, why] of Object.entries(ELSEWHERE)) {
    const here = bare.filter((file) => file.startsWith(folder)).length;
    console.log(here ? `  ${folder}: ${here} run another way — ${why}` : `  ${folder}: nothing under it any more, the line can go`);
  }
  if (loose.length) {
    console.log(`Under no test command (${loose.length}):\n${loose.map((file) => `  ${file}`).join('\n')}`);
    process.exitCode = 1;
  }
}
