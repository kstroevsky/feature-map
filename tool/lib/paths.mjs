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
 * The folder to read: `import.evidence.root`, or the nearest folder above the config holding `.feature-map.json`
 * (the project's root). Without either nothing is read, so a map kept loose in a home folder never scans it.
 * @param {WorkspaceConfig} cfg
 * @returns {string | null}
 */
export function evidenceRoot(cfg) {
  const opt = cfg.import && cfg.import.evidence;
  if (opt === false) return null;
  if (opt && opt.root) return rel(cfg, opt.root);
  let dir = path.resolve(cfg.__dir);
  for (let i = 0; i < 4; i++) {
    if (fs.existsSync(path.join(dir, ".feature-map.json"))) return dir;
    const up = path.dirname(dir);
    if (up === dir) break;
    dir = up;
  }
  return null;
}
