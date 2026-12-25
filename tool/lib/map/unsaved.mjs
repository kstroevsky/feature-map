// @ts-check
// Saves that stopped. Each is kept under a ref, so that it outlives its checkout and Git's clean-up. The folder it is
// from keeps the ref's name in its own Git directory, which goes with the checkout: a ref of that name without the note
// is that of an earlier checkout at the same path.

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { commitOf, git } from "../git.mjs";
import { holds } from "../ref.mjs";
import { MAP_REF, idOf, mapGit, real } from "./git.mjs";
import { moveRef } from "./refs.mjs";
import { stillThere } from "./still-there.mjs";

const REFS = "refs/feature-map/unsaved/";

/** @param {string} name */
export const unsavedRef = (name) => REFS + name;

/** @param {string} dir */
const noteOf = (dir) =>
  path.resolve(dir, git(dir, ["rev-parse", "--git-path", "unsaved-name"]));

/**
 * The save this folder keeps. The note holds the ref's name and, from the moment there is a later save with all that is
 * in it, the commits of both. settled: the branch has it, or that later one; only the ref is left.
 * @param {string} dir
 */
function own(dir) {
  const file = noteOf(dir);
  const text = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
  const [name, earlier, later] = text.split("\n");
  const commit = name && idOf(dir, REFS + name);
  const settled =
    !!commit &&
    (holds(dir, commit, MAP_REF) ||
      (commit === earlier && !!later && holds(dir, later, MAP_REF)));
  return { file, name, commit, settled };
}

/** Whether this folder keeps a save that is not on the branch. @param {string} dir */
export function stoppedHere(dir) {
  const { commit, settled } = own(dir);
  return !!commit && !settled;
}

/** The code folder's name, as a ref can have it, and six characters of its path's hash. @param {string} dir */
function nameFor(dir) {
  const top = real(path.dirname(dir));
  const words = path
    .basename(top)
    .normalize("NFC")
    .replace(/[^\p{L}\p{N}_]+/gu, "-");
  const short = [...words].slice(0, 40).join("").replace(/^-|-$/g, "") || "map";
  const hash = crypto.createHash("sha256").update(top).digest("hex");
  return `${short}-${hash.slice(0, 6)}`;
}

/**
 * Whether a later save of this folder has all that an earlier one had.
 * @param {string} dir
 * @param {string} head  the folder's commit before the later save
 * @param {string} earlier
 * @param {string} later  a commit, or the folder's files as a tree
 */
const covered = (dir, head, earlier, later) =>
  holds(dir, earlier, later) ||
  (idOf(dir, `${earlier}^1`) === head && stillThere(dir, head, earlier, later));

/**
 * Keeps a save that stopped, in the place of the one this folder kept before.
 * @param {string} dir
 * @param {string} head  the folder's commit
 * @param {string} commit
 * @returns {string}  its name
 */
export function keepUnsaved(dir, head, commit) {
  const { file, name, commit: was, settled } = own(dir);
  if (name && (!was || settled || covered(dir, head, was, commit))) {
    fs.writeFileSync(file, `${name}\n`);
    if (moveRef(dir, REFS + name, commit, was)) return name;
    return keepUnsaved(dir, head, commit); // somebody settled it at this moment
  }
  const first = nameFor(dir);
  for (let n = 1; ; n += 1) {
    const free = n > 1 ? `${first}-${n}` : first;
    if (idOf(dir, REFS + free)) continue;
    fs.writeFileSync(file, `${free}\n`);
    if (moveRef(dir, REFS + free, commit, "")) return free;
  }
}

/**
 * Whether a name is that of this folder's own, and the folder still has all of it.
 * @param {string} dir
 * @param {string} name
 * @param {string} head
 * @param {string} tree  the folder's files
 */
export function isCovered(dir, name, head, tree) {
  const { name: ours, commit } = own(dir);
  return ours === name && covered(dir, head, commit, tree);
}

/**
 * Notes that a save has all of the one this folder keeps, before the branch gets it: it may be killed right after.
 * @param {string} dir
 * @param {string} head  the folder's commit before the save
 * @param {string} later
 */
export function coverUnsaved(dir, head, later) {
  const { file, name, commit } = own(dir);
  if (commit && covered(dir, head, commit, later))
    fs.writeFileSync(file, `${name}\n${commit}\n${later}\n`);
}

/** Git needs the lock of all packed refs for it, which somebody may hold. @param {string} dir @param {string} name @param {string} commit */
function remove(dir, name, commit) {
  try {
    mapGit(dir, ["update-ref", "-d", REFS + name, commit]);
    return true;
  } catch {
    return false; // the next save tries again
  }
}

/** Lets go of the save this folder keeps, when it is settled. @param {string} dir */
export function dropSettled(dir) {
  const { file, name, commit, settled } = own(dir);
  if (settled && remove(dir, name, commit)) fs.rmSync(file, { force: true });
}

/**
 * The end of a save that the branch has, for the one this folder kept before.
 * @param {string} dir
 * @returns {string}  the name of one that stays, since not all of it is in that save
 */
export function settleUnsaved(dir) {
  const { file, name, commit, settled } = own(dir);
  if (settled) dropSettled(dir);
  else fs.rmSync(file, { force: true });
  return commit && !settled ? name : "";
}

/** Lets go of a save that is on the branch now. @param {string} dir @param {string} name @param {string} commit */
export function dropUnsaved(dir, name, commit) {
  const { file, name: ours } = own(dir);
  if (remove(dir, name, commit) && ours === name)
    fs.rmSync(file, { force: true });
}

/**
 * The saves that stopped, of every checkout, also of those that are gone.
 * @param {string} dir
 * @returns {Array<{ name: string, commit: string, at: string, message: string }>}
 */
export function unsavedSaves(dir) {
  const ours = own(dir);
  const found = git(dir, [
    "for-each-ref",
    "--format=%(refname)%00%(objectname)%00%(committerdate:iso-strict)%00%(contents:subject)",
    // One that is on the branch is settled, also while its ref cannot be deleted.
    ...(commitOf(dir, MAP_REF) ? [`--no-merged=${MAP_REF}`] : []),
    REFS,
  ]);
  return found
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      const [ref, commit, at, message] = line.split("\0");
      return { name: ref.slice(REFS.length), commit, at, message };
    })
    .filter((u) => !ours.settled || u.name !== ours.name);
}
