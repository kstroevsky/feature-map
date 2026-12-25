// @ts-check
// The project's documents and source files, as the code being read has them. A branch belongs to one repository: when
// the app has one of its own inside the project, only that part is read on the branch, and the rest where it is.

import fs from "node:fs";
import path from "node:path";
import { rel } from "./canvas.mjs";
import { CODE_EXT, DOC_EXT } from "./code-view.mjs";
import { MARKER, inside, isOwnMap } from "./paths.mjs";

/** @typedef {import("./types.js").CodeView} CodeView */
/** @typedef {import("./types.js").WorkspaceConfig} WorkspaceConfig */

export const SKIP_DIRS = new Set([
  "node_modules",
  ".git",
  ".hg",
  "dist",
  "build",
  "out",
  "output",
  "coverage",
  ".cache",
  ".expo",
  ".next",
  ".turbo",
  "Pods",
  "DerivedData",
  ".gradle",
  "vendor",
  ".venv",
  "__pycache__",
  ".playwright-mcp",
]);
const MAX_FILES = 20000;

/**
 * The folders a map's config names: the map's, the design copies, and the tool.
 * @param {Pick<WorkspaceConfig, "__dir" | "page"> & { canvases?: Array<{ dir: string }> }} cfg
 */
const foldersOf = (cfg) => [
  path.resolve(cfg.__dir),
  ...(cfg.canvases || []).map((c) => path.resolve(rel(cfg, c.dir))),
  path
    .resolve(rel(cfg, cfg.page || "."))
    .replace(/[\\/]panel[\\/][^\\/]*$/, ""),
];

/**
 * The copy of a map that is still in the code after the map got a branch of its own. The marker of the code being read
 * says where: every branch has the copy it had then.
 * @param {WorkspaceConfig} cfg
 * @param {CodeView} view
 */
function oldCopy(cfg, view) {
  const top = path.dirname(path.resolve(cfg.__dir));
  /** @param {string} file @returns {Record<string, any>} */
  const read = (file) => {
    try {
      return JSON.parse(view.read(file) || "") || {};
    } catch {
      return {};
    }
  };
  const marker = read(path.join(top, MARKER));
  if (typeof marker.config !== "string") return [];
  const file = path.resolve(top, marker.config);
  const { canvases, page } = read(file);
  return [
    ...foldersOf({
      __dir: path.dirname(file),
      page: typeof page === "string" ? page : undefined,
      canvases: (Array.isArray(canvases) ? canvases : []).filter(
        (c) => typeof c?.dir === "string",
      ),
    }),
    ...(typeof marker.tool === "string"
      ? [path.dirname(path.resolve(top, marker.tool))]
      : []),
  ].filter((d) => d !== top && inside(top, d));
}

/**
 * The folders in a project that are not the project's own: the map's, the design copies, and the tool. Those of an old
 * copy too, when the map has a branch of its own.
 * @param {WorkspaceConfig} cfg
 * @param {CodeView} view  the code being read
 */
export function mapFolders(cfg, view) {
  return [...foldersOf(cfg), ...(isOwnMap(cfg) ? oldCopy(cfg, view) : [])];
}

/**
 * Every file of the project worth reading, in a stable order: documents and source files, skipping dependencies, build
 * output and the folders given.
 * @param {CodeView} view
 * @param {string[]} skip  folders by their paths in the checkout: the map's own, the design copies
 * @returns {{ docs: string[], code: string[] }}  where to read each; `view.real` gives its path in the checkout
 */
export function projectFiles(view, skip) {
  // From the checkout into the branch's copy, at the folder where its repository begins. The copy is in the map's
  // cache, so a path already in it is not looked up again.
  const into = (/** @type {string} */ p) =>
    view.real(p) === p ? view.at(p) : p;
  const left = new Set(skip.map(into));
  /** @type {string[]} */
  const docs = [];
  /** @type {string[]} */
  const code = [];
  let n = 0;
  /** @param {string} dir */
  const walk = (dir) => {
    if (n > MAX_FILES) return;
    /** @type {fs.Dirent[]} */
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    for (const e of entries) {
      const p = into(path.join(dir, e.name));
      if (e.isDirectory()) {
        // Hidden folders hold tool state, caches and other checkouts (worktrees), never the project's own docs.
        if (e.name.startsWith(".") || SKIP_DIRS.has(e.name) || left.has(p))
          continue;
        walk(p);
      } else if (e.isFile()) {
        if (++n > MAX_FILES) return;
        const ext = path.extname(e.name).toLowerCase();
        if (DOC_EXT.has(ext)) docs.push(p);
        else if (CODE_EXT.has(ext) && !/\.min\.js$/.test(e.name)) code.push(p);
      }
    }
  };
  walk(into(view.root));
  return { docs, code };
}
