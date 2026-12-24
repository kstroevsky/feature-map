// @ts-check
// The commands about the map as a whole, and which map a command works on when none is named.

import fs from "node:fs";
import path from "node:path";
import { git } from "../git.mjs";
import { findMap } from "./branch.mjs";
import { FETCHED_REF, MAP_BRANCH, MAP_REF } from "./git.mjs";
import { headOf } from "./place.mjs";

/** @typedef {import("../types.js").MapStatus} MapStatus */

/**
 * The config of a command that names none: the map's own folder, else as ever a map beside the current folder. The copy
 * a moved map left in the code is never it.
 */
export function defaultConfig() {
  const map = findMap(".");
  if (map.kind === "own") {
    if (!map.config) throw new Error(map.notes.join("\n"));
    return map.config;
  }
  return fs.existsSync("feature-map/config.json")
    ? "feature-map/config.json"
    : "feature-bind.config.json";
}

/** The commit of a map: its own, or the last one in the code that changed it. @param {MapStatus} map */
function commitLine(map) {
  const show = (/** @type {string} */ dir, /** @type {string[]} */ ...args) => {
    try {
      const log = ["log", "-1", "--no-show-signature"];
      return git(dir, [...log, "--format=%h · %cs · %s", ...args], {
        env: { GIT_NO_LAZY_FETCH: "1" },
      });
    } catch {
      return "";
    }
  };
  if (map.kind === "code") return show(map.root, "--", map.dir);
  return map.config
    ? show(map.root, headOf(map.dir))
    : show(map.root, MAP_REF) || show(map.root, FETCHED_REF);
}

/** @param {MapStatus} map */
function whereLines(map) {
  /** @param {string} p */
  const near = (p) => path.relative(process.cwd(), p) || ".";
  const commit = map.kind === "none" ? "" : commitLine(map);
  return [
    map.kind === "none"
      ? `no feature map in ${map.root}`
      : map.kind === "code"
        ? `the map is in the code: ${near(map.config)}`
        : `the map is on the branch ${MAP_BRANCH}${map.config ? `, open in ${near(map.dir)}/` : ""}`,
    ...(commit ? [`  commit  ${commit}`] : []),
    ...(map.moved
      ? [
          `  moved forward to the branch${map.toolChanged ? ", with another version of the tool" : ""}`,
        ]
      : []),
    ...map.notes.map((note) => `  ! ${note}`),
  ];
}

/**
 * @param {string} cmd
 * @param {string[]} pos
 * @param {{ checkout?: boolean, json?: boolean }} opts
 * @returns {Promise<boolean>}  true when it was one of these commands
 */
export async function runMapCommand(cmd, pos, opts) {
  if (cmd !== "where") return false;
  const map = findMap(pos[0] || ".", { checkout: !!opts.checkout });
  console.log(
    opts.json ? JSON.stringify(map, null, 2) : whereLines(map).join("\n"),
  );
  return true;
}
