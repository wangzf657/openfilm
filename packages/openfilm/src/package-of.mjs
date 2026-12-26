// @ts-check
/**
 * The npm package a stdio server's command runs, when a plugin's `local.integrity` names its checksum (the mcp.json
 * runs `npx -y <name>@<exact version>`, as any agent would): the app fetches that one package, keeps it only when it
 * is that one, and runs it on the Node it has, so the person needs no Node.js.
 *
 * B6 (2026-12-26): the local-connector module it lived in went with the desktop's connector programs; what plugin-check
 * holds a declared `integrity` to stays here, on its own.
 */

/** `<name>@<exact version>`: a package at one version, no range. */
const PACKAGE = /^((?:@[a-z0-9][a-z0-9._-]{0,99}\/)?[a-z0-9][a-z0-9._-]{0,99})@(\d{1,6}\.\d{1,6}\.\d{1,6}(?:-[0-9A-Za-z.-]{1,60})?)$/;

/** @typedef {{ name: string, version: string, integrity: string, args?: string[] }} NpmPackage */

/**
 * The npm package a server's command runs. Undefined: it is run as its command says.
 * @param {{ command: string, args?: string[] }} server @param {string | undefined} integrity @returns {NpmPackage | undefined}
 */
export function packageOf(server, integrity) {
  if (!integrity || server.command !== 'npx') return undefined;
  const args = server.args ?? [];
  const at = args.findIndex((a) => !a.startsWith('-'));
  const [, name, version] = PACKAGE.exec(args[at] ?? '') ?? [];
  return name && version ? { name, version, integrity, args: args.slice(at + 1) } : undefined;
}
