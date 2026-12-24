// @ts-check
// How the map's open folder stands to its branch, and moving it forward: only when everything in it is saved there.

import fs from "node:fs";
import path from "node:path";
import { commitOf } from "../git.mjs";
import { MAP_DIR } from "../paths.mjs";
import { holds } from "../ref.mjs";
import { atWork, cutBy, marked, progress, unmark } from "./cut.mjs";
import { copyIndex, snapshot, treeOf, undone } from "./files.mjs";
import { restoring } from "./folder.mjs";
import {
  MAP_BRANCH,
  MAP_REF,
  branchOut,
  gitLine,
  idOf,
  mapGit,
  refused,
  several,
  words,
} from "./git.mjs";
import { placeOf } from "./place.mjs";
import { moveRef } from "./refs.mjs";
import { stillThere } from "./still-there.mjs";

/** The last commit made of this folder's files, in its own Git directory. */
const SAVED = "feature-map-saved";

/**
 * How the folder stands to its branch.
 * @param {string} dir
 * @returns {{ head: string, tip: string, why: string }}  why: what keeps the folder where it is
 */
export function standing(dir) {
  const head = commitOf(dir, "HEAD");
  const tip = commitOf(dir, MAP_REF);
  let why = "";
  if (!tip) why = restoring(dir) || `the branch ${MAP_BRANCH} is gone`;
  else if (branchOut(dir) === MAP_REF)
    why = `${MAP_DIR}/ has the branch ${MAP_BRANCH} out by name, and a save from another checkout would look like an edit here: ${gitLine(dir, "checkout --detach")}`;
  else if (!holds(dir, head, tip))
    why = `${MAP_DIR}/ has commits that the branch ${MAP_BRANCH} does not, so it stays at them: ${gitLine(dir, `log ${MAP_BRANCH}..HEAD`)} lists them, and ${gitLine(dir, `checkout --detach ${MAP_BRANCH}`)} leaves them`;
  return { head, tip, why };
}

/** Whether two commits have different versions of the tool. @param {string} dir @param {string} a @param {string} b */
export const otherTool = (dir, a, b) =>
  idOf(dir, `${a}:tool`) !== idOf(dir, `${b}:tool`);

/**
 * Notes the commit a save made of the folder's files, before the branch gets it. A save that is killed after that, or
 * that stopped and was settled from another checkout, leaves the folder at the commit before.
 * @param {string} entry
 * @param {string} commit
 */
export const noteSaved = (entry, commit) =>
  fs.writeFileSync(path.join(entry, SAVED), `${commit}\n`);

/**
 * That commit, once the branch has it, while the folder is at the one before and still has all of it. When somebody took
 * something out, or put the folder back by hand, going on from there would undo it for everybody.
 * @param {string} dir
 * @param {string} entry
 * @param {string} head
 * @param {string} tip
 * @param {string} tree  the folder's files
 */
function savedOn(dir, entry, head, tip, tree) {
  const file = path.join(entry, SAVED);
  const text = fs.existsSync(file) ? fs.readFileSync(file, "utf8").trim() : "";
  const commit = /^\w{40,}$/.test(text) ? commitOf(dir, text) : "";
  return commit &&
    idOf(dir, `${commit}^1`) === head &&
    holds(dir, commit, tip) &&
    stillThere(dir, head, commit, tree)
    ? commit
    : "";
}

/**
 * Makes another commit the folder's own. No file of the map is written, only Git's index and HEAD, in this order: cut
 * short between them, the folder's files are still what the next command goes by.
 * @param {string} dir
 * @param {string} entry
 * @param {string} index  with all of the files, as `snapshot` made it
 * @param {string} from
 * @param {string} to
 */
function take(dir, entry, index, from, to) {
  const next = path.join(entry, "index.next");
  copyIndex(index, next);
  fs.renameSync(next, path.join(entry, "index"));
  if (!moveRef(dir, "HEAD", to, from))
    throw new Error("the folder was moved at this moment");
}

/**
 * Moves the folder to its branch, if everything in it is saved there.
 * @param {string} dir
 * @returns {{ moved: boolean, toolChanged: boolean, notes: string[] }}
 */
export function forward(dir) {
  /** @param {string} [why] */
  const stay = (why) => ({
    moved: false,
    toolChanged: false,
    notes: why ? [why] : [],
  });
  // A copied folder still names the original's entry: Git run in it would move the original.
  const { place, entry } = placeOf(dir);
  if (place !== "open")
    return stay(`${dir} is not tied to this project: see \`where\``);
  const busy = atWork(dir, entry);
  if (busy) return stay(busy);
  if (progress(dir, entry) !== "whole")
    return stay(`a checkout was cut short in ${MAP_DIR}/: see \`where\``);
  const { head, tip, why } = standing(dir);
  if (why || head === tip) return stay(why);
  const behind = `so it stays behind the branch ${MAP_BRANCH}`;
  let tree = "";
  let at = head;
  try {
    snapshot(dir, (files, index) => {
      tree = files;
      const has = (/** @type {string} */ commit) =>
        idOf(dir, `${commit}^{tree}`) === tree;
      if (has(head)) return;
      const to = savedOn(dir, entry, head, tip, tree) || (has(tip) ? tip : "");
      if (!to) return;
      take(dir, entry, index, head, to);
      at = to;
    });
    if (tree !== idOf(dir, `${at}^{tree}`))
      return stay(`${MAP_DIR}/ has edits that are not saved, ${behind}`);
    // A file that Git ignores is not in the tree above: without the flag it would be replaced without a word.
    if (at !== tip)
      marked(entry, { from: at, to: tip }, () => {
        mapGit(dir, [
          ...["checkout", "--quiet", "--no-overwrite-ignore", "--detach"],
          tip,
        ]);
        const why = undone(dir, at, tip);
        if (!why) return;
        mapGit(dir, ["reset", "--quiet", at]);
        throw new Error(why);
      });
  } catch (e) {
    const files = refused(e);
    // Refused, or failed before it wrote anything: the folder is as it was.
    if (tree && !files.length && treeOf(dir) !== tree) return stay(cutBy(e));
    unmark(entry);
    return stay(
      files.length
        ? `${MAP_DIR}/ stays behind the branch ${MAP_BRANCH}: a newer save would replace ${several(files)}, which is not saved. Move that away, then \`where --checkout\``
        : `${words(e)}, ${behind}`, // a file that cannot be read
    );
  }
  return {
    moved: true,
    toolChanged: otherTool(dir, at, tip),
    notes: [],
  };
}
