// @ts-check
// Where a project's map is: on a branch of its own, opened in this checkout's `.feature-map/`, or in the code.

import fs from "node:fs";
import path from "node:path";
import { commitOf, git } from "../git.mjs";
import { MAP_DIR, MARKER, isOwnMap } from "../paths.mjs";
import { holds } from "../ref.mjs";
import { checkoutOf, inCode, trackedBy } from "./checkout.mjs";
import {
  forward,
  hide,
  leftAt,
  mapAt,
  open,
  restoring,
  shown,
  standing,
} from "./folder.mjs";
import {
  FETCHED_REF,
  MAP_BRANCH,
  MAP_REF,
  branchOut,
  real,
  words,
} from "./git.mjs";
import { withFolderLockSync } from "./lock.mjs";
import { headOf, join, placeOf } from "./place.mjs";

export { MAP_DIR };
export { forward, treeOf } from "./folder.mjs";
export { FETCHED_REF, MAP_BRANCH, MAP_REF, mapGit } from "./git.mjs";

/** @typedef {import("../types.js").MapStatus} MapStatus */

/** Makes the branch at a commit, unless somebody just did. @param {string} top @param {string} commit */
function makeBranch(top, commit) {
  try {
    git(top, ["update-ref", MAP_REF, commit, "0".repeat(commit.length)]);
  } catch (e) {
    if (!commitOf(top, MAP_REF)) throw e;
  }
}

/**
 * Where a project's map is: its folder in this checkout, then its branch, then a map in the code. An older copy in the
 * code does not count once the map has a branch. It never throws: what is in the way is in `notes`.
 * @param {string} root  the project's folder, or one in it
 * @param {{ checkout?: boolean }} [o]  checkout: open the map's folder and move it forward; without it nothing changes
 * @returns {MapStatus}
 */
export function findMap(root, { checkout = false } = {}) {
  /** @type {MapStatus} */
  const status = {
    kind: "none",
    root: real(root),
    dir: "",
    config: "",
    made: false,
    moved: false,
    toolChanged: false,
    notes: [],
  };
  try {
    if (fs.statSync(root, { throwIfNoEntry: false })?.isDirectory())
      look(status, status.root, checkout);
    else status.notes.push(`there is no folder ${status.root}`);
  } catch (e) {
    status.notes.push(words(e));
  }
  return status;
}

/** @param {MapStatus} status @param {string} at @param {boolean} checkout */
function look(status, at, checkout) {
  let repo = checkoutOf(at);
  if (repo.top && isOwnMap({ __dir: repo.top })) {
    at = path.dirname(repo.top); // asked from inside the map: its project is the folder above
    repo = checkoutOf(at);
  }
  const { top, common } = repo;
  status.root = top || at;
  const dir = path.join(status.root, MAP_DIR);
  if (!common) {
    if (isOwnMap({ __dir: dir })) own(status);
    // A map in a folder that has no repository needs none.
    if (status.kind === "own" || !inCode(status, at) || top)
      status.notes.push(repo.why);
    return;
  }
  const something = () =>
    fs.existsSync(dir) || commitOf(top, MAP_REF) || commitOf(top, FETCHED_REF);
  if (!checkout || !something()) return settle(status, at, common, false);
  let inside = false;
  try {
    withFolderLockSync(dir, () => {
      inside = true;
      settle(status, at, common, true);
    });
  } catch (e) {
    if (inside) throw e;
    // Another command holds the folder, or nothing can be written here: what is there is still the answer.
    settle(status, at, common, false);
    status.notes.push(words(e));
  }
}

/** The map has a branch of its own. @param {MapStatus} status @param {boolean} [open]  its folder can be read */
function own(status, open = true) {
  const dir = path.join(status.root, MAP_DIR);
  const config = open ? path.join(dir, "config.json") : "";
  Object.assign(status, { kind: "own", dir, config });
}

/**
 * With `checkout` it is called with the folder locked: another command may have changed all this a moment ago.
 * @param {MapStatus} status
 * @param {string} at
 * @param {string} common
 * @param {boolean} checkout
 */
function settle(status, at, common, checkout) {
  const { root: top } = status;
  const dir = path.join(top, MAP_DIR);
  const say = (/** @type {string} */ note) => {
    if (note) status.notes.push(note);
  };
  const here = placeOf(dir, common);
  if (here.entry && mapAt(top, headOf(dir)) !== "no") {
    own(status);
    say(trackedBy(top).note);
    if (checkout) {
      join(dir, here.entry);
      keep(status, top);
    } else say(whereItIs(dir, here.place));
    return;
  }

  const tip = commitOf(top, MAP_REF);
  const from = tip || commitOf(top, FETCHED_REF);
  let known = mapAt(top, from);
  if (known === "unread" && checkout)
    try {
      git(top, ["cat-file", "-e", `${from}:${MARKER}`]);
      known = mapAt(top, from);
    } catch (e) {
      own(status, false);
      return say(
        `this clone does not have the map's files, and they could not be fetched: ${words(e)}`,
      );
    }
  if (known === "no") {
    const lost = from ? "" : restoring(top);
    if (lost) own(status, false);
    else if (!inCode(status, at) && from)
      say(
        `the branch ${MAP_BRANCH} is not a map: it has no ${MARKER} at its root that names config.json`,
      );
    return say(lost);
  }
  own(status, false);
  const tracked = trackedBy(top);
  say(tracked.note);
  const blocked = inTheWay(top, here);
  if (blocked || tracked.near) return say(blocked);
  const left = leftAt(top, dir, from);
  if (!checkout)
    return say(
      left
        ? `${MAP_DIR}/ was deleted, with commits that the branch ${MAP_BRANCH} does not have: \`where --checkout\` opens it at them again`
        : `the map is not open in this checkout yet: \`where --checkout\` ${known === "unread" ? "fetches its files and " : ""}opens it in ${MAP_DIR}/`,
    );
  hide(top);
  if (!tip) makeBranch(top, from);
  try {
    open(top, dir, left || from);
  } catch (e) {
    return say(`${MAP_DIR}/ could not be opened: ${words(e)}`);
  }
  own(status);
  status.made = true;
  say(standing(dir).why);
  if (shown(top))
    say(
      `a .gitignore shows ${MAP_DIR}/ again to the code's Git: add the line /${MAP_DIR}/ at its end`,
    );
}

/** What there is to say about an open folder that nobody asked to move. @param {string} dir @param {string} place */
function whereItIs(dir, place) {
  if (place === "moved")
    return `${MAP_DIR}/ is still tied to the place this project was moved or copied from: \`where --checkout\` ties it to this one`;
  const { head, tip, why } = standing(dir);
  return why || head === tip
    ? why
    : `the branch ${MAP_BRANCH} has newer saves: \`where --checkout\` brings them here`;
}

/** Why the map cannot be opened in its folder, or "". @param {string} top @param {import("./place.mjs").Place} here */
function inTheWay(top, { place, whose }) {
  const dir = path.join(top, MAP_DIR);
  if (branchOut(top) === MAP_REF)
    return `this checkout has the map's branch out, not the code: check out a branch of the code in ${top}`;
  if (place === "free") return "";
  if (place === "open")
    return `${MAP_DIR}/ does not show the map: \`git -C "${dir}" checkout --detach ${MAP_BRANCH}\``;
  return whose
    ? `${dir} is not this checkout's own: Git keeps it for ${whose}. Move it away, then \`where --checkout\` opens the map there`
    : `${dir} is not the map's folder: move it away, then \`where --checkout\` opens the map there`;
}

/** Keeps an open folder hidden and level with its branch. @param {MapStatus} status @param {string} top */
function keep(status, top) {
  hide(top);
  // The branch is gone here, and the fetched copy has all this folder has: it comes back from there.
  const fetched = commitOf(top, MAP_REF) ? "" : commitOf(top, FETCHED_REF);
  if (
    fetched &&
    mapAt(top, fetched) !== "no" &&
    holds(top, commitOf(status.dir, "HEAD"), fetched)
  )
    makeBranch(top, fetched);
  const { notes, ...moves } = forward(status.dir);
  Object.assign(status, moves);
  status.notes.push(...notes);
}
