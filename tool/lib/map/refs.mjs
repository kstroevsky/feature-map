// @ts-check
// Changing the refs that all checkouts share: the map's branch, and the saves that stopped.

import fs from "node:fs";
import path from "node:path";
import { git } from "../git.mjs";
import { patience } from "./cut.mjs";
import { idOf, mapGit } from "./git.mjs";
import { pause } from "./lock.mjs";

/** How often a change is tried again that fails with no reason to be seen. */
const TRIES = 3;

/**
 * Waits while Git changes a ref, which it does with a file beside it. Killed in that moment it leaves the file, and
 * nobody can change the ref any more: one that stays the same for longer than any Git command takes is removed.
 * @param {string} file
 * @returns {boolean}  false: there was none
 */
function outlast(file) {
  let seen = "";
  let since = 0;
  for (; ; pause(50)) {
    const s = fs.statSync(file, { throwIfNoEntry: false });
    if (!s) return seen !== "";
    const now = `${s.ino} ${s.mtimeMs}`;
    if (now !== seen) since = Math.min(Date.now(), s.mtimeMs);
    seen = now;
    if (Date.now() - since < patience.ms) continue;
    fs.rmSync(file, { force: true });
    return true;
  }
}

/**
 * Changes a ref, if it still has the value that was seen.
 * @param {string} dir
 * @param {string} ref
 * @param {string} to
 * @param {string} was  "" for a ref that is not there yet
 * @returns {boolean}  false: somebody was faster
 */
export function moveRef(dir, ref, to, was) {
  for (let tries = 0; ; ) {
    try {
      mapGit(dir, [
        "update-ref",
        "--no-deref",
        ref,
        to,
        was || "0".repeat(to.length),
      ]);
      return true;
    } catch (e) {
      if (idOf(dir, ref) !== was) return false;
      const lock = git(dir, ["rev-parse", "--git-path", `${ref}.lock`]);
      if (!outlast(path.resolve(dir, lock)) && (tries += 1) > TRIES) throw e;
    }
  }
}
