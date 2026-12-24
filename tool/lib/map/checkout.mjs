// @ts-check
// The code's side of a map: the checkout a folder is in, the branches in the way of the map's folder, and a map kept in
// the code.

import fs from "node:fs";
import path from "node:path";
import { git } from "../git.mjs";
import { MAP_DIR, MARKER } from "../paths.mjs";
import { noGit, real, words } from "./git.mjs";

/** @typedef {import("../types.js").MapStatus} MapStatus */

/**
 * The checkout a folder is in.
 * @param {string} at
 * @returns {{ top: string, common: string, why: string }}  top: "" outside a repository; common: where the repository
 *   keeps its data, "" when Git cannot say, and then `why`
 */
export function checkoutOf(at) {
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
export function trackedBy(top) {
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

/**
 * The map kept in the code, by the nearest marker from a folder up to the project's top.
 * @param {MapStatus} status
 * @param {string} at
 */
export function inCode(status, at) {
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
