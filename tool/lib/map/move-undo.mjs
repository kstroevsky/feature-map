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
import { checkouts, listed } from "./folder.mjs";
import { MAP_REF, gitLine, mapGit, quoted, several, words } from "./git.mjs";
import { utf8 } from "./move-files.mjs";
import {
  endStarted,
  halfMoved,
  ownAttempts,
  setStarted,
  unfinished,
} from "./move-started.mjs";
import { lockedAway, placeOf } from "./place.mjs";

/** @typedef {import("./move.mjs").Moved} Moved */

/** The folder as Git lists it for a command that names it. @param {string} top */
export const folderOf = (top) => path.join(top, MAP_DIR);

/**
 * Removes the folder this command opened, if it is as it was made: at a commit of the move, with its files and no other.
 * @param {string} top
 * @param {string} common
 * @param {string[]} made  the commits of the move
 * @returns {string}  why it is still there, or ""
 */
export function takeBack(top, common, made) {
  try {
    return removed(top, common, made);
  } catch (e) {
    return `${MAP_DIR}/, which this command made, could not be removed: ${words(e)}. Run \`branch --write\` again when that is solved`;
  }
}

/** @param {string} top @param {string} common @param {string[]} made @returns {string} */
function removed(top, common, made) {
  const dir = folderOf(top);
  const { place, entry } = placeOf(dir, common);
  const remove = () => mapGit(top, ["worktree", "remove", MAP_DIR]);
  if (place === "free") {
    // The folder is gone, or was never filled, and Git may still list it.
    if (fs.existsSync(dir)) fs.rmdirSync(dir);
    const still = listed(top, dir);
    if (!still || !made.includes(still.head)) return "";
    if (lockedAway(dir, common))
      return `${dir} is gone, and somebody locked it in Git: ${gitLine(top, `worktree unlock ${quoted(dir)}`)}, then run \`branch --write\` again`;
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
      return removed(top, common, made);
  }
  const busy = atWork(dir, entry);
  if (busy) return busy;
  const head = commitOf(dir, "HEAD");
  if (!made.includes(head)) return changed("it is at another commit");
  // With what Git ignores: nothing here makes such a file.
  const more = git(dir, ["ls-files", "--others", "-z"]).split("\0");
  const files = new Set([...changedIn(dir, head), ...more].filter(Boolean));
  if (files.size) return changed(several([...files]));
  remove();
  return "";
}

/**
 * The end of an attempt that was taken back. While a folder is still at its commits somewhere, as when a person moved it
 * away with Git, the mark stays, as nobody's: there is nothing to finish, and it is no more the map there than here.
 * @param {string} top
 * @param {string} common
 * @param {string} first
 */
export function forget(top, common, first) {
  const left =
    unfinished(top, common).some((attempt) => attempt.first === first) &&
    checkouts(top).some(({ head }) => head && holds(top, first, head));
  if (left) setStarted(common, { first, last: "", checkout: "", config: "" });
  else endStarted(common, first);
}

/** The files of the open folder that are not those of a commit. @param {string} dir @param {string} rev */
export const changedIn = (dir, rev) =>
  changes(dir, "diff-tree", rev, treeOf(dir)).map((c) => utf8(c.file));

/** What to do with commits somebody made in what a stopped move left. @param {string} top @param {string} first @param {string} head */
function madeSince(top, first, head) {
  const dir = folderOf(top);
  const then = fs.existsSync(dir)
    ? gitLine(dir, `checkout --detach ${first}`)
    : `${gitLine(top, "worktree prune")}, as the folder is deleted (it makes Git forget every checkout that is not there now)`;
  return `${MAP_DIR}/ is left of a move that was stopped before it had made the branch, and has commits made since: ${gitLine(top, `log ${first}..${head}`)} lists them. Keep what you need of them somewhere else, then ${then}, and run \`branch --write\` again`;
}

/**
 * What an earlier run left here. It made the branch, and only the end of it is missing: that is done. Or it did not:
 * then its folder is taken back.
 * @param {string} top
 * @param {string} common
 * @returns {{ done: Moved | null, note: string }}
 */
export function settle(top, common) {
  let note = "";
  for (const { first, last } of ownAttempts(top, common)) {
    const tip = commitOf(top, MAP_REF);
    if (tip && last && holds(top, last, tip)) {
      const { notes } = findMap(top, { checkout: true, moving: true });
      const answersCommit = last === first ? "" : last;
      notes.unshift(
        ...[note].filter(Boolean),
        "an earlier run was stopped right before its end, after both pages were compared: this one finished it",
      );
      return {
        done: { commit: first, answersCommit, page: "", filled: 0, notes },
        note: "",
      };
    }
    const half = halfMoved(top, common);
    if (half?.here && half.first === first) {
      const { head } = half;
      const made = [first, last].filter(Boolean);
      if (head && !made.includes(head))
        throw new Error(madeSince(top, first, head));
      const there = fs.existsSync(folderOf(top));
      const why = takeBack(top, common, made);
      if (why) throw new Error(why);
      if (there)
        note = `an earlier run was stopped half-way, and the ${MAP_DIR}/ it left was removed first`;
    }
    forget(top, common, first);
  }
  return { done: null, note };
}
