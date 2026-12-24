// @ts-check
// What a move leaves when it does not come to its end, and how it is taken back or finished: only what the move made
// itself, and only while it is as it was made.

import fs from "node:fs";
import path from "node:path";
import { commitOf, git } from "../git.mjs";
import { MAP_DIR } from "../paths.mjs";
import { holds } from "../ref.mjs";
import { findMap } from "./branch.mjs";
import { atWork, finish, progress } from "./cut.mjs";
import { changes, treeOf } from "./files.mjs";
import { listed } from "./folder.mjs";
import { MAP_REF, gitLine, mapGit, several, words } from "./git.mjs";
import { utf8 } from "./move-files.mjs";
import { endStarted, halfMoved, started } from "./move-started.mjs";
import { headOf, lockedAway, placeOf } from "./place.mjs";

/** @typedef {import("./move.mjs").Moved} Moved */

/** The folder as Git lists it for a command that names it. @param {string} top */
export const folderOf = (top) => path.join(top, MAP_DIR);

/**
 * Removes the folder this command opened, if it is as it was made: at that commit, with those files and no other.
 * @param {string} top
 * @param {string} common
 * @param {string} first
 * @returns {string}  why it is still there, or ""
 */
export function takeBack(top, common, first) {
  try {
    return removed(top, common, first);
  } catch (e) {
    return `${MAP_DIR}/, which this command made, could not be removed: ${words(e)}. Run \`branch --write\` again when that is solved`;
  }
}

/** @param {string} top @param {string} common @param {string} first @returns {string} */
function removed(top, common, first) {
  const dir = folderOf(top);
  const { place, entry } = placeOf(dir, common);
  const remove = () => mapGit(top, ["worktree", "remove", MAP_DIR]);
  if (place === "free") {
    // The folder is gone, or was never filled, and Git may still list it.
    if (fs.existsSync(dir)) fs.rmdirSync(dir);
    const still = listed(top, dir);
    if (still?.head !== first || lockedAway(dir, common)) return "";
    if (still.locked) mapGit(top, ["worktree", "unlock", MAP_DIR]);
    remove();
    return "";
  }
  const changed = (/** @type {string} */ what) =>
    `${MAP_DIR}/ is left of a move that was stopped, and is not as it was made: ${what}. Move that folder away, then run \`branch --write\` again`;
  if (place !== "open") return changed("it is another folder now");
  if (progress(dir, entry) !== "whole") {
    const why = finish(dir, entry);
    if (why) return atWork(dir, entry) || changed("not all of it is there");
    if (placeOf(dir, common).place === "free")
      return removed(top, common, first);
  }
  const busy = atWork(dir, entry);
  if (busy) return busy;
  if (commitOf(dir, "HEAD") !== first)
    return changed("it is at another commit");
  // With what Git ignores: nothing here makes such a file.
  const more = git(dir, ["ls-files", "--others", "-z"]).split("\0");
  const files = new Set([...changedIn(dir, first), ...more].filter(Boolean));
  if (files.size) return changed(several([...files]));
  remove();
  return "";
}

/** The files of the open folder that are not those of a commit. @param {string} dir @param {string} rev */
export const changedIn = (dir, rev) =>
  changes(dir, "diff-tree", rev, treeOf(dir)).map((c) => utf8(c.file));

/**
 * What an earlier run left here. It made the branch, and only the end of it is missing: that is done. Or it did not:
 * then its folder is taken back.
 * @param {string} top
 * @param {string} common
 * @returns {{ done: Moved | null, note: string }}
 */
export function settle(top, common) {
  const nothing = { done: null, note: "" };
  const mark = started(top);
  if (!mark) return nothing;
  const { first, last } = mark;
  const tip = commitOf(top, MAP_REF);
  if (tip && last && holds(top, last, tip)) {
    const { notes } = findMap(top, { checkout: true });
    const answersCommit = last === first ? "" : last;
    notes.unshift(
      "an earlier run was stopped right before its end, after both pages were compared: this one finished it",
    );
    return {
      done: { commit: first, answersCommit, page: "", filled: 0, notes },
      note: "",
    };
  }
  const dir = folderOf(top);
  const half = halfMoved(top, common);
  const head = commitOf(top, headOf(dir));
  const wentOn = !!head && head !== first;
  if (half?.here && !half.branch && wentOn && !last)
    throw new Error(
      `${MAP_DIR}/ is left of a move that was stopped before both pages were compared, and has commits made since: ${gitLine(dir, `log ${first}..HEAD`)} lists them. Keep what you need of them somewhere else, then ${gitLine(dir, `checkout --detach ${first}`)}, and run \`branch --write\` again`,
    );
  // Opened anew since, or somebody went on from there: the folder is a map's, and nothing that was left.
  if (!half?.here || wentOn) {
    endStarted(top);
    return nothing;
  }
  const there = fs.existsSync(dir);
  const why = takeBack(top, common, first);
  if (why) throw new Error(why);
  endStarted(top);
  return {
    done: null,
    note: there
      ? `an earlier run was stopped half-way, and the ${MAP_DIR}/ it left was removed first`
      : "",
  };
}
