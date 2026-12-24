// @ts-check
// The page of the old map and that of the moved one, both built from the same code by the same copy of the tool.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { build } from "../build.mjs";
import { several } from "./git.mjs";

/** @typedef {import("../types.js").WorkspaceConfig} WorkspaceConfig */
/** @typedef {{ id: string, files: Record<string, string> }} Page  the id of what it shows, and its files with their hashes */

/**
 * Builds a map's page to look at it, and leaves nothing of it: not in the map, nor in its cache.
 * @param {WorkspaceConfig} cfg
 * @param {{ now: string, toolFile?: (file: string) => string }} o
 * @returns {Page}
 */
export function pageOf(cfg, o) {
  const own = fs.mkdtempSync(path.join(os.tmpdir(), "feature-page-"));
  try {
    const out = path.join(own, "dist");
    const { contentId } = build(
      { ...cfg, cache: path.join(own, "cache") },
      { ...o, out, dry: true },
    );
    const { files } = JSON.parse(
      fs.readFileSync(path.join(out, "build.json"), "utf8"),
    );
    return { id: contentId, files };
  } finally {
    fs.rmSync(own, { recursive: true, force: true });
  }
}

/** The files of the page that are not the same. @param {Page} a @param {Page} b */
function differing(a, b) {
  const names = [...new Set([...Object.keys(a.files), ...Object.keys(b.files)])]
    .filter((name) => a.files[name] !== b.files[name])
    .sort();
  return names.length ? names : ["index.html"];
}

/**
 * @param {Page} before
 * @param {Page} after
 */
export const differText = (before, after) =>
  `the moved map builds a different page than the one in the code: ${several(differing(before, after))} is not the same`;
