// @ts-check
// Tool location and project report paths shared across the CLI layers.

import path from "node:path";
import { fileURLToPath } from "node:url";
import { rel } from "./canvas.mjs";

/** @typedef {import("./types.js").WorkspacePathConfig & { layout?: number, checks?: string }} ChecksPathConfig */

export const TOOL_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);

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
