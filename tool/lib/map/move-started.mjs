// @ts-check
// The mark `branch --write` keeps in the Git directory of the code's checkout until it is done. A run that was killed
// leaves it, and by it the next one knows what is its own: the branch is made last, so until then the folder looks like
// that of a map whose branch somebody deleted.

import fs from "node:fs";
import path from "node:path";
import { git } from "../git.mjs";

/**
 * first: the commit the folder was opened at; last: the one the branch is made at, "" until both pages were compared
 * @typedef {{ first: string, last: string }} Started
 */

const MARK = "feature-map-move";

/** @param {string} top */
const fileOf = (top) =>
  path.resolve(top, git(top, ["rev-parse", "--git-path", MARK]));

/** @param {string} file @returns {Started | null} */
function read(file) {
  try {
    const [first, last = ""] = fs.readFileSync(file, "utf8").split("\n");
    return first ? { first, last } : null;
  } catch {
    return null;
  }
}

/** What an earlier run in this checkout did not come to the end of. @param {string} top */
export const started = (top) => read(fileOf(top));

/** @param {string} top @param {Started} mark */
export function setStarted(top, { first, last }) {
  const file = fileOf(top);
  fs.writeFileSync(`${file}.new`, `${first}\n${last}\n`);
  fs.renameSync(`${file}.new`, file);
}

/** @param {string} top */
export const endStarted = (top) => fs.rmSync(fileOf(top), { force: true });

/**
 * A run that was stopped here, and the checkout of another one.
 * @param {string} top
 * @param {string} common
 */
export function startedAt(top, common) {
  const own = fileOf(top);
  const all = path.join(common, "worktrees");
  /** @type {string[][]} */
  const others = (fs.existsSync(all) ? fs.readdirSync(all) : []).map((id) => {
    const link = path.join(all, id, "gitdir");
    const file = fs.existsSync(link)
      ? fs.readFileSync(link, "utf8").trim()
      : "";
    return [path.join(all, id), file && path.dirname(file)];
  });
  const found = [[common, path.dirname(common)], ...others].find(
    ([entry, dir]) =>
      path.join(entry, MARK) !== own &&
      read(path.join(entry, MARK)) &&
      fs.existsSync(dir),
  );
  return { from: read(own)?.first ?? null, elsewhere: found?.[1] || "" };
}
