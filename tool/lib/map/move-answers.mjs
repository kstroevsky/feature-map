// @ts-check
// Answers to "is it built" from before answers recorded their code get the commit they were read at: the last one of
// the code by their date, on the branch they name. One whose places were not there then stays as it is.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { answerRef, makeAnswer } from "../answer-record.mjs";
import { citedPlace, isRecorded, placeText } from "../answers.mjs";
import { appOptions, gatherApp, readVerdicts, verdictsPath } from "../app.mjs";
import { rel } from "../canvas.mjs";
import { commitOf, git, repositoryOf } from "../git.mjs";
import { evidenceRoot } from "../paths.mjs";
import { resolveRef } from "../ref.mjs";
import { placed } from "./move-places.mjs";

/** @typedef {import("../types.js").WorkspaceConfig} WorkspaceConfig */
/** @typedef {import("../types.js").AppVerdict} AppVerdict */

/** Why an answer stays as it is: of one, and of several. */
const WHY = {
  gone: [
    "cites code that was not there then",
    "cite code that was not there then",
  ],
  place: [
    "cites something that is not one place in the code",
    "cite something that is not one place in the code",
  ],
  branch: ["names a branch that is not here", "name a branch that is not here"],
  early: [
    "is older than the code's history here",
    "are older than the code's history here",
  ],
  date: ["has no date", "have no date"],
};

/** @param {number} n */
export const answersText = (n) => `${n} answer${n === 1 ? "" : "s"}`;

/**
 * The last commit of the app's code by the end of a day, on a branch or in what is checked out. Answers are dated by the
 * day in UTC.
 * @param {WorkspaceConfig} cfg
 */
function commitsOf(cfg) {
  const code = (cfg.import?.app?.code || []).map((p) => rel(cfg, p));
  const repo = repositoryOf(
    code.length ? code : [evidenceRoot(cfg) || cfg.__dir],
  );
  const paths = code.length && repo ? repo.paths : [];
  /** @type {Map<string, string>} */
  const known = new Map();
  /** @param {string} day @param {string} [ref] @returns {string} */
  return (day, ref) => {
    if (!repo) return "early";
    const tip = ref
      ? resolveRef(repo.root, ref)?.commit
      : commitOf(repo.root, "HEAD");
    if (!tip) return ref ? "branch" : "early";
    const key = `${day} ${tip}`;
    if (!known.has(key)) {
      const args = ["rev-list", "-1", `--before=${day}T23:59:59Z`, tip];
      known.set(key, git(repo.root, [...args, "--", ...paths]) || "early");
    }
    return known.get(key) || "";
  };
}

/** One old answer with its commit, or why not. @param {WorkspaceConfig} cfg @param {AppVerdict} old @param {ReturnType<typeof commitsOf>} commitAt */
function dated(cfg, old, commitAt) {
  const day = /^\d{4}-\d\d-\d\d(?!\d)/.exec(old.at || "")?.[0];
  if (!day) return "date";
  let ref;
  try {
    ref = answerRef(old.files);
  } catch {
    return "place";
  }
  const commit = commitAt(day, ref);
  if (Object.hasOwn(WHY, commit)) return commit;
  const files = (old.files || []).map((text) =>
    placeText({ ...citedPlace(text), ref: "" }),
  );
  try {
    const made = makeAnswer(cfg, { ...old, files, at: day }, { ref: commit });
    const prints = made.code || {};
    // By the words of the answer itself: that is how a place finds its print.
    const code = Object.fromEntries(
      (old.files || []).map((text, i) => [
        text,
        prints[/** @type {string[]} */ (made.files)[i]],
      ]),
    );
    return { commit, ...(old.files?.length ? { code } : {}) };
  } catch {
    return "gone";
  }
}

/**
 * The map's old answers with the commit each was read at. Nothing is written in the map.
 * @param {WorkspaceConfig} given
 * @param {import("./move-places.mjs").Places} places
 * @param {{ match?: boolean }} [o]  match: also what the automatic check found then, for what was not built. It reads
 *   the whole app at each of the commits
 * @returns {{ file: string, features: Record<string, AppVerdict>, filled: number, left: string[] }}  file: theirs on
 *   the branch
 */
export function datedAnswers(given, places, { match = false } = {}) {
  const file = placed(places, verdictsPath(given)) || "";
  const features = file ? { ...readVerdicts(given) } : {};
  // By their day: the answers of one commit follow one another, and it is unpacked once.
  const old = Object.entries(features)
    .filter(([, answer]) => !isRecorded(answer))
    .sort(([, a], [, b]) => String(a.at).localeCompare(String(b.at)));
  if (!old.length) return { file, features, filled: 0, left: [] };
  const cache = fs.mkdtempSync(path.join(os.tmpdir(), "feature-answers-"));
  const cfg = { ...given, cache };
  try {
    const commitAt = commitsOf(cfg);
    /** @type {Map<string, string[]>} */
    const left = new Map();
    /** @type {Map<string, string[]>} */
    const missing = new Map();
    for (const [id, answer] of old) {
      const found = dated(cfg, answer, commitAt);
      if (typeof found === "string")
        left.set(found, [...(left.get(found) || []), id]);
      else {
        features[id] = { ...answer, ...found };
        if (answer.state === "missing" || answer.state === "removed")
          missing.set(found.commit, [...(missing.get(found.commit) || []), id]);
      }
    }
    const options = match ? appOptions(cfg) : null;
    for (const [commit, ids] of options ? missing : []) {
      const app = gatherApp(cfg, {
        options: {
          .../** @type {NonNullable<typeof options>} */ (options),
          ref: commit,
        },
      });
      for (const id of ids) {
        const auto = app?.byFeature[id]?.auto;
        if (auto)
          features[id].match = /** @type {AppVerdict["match"]} */ (auto);
      }
    }
    return {
      ...{ file, features },
      filled: old.length - [...left.values()].flat().length,
      left: Object.entries(WHY).flatMap(([why, [one, more]]) => {
        const ids = left.get(why) || [];
        return ids.length
          ? `${answersText(ids.length)} ${ids.length === 1 ? one : more}: ${ids.sort().join(", ")} (kept, with no commit)`
          : [];
      }),
    };
  } finally {
    fs.rmSync(cache, { recursive: true, force: true });
  }
}
