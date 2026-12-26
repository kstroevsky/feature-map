// @ts-check
// Answers to "is it built", recorded with the code they were read in: only what somebody looked at gets a fingerprint,
// so a place that cannot be read is refused, and nothing here runs unless a person or an agent answers.

import path from "node:path";
import {
  WHY_TEXT,
  citedPlace,
  hashOf,
  isBuilt,
  isRecorded,
  pickAnswer,
  placeText,
  placesNow,
  printOf,
  readAnswer,
} from "./answers.mjs";
import { withoutAnswer } from "./answers-kept.mjs";
import { appOptions, gatherApp, readVerdicts, writeVerdict } from "./app.mjs";
import { codeView, listedName } from "./code-view.mjs";
import { repositoryOf } from "./git.mjs";
import { refOf, resolveRef } from "./ref.mjs";

/** @typedef {import("./types.js").WorkspaceConfig} WorkspaceConfig */
/** @typedef {import("./types.js").AppVerdict} AppVerdict */
/** @typedef {import("./types.js").CodeView} CodeView */

/** `a.ts:12-20`, `a.ts:L12` and `a.ts:12:5` read as a branch "a.ts" with a file named by its lines. */
const LINES = /^L?\d+([-–]L?\d+)?$/i;

/** @param {string} text */
function placeOf(text) {
  const place = citedPlace(text);
  const { ref, path: file } = place;
  if (
    !file ||
    file.includes(":") ||
    (ref && LINES.test(file)) ||
    /:0+$/.test(text)
  )
    throw new Error(
      `"${text}" is not a place in the code: write <path> or <path>:<line>, with <branch>: before it for another branch`,
    );
  return place;
}

/**
 * The branch an answer is about: the one asked for, or the one its places name. An answer has one commit, so one branch.
 * @param {string[] | undefined} files
 * @param {string} [ref]
 * @returns {string | undefined}  undefined for this checkout
 */
export function answerRef(files = [], ref) {
  const named = [
    ...new Set([ref, ...files.map((f) => placeOf(f).ref)].filter(Boolean)),
  ];
  if (named.length > 1)
    throw new Error(
      `an answer is about one branch, and this one names ${named.join(" and ")}: record one for each`,
    );
  return named[0];
}

/**
 * What a saved answer's places are read with: one that cannot be read cannot be confirmed.
 * @template T
 * @param {string} id
 * @param {() => T} read
 * @returns {T}
 */
function orAnew(id, read) {
  try {
    return read();
  } catch (e) {
    throw new Error(
      `${/** @type {Error} */ (e).message}, so this needs a new answer: --verdict ${id} --state …`,
    );
  }
}

/**
 * An answer with the commit and the fingerprints of the code it cites. Nothing is written.
 * @param {WorkspaceConfig} cfg
 * @param {{ state: AppVerdict["state"], note?: string, files?: string[], by?: string, at: string }} fields
 * @param {{ ref?: string, auto?: string }} [o]  ref: the branch that was read, this checkout without it; auto: what the
 *   automatic check finds there
 * @returns {AppVerdict}
 */
export function makeAnswer(cfg, fields, { ref, auto } = {}) {
  const about = answerRef(fields.files, ref);
  const view = codeView(cfg, { ref: about });
  // Beside a place on a branch, one that names none is still in the code asked for.
  const asked = about === ref ? view : codeView(cfg, { ref });
  /** @type {Record<string, string>} */
  const code = {};
  /** @type {string[]} */
  const unnamed = [];
  const named = (fields.files || []).map((text) => {
    const place = placeOf(text);
    const from = place.ref ? view : asked;
    const file = path
      .relative(from.root, path.resolve(from.root, place.path))
      .split(path.sep)
      .join("/");
    const body = from.read(file);
    if (body === null)
      throw new Error(
        `not in the code being read: ${file} (${from.ref ? "at " + from.ref : "this checkout; --ref <branch> reads another branch"})`,
      );
    if (!place.ref) unnamed.push(file);
    const cited = placeText({ ...place, path: file });
    try {
      code[cited] = printOf(body, place.line);
    } catch (e) {
      throw new Error(`${file}: ${/** @type {Error} */ (e).message}`);
    }
    return cited;
  });
  const files = [...new Set(named)];
  const { state, note, by, at } = fields;
  return {
    state,
    ...(note ? { note } : {}),
    ...(files.length ? { files } : {}),
    ...(by ? { by } : {}),
    at,
    ...(view.commit
      ? { commit: view.commit + (asked.changed(unnamed) ? "+" : "") }
      : {}),
    ...(files.length ? { code } : {}),
    ...(auto ? { match: /** @type {AppVerdict["match"]} */ (auto) } : {}),
  };
}

/**
 * The branch a confirmed answer is about: the one asked for. An older answer says only by its places where it was read.
 * @param {WorkspaceConfig} cfg
 * @param {string} id
 * @param {string} [ref]
 */
export function confirmRef(cfg, id, ref) {
  const saved = readVerdicts(cfg)[id];
  if (!saved)
    throw new Error(
      `no answer about "${id}" to confirm: record one with --verdict ${id} --state …`,
    );
  if (ref || isRecorded(saved)) return ref;
  return orAnew(id, () => answerRef(saved.files));
}

/**
 * The saved answer again, for the code someone has just looked at: today's lines, commit and fingerprints. Nothing is
 * written.
 * @param {WorkspaceConfig} cfg
 * @param {string} id
 * @param {{ ref?: string, auto: string, by?: string, at: string }} o  auto: what the automatic check finds there
 * @returns {AppVerdict}
 */
export function confirmAnswer(cfg, id, { ref, auto, by, at }) {
  const about = confirmRef(cfg, id, ref);
  const view = codeView(cfg, { ref: about });
  // As in makeAnswer: an older answer's place that names no branch was read in the code asked for.
  const asked = about === ref ? view : codeView(cfg, { ref });
  const { answer, standing } = pickAnswer(readVerdicts(cfg)[id], {
    auto,
    view,
  });
  if (standing?.why === "disagree")
    throw new Error(
      `${id}: two answers disagree, so none can be confirmed: record the one that is right with --verdict ${id} --state …`,
    );
  /** @type {ReturnType<typeof placesNow>} */
  const places = standing
    ? placesNow(answer, view)
    : orAnew(id, () => (answer.files || []).map(placeOf));
  const files = places.map(({ ref: from, path: file, line, why }) => {
    const named = from !== "" && from === about;
    const missing = (named ? view : asked).read(file) === null;
    if (missing || why === "gone")
      throw new Error(
        `${placeText({ ref: "", path: file, line })}: ${missing ? "the cited file is gone" : WHY_TEXT.gone}, so this needs a new answer: --verdict ${id} --state …`,
      );
    // Read on another branch before, it has now been looked at in this code.
    return placeText({ ref: named ? from : "", path: file, line });
  });
  const { state, note } = answer;
  return orAnew(id, () =>
    makeAnswer(
      cfg,
      { state, note, files, by: by || answer.by, at },
      { ref, auto },
    ),
  );
}

/** Whether the branch the map is made from is not here. @param {WorkspaceConfig} cfg */
function mapBranchGone(cfg) {
  const ref = refOf(cfg);
  if (!ref) return false;
  const top = repositoryOf(appOptions(cfg)?.code || [])?.root;
  return !resolveRef(top || codeView(cfg).root, ref);
}

/**
 * The saved answers on the code the map reads, or on the code given, for a reader that does not run the app check. The
 * note of one to check again also says when it was read in other code and the map's branch is not here to ask.
 * @param {WorkspaceConfig} cfg
 * @param {CodeView} [read]
 * @returns {(id: string, auto?: string) => ReturnType<typeof readAnswer>}  auto: what the automatic check found, when
 *   it is known
 */
export function savedAnswers(cfg, read) {
  const saved = readVerdicts(cfg);
  const judged = Object.values(saved).some((a) => a.also || isRecorded(a));
  const view = /** @type {CodeView} */ (judged ? read || mapView(cfg) : null);
  /** @type {boolean | undefined} */
  let gone;
  return (id, auto = "") => {
    const answer = Object.hasOwn(saved, id) ? saved[id] : undefined;
    const got = readAnswer(answer, { auto, view });
    const { earlier } = got;
    if (!earlier?.commit || view.has(hashOf(earlier))) return got;
    gone ??= mapBranchGone(cfg);
    if (!gone) return got;
    const note = `${earlier.note || `it said "${earlier.state}"`}; it was read in other code, and ${refOf(cfg)}, which the map is made from, is not in this clone (fetch it first?)`;
    return { ...got, earlier: { ...earlier, note } };
  };
}

/**
 * Whether somebody read a feature as built, whole or in part, on one of the other branches the map reads, and that
 * answer still holds there. A branch is read only when it is asked about.
 * @param {WorkspaceConfig} cfg
 * @returns {(id: string) => boolean}
 */
export function builtOnBranch(cfg) {
  const options = appOptions(cfg);
  const top = repositoryOf(options?.code || [])?.root || "";
  const on = (options?.branches || [])
    .filter((ref) => resolveRef(top, ref))
    .map((ref) => {
      /** @type {ReturnType<typeof savedAnswers> | undefined} */
      let answers;
      return (/** @type {string} */ id) =>
        (answers ??= savedAnswers(cfg, codeView(cfg, { ref })))(id).verdict;
    });
  return (id) =>
    on.some((read) => {
      const verdict = read(id);
      return !!verdict && isBuilt(verdict);
    });
}

/** @param {WorkspaceConfig} cfg */
function mapView(cfg) {
  try {
    return codeView(cfg, { ref: refOf(cfg) });
  } catch {
    return codeView(cfg); // the branch is not here: this checkout is the code there is
  }
}

/**
 * What the automatic check finds for a feature in the code an answer is about; undefined when the project names no app.
 * @param {WorkspaceConfig} cfg
 * @param {string} id
 * @param {string} [ref]
 */
export function matchAt(cfg, id, ref) {
  const options = appOptions(cfg);
  if (!options) return undefined;
  return gatherApp(cfg, { options: { ...options, ref } })?.byFeature[id]?.auto;
}

/**
 * The branches the map reads, the main line first; undefined when it reads one.
 * @param {WorkspaceConfig} cfg
 * @returns {import("./answers-kept.mjs").Listed | undefined}
 */
function listedCodes(cfg) {
  const app = appOptions(cfg);
  if (!app?.ref || !app.branches) return undefined;
  /** @type {CodeView[]} */
  const views = [];
  /** @type {string[]} */
  const absent = [];
  for (const ref of [app.ref, ...app.branches])
    try {
      views.push(codeView(cfg, { ref }));
    } catch {
      absent.push(listedName(ref)); // deleted, or not fetched
    }
  return { main: listedName(app.ref), views, absent };
}

/**
 * Saves an answer about a branch, or about this checkout. Those of other branches stay beside it.
 * @param {WorkspaceConfig} cfg
 * @param {string} id
 * @param {AppVerdict} answer
 * @param {string} [ref]
 */
export function saveAnswer(cfg, id, answer, ref) {
  const about = answerRef(answer.files, ref);
  const view = codeView(cfg, { ref: about });
  writeVerdict(cfg, id, answer, view, listedCodes(cfg));
}

/**
 * Clears the answer used on one of the branches the map reads. One that others use too stays.
 * @param {WorkspaceConfig} cfg
 * @param {string} id
 * @param {string} ref
 * @returns {{ users: string[], record?: AppVerdict } | null}  as `withoutAnswer`; null when there is nothing to choose
 *   from: no answer, or a map of one branch
 */
export function clearAnswer(cfg, id, ref) {
  const saved = readVerdicts(cfg)[id];
  const listed = listedCodes(cfg);
  if (!saved || !listed) return null;
  const left = withoutAnswer(
    saved,
    codeView(cfg, { ref }),
    listed,
    (view) => matchAt(cfg, id, view.branch || view.commit) || "",
  );
  if (!left.users.length) writeVerdict(cfg, id, left.record || null);
  return left;
}
