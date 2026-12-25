// @ts-check
// The marks `branch --write` keeps until it is done: a small file for each attempt, named by the commit it began with.
// The branch is made last, so until then what it opened looks like a map whose branch somebody deleted; by the mark every
// command knows better. The marks are where all checkouts share their data: they stay when the checkout of a move goes.

import fs from "node:fs";
import path from "node:path";
import { commitOf } from "../git.mjs";
import { MAP_DIR } from "../paths.mjs";
import { holds } from "../ref.mjs";
import { checkoutOf } from "./checkout.mjs";
import { FETCHED_REF, MAP_REF, commonOf, quoted } from "./git.mjs";
import { headOf, lastHeadOf, same } from "./place.mjs";

/**
 * first: the commit the folder was opened at; last: the one the branch is made at, "" until both pages were compared;
 * checkout: where it ran, "" when there is nothing left to finish; config: of the map in the code, from there
 * @typedef {{ first: string, last: string, checkout: string, config: string }} Attempt
 */

const MARKS = "feature-map-move";

/** @param {string} common @param {Attempt} attempt */
export function setStarted(common, { first, ...rest }) {
  const file = path.join(common, MARKS, first);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(`${file}.new`, JSON.stringify(rest) + "\n");
  fs.renameSync(`${file}.new`, file);
}

/** @param {string} common @param {string} first */
export const endStarted = (common, first) =>
  fs.rmSync(path.join(common, MARKS, first), { force: true });

/** Every attempt that has a mark. One whose text cannot be read still names its commit. @param {string} common */
function attempts(common) {
  const dir = path.join(common, MARKS);
  const names = fs.existsSync(dir) ? fs.readdirSync(dir) : [];
  return names
    .filter((name) => /^[0-9a-f]{40,}$/.test(name))
    .sort()
    .map((first) => {
      /** @type {Attempt} */
      const attempt = { first, last: "", checkout: "", config: "" };
      try {
        const said = fs.readFileSync(path.join(dir, first), "utf8");
        Object.assign(attempt, JSON.parse(said));
      } catch {
        // as it is
      }
      return attempt;
    });
}

/** Whether the map's branch, here or fetched, has the commit of an attempt: then it is the map, and the mark is over. */
const over = (/** @type {string} */ top, /** @type {Attempt} */ { first }) =>
  [MAP_REF, FETCHED_REF].some((ref) => holds(top, first, ref));

/**
 * The attempts whose commits nobody has shown to be the map: neither these nor what follows them is ever its branch.
 * @param {string} top
 * @param {string} common
 */
export const unfinished = (top, common) =>
  attempts(common).filter((attempt) => !over(top, attempt));

/** Removes the marks that say nothing any more. @param {string} top @param {string} common */
export function clearOver(top, common) {
  for (const attempt of attempts(common))
    if (over(top, attempt)) endStarted(common, attempt.first);
}

/** Whether a checkout of this repository is still there. @param {string} dir @param {string} common */
function isThere(dir, common) {
  if (!dir || !fs.existsSync(dir)) return false;
  const found = checkoutOf(dir);
  return same(found.top, dir) && same(found.common, common);
}

/**
 * A move that was stopped before it had made the branch, here or in another checkout that is there: its folder is not
 * the map. A folder on the map's branch, or ahead of it, is.
 * @param {string} top
 * @param {string} [common]
 * @returns {(Attempt & { here: boolean, head: string, branch: boolean, text: string }) | null}  head: the commit the
 *   folder here is at, or was when it was deleted; branch: the map has one all the same, from somewhere else
 */
export function halfMoved(top, common = commonOf(top)) {
  const open = unfinished(top, common);
  if (!open.length) return null;
  const dir = path.join(top, MAP_DIR);
  const tip = commitOf(top, MAP_REF) || commitOf(top, FETCHED_REF);
  const head =
    commitOf(top, headOf(dir)) || commitOf(top, lastHeadOf(dir, common));
  if (head && tip && (holds(top, head, tip) || holds(top, tip, head)))
    return null;
  const near = open.find(({ first, checkout }) =>
    head ? holds(top, first, head) : !tip && same(checkout, top),
  );
  const found =
    near ||
    open.find(
      ({ checkout }) =>
        !tip && !same(checkout, top) && isThere(checkout, common),
    );
  if (!found) return null;
  const { checkout, config } = found;
  const file = near
    ? path.relative(process.cwd(), path.join(top, config))
    : config;
  const run = `\`branch ${config ? quoted(file) : "<config>"} --write\``;
  return {
    ...found,
    ...{ here: !!near, head, branch: !!tip },
    text: tip
      ? `an earlier move of the map was stopped half-way and left ${MAP_DIR}/, which is not the map: ${run} removes it`
      : `a move of the map to a branch of its own was stopped half-way${near ? "" : ` in ${checkout}`}: run ${run} ${near ? "" : "there "}again, it finishes that or takes back what it made`,
  };
}

/** The attempts of this checkout, those that are over included. @param {string} top @param {string} common */
export function ownAttempts(top, common) {
  const half = halfMoved(top, common);
  return attempts(common).filter(
    ({ first, checkout }) =>
      same(checkout, top) || (half?.here && half.first === first),
  );
}
