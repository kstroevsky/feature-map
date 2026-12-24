// @ts-check
// Moves a map from a folder of the code to a branch of its own, `feature-map`, and proves that it still builds the same
// page. The code's branch, index and files are only read. The branch is made last: until then all there is of the move
// is the folder it is opened in, and what this command did not finish it takes back, now or the next time.

import fs from "node:fs";
import path from "node:path";
import { commitOf, git } from "../git.mjs";
import { MAP_DIR, isOwnMap } from "../paths.mjs";
import { loadConfig } from "../project.mjs";
import { holds } from "../ref.mjs";
import { VERSION } from "../setup.mjs";
import { findMap } from "./branch.mjs";
import { atWork, finish, progress } from "./cut.mjs";
import { changes, treeOf, withIndex } from "./files.mjs";
import { hide, listed, open, shown } from "./folder.mjs";
import { MAP_BRANCH, MAP_REF, idOf, mapGit, several, words } from "./git.mjs";
import { withFolderLockSync } from "./lock.mjs";
import { cleaned, commit, whoSaves } from "./message.mjs";
import { answersText, datedAnswers } from "./move-answers.mjs";
import { differText, pageOf } from "./move-compare.mjs";
import { layOut, utf8 } from "./move-files.mjs";
import { look } from "./move-plan.mjs";
import { toolFile } from "./move-places.mjs";
import { uncommitted } from "./move-stops.mjs";
import { endStarted, setStarted, started } from "./move-started.mjs";
import { nameSome, stopText } from "./move-text.mjs";
import { lockedAway, placeOf } from "./place.mjs";
import { moveRef } from "./refs.mjs";

export { planMove } from "./move-plan.mjs";

/** @typedef {import("../types.js").WorkspaceConfig} WorkspaceConfig */
/** @typedef {import("./message.mjs").Person} Person */
/** @typedef {import("./move-plan.mjs").Look} Look */
/**
 * commit: the branch's first; answersCommit: the one with the commits of old answers, "" when there was nothing to add;
 * page: the id of what the page shows, "" when an earlier run compared it; filled: how many old answers got a commit;
 * notes: what there is to say besides
 * @typedef {{ commit: string, answersCommit: string, page: string, filled: number, notes: string[] }} Moved
 */

/** The folder as Git lists it for a command that names it. @param {string} top */
const folderOf = (top) => path.join(top, MAP_DIR);

/**
 * Removes the folder this command opened, if it is as it was made: at that commit, with those files and no other.
 * @param {string} top
 * @param {string} common
 * @param {string} first
 * @returns {string}  why it is still there, or ""
 */
function takeBack(top, common, first) {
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
const changedIn = (dir, rev) =>
  changes(dir, "diff-tree", rev, treeOf(dir)).map((c) => utf8(c.file));

/**
 * What an earlier run left here. It made the branch, and only the end of it is missing: that is done. Or it did not:
 * then its folder is taken back.
 * @param {string} top
 * @param {string} common
 * @returns {{ done: Moved | null, note: string }}
 */
function settle(top, common) {
  const mark = started(top);
  if (!mark) return { done: null, note: "" };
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
  const there = fs.existsSync(dir);
  const { place } = placeOf(dir, common);
  const head = place === "open" ? commitOf(dir, "HEAD") : "";
  // Somebody made the branch from the folder, or the folder went on from there and its branch was deleted since: then
  // it is a map's, and nothing that was left.
  const theirs = [tip, head === first ? "" : head].some(
    (c) => c && holds(top, first, c),
  );
  const why = theirs ? "" : takeBack(top, common, first);
  if (why) throw new Error(why);
  endStarted(top);
  return {
    done: null,
    note:
      there && !theirs
        ? `an earlier run was stopped half-way, and the ${MAP_DIR}/ it left was removed first`
        : "",
  };
}

/** The message of the branch's first commit. @param {Look} seen */
function firstMessage({ top, places, from, branch }) {
  const near = [places.map, ...places.designs.map((d) => d.dir)].map(
    (dir) => `${path.relative(top, dir)}/`,
  );
  return cleaned(
    [
      "The map, moved from the code to a branch of its own",
      `From the commit ${from}${branch ? ` of ${branch}` : ""}: ${[...new Set(near)].join(", ")}.`,
      `The tool in tool/ is version ${VERSION}.`,
    ].join("\n"),
  );
}

/**
 * The commit with the commits of old answers.
 * @param {Look} seen
 * @param {Person} who
 * @param {string} first
 */
function answersCommit({ cfg, top, places }, who, first) {
  const { file, features, filled, left } = datedAnswers(cfg, places, {
    match: true,
  });
  if (!filled) return { last: first, filled, left };
  const saved = JSON.parse(git(top, ["cat-file", "blob", `${first}:${file}`]));
  const text = JSON.stringify({ ...saved, features }, null, 1) + "\n";
  const tree = withIndex((_, env) => {
    mapGit(top, ["read-tree", first], { env });
    const id = mapGit(top, ["hash-object", "-w", "--stdin"], { input: text });
    const info = `100644,${id},${file}`;
    mapGit(top, ["update-index", "--add", "--cacheinfo", info], { env });
    return mapGit(top, ["write-tree"], { env });
  });
  const message = `The commit that ${answersText(filled)} from before were read at`;
  return { last: commit(top, who, message, tree, [first]), filled, left };
}

/** Why the moved map can be another one. @param {string[]} hidden */
const likely = (hidden) =>
  hidden.length
    ? `. The likely reason, files of the map that are not in Git: ${nameSome(hidden)}`
    : "";

/**
 * Opens the first commit, compares the pages, and makes the branch.
 * @param {Look} seen
 * @param {Person} who
 * @param {string} first
 * @param {{ now: string, before: import("./move-compare.mjs").Page }} o
 */
function make(seen, who, first, { now, before }) {
  const { top, hidden } = seen;
  const dir = folderOf(top);
  hide(top);
  open(top, dir, first);
  const other = changedIn(dir, first);
  if (other.length)
    throw new Error(`Git wrote files of the map otherwise: ${several(other)}`);
  const own = loadConfig(path.join(dir, "config.json"));
  if (!isOwnMap(own)) throw new Error(`${dir} was not opened as a map`);
  let after;
  try {
    after = pageOf(own, { now });
  } catch (e) {
    throw new Error(
      `the moved map builds no page: ${words(e)}${likely(hidden)}`,
    );
  }
  if (after.id !== before.id)
    throw new Error(differText(before, after) + likely(hidden));
  const { last, filled, left } = answersCommit(seen, who, first);
  setStarted(top, { first, last });
  if (!moveRef(top, MAP_REF, last, "") && idOf(top, MAP_REF) !== last)
    throw new Error(
      `another command made a branch ${MAP_BRANCH} at this moment, so this one did not`,
    );
  return { last, filled, left, page: after.id };
}

/** @param {WorkspaceConfig} cfg @param {string} top @param {string} common @returns {Moved} */
function move(cfg, top, common) {
  const { done, note } = settle(top, common);
  if (done) return done;
  try {
    const made = anew(cfg, top, common);
    return note ? { ...made, notes: [note, ...made.notes] } : made;
  } catch (e) {
    const { stderr, message } = /** @type {Error & { stderr?: Buffer }} */ (e);
    // Git's own error is told in its words. A reason of this command stays whole: it can be a list.
    const why = stderr ? words(e) : message;
    // What an earlier run left is removed, also when this one comes to nothing.
    throw new Error(note ? `${why}\nBefore that: ${note}.` : why);
  }
}

/** @param {WorkspaceConfig} cfg @param {string} top @param {string} common @returns {Moved} */
function anew(cfg, top, common) {
  // Once more: with the lock held nobody else is at it, and what an earlier run left is gone.
  const seen = look(cfg);
  if (seen.stops.length) throw new Error(stopText(seen.stops));
  const { places, files } = seen;
  const who = /** @type {Person} */ (whoSaves(top));
  const now = new Date().toISOString();
  let before;
  try {
    before = pageOf(seen.cfg, { now, toolFile: toolFile(places) });
  } catch (e) {
    throw new Error(
      `the map in the code builds no page, so there is nothing to compare the moved one with, and nothing was made: ${words(e)}`,
    );
  }
  const tree = layOut(seen.cfg, top, places, files);
  const first = commit(top, who, firstMessage(seen), tree, []);
  if (uncommitted(top, places).length || commitOf(top, "HEAD") !== seen.from)
    throw new Error(
      "the map in the code was changed while it was read, so nothing was made: run this again",
    );
  setStarted(top, { first, last: "" });
  let made;
  try {
    made = make(seen, who, first, { now, before });
  } catch (e) {
    const why = takeBack(top, common, first);
    if (!why) endStarted(top);
    throw new Error(
      `${words(e)}\n${why || `The ${MAP_DIR}/ this run made is removed again, no branch was made, and the code is as it was.`}`,
    );
  }
  const { last, filled, left, page } = made;
  const { notes } = findMap(top, { checkout: true });
  return {
    ...{ commit: first, answersCommit: last === first ? "" : last },
    ...{ page, filled },
    notes: [...left, shown(top), ...seen.notes, ...notes].filter(Boolean),
  };
}

/**
 * Makes the branch from the last committed map, and opens it.
 * @param {WorkspaceConfig} cfg
 * @returns {Moved & { seen: Look }}
 */
export function moveMap(cfg) {
  const seen = look(cfg);
  const { top, common, stops, begun } = seen;
  // What an earlier run left comes first: it may only have to be finished.
  if (stops.length && !begun) throw new Error(stopText(stops));
  const made = withFolderLockSync(folderOf(top), () => move(cfg, top, common));
  // Last of all, so that a run that was stopped anywhere before is known as one.
  endStarted(top);
  return { ...made, seen };
}
