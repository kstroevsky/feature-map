// @ts-check
// What goes around every command on a map that has a branch of its own: the folder is held, moved forward to the branch
// before, and saved after, when the command is one that writes and changed something. A map in the code has nothing
// around it.

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { format } from "node:util";
import { MAP_DIR, TOOL_DIR, inside, isOwnMap } from "../paths.mjs";
import { APART, glance, writes } from "./args.mjs";
import { findMap } from "./branch.mjs";
import { checkoutOf } from "./checkout.mjs";
import { changes, treeOf } from "./files.mjs";
import { MAP_BRANCH, idOf, real, several, words } from "./git.mjs";
import { withFolderLock } from "./lock.mjs";
import { nameOf } from "./merge-commits.mjs";
import { cameFrom } from "./message.mjs";
import { markerIn } from "./move-places.mjs";
import { halfMoved } from "./move-started.mjs";
import { headOf } from "./place.mjs";
import { rememberSelf, toolCheck, unknownText } from "./releases.mjs";
import { saveCommand } from "./save-text.mjs";
import { saveMap } from "./save.mjs";

/** @typedef {import("../types.js").MapStatus} MapStatus */

/** Says to the new copy of the tool that it is the second one to run this command. */
const RESTARTED = "FEATURE_MAP_RESTARTED";

/** The map beside the current folder, once it is looked for. @type {MapStatus | null} */
let near = null;

/**
 * The config of a command that names none: the map's own folder, else as ever a map beside the current folder. The copy
 * a moved map left in the code is never it.
 */
export function defaultConfig() {
  near ||= findMap(".");
  if (near.kind === "own") {
    if (!near.config) throw new Error(near.notes.join("\n"));
    return near.config;
  }
  return fs.existsSync("feature-map/config.json")
    ? "feature-map/config.json"
    : "feature-bind.config.json";
}

/** The map's folder a file is in, or "". @param {string} file */
function folderAround(file) {
  for (let at = path.resolve(file); path.dirname(at) !== at; ) {
    at = path.dirname(at);
    if (path.basename(at) === MAP_DIR) return at;
  }
  return "";
}

/**
 * The project whose map a command works on, when that map has a branch of its own; else "".
 * @param {ReturnType<typeof glance>} line
 */
function projectOf({ cmd, pos, options }) {
  if (APART.includes(cmd) || (cmd === "query" && options.has("list")))
    return "";
  // What `upgrade` names is the project, not a config.
  if (!pos.length || cmd === "upgrade") {
    near = findMap(pos[0] || ".");
    return near.kind === "own" ? near.root : "";
  }
  // The config, or for `tag` a file with a design. It may not be there yet: the folder is opened then.
  const dir = folderAround(pos[0]);
  if (!dir) return "";
  const root = path.dirname(dir);
  if (isOwnMap({ __dir: dir }) || findMap(root).kind === "own") return root;
  // What a stopped move left there is no map: `withMap` says how to go on.
  const { common } = checkoutOf(root);
  return common && halfMoved(root, common)?.here ? root : "";
}

/**
 * Whether the project's map was moved from this config: a repository can have other maps. null: that cannot be told.
 * The branch says the folder, and the code's marker, while it is there, the config.
 * @param {string} root
 * @param {string} config
 */
function movedFrom(root, config) {
  const from = cameFrom(root);
  if (from && real(path.dirname(config)) !== real(path.join(root, from.folder)))
    return false;
  const named = markerIn(root).config;
  const same =
    typeof named === "string"
      ? real(path.join(root, named)) === real(config)
      : !!from && path.basename(config) === "config.json";
  return same || null;
}

/**
 * The copy of a moved map that stays in the code until somebody deletes it: the page is not made from it any more. What
 * to say when a command names its config, else "".
 * @param {ReturnType<typeof glance>} line
 * @returns {{ old: string, sure: boolean }}
 */
function oldCopy({ cmd, pos }) {
  const none = { old: "", sure: false };
  if (APART.includes(cmd) || !/\.json$/.test(pos[0] || "")) return none;
  if (!fs.existsSync(pos[0])) return none;
  const { kind, root } = findMap(path.dirname(path.resolve(pos[0])));
  const from = kind === "own" ? movedFrom(root, path.resolve(pos[0])) : false;
  if (from === false) return none;
  const config = path.join(real(root), MAP_DIR, "config.json");
  const use = `use ${path.relative(real("."), config)}`;
  return from
    ? {
        old: `${pos[0]} is an old copy: the map has the branch ${MAP_BRANCH} now, ${use}.`,
        sure: true,
      }
    : {
        old: `${pos[0]} may be an old copy: a map of this project has the branch ${MAP_BRANCH}. If it is that one, ${use}.`,
        sure: false,
      };
}

/**
 * What a command said, without a record it printed first: that is in the commit itself. `JSON.stringify` with an indent
 * closes with a line that has only the bracket.
 * @param {string[]} lines
 */
function afterRecord(lines) {
  const close = { "{": "}", "[": "]" }[lines[0]];
  const end = close ? lines.indexOf(close) : -1;
  return lines.slice(end + 1);
}

/** What a save says: what the command said, or the command itself. @param {string[]} argv @param {string[]} said */
function messageOf(argv, said) {
  const { cmd, pos, options } = glance(argv);
  const lines = afterRecord(
    said
      .join("\n")
      .split("\n")
      .filter((l) => l.trim()),
  );
  if (options.has("json") || !lines.length)
    return [cmd, ...argv.slice(1)]
      .filter((word) => word !== "--json" && word !== pos[0])
      .join(" ");
  const first = lines.find((l) => l.startsWith("  » ")) || lines[0];
  return [
    first.replace(/^ {2}» /, ""),
    ...lines.filter((line) => line !== first),
  ].join("\n");
}

/**
 * Runs a command, with what it needs around it.
 * @param {string[]} argv
 * @param {() => Promise<void>} run
 */
export async function withMap(argv, run) {
  const line = glance(argv);
  const root = projectOf(line);
  if (!root) {
    const { old, sure } = oldCopy(line);
    if (sure && writes(line)) throw new Error(`${old} Nothing was changed`);
    if (old) console.error(`note: ${old}`);
    return run();
  }
  const saves = !line.options.has("no-save");
  const dir = path.join(root, MAP_DIR);
  const { top, common, why } = checkoutOf(root);
  if (!common || real(top) !== real(root)) {
    // A plain copy of the folder has no branch to go to. A checkout of the branch has one that is out of reach.
    if (saves && writes(line) && fs.existsSync(path.join(dir, ".git")))
      console.error(
        `this change is not saved, it stays in ${MAP_DIR}/: ${why || `${root} is not the top of the checkout ${top}`}`,
      );
    return run();
  }
  // The version of the tool in the folder, when it is the one that runs.
  const tool = () =>
    inside(real(dir), real(TOOL_DIR)) ? idOf(root, `${headOf(dir)}:tool`) : "";
  const loaded = tool();
  if (loaded) rememberSelf();
  const again = await withFolderLock(dir, async () => {
    const map = findMap(root, { checkout: saves });
    if (map.kind !== "own" || !map.config)
      throw new Error(map.notes.join("\n") || `${root} has no feature map`);
    if (!line.pos.length) near = map;
    // This process has the old copy in its memory, and the folder has a new one: since now, or since a command that
    // this one waited for.
    if (tool() !== loaded && !process.env[RESTARTED]) {
      const check = toolCheck(TOOL_DIR, { root });
      if (check.known || check.trusted) return true;
      const at = path.relative(real(root), real(TOOL_DIR));
      throw new Error(
        `\`${line.cmd}\` was not run, the tool has just changed: ${unknownText(at, check)}`,
      );
    }
    // What changes while a command only reads is somebody at work in the folder, who has not finished.
    await (saves && writes(line) ? saved(map.dir, argv, run) : run());
    return false;
  });
  if (!again) return;
  const { error, status } = spawnSync(
    process.execPath,
    [...process.execArgv, process.argv[1], ...argv],
    { stdio: "inherit", env: { ...process.env, [RESTARTED]: "1" } },
  );
  if (error) throw error;
  process.exitCode = status ?? 1;
}

/**
 * Somebody ends the process from outside: first `say`, then the end that the signal is.
 * @param {() => void} say
 * @returns {() => void}  takes this away again
 */
function onSignal(say) {
  /** @type {NodeJS.Signals[]} */
  const signals = ["SIGINT", "SIGTERM", "SIGHUP"];
  const off = () => signals.forEach((s) => process.off(s, end));
  /** @param {NodeJS.Signals} signal */
  const end = (signal) => {
    off();
    say();
    process.kill(process.pid, signal);
  };
  signals.forEach((s) => process.on(s, end));
  return off;
}

/** A signal that came while the process was busy is heard now: Node looks for it once in each turn. */
const heard = () =>
  new Promise((resolve) => setImmediate(() => setImmediate(resolve)));

/** @param {string} dir @param {string[]} argv @param {() => Promise<void>} run */
async function saved(dir, argv, run) {
  /** @type {string} */
  let before;
  try {
    before = treeOf(dir);
  } catch (e) {
    throw new Error(
      `${words(e)}. ${MAP_DIR}/ could not be saved like this, so nothing was run`,
    );
  }
  /** @type {string[]} */
  const said = [];
  const { log } = console;
  /** @param {string} why */
  const notSaved = (why) =>
    console.error(
      `not saved${why}:\n  ${saveCommand(dir, messageOf(argv, said), [])}`,
    );
  // What a command that failed has done is half of something: it is not for everybody. This never throws: why the
  // command failed is still to be said.
  const left = () => {
    const half = "the command did not come to its end, and";
    try {
      const now = treeOf(dir);
      if (now === before) return false;
      const files = changes(dir, "diff-tree", before, now).map((c) =>
        nameOf(c.file),
      );
      notSaved(
        `: ${half} had changed ${several(files)} in ${MAP_DIR}/. Look at that, then save it`,
      );
    } catch (e) {
      notSaved(
        `: ${half} Git cannot read what it left in ${MAP_DIR}/: ${words(e)}. Mend that, then save it`,
      );
    }
    return true;
  };
  // Also when it ends the process, or waits for something that never comes.
  const ended = () => {
    if (left()) process.exitCode ||= 1;
  };
  process.once("exit", ended);
  const off = onSignal(left);
  console.log = (...args) => {
    said.push(format(...args));
    log(...args);
  };
  try {
    await run().finally(heard);
  } catch (e) {
    left();
    throw e;
  } finally {
    console.log = log;
    process.off("exit", ended);
    off();
  }
  try {
    if (treeOf(dir) === before) return;
  } catch (e) {
    notSaved(`, it stays in ${MAP_DIR}/: ${words(e)}. Mend that, then save it`);
    process.exitCode ||= 1;
    return;
  }
  const { state, text } = saveMap(dir, messageOf(argv, said));
  if (state !== "nothing") console.error(text);
  if (state === "stopped") process.exitCode ||= 1;
}
