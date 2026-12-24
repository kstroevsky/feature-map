// @ts-check
// The commands about the map as a whole.

import path from "node:path";
import { git } from "../git.mjs";
import { loadConfig } from "../project.mjs";
import { findMap } from "./branch.mjs";
import { checkoutOf } from "./checkout.mjs";
import { FETCHED_REF, MAP_BRANCH, MAP_REF } from "./git.mjs";
import { withFolderLockSync } from "./lock.mjs";
import { movedText, planText, stopText } from "./move-text.mjs";
import { moveMap, planMove } from "./move.mjs";
import { headOf } from "./place.mjs";
import { defaultConfig } from "./run.mjs";
import { saveMap } from "./save.mjs";

/** @typedef {import("../types.js").MapStatus} MapStatus */

export { defaultConfig, withMap } from "./run.mjs";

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

/** Saves the map of the current folder's project. @param {string} message @param {MapOptions} opts */
function save(message, { mine = [], branch = [], from }) {
  const map = findMap(".");
  if (map.kind !== "own")
    throw new Error(
      [
        map.kind === "code"
          ? "this map is in the code, and is saved with it: only a map on a branch of its own is saved like this"
          : `no map on a branch of its own in ${map.root}`,
        ...map.notes,
      ].join("\n"),
    );
  const { common, why } = checkoutOf(map.root);
  if (!common) throw new Error(`not saved, it stays in ${map.dir}: ${why}`);
  const { state, text } = withFolderLockSync(map.dir, () => {
    const { config, notes } = findMap(map.root, { checkout: true });
    if (!config) throw new Error(notes.join("\n"));
    const sides = { mine: [mine].flat(), branch: [branch].flat() };
    return saveMap(map.dir, message, { ...sides, from });
  });
  console.log(text);
  if (state === "stopped") process.exitCode = 1;
}

/** Gives a map in the code a branch of its own. @param {string | undefined} file @param {MapOptions} opts */
function branch(file, { write }) {
  const cfg = loadConfig(file || defaultConfig());
  if (write) return console.log(movedText(moveMap(cfg)));
  const plan = planMove(cfg);
  if (plan.stops.length) throw new Error(stopText(plan.stops));
  console.log(planText(plan));
}

/**
 * @typedef {{
 *   checkout?: boolean, json?: boolean, write?: boolean, from?: string,
 *   mine?: string | string[], branch?: string | string[],
 * }} MapOptions
 */

/**
 * @param {string} cmd
 * @param {string[]} pos
 * @param {MapOptions} opts
 * @returns {Promise<boolean>}  true when it was one of these commands
 */
export async function runMapCommand(cmd, pos, opts) {
  if (cmd === "save") save(pos.join(" "), opts);
  else if (cmd === "branch") branch(pos[0], opts);
  else if (cmd === "where") {
    const map = findMap(pos[0] || ".", { checkout: !!opts.checkout });
    console.log(
      opts.json ? JSON.stringify(map, null, 2) : whereLines(map).join("\n"),
    );
  } else return false;
  return true;
}
