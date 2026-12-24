// @ts-check
// Answers to "is it built", recorded with the code they were read in: only what somebody looked at gets a fingerprint,
// so a place that cannot be read is refused, and nothing here runs unless a person or an agent answers.

import path from "node:path";
import { citedPlace, placeText, printOf } from "./answers.mjs";
import { appOptions, gatherApp, writeVerdict } from "./app.mjs";
import { codeView } from "./code-view.mjs";

/** @typedef {import("./types.js").WorkspaceConfig} WorkspaceConfig */
/** @typedef {import("./types.js").AppVerdict} AppVerdict */

/** `a.ts:12-20` and `a.ts:12:5` read as a branch "a.ts" with a file named by its lines. */
const LINES = /^\d+([-–]\d+)?$/;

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
  const files = (fields.files || []).map((text) => {
    const place = placeOf(text);
    const from = place.ref ? view : asked;
    const file = path
      .relative(from.root, path.resolve(from.root, place.path))
      .split(path.sep)
      .join("/");
    const body = from.read(file);
    if (body === null) {
      const read = place.ref || ref;
      throw new Error(
        `not in the code being read: ${file} (${read ? "at " + read : "this checkout; --ref <branch> reads another branch"})`,
      );
    }
    if (!place.ref) unnamed.push(file);
    const cited = placeText({ ...place, path: file });
    try {
      code[cited] = printOf(body, place.line);
    } catch (e) {
      throw new Error(`${file}: ${/** @type {Error} */ (e).message}`);
    }
    return cited;
  });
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
 * Saves an answer about a branch, or about this checkout. Those of other branches stay beside it.
 * @param {WorkspaceConfig} cfg
 * @param {string} id
 * @param {AppVerdict} answer
 * @param {string} [ref]
 */
export function saveAnswer(cfg, id, answer, ref) {
  const about = answerRef(answer.files, ref);
  writeVerdict(cfg, id, answer, codeView(cfg, { ref: about }));
}
