// @ts-check
// Whose folder `.feature-map/` is. A checkout and its repository name each other in two small files: `.git` in the
// folder, and `gitdir` in the repository's entry for it. After a project was renamed or copied they name the old place.

import fs from "node:fs";
import path from "node:path";
import { commonOf, real } from "./git.mjs";
import { holderOf, pause } from "./lock.mjs";

/**
 * free: nothing is there; open: this checkout's own; moved: the same, but its links are those of the place the project
 * was moved or copied from; taken: something else, and `whose` when that is known.
 * @typedef {{ place: "free" | "open" | "moved" | "taken", entry: string, whose: string }} Place
 */

/** The path a file holds, or "". @param {string} file @param {RegExp} [form] */
function named(file, form = /^(.+?)\r?\n?$/) {
  try {
    const found = form.exec(fs.readFileSync(file, "utf8"))?.[1];
    return found ? path.resolve(path.dirname(file), found) : "";
  } catch {
    return "";
  }
}

/** The entry a checkout's `.git` file names. @param {string} dir */
const entryOf = (dir) =>
  named(path.join(dir, ".git"), /^gitdir: (.+[\\/]worktrees[\\/].+?)\r?\n?$/);
/** The folder an entry names. @param {string} entry */
const folderOf = (entry) => {
  const link = named(path.join(entry, "gitdir"));
  return link && path.dirname(link);
};

/** @param {string} a @param {string} b */
const same = (a, b) =>
  !!a && real(a).normalize("NFC") === real(b).normalize("NFC");

/** The commit a checkout is at, as every checkout of its repository can ask for it. @param {string} dir */
export const headOf = (dir) => `worktrees/${path.basename(entryOf(dir))}/HEAD`;

/**
 * What is where the map's folder goes. Only files are read: in a copied project, Git run in the folder would work on
 * the original.
 * @param {string} dir
 * @param {string} [common]  where the repository of the folder above keeps its data
 * @returns {Place}
 */
export function placeOf(dir, common = commonOf(path.dirname(dir))) {
  /** @param {string} [whose] @returns {Place} */
  const taken = (whose = "") => ({ place: "taken", entry: "", whose });
  const there = fs.lstatSync(dir, { throwIfNoEntry: false });
  // A link is not followed: the map would be checked out where it leads, and the code's Git would show the link.
  if (there && !there.isDirectory()) return taken();
  if (!there || !fs.readdirSync(dir).length)
    return { place: "free", entry: "", whose: "" };

  const link = entryOf(dir);
  if (!link) return taken();
  const entry = path.join(common, "worktrees", path.basename(link));
  const holder = folderOf(entry);
  const ours = same(link, entry);
  // Two folders on one entry would undo each other's checkouts.
  if (holder && !same(holder, dir) && same(entryOf(holder), entry))
    return taken(holder);
  if (ours && holder) return { place: "open", entry, whose: "" };
  // Another repository's: moved here from there, or a copy of the one it has. In a copied project it is a copy too, but
  // then the copied entry names the same original.
  const theirs = folderOf(link);
  if (theirs && !same(theirs, holder)) return taken(theirs);
  return holder ? { place: "moved", entry, whose: "" } : taken();
}

/**
 * Whether a person locked the folder, which is gone: Git then keeps its entry, and is not overruled. A checkout that was
 * cut short leaves a lock too, but no index.
 * @param {string} dir
 * @param {string} common
 */
export function lockedAway(dir, common) {
  const all = path.join(common, "worktrees");
  return (fs.existsSync(all) ? fs.readdirSync(all) : [])
    .map((id) => path.join(all, id))
    .some(
      (entry) =>
        same(folderOf(entry), dir) &&
        ["index", "locked"].every((f) => fs.existsSync(path.join(entry, f))),
    );
}

/** How old Git's lock on an index is, in milliseconds, before it counts as left behind. */
const LEFT = 2000;

/**
 * How far the last checkout in the folder came. whole: to its end; busy: another command is making it now; cut: it was
 * killed, and the folder has some files of one commit and some of another, or not all.
 * @param {string} dir
 * @param {string} entry
 * @returns {"whole" | "busy" | "cut"}
 */
export function progress(dir, entry) {
  const index = path.join(entry, "index");
  for (;;) {
    const lock = fs.statSync(`${index}.lock`, { throwIfNoEntry: false });
    const there = fs.existsSync(index);
    if (there && !lock) return "whole";
    if (holderOf(dir)) return there ? "whole" : "busy";
    if (!lock || Date.now() - lock.mtimeMs > LEFT) return "cut";
    pause(50); // a Git command somebody runs by hand holds it for a moment
  }
}

/**
 * Joins the folder to this repository's entry for it. Not `git worktree repair`: that also rewrites every other checkout
 * the repository lists, and in a copied project those are the original's.
 * @param {string} dir
 * @param {string} entry
 */
export function join(dir, entry) {
  const link = path.join(dir, ".git");
  // This one first: cut short here, the folder is found by it, and the other one is written next time.
  if (!same(entryOf(dir), entry)) fs.writeFileSync(link, `gitdir: ${entry}\n`);
  if (!same(folderOf(entry), dir))
    fs.writeFileSync(path.join(entry, "gitdir"), `${link}\n`);
}
