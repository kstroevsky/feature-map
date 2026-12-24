// @ts-check
// Tool location and project report paths shared across the CLI layers.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { rel } from "./canvas.mjs";

/** @typedef {import("./types.js").WorkspacePathConfig & { layout?: number, checks?: string }} ChecksPathConfig */
/** @typedef {import("./types.js").WorkspaceConfig} WorkspaceConfig */

export const TOOL_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);

/** Says where a project's map is; at the root of the project, or of the map's own branch. */
export const MARKER = ".feature-map.json";
/** Where a map that has a branch of its own is opened, in the code's checkout. */
export const MAP_DIR = ".feature-map";

/** The folder itself, or anything in it. @param {string} base @param {string} p */
export const inside = (base, p) => {
  const r = path.relative(base, p);
  return r !== ".." && !r.startsWith(".." + path.sep) && !path.isAbsolute(r);
};

/**
 * Where the per-platform results of the test runs are kept.
 * @param {ChecksPathConfig} cfg
 * @returns {string}
 */
export function checksPath(cfg) {
  return rel(
    cfg,
    cfg.checks || ((cfg.layout || 1) >= 2 ? "log/checks.json" : "checks.json"),
  );
}

/**
 * Whether a marker is that of a map on a branch of its own: the config lies beside it. One that names a branch in
 * `commit` belongs to a map kept with the code, also when that map is at the project's root.
 * @param {string} text
 */
export function marksOwnMap(text) {
  try {
    const marker = JSON.parse(text);
    return (
      marker?.config === "config.json" && typeof marker.commit !== "string"
    );
  } catch {
    return false;
  }
}

/**
 * Whether the map has a branch of its own and is opened from it. The folder's name is not enough: a project can keep
 * its map in a folder called that, or be in one itself.
 * @param {import("./types.js").WorkspacePathConfig} cfg
 */
export function isOwnMap(cfg) {
  const dir = path.resolve(cfg.__dir);
  if (path.basename(dir) !== MAP_DIR) return false;
  try {
    return (
      marksOwnMap(fs.readFileSync(path.join(dir, MARKER), "utf8")) &&
      !fs
        .statSync(path.join(dir, ".git"), { throwIfNoEntry: false })
        ?.isDirectory()
    );
  } catch {
    return false;
  }
}

/**
 * The folder to read: `import.evidence.root`, or the project's root. That is the folder `.feature-map/` is in, for a map
 * on a branch of its own, else the nearest one above the config holding `.feature-map.json`. Without either nothing is
 * read, so a map kept loose in a home folder never scans it.
 * @param {WorkspaceConfig} cfg
 * @returns {string | null}
 */
export function evidenceRoot(cfg) {
  const opt = cfg.import && cfg.import.evidence;
  if (opt === false) return null;
  if (opt && opt.root) return rel(cfg, opt.root);
  let dir = path.resolve(cfg.__dir);
  if (isOwnMap(cfg)) return path.dirname(dir);
  for (let i = 0; i < 4; i++) {
    if (fs.existsSync(path.join(dir, MARKER))) return dir;
    const up = path.dirname(dir);
    if (up === dir) break;
    dir = up;
  }
  return null;
}
