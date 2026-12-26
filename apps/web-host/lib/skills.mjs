/**
 * The skills the chat's composer and the Skills button show (apps/desktop/src/skills-ipc.mjs over HTTP; C2). The
 * same answers as the desktop's IPC handlers, the transport swapped for functions the plugin's routes call: the
 * person's own skills live where `openfilm/skills` puts them (`mySkillsDir`), adding from an address fetches beside
 * them, and a folder dropped on this machine is out of a browser's reach — the dialog words are answered
 * `cancelled`.
 *
 * What the browser edition does not have, said by leaving it out rather than showing it broken (C2): the skills of
 * plugins that need an MCP server or an outside command line (the connectors, Blender, DaVinci Resolve, 剪映…) are
 * not in the list this round — no MCP (the master plan 0.3), so nothing shows as usable that is not.
 *
 * The agent's own skills (`own`) are none in the web edition: its one agent is OpenFilm's own (Python, deepagents),
 * which reads OpenFilm's catalogue from its context, not a terminal's skills folder.
 */
import { mkdirSync } from 'node:fs';
import { isAbsolute, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { skillStore } from './agent-skills.mjs';

const require = createRequire(import.meta.url);
/* by their file URLs: import() takes no Windows path (`D:\…`) */
const lib = () => import(pathToFileURL(require.resolve('openfilm/skills')).href);
const cli = () => import(pathToFileURL(require.resolve('openfilm/skills-cli')).href);
const plugins = () => import(pathToFileURL(require.resolve('openfilm/plugins')).href);

/** A skill as the page shows it: by the name the agent is given it by (`as`, agentNames), and its uid. */
const shown = (s) => ({ name: s.as ?? s.name, uid: s.uid, description: s.description, source: s.source, folder: s.folder, scripts: s.scripts ?? [], ...(s.over ? { over: s.over } : {}), ...(s.shown ? { shown: s.shown } : {}) });

/**
 * @param {{ projects: () => Promise<string[]>, dataDir: string, mine: string, prefsHome?: string,
 *           log?: (line: string) => void }} opts
 *   `projects`: Studio's project folders (the plugin's listProjects); `mine`: the person's own skills folder
 *   (openfilm/skills mySkillsDir); `prefsHome`: the home whose prefs say which skills are turned off.
 */
export function createSkills({ projects, dataDir, mine, prefsHome, log = () => {} }) {
  const store = skillStore(dataDir);
  /* adding from an address or a folder: looked at, then kept or let go; each waiting by its id */
  const waiting = new Map();
  let known = new Set();
  const project = async (path) => {
    if (typeof path !== 'string' || !path) return null;
    const want = resolve(path);
    if (!known.has(want)) known = new Set((await projects()).map((p) => resolve(p)));
    if (!known.has(want)) throw new Error('not a project of Studio\'s');
    return want;
  };
  /** OpenFilm's skills for a project, minus those whose plugin needs an MCP server or a command line. */
  const offered = async (cwd) => {
    const { offeredSkills } = await lib();
    const all = await offeredSkills({ project: cwd, mine, ...(prefsHome ? { home: prefsHome } : {}) });
    const out = new Set((await plugins()).PLUGINS.filter((p) => p.mcpServers || p.commandLine).flatMap((p) => p.skills));
    const keep = (/** @type {{ name?: string }} */ s) => !s.name || !out.has(s.name);
    return { ...all, named: all.named.filter(keep), given: all.given.filter(keep), core: all.core.filter(keep), usable: all.usable.filter(keep) };
  };

  return {
    list: async (path, agent) => ({
      openfilm: (await offered(await project(path))).usable.map(shown),
      own: { agent, filtered: true, skills: [] },
      mine,
    }),
    texts: async (path, agent, names) => {
      const cwd = await project(path);
      const { asRun, readSkill, skillText } = await lib();
      const wanted = Array.isArray(names) ? names.filter((n) => typeof n === 'string') : [];
      const openfilm = new Map((await offered(cwd)).named.map((s) => [s.as, s]));
      return wanted.flatMap((name) => {
        const skill = openfilm.get(name);
        return skill ? [{ name, text: asRun(skillText(skill, 'app'), 'openfilm') }] : [];
      });
    },
    preview: async ({ url }) => {
      try {
        const address = String(url ?? '').trim();
        if (!/^https:\/\//i.test(address)) return { ok: false, error: 'Paste the https address of a skill on GitHub or GitLab.' };
        const { previewSkills } = await cli();
        const { staging, skills } = await previewSkills(address, { mine });
        const id = randomUUID();
        waiting.set(id, { staging });
        return { ok: true, id, skills: skills.map((s) => ({ name: s.name, description: s.description, scripts: s.scripts, size: s.size, replaces: s.replaces })) };
      } catch (e) {
        return { ok: false, error: e instanceof Error ? e.message : String(e) };
      }
    },
    previewFolder: async ({ folder }) => {
      /* a browser has no folder of this machine to drop: the dialog's words come back as cancelled */
      if (folder === null || folder === undefined) return { ok: false, cancelled: true };
      try {
        if (!isAbsolute(String(folder))) return { ok: false, error: 'Drop a folder that holds a SKILL.md.' };
        const { previewFolder } = await cli();
        const made = previewFolder(String(folder), { mine });
        const id = randomUUID();
        waiting.set(id, { folder: made.folder });
        return { ok: true, id, skills: made.skills.map((s) => ({ name: s.name, description: s.description, scripts: s.scripts, size: s.size, replaces: s.replaces })) };
      } catch (e) {
        return { ok: false, error: e instanceof Error ? e.message : String(e) };
      }
    },
    commit: async ({ id, covers }) => {
      const what = waiting.get(id);
      waiting.delete(id);
      if (!what) return { ok: false, error: 'Nothing is waiting to be added.' };
      try {
        if (covers != null && (typeof covers !== 'object' || Array.isArray(covers))) throw new Error('Invalid skill covers.');
        const kept = what.folder ? await (await lib()).addSkills(what.folder, { mine, covers }) : await (await cli()).commitSkills(what.staging, { mine, covers });
        return { ok: true, skills: kept.map(shown) };
      } catch (e) {
        return { ok: false, error: e instanceof Error ? e.message : String(e) };
      }
    },
    discard: async ({ id }) => {
      const what = waiting.get(id);
      waiting.delete(id);
      if (what?.staging) await (await cli()).discardSkills(what.staging, { mine });
      return { ok: true };
    },
    /** one of OpenFilm's skills turned on or off: every turn's context is built anew, nothing to push */
    allow: async ({ agent, name, allowed }) => {
      if (typeof agent !== 'string' || typeof name !== 'string' || !name) return { ok: false };
      store.setAllowed(agent, name, allowed === true);
      return { ok: true };
    },
    changed: async () => ({ ok: true }),
    /** the person's own skills folder, made when it is wanted (the desktop opens it in the file manager) */
    reveal: async () => {
      mkdirSync(mine, { recursive: true });
      return { ok: true, mine };
    },
    _log: log,
  };
}
