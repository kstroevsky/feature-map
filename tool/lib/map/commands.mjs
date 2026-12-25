// @ts-check
// The commands about the map as a whole.

import path from "node:path";
import { git } from "../git.mjs";
import { MAP_DIR, MARKER } from "../paths.mjs";
import { loadConfig } from "../project.mjs";
import {
  VENDORED,
  VERSION,
  compareVersions,
  vendor,
  versionAt,
} from "../setup.mjs";
import { findMap } from "./branch.mjs";
import { checkoutOf } from "./checkout.mjs";
import { FETCHED_REF, MAP_BRANCH, MAP_REF, words } from "./git.mjs";
import { withFolderLockSync } from "./lock.mjs";
import { movedText, planText, stopText } from "./move-text.mjs";
import { moveMap, planMove } from "./move.mjs";
import { newest } from "./newest.mjs";
import { headOf } from "./place.mjs";
import {
  SHORT,
  copyIn,
  toolCheck,
  trustTool,
  unknownText,
} from "./releases.mjs";
import { defaultConfig } from "./run.mjs";
import { saveCommand } from "./save-text.mjs";
import { saveMap, unsavedSaves } from "./save.mjs";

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

/** The folder of a map's copy of the tool: from the project, and in full. "" without one that can be checked. @param {MapStatus} map */
function toolOf({ kind, root, dir, config }) {
  if (!config) return { folder: "", at: "" };
  const own = kind === "own";
  const named = own
    ? copyIn(dir, "tool/bind.mjs")
    : copyIn(root, `${VENDORED}/bind.mjs`);
  const folder = named && (own ? `${MAP_DIR}/${named}` : named);
  return { folder, at: folder && path.join(root, folder) };
}

/** What is known about a map's copy of the tool, and the file to run it by; null when no map is open here. @param {MapStatus} map */
function toolIn(map) {
  if (!map.config) return null;
  const { at } = toolOf(map);
  return at
    ? {
        file: path.join(at, "bind.mjs"),
        ...toolCheck(at, { root: map.root }),
      }
    : {
        file: "",
        version: "",
        known: false,
        trusted: false,
        changed: [MARKER],
        digest: "",
      };
}

/** For `init`: a map in the code does not count beside one that has a branch. @param {string} root */
export function refuseSecond(root) {
  const map = findMap(root);
  if (map.kind !== "own") return;
  const why = `no second map is made: ${whereLines(map)[0]}`;
  throw new Error([why, ...map.notes].join("\n"));
}

/**
 * Accepts the copy of the tool as it is now.
 * @param {MapStatus} map
 * @param {string} [shown]  the digest of the files a person was shown, or its beginning: only those are accepted
 * @returns {string}
 */
function trust(map, shown) {
  const { folder, at } = toolOf(map);
  const check = at ? toolCheck(at, { root: map.root }) : null;
  if (!check?.version)
    throw new Error(
      [
        `there is no copy of the tool to accept in ${map.root}`,
        ...map.notes,
      ].join("\n"),
    );
  if (check.known) return `${folder} is a released copy: nothing to accept`;
  if (check.trusted)
    return `${folder} is accepted already: its files are those that were accepted for this repository`;
  if (
    shown !== undefined &&
    (shown.length < SHORT || !check.digest.startsWith(shown))
  )
    throw new Error(
      `not accepted: the files in ${folder} have changed since they were shown. \`where\` says what they are now`,
    );
  try {
    trustTool(check.digest, map.root);
  } catch (e) {
    throw new Error(`${folder} is not accepted: ${words(e)}`);
  }
  return `accepted the files in ${folder} for this repository; when one of them changes, they are asked about again`;
}

/** Replaces the project's copy of the tool with the one that runs. @param {string} at @param {MapOptions} opts */
function upgrade(at, { force }) {
  const map = findMap(at);
  const own = map.kind === "own";
  if (own && !map.config) throw new Error(map.notes.join("\n"));
  const root = own ? map.root : path.resolve(at);
  const folder = own
    ? toolOf(map).folder
    : copyIn(root, `${VENDORED}/bind.mjs`);
  if (!folder)
    throw new Error(
      `${MARKER} in ${own ? map.dir : root} names no copy of the tool in a folder of its own there: correct its "tool"`,
    );
  const here = versionAt(path.join(root, folder));
  if (!here)
    throw new Error(
      own
        ? `there is no copy of the tool in ${path.join(root, folder)}`
        : `no ${folder} in ${root}: run init there first`,
    );
  if (compareVersions(here, VERSION) > 0 && !force)
    throw new Error(
      `the project's tool (${here}) is newer than this one (${VERSION}); add --force to replace it anyway`,
    );
  const r = vendor(root, { force: !!force, folder });
  console.log(
    r.copied
      ? `${folder}: ${r.from} → ${r.to}. Your feature map's data was not touched; rebuild to see the change.`
      : `${folder} is this copy (${VERSION}); nothing to do.`,
  );
}

/** @param {MapStatus} map */
function whereLines(map) {
  /** @param {string} p */
  const near = (p) => path.relative(process.cwd(), p) || ".";
  const commit = map.kind === "none" ? "" : commitLine(map);
  // The copy in the code was reviewed with the code.
  const tool = map.kind === "own" ? toolIn(map) : null;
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
    ...(tool && !tool.known && !tool.trusted
      ? [`  ! ${unknownText(toolOf(map).folder || near(map.dir), tool)}`]
      : []),
    ...map.notes.map((note) => `  ! ${note}`),
    ...stoppedLines(map),
  ];
}

/** The saves that stopped, in any checkout: the one they are from may be gone. @param {MapStatus} map */
function stoppedLines({ kind, dir, config }) {
  if (kind !== "own" || !config) return [];
  try {
    return unsavedSaves(dir).map(
      ({ name, at, message }) =>
        `  ! a save that stopped is kept, ${JSON.stringify(message)} of ${at.slice(0, 10)}: \`${saveCommand(dir, message, ["--from", name])}\` goes on with it`,
    );
  } catch {
    return []; // a folder without a repository keeps none
  }
}

/** What the plugin asks for. @param {MapStatus} map */
const statusOf = (map) => ({
  ...map,
  tool: toolIn(map),
  // A map in the code is published from its checkout, as it is there.
  ...(map.kind === "own" && map.config
    ? newest(map.dir, () => loadConfig(map.config))
    : {}),
});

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

/** `where` answers with what is there after this many milliseconds: the plugin gives up on it after 60 seconds. */
const ANSWER = 20_000;

/**
 * @typedef {{
 *   checkout?: boolean, json?: boolean, write?: boolean, from?: string, trust?: boolean, files?: string,
 *   force?: boolean,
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
  else if (cmd === "upgrade") upgrade(pos[0] || ".", opts);
  else if (cmd === "where") {
    const { checkout } = opts;
    const map = findMap(pos[0] || ".", { checkout, wait: ANSWER });
    const said = opts.trust ? trust(map, opts.files) : "";
    console.log(
      opts.json
        ? JSON.stringify(statusOf(map), null, 2)
        : said || whereLines(map).join("\n"),
    );
  } else return false;
  return true;
}
