// @ts-check
// A checkout in a map's folder that did not come to its end. Before the tool lets Git write files there, it leaves a
// mark in the folder's own Git directory. A lock on the index without that mark is somebody else's Git at work.

import fs from "node:fs";
import path from "node:path";
import { commitOf, gitBytes } from "../git.mjs";
import { MAP_DIR } from "../paths.mjs";
import { addAll, changes, copyIndex, undone, withIndex } from "./files.mjs";
import { gitLine, mapGit, several, words } from "./git.mjs";
import { holderOf, pause } from "./lock.mjs";
import { headOf } from "./place.mjs";

/** The commits a checkout goes from and to: the same one for a first checkout. @typedef {{ from: string, to: string }} Mark */

const MARK = "feature-map-checkout";
/** How long a Git command may go on when the command that started it was killed, in milliseconds. Tests shorten it. */
export const patience = { ms: 30_000 };
/** How long somebody's own Git may hold its lock before that is worth a word. */
const MOMENT = 500;

/** @param {string} entry @param {string} name */
const has = (entry, name) => fs.existsSync(path.join(entry, name));
/** @param {string} entry @param {string[]} names */
const drop = (entry, ...names) => {
  for (const name of names) fs.rmSync(path.join(entry, name), { force: true });
};
/** @param {string} entry */
export const unmark = (entry) => drop(entry, MARK);

/**
 * Lets Git write files in the folder. The mark stays when that fails.
 * @param {string} entry
 * @param {Mark} mark
 * @param {() => void} write
 */
export function marked(entry, { from, to }, write) {
  fs.writeFileSync(path.join(entry, MARK), `${to}\n${from}\n`);
  write();
  unmark(entry);
}

/** The mark that is there, also one that a killed command could not remove. @param {string} entry @returns {Mark | null} */
export function markIn(entry) {
  try {
    const text = fs.readFileSync(path.join(entry, MARK), "utf8");
    const [, to, from] = /^(\w{40,})\n(\w{40,})\n$/.exec(text) || [];
    return to ? { from, to } : null;
  } catch {
    return null;
  }
}

/**
 * The mark of a checkout that has not come to its end. Git writes the index of a first checkout last, and moves HEAD
 * last in every other: from then on the files are somebody's to edit, and the mark says nothing.
 * @param {string} dir
 * @param {string} entry
 */
function markOf(dir, entry) {
  const mark = markIn(entry);
  if (!mark) return null;
  const going =
    mark.from === mark.to
      ? !has(entry, "index")
      : commitOf(path.dirname(dir), headOf(dir)) === mark.from;
  return going ? mark : null;
}

/**
 * How far the last checkout in the folder came. whole: to its end; busy: another command is making it now; cut: the
 * folder has some files of one commit and some of another, or not all.
 * @param {string} dir
 * @param {string} entry
 * @returns {"whole" | "busy" | "cut"}
 */
export function progress(dir, entry) {
  const index = has(entry, "index");
  if (index && !markOf(dir, entry)) return "whole";
  if (holderOf(dir)) return index ? "whole" : "busy";
  return "cut";
}

/** What a person can be in the middle of, by what Git keeps meanwhile: the first that is there. */
const BEGUN = {
  "rebase-merge": "rebase",
  "rebase-apply/applying": "am",
  "rebase-apply": "rebase",
  MERGE_HEAD: "merge",
  CHERRY_PICK_HEAD: "cherry-pick",
  REVERT_HEAD: "revert",
};

/**
 * What to say while somebody's own Git works in the folder, such as a commit with its editor open or a merge that waits
 * for them; else "". Its lock is never removed here.
 * @param {string} dir
 * @param {string} entry
 */
export function atWork(dir, entry) {
  // Many commands hold it for a moment only, a `git status` too.
  for (const until = Date.now() + MOMENT; has(entry, "index.lock"); pause(25)) {
    if (markOf(dir, entry) || holderOf(dir)) return "";
    if (Date.now() > until)
      return `Git is working in ${MAP_DIR}/, so nothing is changed there. If no Git command is running, delete ${path.join(entry, "index.lock")}, then \`where --checkout\``;
  }
  const begun = Object.entries(BEGUN).find(([name]) => has(entry, name))?.[1];
  return begun
    ? `\`git ${begun}\` is in progress in ${MAP_DIR}/, so nothing is changed there: finish it, or ${gitLine(dir, `${begun} --abort`)}`
    : "";
}

/** What to say of a checkout that Git could not bring to its end. @param {unknown} e */
export const cutBy = (e) =>
  `a checkout was cut short in ${MAP_DIR}/: ${words(e).replace(/\.$/, "")}. \`where --checkout\` finishes it when that is solved`;

/** The path of a file named in `latin1`, byte by byte. @param {string} dir @param {string} file */
const pathOf = (dir, file) =>
  Buffer.concat([Buffer.from(`${dir}/`), Buffer.from(file, "latin1")]);

/**
 * Whether a file holds only the beginning of a version, or nothing: Git was writing it when it was killed.
 * @param {string} dir
 * @param {string} file
 * @param {string} version
 */
function halfWritten(dir, file, version) {
  const at = pathOf(dir, file);
  if (!fs.lstatSync(at).isFile()) return false;
  const part = fs.readFileSync(at);
  const whole = gitBytes(dir, ["cat-file", "blob", version]);
  return (
    part.length < whole.length && part.equals(whole.subarray(0, part.length))
  );
}

/**
 * Brings a checkout that was cut short to the commit it was going to, if Git has all that is in the files.
 * @param {string} dir
 * @param {string} entry
 * @returns {string}  why not, and what to do; "" when it is done
 */
export function finish(dir, entry) {
  // Git's own locks: of a checkout, of the last command here, and of a folder that is being made.
  const locks = ["index.lock", "HEAD.lock", "index.next.lock"];
  if (!has(entry, "index")) locks.push("locked");
  const locked = () => locks.some((name) => has(entry, name));
  // Only the command that started it may have been killed, and Git goes on: it ends its work, or fails.
  const until = Date.now() + patience.ms;
  for (let looked = false; ; pause(50)) {
    if (progress(dir, entry) !== "cut") return "";
    const busy = atWork(dir, entry);
    if (busy) return busy;
    const last = !locked() || Date.now() > until;
    if (!last && looked) continue;
    looked = true;
    try {
      const why = bring(dir, entry, last ? locks : null);
      if (why || last) return why;
    } catch (e) {
      if (last) return cutBy(e); // else a file that Git is writing at this moment
    }
  }
}

/**
 * @param {string} dir
 * @param {string} entry
 * @param {string[] | null} locks  what a killed command left; null: only look whether somebody's files are in the way
 * @returns {string}
 */
function bring(dir, entry, locks) {
  const first = !has(entry, "index");
  /** @param {string[]} files */
  const stop = (files) => {
    const left = ["index.lock", MARK].filter((name) => has(entry, name));
    const paths = left.map((name) => path.join(entry, name)).join(" and ");
    return `a checkout was cut short in ${MAP_DIR}/, and files there are changed: ${several(files)}. ${
      first
        ? "Move the folder away, then `where --checkout` opens it again"
        : `Look through them and delete ${paths}, then \`where --checkout\``
    }`;
  };
  const head = commitOf(dir, "HEAD");
  if (!head) {
    const files = fs.readdirSync(dir).filter((name) => name !== ".git");
    if (files.length) return stop(files);
    // Nothing but the link yet: the folder is opened as a new one.
    if (locks) fs.rmSync(path.join(dir, ".git"));
    return "";
  }
  const to = (!first && markIn(entry)?.to) || head;
  const moves = new Map(
    changes(dir, "diff-tree", head, to).map((c) => [c.file, c]),
  );
  return withIndex((index, env) => {
    mapGit(dir, ["read-tree", to], { env });
    addAll(
      dir,
      env,
      [...moves.keys()].filter((file) => fs.existsSync(pathOf(dir, file))),
    );
    const tree = mapGit(dir, ["write-tree"], { env });
    const found = new Map(
      changes(dir, "diff-tree", to, tree).map((c) => [c.file, c]),
    );
    const theirs = [];
    const odd = new Set();
    for (const [file, c] of found) {
      const move = moves.get(file);
      if (c.id === move?.was) continue; // Git had not come to it
      if (c.status === "A" && !move) theirs.push(`${file}\0`);
      else if (c.status === "A" || !(first || move)) odd.add(file);
      else if (c.status !== "D" && !halfWritten(dir, file, c.was))
        odd.add(file);
    }
    // What somebody staged and then put back in the file is only in the index that goes.
    const staged = first ? [] : changes(dir, "diff-index", "--cached", head);
    for (const { file, id, status } of staged) {
      const move = moves.get(file);
      const known = [move?.was, move?.id, found.get(file)?.id];
      if (status !== "D" && !known.includes(id)) odd.add(file);
    }
    if (odd.size)
      return stop([...odd].map((f) => Buffer.from(f, "latin1").toString()));
    if (!locks) return "";
    // New files of somebody's stay, as files that are not saved.
    if (theirs.length)
      mapGit(dir, ["update-index", "-z", "--force-remove", "--stdin"], {
        env,
        input: Buffer.from(theirs.join(""), "latin1"),
      });
    const now = mapGit(dir, ["write-tree"], { env });
    marked(entry, { from: head, to }, () => {
      // Beside the real index: until that is there and complete, a first checkout counts as cut short.
      const next = path.join(entry, "index.next");
      drop(entry, ...locks);
      copyIndex(index, next);
      mapGit(dir, ["read-tree", "-m", "-u", now, to], {
        env: { GIT_INDEX_FILE: next },
      });
      const why = undone(dir, head, to, next);
      if (why) throw new Error(why);
      fs.renameSync(next, path.join(entry, "index"));
      if (to !== head)
        mapGit(dir, ["update-ref", "--no-deref", "HEAD", to, head]);
    });
    return "";
  });
}
