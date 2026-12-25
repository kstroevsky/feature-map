// @ts-check
// Saving a map that has a branch of its own: its folder's edits become one commit there, put together with the saves
// that came from other checkouts meanwhile. What cannot be saved stays in the folder, and is said.

import path from "node:path";
import { commitOf } from "../git.mjs";
import { MAP_DIR } from "../paths.mjs";
import { loadConfig } from "../project.mjs";
import { holds } from "../ref.mjs";
import { stray, strayText } from "./bounds.mjs";
import { answersText } from "./clash-answers.mjs";
import { atWork, progress } from "./cut.mjs";
import { changes, treeOf } from "./files.mjs";
import { byName } from "./folder.mjs";
import { forward, noteSaved, standing } from "./forward.mjs";
import {
  MAP_BRANCH,
  MAP_REF,
  gitLine,
  idOf,
  mapGit,
  several,
  words,
} from "./git.mjs";
import { withFolderLockSync } from "./lock.mjs";
import { contentsOf, mergeCommits, nameOf } from "./merge-commits.mjs";
import { isCopy } from "./merge-records.mjs";
import { cleaned, commit, whoSaves } from "./message.mjs";
import { placeOf } from "./place.mjs";
import { parsed } from "./record-names.mjs";
import { moveRef } from "./refs.mjs";
import {
  chooser,
  clashText,
  leftText,
  mendText,
  nobody,
} from "./save-text.mjs";
import {
  coverUnsaved,
  dropSettled,
  dropUnsaved,
  isCovered,
  keepUnsaved,
  settleUnsaved,
  unsavedRef,
  unsavedSaves,
} from "./unsaved.mjs";

export { mergeCommits } from "./merge-commits.mjs";
export { unsavedSaves } from "./unsaved.mjs";

/** @typedef {import("./merge-commits.mjs").Clash} Clash */
/** @typedef {{ mine?: string[], branch?: string[], from?: string }} SaveOptions  whose version of what stands: a record, a file or "all"; from: a save that stopped */
/**
 * commit: the save on the branch; when it stopped, the commit that holds it, if there is one.
 * @typedef {{ state: "nothing" | "saved" | "stopped", commit: string, clashes: Clash[], problems: string[], text: string }} SaveResult
 */

/** How often a save is put together anew because others were faster. */
const TURNS = 5;

/** @param {SaveResult["state"]} state @param {string} text @param {Partial<SaveResult>} [more] @returns {SaveResult} */
const result = (state, text, more) => ({
  ...{ state, commit: "", clashes: [], problems: [] },
  ...{ text, ...more },
});
/** @param {string} why @param {Partial<SaveResult>} [more] */
const stopped = (why, more) => result("stopped", `not saved: ${why}`, more);

/**
 * Saves what is in the map's folder to its branch. It never throws.
 * @param {string} dir
 * @param {string} message
 * @param {SaveOptions} [o]
 * @returns {SaveResult}
 */
export function saveMap(dir, message, o = {}) {
  try {
    return withFolderLockSync(dir, () => {
      const { why, entry } = ready(dir);
      return why ? stopped(why) : save(dir, entry, cleaned(message), o);
    });
  } catch (e) {
    return stopped(words(e));
  }
}

/**
 * The end of a save that the branch has. What goes wrong from here on does not make it one that failed.
 * @param {SaveResult} r
 * @param {Array<() => string[]>} steps  each says what a person should know
 * @returns {SaveResult}
 */
function ended(r, ...steps) {
  const notes = steps.flatMap((step) => {
    try {
      return step();
    } catch (e) {
      return [words(e)];
    }
  });
  return { ...r, text: [r.text, ...notes].join("\n") };
}

/** Whether a save can begin. @param {string} dir @returns {{ why: string, entry: string }} */
function ready(dir) {
  const { place, entry } = placeOf(dir);
  /** @param {string} why */
  const no = (why) => ({ why, entry });
  // A copied folder still names the original's entry: Git run in it would save there.
  if (place !== "open")
    return no(
      `${dir} is not tied to this project: \`where --checkout\` says what to do`,
    );
  const busy = atWork(dir, entry);
  if (busy) return no(busy);
  if (progress(dir, entry) !== "whole")
    return no(
      `a checkout was cut short in ${MAP_DIR}/: \`where --checkout\` finishes it`,
    );
  if (!commitOf(dir, MAP_REF)) return no(standing(dir).why);
  const other = byName(dir);
  return no(
    other
      ? `${other} has the branch ${MAP_BRANCH} out by name, and a save would look like an edit there: ${gitLine(other, "checkout --detach")}`
      : "",
  );
}

/** The commit two others go on from, or "" when they have none. @param {string} dir @param {string} a @param {string} b */
function baseOf(dir, a, b) {
  try {
    return mapGit(dir, ["merge-base", a, b]);
  } catch (e) {
    // It ends with 1 and without a word when there is none. Anything else is a fault, which has words.
    if (/** @type {{ status?: number }} */ (e).status === 1) return "";
    throw e;
  }
}

/** The changed files that are no JSON: somebody is writing them, or they were cut short. @param {string} dir @param {string} from @param {string} tree */
function broken(dir, from, tree) {
  const files = changes(dir, "diff-tree", from, tree).filter(
    (c) => c.status !== "D" && /\.json$/.test(c.file) && !isCopy(c.file),
  );
  const contents = contentsOf(
    dir,
    files.map((c) => c.id),
  );
  return files
    .filter((c) => parsed(String(contents.get(c.id))) === undefined)
    .map((c) => nameOf(c.file));
}

/**
 * @param {string} dir
 * @param {string} entry
 * @param {string} message
 * @param {SaveOptions} o
 * @returns {SaveResult}
 */
function save(dir, entry, message, o) {
  // What an earlier save left to do, if it was killed. A part of a newer save in the folder is not an edit made here.
  const { notes } = forward(dir);
  if (progress(dir, entry) !== "whole") return stopped(notes.join("\n"));
  dropSettled(dir);
  const head = commitOf(dir, "HEAD");
  const tip = commitOf(dir, MAP_REF);
  const tree = treeOf(dir);
  if (o.from) {
    const kept = idOf(dir, unsavedRef(o.from));
    if (!kept) {
      const names = unsavedSaves(dir).map((u) => u.name);
      return stopped(
        `there is no stopped save called ${o.from}${names.length ? `, only ${names.join(", ")}` : ""}`,
      );
    }
    // This folder's own is saved with what was edited since.
    if (!isCovered(dir, o.from, head, tree))
      return bring(dir, o.from, kept, message, o);
  }
  const edited = tree !== idOf(dir, `${head}^{tree}`);
  if (!edited && holds(dir, head, tip))
    return result("nothing", ["nothing to save", ...notes].join("\n"), {
      commit: tip,
    });
  const base = baseOf(dir, head, tip);
  if (!base)
    return stopped(
      `${MAP_DIR}/ is at a commit that has nothing in common with the branch ${MAP_BRANCH}. Its files stay as they are: copy what you need, then ${gitLine(dir, `checkout --detach ${MAP_BRANCH}`)}`,
    );
  const files = broken(dir, base, tree);
  if (files.length)
    return stopped(
      `${several(files)} is not whole JSON. Mend it in ${MAP_DIR}/, then save again`,
    );
  const who = whoSaves(dir);
  if (!who) return stopped(nobody(dir));
  const mine = edited ? commit(dir, who, message, tree, [head]) : head;
  if (edited) noteSaved(entry, mine);
  coverUnsaved(dir, head, mine);
  const r = put(dir, who, message, mine, o, () => keepUnsaved(dir, head, mine));
  if (r.state !== "saved") return r;
  return ended(
    r,
    () => forward(dir).notes,
    () => {
      const left = settleUnsaved(dir);
      return left ? [leftText(dir, message, left)] : [];
    },
    // Saved all the same: a map is mended by saving it.
    () => {
      const wrong = stray(
        loadConfig(path.join(dir, "config.json"), { any: true }),
      );
      return wrong.length ? [strayText(wrong)] : [];
    },
  );
}

/** Puts a save that stopped on the branch; the folder's own edits stay as they are. @param {string} dir @param {string} name @param {string} kept @param {string} message @param {SaveOptions} o */
function bring(dir, name, kept, message, o) {
  const tip = commitOf(dir, MAP_REF);
  if (holds(dir, kept, tip)) {
    dropUnsaved(dir, name, kept);
    return result("nothing", `${name} is on the branch already`, {
      commit: tip,
    });
  }
  const who = whoSaves(dir);
  if (!who) return stopped(nobody(dir));
  const r = put(dir, who, message, kept, o, () => name);
  if (r.state !== "saved") return r;
  return ended(
    r,
    () => forward(dir).notes,
    () => {
      dropUnsaved(dir, name, kept);
      return [];
    },
  );
}

/**
 * Brings a commit to the branch, put together with what is there. The folder is not touched.
 * @param {string} dir
 * @param {import("./message.mjs").Person} who
 * @param {string} message
 * @param {string} mine
 * @param {SaveOptions} o
 * @param {() => string} keep  keeps the commit when it has to stop, and says under what name
 * @returns {SaveResult}
 */
function put(dir, who, message, mine, o, keep) {
  // The edits are in the folder too: without a ref there is still something to go on from.
  const kept = () => {
    try {
      return keep();
    } catch {
      return "";
    }
  };
  for (let turn = 0; turn < TURNS; turn += 1) {
    const tip = commitOf(dir, MAP_REF);
    let next = mine;
    if (!holds(dir, tip, mine)) {
      const base = baseOf(dir, mine, tip);
      if (!base)
        return stopped(
          `it has nothing in common with the branch ${MAP_BRANCH}`,
          { commit: mine },
        );
      const chosen = chooser(o);
      /** @type {ReturnType<typeof mergeCommits>} */
      let merged;
      try {
        merged = mergeCommits(dir, { base, mine, branch: tip }, chosen.choose);
      } catch (e) {
        const name = kept();
        const why = `it could not be put together with the saves of others: ${words(e)}`;
        return stopped(mendText(dir, message, name, o.from, [why]), {
          commit: mine,
        });
      }
      const { tree, clashes, problems } = merged;
      if (clashes.length || problems.length) {
        const name = kept();
        const sides = { base, mine, branch: tip };
        const about = clashes.length ? answersText(dir, sides, clashes) : [];
        const text = clashes.length
          ? clashText(dir, message, name, o.from, clashes, chosen, about)
          : mendText(dir, message, name, o.from, [
              "together with the saves of others the map would have problems that neither has alone",
              ...problems,
            ]);
        return stopped(text, { commit: mine, clashes, problems });
      }
      next = commit(dir, who, message, tree, [tip, mine]);
    }
    if (moveRef(dir, MAP_REF, next, tip))
      return result("saved", `saved ${next.slice(0, 7)} to ${MAP_BRANCH}`, {
        commit: next,
      });
  }
  return stopped(
    `other saves were faster ${TURNS} times. The edits stay in ${path.basename(dir)}/: save again`,
    { commit: mine },
  );
}
