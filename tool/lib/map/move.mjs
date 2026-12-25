// @ts-check
// Moves a map from a folder of the code to a branch of its own, `feature-map`, and proves that it still builds the same
// page. The code's branch, index and files are only read. The branch is made last: until then all there is of the move
// is the folder it is opened in, and what this command did not finish it takes back, now or the next time.

import path from "node:path";
import { commitOf, git } from "../git.mjs";
import { MAP_DIR, isOwnMap } from "../paths.mjs";
import { loadConfig } from "../project.mjs";
import { VERSION } from "../setup.mjs";
import { findMap } from "./branch.mjs";
import { withIndex } from "./files.mjs";
import { hide, open, shown } from "./folder.mjs";
import {
  MAP_BRANCH,
  MAP_REF,
  idOf,
  mapGit,
  quoted,
  several,
  words,
} from "./git.mjs";
import { withFolderLockSync } from "./lock.mjs";
import { cleaned, commit, fromLine, whoSaves } from "./message.mjs";
import { answersText, datedAnswers } from "./move-answers.mjs";
import { asInGit, withKept } from "./move-bytes.mjs";
import { differText, pageOf } from "./move-compare.mjs";
import { configOf, layOut, utf8 } from "./move-files.mjs";
import { look } from "./move-plan.mjs";
import { namedAsMoved, toolFile } from "./move-places.mjs";
import { uncommitted } from "./move-stops.mjs";
import { endStarted, ownAttempts, setStarted } from "./move-started.mjs";
import { nameSome, nextStep, stopText } from "./move-text.mjs";
import { changedIn, folderOf, forget, settle, takeBack } from "./move-undo.mjs";
import { notArrived } from "./move-whole.mjs";
import { moveRef } from "./refs.mjs";

export { planMove } from "./move-plan.mjs";

/** @typedef {import("../types.js").WorkspaceConfig} WorkspaceConfig */
/** @typedef {import("./message.mjs").Person} Person */
/** @typedef {import("./move-plan.mjs").Look} Look */
/**
 * commit: the branch's first; answersCommit: the one with the commits of old answers, "" when there was nothing to add;
 * page: the id of what the page shows, "" when an earlier run compared it; filled: how many old answers got a commit;
 * notes: what there is to say besides
 * @typedef {{ commit: string, answersCommit: string, page: string, filled: number, notes: string[] }} Moved
 */

/** The message of the branch's first commit. @param {Look} seen */
function firstMessage({ top, places, from, branch }) {
  const near = [places.map, ...places.designs.map((d) => d.dir)].map(
    (dir) => `${path.relative(top, dir)}/`,
  );
  return cleaned(
    [
      "The map, moved from the code to a branch of its own",
      fromLine(from, branch, [...new Set(near)]),
      `The tool in tool/ is version ${VERSION}.`,
    ].join("\n"),
  );
}

/**
 * The commit with the commits of old answers.
 * @param {Look} seen
 * @param {Person} who
 * @param {string} first
 */
function answersCommit({ cfg, top, places }, who, first) {
  const { file, features, filled, left } = datedAnswers(cfg, places, {
    match: true,
  });
  if (!filled) return { last: first, filled, left };
  const saved = JSON.parse(git(top, ["cat-file", "blob", `${first}:${file}`]));
  const text = JSON.stringify({ ...saved, features }, null, 1) + "\n";
  const tree = withIndex((_, env) => {
    mapGit(top, ["read-tree", first], { env });
    const id = mapGit(top, ["hash-object", "-w", "--stdin"], { input: text });
    const info = `100644,${id},${file}`;
    mapGit(top, ["update-index", "--add", "--cacheinfo", info], { env });
    return mapGit(top, ["write-tree"], { env });
  });
  const message = `The commit that ${answersText(filled)} from before were read at`;
  return { last: commit(top, who, message, tree, [first]), filled, left };
}

/**
 * Opens the first commit, compares the pages, and makes the branch.
 * @param {Look} seen
 * @param {Person} who
 * @param {import("./move-started.mjs").Attempt} attempt
 * @param {{ now: string, before: import("./move-compare.mjs").Page }} o
 */
function make(seen, who, attempt, { now, before }) {
  const { top, common } = seen;
  const { first } = attempt;
  const dir = folderOf(top);
  hide(top);
  open(top, dir, first);
  const other = changedIn(dir, first);
  if (other.length)
    throw new Error(
      `Git wrote files of the map otherwise: ${several(other)}. \`git config --list --show-origin\` lists the settings that can do that`,
    );
  const own = loadConfig(path.join(dir, "config.json"));
  if (!isOwnMap(own)) throw new Error(`${dir} was not opened as a map`);
  let after;
  try {
    after = pageOf(own, { now });
  } catch (e) {
    throw new Error(
      `the moved map builds no page: ${words(e)}. ${nextStep(seen)}`,
    );
  }
  if (after.id !== before.id)
    throw new Error(`${differText(before, after)}. ${nextStep(seen)}`);
  const { last, filled, left } = answersCommit(seen, who, first);
  setStarted(common, { ...attempt, last });
  if (!moveRef(top, MAP_REF, last, "") && idOf(top, MAP_REF) !== last)
    throw new Error(
      `another command made a branch ${MAP_BRANCH} at this moment, so this one did not`,
    );
  return { last, filled, left, page: after.id };
}

/** @param {WorkspaceConfig} cfg @param {string} top @param {string} common @returns {Moved} */
function move(cfg, top, common) {
  const { done, note } = settle(top, common);
  if (done) return done;
  try {
    const made = anew(cfg, top, common);
    return note ? { ...made, notes: [note, ...made.notes] } : made;
  } catch (e) {
    const { stderr, message } = /** @type {Error & { stderr?: Buffer }} */ (e);
    // Git's own error is told in its words. A reason of this command stays whole: it can be a list.
    const why = stderr ? words(e) : message;
    // What an earlier run left is removed, also when this one comes to nothing.
    throw new Error(note ? `${why}\nBefore that: ${note}.` : why);
  }
}

/** @param {WorkspaceConfig} cfg @param {string} top @param {string} common @returns {Moved} */
function anew(cfg, top, common) {
  // Once more: with the lock held nobody else is at it, and what an earlier run left is gone.
  const seen = look(cfg);
  if (seen.stops.length) throw new Error(stopText(seen.stops));
  const { places, files } = seen;
  const who = /** @type {Person} */ (whoSaves(top));
  const now = new Date().toISOString();
  const kept = asInGit(seen.cfg, top, files);
  let before;
  let renamed = false;
  try {
    before = withKept(seen.cfg, top, places, kept, (old, original) => {
      const as = namedAsMoved(old, places, top, original);
      renamed = !!as;
      return pageOf(as || old, { now, toolFile: toolFile(places) });
    });
  } catch (e) {
    throw new Error(
      `the map in the code builds no page, so there is nothing to compare the moved one with, and nothing was made: ${words(e)}. \`build ${quoted(path.relative(process.cwd(), seen.cfg.__file))}\` says so, too: mend that, commit it, and run this again`,
    );
  }
  const tree = layOut(seen.cfg, top, places, files, kept);
  const first = commit(top, who, firstMessage(seen), tree, []);
  if (
    uncommitted(seen.cfg, top, places).length ||
    commitOf(top, "HEAD") !== seen.from
  )
    throw new Error(
      "the map in the code was changed while it was read, so nothing was made: run this again",
    );
  const lost = notArrived(seen.cfg, top, places, first);
  if (lost.length)
    throw new Error(
      `the branch would not have every file of the map as it is in the code: ${nameSome(lost)}. Nothing was made. That is a fault of the tool: please report it with this line`,
    );
  const config = path.relative(top, configOf(seen.cfg));
  const attempt = { first, last: "", checkout: top, config };
  setStarted(common, attempt);
  let made;
  try {
    made = make(seen, who, attempt, { now, before });
  } catch (e) {
    const why = takeBack(top, common, [first]);
    if (!why) forget(top, common, first);
    throw new Error(
      `${words(e)}\n${why || `The ${MAP_DIR}/ this run made is removed again, no branch was made, and the code is as it was.`}`,
    );
  }
  const { last, filled, left, page } = made;
  const { notes } = findMap(top, { checkout: true, moving: true });
  return {
    ...{ commit: first, answersCommit: last === first ? "" : last },
    ...{ page, filled },
    notes: [
      ...[...left, shown(top), ...seen.notes, ...notes].filter(Boolean),
      ...(renamed
        ? [
            "the page names the saved screens of the map by their new place, and is the same but for that",
          ]
        : []),
      ...(kept.size
        ? [
            `these files have other line ends here than in Git, and the branch has them as Git has them: ${several([...kept.keys()].map(utf8))}`,
          ]
        : []),
    ],
  };
}

/**
 * Makes the branch from the last committed map, and opens it.
 * @param {WorkspaceConfig} cfg
 * @returns {Moved & { seen: Look }}
 */
export function moveMap(cfg) {
  const seen = look(cfg);
  const { top, common, stops } = seen;
  // What an earlier run left comes first: it may only have to be finished.
  if (stops.length && !(common && ownAttempts(top, common).length))
    throw new Error(stopText(stops));
  const made = withFolderLockSync(folderOf(top), () => move(cfg, top, common));
  // Last of all, so that a run that was stopped anywhere before is known as one.
  endStarted(common, made.commit);
  return { ...made, seen };
}
