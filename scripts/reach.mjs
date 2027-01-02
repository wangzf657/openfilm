/**
 * Reachability: from the edition's entries, which files of the kept directories does nothing import.
 * Parsed with the `typescript` package — no multiline-import regexes. Output: the unreached whole files, one per
 * line, and a second list of files only their own tests reach (candidates, their tests die with them). A file
 * loaded at run time by its path (a plugin's `ui` page, a worker) is not seen here: check before deleting.
 *
 *   node scripts/reach.mjs --roots packages/openfilm/src packages/openfilm/studio apps/desktop plugins/film plugins/cut
 *
 * Entries: the kernel's CLI, the Studio server, the Studio UI, the shell and the chat, every kept
 * plugin's plugin.json `run`/`server.mjs` files, and the web edition's own two (start.mjs, the
 * plugin's server.mjs). Resolution covers relative paths, `#` subpath imports, the workspace
 * packages' `exports` maps (openfilm/…, @openfilm/…), and the `@/` alias the shell and the chat use.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { createRequire } from 'node:module';

const ROOT = resolve(import.meta.dirname, '..');
/* typescript is a devDependency of the desktop app (its tsc): resolve it from there, pnpm's tree is strict */
const require_ = createRequire(join(ROOT, 'apps', 'desktop', 'package.json'));
const ts = require_('typescript');

const args = process.argv.slice(2);
const rootsAt = args.indexOf('--roots');
const roots = rootsAt >= 0 ? args.slice(rootsAt + 1).map((r) => resolve(ROOT, r)) : [
  resolve(ROOT, 'packages/openfilm/src'),
  resolve(ROOT, 'packages/openfilm/studio'),
  resolve(ROOT, 'apps/desktop'),
  resolve(ROOT, 'plugins/film'),
  resolve(ROOT, 'plugins/cut'),
];

/* ── workspace packages: name → { dir, exports, imports } ─────────────────────── */
const workspaces = new Map();
for (const base of ['packages', 'apps', 'plugins']) {
  const dir = join(ROOT, base);
  if (!existsSync(dir)) continue;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const file = join(dir, entry.name, 'package.json');
    if (!existsSync(file)) continue;
    try {
      const manifest = JSON.parse(readFileSync(file, 'utf8'));
      if (manifest.name) workspaces.set(manifest.name, { dir: join(dir, entry.name), exports: manifest.exports ?? null, imports: manifest.imports ?? null });
    } catch { /* a broken manifest is not ours to fix here */ }
  }
}

/** The file a specifier points at from `fromFile`, every way this repo writes specifiers. */
function resolveSpec(specifier, fromFile) {
  if (specifier.startsWith('./') || specifier.startsWith('../')) return byFile(join(dirname(fromFile), specifier));
  if (specifier.startsWith('#')) {
    let dir = dirname(fromFile);
    for (;;) {
      const file = join(dir, 'package.json');
      if (existsSync(file)) {
        try {
          const imports = JSON.parse(readFileSync(file, 'utf8')).imports;
          const hit = imports?.[specifier] ?? imports?.[specifier.replace(/\/[^/]+$/, '/*')?.replace(/^([^*]+)$/, '$1')];
          if (typeof hit === 'string') return byFile(join(dir, hit));
        } catch { /* not ours */ }
      }
      const up = dirname(dir);
      if (up === dir) return null;
      dir = up;
    }
  }
  const [name, ...rest] = specifier.split('/');
  const isScoped = name.startsWith('@');
  const pkg = isScoped ? `${name}/${rest.shift()}` : name;
  const sub = isScoped ? rest.join('/') : rest.join('/');
  const space = workspaces.get(pkg);
  if (space) {
    if (sub === '' || sub === undefined) {
      const main = space.exports?.['.'] ?? space.exports?.['./index.mjs'] ?? space.exports?.types;
      return typeof main === 'string' ? byFile(join(space.dir, main)) : byFile(join(space.dir, 'index.mjs'));
    }
    const key = space.exports?.[`./${sub}`];
    if (typeof key === 'string') return byFile(join(space.dir, key));
    /* wildcards in the exports map ("./studio-ui/*": "./studio/ui/src/*") */
    for (const [pattern, target] of Object.entries(space.exports ?? {})) {
      if (!pattern.includes('*')) continue;
      const [head, tail] = pattern.slice(2).split('*');
      if (sub.startsWith(head) && sub.endsWith(tail ?? '')) {
        const star = sub.slice(head.length, sub.length - (tail ?? '').length);
        const hit = String(target).replace(/\*/, star);
        return byFile(join(space.dir, hit));
      }
    }
    /* no exports entry: the file by its path (plugins do this) */
    return byFile(join(space.dir, sub));
  }
  /* the `@/` alias is the importing file's own tree (apps/desktop/shell/vite.config.ts twoTrees, the
     same as Studio UI's own vite.config.ts): a chat file gets the chat's copy, anything else Studio UI's */
  if (specifier.startsWith('@/')) {
    const under = specifier.slice(2);
    const chatOwn = fromFile.includes(`${sep}apps${sep}desktop${sep}chat${sep}`);
    return byFile(join(ROOT, chatOwn ? 'apps/desktop/chat/src' : 'packages/openfilm/studio/ui/src', under))
      ?? byFile(join(ROOT, 'packages/openfilm/studio/ui/src', under))
      ?? byFile(join(ROOT, 'apps/desktop/chat/src', under));
  }
  return null; // a dependency outside the repo
}

const TRIES = ['', '.mjs', '.js', '.ts', '.tsx', '.jsx', '/index.mjs', '/index.js', '/index.ts', '/index.tsx'];
function byFile(target) {
  const swap = target.replace(/\.(m|c)?js$/, '').replace(/\.jsx?$/, '');
  const alt = [target, swap + '.ts', swap + '.tsx', swap + '.mts'].filter(Boolean);
  for (const try_ of [...target.endsWith('/') ? [target + 'index.mjs', target + 'index.ts'] : alt, ...TRIES.map((t) => (t === '' ? target : swap === target ? target + t : swap + t))]) {
    try { if (statSync(try_).isFile()) return resolve(try_); } catch { /* the next */ }
  }
  return null;
}

/* ── the sources: every code file under the roots ─────────────────────────────── */
const SKIP_PARTS = new Set(['node_modules', 'dist', '.dev', 'vendor', 'build', 'extension', 'fixtures', 'library', 'rust']);
const isTest = (file) => /(^|[./\\-])(test|spec)\.?[mx]?[jt]s$|\.test\.|\.spec\./.test(file);
function sourcesUnder(dir) {
  const found = [];
  const walk = (at) => {
    let entries;
    try { entries = readdirSync(at, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      if (e.name.startsWith('.') && e.name !== '.well-known') continue;
      if (SKIP_PARTS.has(e.name)) continue;
      const full = join(at, e.name);
      if (e.isDirectory()) walk(full);
      else if (/\.(m|c)?[jt]sx?$/.test(e.name) && !e.name.endsWith('.d.ts')) found.push(resolve(full));
    }
  };
  walk(dir);
  return found;
}

/* ── entries ──────────────────────────────────────────────────────────────────── */
function entries() {
  const list = [
    join(ROOT, 'packages/openfilm/bin/openfilm.mjs'),
    join(ROOT, 'packages/openfilm/studio/server/server.mjs'),
    join(ROOT, 'packages/openfilm/studio/ui/src/main.tsx'),
    join(ROOT, 'apps/desktop/shell/main.tsx'),
    join(ROOT, 'apps/desktop/chat/src/mount.tsx'),
    join(ROOT, 'apps/web-host/start.mjs'),
    join(ROOT, 'plugins/web-host/server.mjs'),
    /* the two build configs are loaded by vite by convention; their graphs (workbenches.ts, the
       chat's scoped styles) exist only through them */
    join(ROOT, 'packages/openfilm/studio/ui/vite.config.ts'),
    join(ROOT, 'apps/desktop/shell/vite.config.ts'),
  ].filter((f) => existsSync(f));
  for (const [name, space] of workspaces) {
    if (!name.startsWith('@openfilm/') || !space.dir.includes(`${sep}plugins${sep}`)) continue;
    const manifest = join(space.dir, 'plugin.json');
    if (!existsSync(manifest)) continue;
    /* every file path the plugin's manifest names (the actions' `run` files), and its server.mjs */
    const strings = JSON.parse(readFileSync(manifest, 'utf8'));
    const collect = (node) => {
      /* a `run` value names its file and the action on it (`actions.mjs#look`): the file before the # */
      if (typeof node === 'string') {
        const [file] = node.split('#');
        if (/\.(m|c)?[jt]sx?$/.test(file) && !file.includes('*')) { const hit = byFile(join(space.dir, file)); if (hit) list.push(hit); }
      }
      else if (Array.isArray(node)) node.forEach(collect);
      else if (node && typeof node === 'object') Object.values(node).forEach(collect);
    };
    collect(strings);
    const server = join(space.dir, 'server.mjs');
    if (existsSync(server)) list.push(server);
    /* the page module's source: page-module.mjs builds `<plugin>/ui.js` from `src/index.tsx` (or the
       `./page` export's source, film) and Studio loads the built module by URL at run time
       (surfaces.tsx's and projectDeliveries.ts's vite-ignored dynamic imports) — invisible to a
       static walk from the other entries, so named here */
    for (const page of ['src/index.tsx', 'src/index.ts']) {
      const source = join(space.dir, page);
      if (existsSync(source)) { list.push(source); break; }
    }
  }
  /* the workbench build's shared entries (studio/ui/workbenches.ts's SHARED and workbenchInputs()):
     the public modules a kept plugin's page names (`openfilm/studio`, `openfilm/studio/react|ui|base`,
     `openfilm/make`, `openfilm/color`) are entries of their own in that build, and the walk cannot
     read them out of the TS map */
  for (const shared of [
    'packages/openfilm/studio/ui/src/studio/index.ts',
    'packages/openfilm/studio/ui/src/studio/react.ts',
    'packages/openfilm/studio/ui/src/studio/ui.ts',
    'packages/openfilm/studio/ui/src/studio/base.ts',
    'packages/openfilm/studio/ui/src/lib/make.ts',
    'packages/openfilm/src/color/index.mjs',
  ]) {
    const file = join(ROOT, shared);
    if (existsSync(file)) list.push(file);
  }
  return list;
}

/* ── the import walk ──────────────────────────────────────────────────────────── */
const specifiersOf = (source, file) => {
  const out = [];
  const visit = (node) => {
    if (ts.isImportDeclaration(node) || (ts.isExportDeclaration(node) && node.moduleSpecifier)) {
      const text = ts.isStringLiteral(node.moduleSpecifier) ? node.moduleSpecifier.text : undefined;
      if (text) out.push(text);
    } else if (ts.isCallExpression(node)
      && ((ts.isIdentifier(node.expression) && node.expression.text === 'require') || node.expression.kind === ts.SyntaxKind.ImportKeyword)
      && node.arguments.length && ts.isStringLiteral(node.arguments[0])) {
      out.push(node.arguments[0].text);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return out;
};

const reached = new Set(entries());
const reachedBy = new Map(); // file → count of importer kinds (code / test)
const queue = [...reached];
const seen = new Set(queue);
while (queue.length) {
  const file = queue.shift();
  let source;
  try { source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS); }
  catch { continue; }
  for (const spec of specifiersOf(source, file)) {
    const target = resolveSpec(spec, file);
    if (!target || reached.has(target)) continue;
    reached.add(target);
    (reachedBy.set(target, isTest(file) ? 'test' : 'code'), queue.push(target));
  }
}

/* ── the verdict ──────────────────────────────────────────────────────────────── */
const all = roots.flatMap(sourcesUnder);
const dead = [], testOnly = [];
for (const file of all) {
  if (!reached.has(file) && !isTest(file)) dead.push(file);
  else if (!reached.has(file) && isTest(file)) testOnly.push(file);
  else if (reachedBy.get(file) === 'test' && !isTest(file)) testOnly.push(file);
}
const rel = (f) => relative(ROOT, f).replaceAll(sep, '/');
const say = (title, list) => {
  if (!list.length) { console.log(`# ${title}: none`); return; }
  console.log(`# ${title} (${list.length}):`);
  for (const f of [...list].sort()) console.log(rel(f));
};
say('unreached by anything', dead);
say('reached only by tests (their tests die with them)', testOnly);

/* --strict: every unreached file must sit in docs/reach-known.txt (path plus an evidence-backed
   reason: loaded by path, a worker, build tooling…) — an unexplained one fails the gate (handoff 4.7:
   the fifth gate). Test files and test-only-reached sources are the runner's business, not this gate's. */
if (args.includes('--strict')) {
  const knownAt = join(ROOT, 'docs', 'reach-known.txt');
  const known = new Set(
    existsSync(knownAt)
      ? readFileSync(knownAt, 'utf8').split('\n')
          .map((l) => l.trim()).filter((l) => l && !l.startsWith('#'))
          .map((l) => l.split(/\s+/)[0])
      : [],
  );
  const unexplained = dead.filter((f) => !known.has(rel(f)));
  if (unexplained.length) {
    console.error(`# strict: ${unexplained.length} unreached file(s) not in docs/reach-known.txt:`);
    for (const f of unexplained.sort()) console.error(rel(f));
    process.exit(1);
  }
  console.log('# strict: ok');
}
