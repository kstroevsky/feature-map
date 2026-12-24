// @ts-check
// The mark `branch --write` keeps in the Git directory of the code's checkout until it is done. A run that was killed
// leaves it, and by it the next one knows what is its own: the branch is made last, so until then the folder looks like
// that of a map whose branch somebody deleted.

import fs from "node:fs";
import path from "node:path";
import { commitOf, git } from "../git.mjs";
import { MAP_DIR } from "../paths.mjs";
import { holds } from "../ref.mjs";
import { FETCHED_REF, MAP_REF, commonOf, quoted, real } from "./git.mjs";
import { markerIn } from "./move-places.mjs";
import { headOf } from "./place.mjs";

/**
 * first: the commit the folder was opened at; last: the one the branch is made at, "" until both pages were compared
 * @typedef {{ first: string, last: string }} Started
 */

const MARK = "feature-map-move";

/** By its real path: that is how the marks of all checkouts are told apart. @param {string} top */
const fileOf = (top) =>
  path.join(real(git(top, ["rev-parse", "--absolute-git-dir"])), MARK);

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

/** The marks of all checkouts, each with its folder. Only files are read. @param {string} common */
function marks(common) {
  const all = path.join(common, "worktrees");
  const linked = (fs.existsSync(all) ? fs.readdirSync(all) : []).map((id) => {
    const entry = path.join(all, id);
    const link = path.join(entry, "gitdir");
    const file = fs.existsSync(link)
      ? fs.readFileSync(link, "utf8").trim()
      : "";
    return { entry, dir: file && path.dirname(file) };
  });
  return [{ entry: common, dir: path.dirname(common) }, ...linked].flatMap(
    ({ entry, dir }) => {
      const file = path.join(entry, MARK);
      const mark = read(file);
      return mark && fs.existsSync(dir) ? { file, dir, mark } : [];
    },
  );
}

/**
 * Whether a checkout's folder is what a stopped move left of itself. It is not when it was opened anew since, or when
 * the map's branch has its commit, however that came about: then it is the map's, and the mark says nothing.
 * @param {string} top
 * @param {string} dir
 * @param {string} first
 * @param {string} tip  the map's branch, or ""
 */
function isRest(top, dir, first, tip) {
  const head = commitOf(top, headOf(path.join(dir, MAP_DIR)));
  if (head && !holds(top, first, head)) return false;
  return !tip || (!!head && !holds(top, head, tip));
}

/**
 * A move that was stopped before it had made the branch, here or in another checkout: nobody has shown that its folder
 * is the map.
 * @param {string} top
 * @param {string} [common]
 * @returns {{ here: boolean, branch: boolean, text: string } | null}  branch: the map has one all the same, from
 *   somewhere else
 */
export function halfMoved(top, common = commonOf(top)) {
  const all = marks(common);
  if (!all.length) return null;
  const own = fileOf(top);
  const tip = commitOf(top, MAP_REF) || commitOf(top, FETCHED_REF);
  const found = all
    .filter(({ file }) => !tip || file === own)
    .filter(({ dir, mark }) => isRest(top, dir, mark.first, tip))
    .sort((a, b) => Number(b.file === own) - Number(a.file === own))[0];
  if (!found) return null;
  const { file, dir } = found;
  const here = file === own;
  const { config } = markerIn(dir);
  const near = path.relative(
    here ? process.cwd() : dir,
    path.join(dir, String(config)),
  );
  const run = `\`branch ${config ? quoted(near) : "<config>"} --write\``;
  return {
    ...{ here, branch: !!tip },
    text: tip
      ? `an earlier move of the map was stopped half-way and left ${MAP_DIR}/, which is not the map: ${run} removes it`
      : `a move of the map to a branch of its own was stopped half-way${here ? "" : ` in ${dir}`}: run ${run} ${here ? "" : "there "}again, it finishes that or takes back what it made`,
  };
}
