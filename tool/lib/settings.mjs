// @ts-check
// Read project settings from current JSON or historical JavaScript files.

import fs from "node:fs";
import { readWindow, rel } from "./project.mjs";

/** @typedef {import("./types.js").ProjectFileConfig} ProjectFileConfig */
/** @typedef {import("./types.js").ProjectSettings} ProjectSettings */

/** The settings, from project.json or an older project.js (window.PROJECT = …). */
/** @param {ProjectFileConfig} cfg @returns {ProjectSettings | null} */
export function loadProject(cfg) {
  if (!cfg.project) return null;
  const f = rel(cfg, cfg.project);
  if (!fs.existsSync(f)) return null;
  return f.endsWith(".json")
    ? /** @type {ProjectSettings} */ (JSON.parse(fs.readFileSync(f, "utf8")))
    : /** @type {ProjectSettings} */ (readWindow(f, "PROJECT"));
}
