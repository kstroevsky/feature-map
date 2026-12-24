// @ts-check
// Where a project's map is: on a branch of its own, opened in this checkout's `.feature-map/`, or in the code.

import fs from "node:fs";
import path from "node:path";
import { commitOf, git } from "../git.mjs";
import { MAP_DIR, MARKER, isOwnMap } from "../paths.mjs";
import { holds } from "../ref.mjs";
import {
  FETCHED_REF,
  MAP_BRANCH,
  MAP_REF,
  branchOut,
  forward,
  hide,
  isMap,
  noGit,
  open,
  placeOf,
  real,
  restoring,
  shown,
  standing,
  words,
} from "./folder.mjs";

export { MAP_DIR };
export {
  FETCHED_REF,
  MAP_BRANCH,
  MAP_REF,
  forward,
  mapGit,
  treeOf,
} from "./folder.mjs";

/** @typedef {import("../types.js").MapStatus} MapStatus */

/**
 * The checkout a folder is in.
 * @param {string} at
 * @returns {{ top: string, common: string, why: string }}  top: "" outside a repository; common: where the repository
 *   keeps its data, "" when Git cannot say, and then `why`
 */
function checkoutOf(at) {
  let top = at;
  while (!fs.existsSync(path.join(top, ".git")) && path.dirname(top) !== top)
    top = path.dirname(top);
  if (!fs.existsSync(path.join(top, ".git"))) top = "";
  try {
    const [files, up, common] = git(at, [
      "rev-parse",
      "--is-inside-work-tree",
      "--show-cdup",
      "--git-common-dir",
    ]).split("\n");
    if (files !== "true")
      return {
        top: "",
        common: "",
        why: `${at} is a repository with no files checked out: name a checkout of the code`,
      };
    return {
      top: path.resolve(at, up || "."),
      common: real(path.resolve(at, common)),
      why: "",
    };
  } catch (e) {
    const why = noGit(e)
      ? words(e)
      : top
        ? `Git cannot open ${top}: ${words(e)}`
        : `${at} is not in a Git repository`;
    return { top, common: "", why };
  }
}

/**
 * The branches that track files where the map's folder goes. Git would put them in the place of the map's own, without a
 * word, when such a branch is checked out.
 * @param {string} top
 * @returns {{ note: string, near: boolean }}  near: this checkout or a branch that is here, not only fetched
 */
function trackedBy(top) {
  const refs = git(top, [
    "for-each-ref",
    "--format=%(refname)",
    "refs/heads",
    "refs/remotes",
  ]).split("\n");
  refs.unshift("HEAD");
  const found = git(top, ["cat-file", "--batch-check=%(objecttype)"], {
    input: refs.map((ref) => `${ref}:${MAP_DIR}\n`).join(""),
    // A clone without all objects would ask the network, once for each branch.
    env: { GIT_NO_LAZY_FETCH: "1" },
  }).split("\n");
  const names = refs.filter((_, i) => /^(tree|blob|commit)$/.test(found[i]));
  const here = names[0] === "HEAD";
  const own = names
    .filter((n) => n.startsWith("refs/heads/"))
    .map((n) => n.slice("refs/heads/".length));
  const fetched = names
    .filter((n) => n.startsWith("refs/remotes/"))
    .map((n) => n.slice("refs/remotes/".length))
    .filter(
      (n) => !/\/HEAD$/.test(n) && !own.includes(n.replace(/^[^/]+\//, "")),
    );
  const [first, ...rest] = [...own, ...fetched];
  if (!first && !here) return { note: "", near: false };
  return {
    note: `${first || "this checkout"} tracks ${MAP_DIR}/${rest.length ? ` (and ${rest.length} more)` : ""}: checking it out puts those files in the place of the map's. Take them out of that branch first: \`git rm -r --cached ${MAP_DIR}\`, then commit`,
    near: here || own.length > 0,
  };
}

/** Makes the branch at a commit, unless somebody just did. @param {string} top @param {string} commit */
function makeBranch(top, commit) {
  try {
    git(top, ["update-ref", MAP_REF, commit, "0".repeat(commit.length)]);
  } catch (e) {
    if (!commitOf(top, MAP_REF)) throw e;
  }
}

/**
 * The map kept in the code, by the nearest marker from a folder up to the project's top.
 * @param {MapStatus} status
 * @param {string} at
 */
function inCode(status, at) {
  let home = at;
  while (!fs.existsSync(path.join(home, MARKER))) {
    if (home === status.root || path.dirname(home) === home) return false;
    home = path.dirname(home);
  }
  const marker = path.join(home, MARKER);
  let named;
  try {
    named = JSON.parse(fs.readFileSync(marker, "utf8")).config;
  } catch {
    named = undefined;
  }
  const config = typeof named === "string" ? path.resolve(home, named) : "";
  if (!config || !fs.existsSync(config)) {
    status.notes.push(
      config
        ? `${marker} names ${named}, which is not there`
        : `${marker} does not say where the map is`,
    );
    return false;
  }
  const dir = path.dirname(config);
  Object.assign(status, { kind: "code", root: home, dir, config });
  return true;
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
  const say = (/** @type {string} */ note) => {
    if (note) status.notes.push(note);
  };
  let repo = checkoutOf(at);
  if (repo.top && isOwnMap({ __dir: repo.top })) {
    at = path.dirname(repo.top); // asked from inside the map: its project is the folder above
    repo = checkoutOf(at);
  }
  const { top, common } = repo;
  status.root = top || at;
  const dir = path.join(status.root, MAP_DIR);
  const config = path.join(dir, "config.json");
  const own = () => Object.assign(status, { kind: "own", dir });

  if (!common) {
    if (isOwnMap({ __dir: dir })) Object.assign(own(), { config });
    // A map in a folder that has no repository needs none.
    if (status.kind === "own" || !inCode(status, at) || top) say(repo.why);
    return;
  }

  let place = placeOf(dir, common);
  if (place === "lost" && checkout)
    try {
      git(top, ["worktree", "repair", dir]);
      place = placeOf(dir, common);
    } catch (e) {
      say(words(e));
      place = "taken"; // Git has dropped its side of it, and cannot tell what it was at
    }
  if (place === "open" && isMap(top, commitOf(dir, "HEAD"))) {
    Object.assign(own(), { config });
    say(trackedBy(top).note);
    if (checkout) keep(status, top);
    else {
      const { head, tip, why } = standing(dir);
      if (why) say(why);
      else if (head !== tip)
        say(
          `the branch ${MAP_BRANCH} has newer saves: \`where --checkout\` brings them here`,
        );
    }
    return;
  }

  const tip = commitOf(top, MAP_REF);
  const from = tip || commitOf(top, FETCHED_REF);
  if (!from || !isMap(top, from)) {
    const lost = from ? "" : restoring(top);
    if (lost) own();
    else if (!inCode(status, at) && from)
      say(
        `the branch ${MAP_BRANCH} is not a map: it has no ${MARKER} at its root that names config.json`,
      );
    say(lost);
    return;
  }
  own();
  const tracked = trackedBy(top);
  say(tracked.note);
  if (branchOut(top) === MAP_REF)
    say(
      `this checkout has the map's branch out, not the code: check out a branch of the code in ${top}`,
    );
  else if (place === "open")
    say(
      `${MAP_DIR}/ does not show the map: \`git -C "${dir}" checkout --detach ${MAP_BRANCH}\``,
    );
  else if (place === "lost") {
    status.config = config;
    say(
      `Git cannot open ${MAP_DIR}/, as after a project is moved: \`where --checkout\` repairs it`,
    );
  } else if (tracked.near) return;
  else if (place === "taken")
    say(
      `${dir} is not the map's folder: move it away, then \`where --checkout\` opens the map there`,
    );
  else if (!checkout)
    say(
      `the map is not open in this checkout yet: \`where --checkout\` opens it in ${MAP_DIR}/`,
    );
  else {
    hide(top);
    if (!tip) makeBranch(top, from);
    try {
      open(top, dir, from);
      status.made = true;
    } catch (e) {
      if (placeOf(dir, common) !== "open") throw e; // else another process was first
    }
    status.config = config;
    if (shown(top))
      say(
        `a .gitignore shows ${MAP_DIR}/ again to the code's Git: add the line /${MAP_DIR}/ at its end`,
      );
  }
}

/** Keeps an open folder hidden and level with its branch. @param {MapStatus} status @param {string} top */
function keep(status, top) {
  hide(top);
  // The branch is gone here, and the fetched copy has all this folder has: it comes back from there.
  const fetched = commitOf(top, MAP_REF) ? "" : commitOf(top, FETCHED_REF);
  if (
    fetched &&
    isMap(top, fetched) &&
    holds(top, commitOf(status.dir, "HEAD"), fetched)
  )
    makeBranch(top, fetched);
  const { notes, ...moves } = forward(status.dir);
  Object.assign(status, moves);
  status.notes.push(...notes);
}
