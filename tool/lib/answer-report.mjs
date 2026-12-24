// @ts-check
// Answers about the app on the command line: `app --verdict` and `app --confirm` take one, and the lists say which to
// look at again, and on which branch.

import { WHY_TEXT, placeText, placesNow } from "./answers.mjs";
import {
  answerRef,
  confirmAnswer,
  confirmRef,
  makeAnswer,
  matchAt,
  saveAnswer,
  savedAnswers,
} from "./answer-record.mjs";
import { appOptions, readVerdicts, writeVerdict } from "./app.mjs";
import { codeView } from "./code-view.mjs";
import { loadFeatures } from "./project.mjs";

/** @typedef {import("./types.js").WorkspaceConfig} WorkspaceConfig */
/** @typedef {import("./types.js").AppVerdict} AppVerdict */
/** @typedef {import("./types.js").CodeView} CodeView */
/** @typedef {import("./app.mjs").AppReport} AppReport */
/** @typedef {import("./app.mjs").AppFeature} AppFeature */
/** @typedef {{ verdict?: string, confirm?: string, state?: string, note?: string, files?: string, by?: string, ref?: string }} AnswerOptions */

/** @param {AppVerdict} a */
const said = (a) => `${a.state}${a.note ? " · " + a.note : ""}`;

/** @param {WorkspaceConfig} cfg @param {string} id */
function clear(cfg, id) {
  const others = readVerdicts(cfg)[id]?.also?.length || 0;
  writeVerdict(cfg, id, null);
  return [
    `cleared the app verdict of ${id}${others ? `, with ${others} of other branches` : ""}`,
  ];
}

/** @param {WorkspaceConfig} cfg @param {string} id @param {AnswerOptions} o @param {string} at */
function confirm(cfg, id, o, at) {
  if (o.verdict || o.state || o.note || o.files)
    throw new Error(
      `--confirm keeps the answer as it is: to change it use --verdict ${id} --state …`,
    );
  const auto = matchAt(cfg, id, confirmRef(cfg, id, o.ref)) || "";
  return confirmAnswer(cfg, id, { ref: o.ref, auto, by: o.by || "claude", at });
}

/** @param {WorkspaceConfig} cfg @param {string} id @param {AnswerOptions} o @param {string} at */
function answer(cfg, id, o, at) {
  const state = String(o.state || "");
  if (!["in", "partial", "missing", "removed"].includes(state))
    throw new Error("--state must be in, partial, missing, removed or clear");
  const files = String(o.files || "")
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);
  return makeAnswer(
    cfg,
    {
      state: /** @type {AppVerdict["state"]} */ (state),
      note: o.note,
      files,
      by: o.by || "claude",
      at,
    },
    { ref: o.ref, auto: matchAt(cfg, id, answerRef(files, o.ref)) },
  );
}

/**
 * The map may be made from another branch than the one just read: an answer whose code is not the same there is not
 * used on it.
 * @param {WorkspaceConfig} cfg
 * @param {string} id
 * @param {AppVerdict} saved
 * @returns {string[]}
 */
function elsewhere(cfg, id, saved) {
  const ref = appOptions(cfg)?.ref;
  if (!ref) return [];
  /** @type {CodeView} */
  let view;
  try {
    view = codeView(cfg, { ref });
  } catch (e) {
    return [/** @type {Error} */ (e).message];
  }
  const differ = placesNow(saved, view).filter((p) => p.why);
  if (!differ.length) return [];
  const places = differ.map((p) => placeText({ ...p, ref: "" })).join(", ");
  const own = savedAnswers(cfg)(id).verdict;
  return [
    `the map is made from ${ref}, where ${places} is not the same: ${own ? `it keeps the answer given there (${own.state})` : `it does not use this answer. Read it there too, and record it with${atRef(ref)}`}`,
  ];
}

/**
 * Records what someone saw in the code: this checkout's, or that of the branch named with --ref.
 * @param {WorkspaceConfig} cfg
 * @param {AnswerOptions} o
 * @returns {string[]}  the lines to print
 */
export function answerCommand(cfg, o) {
  const id = String(o.confirm || o.verdict);
  if (!loadFeatures(cfg).some((f) => f.id === id))
    throw new Error(`unknown feature "${id}"`);
  if (!o.confirm && o.state === "clear") return clear(cfg, id);
  const at = new Date().toISOString().slice(0, 10);
  const made = (o.confirm ? confirm : answer)(cfg, id, o, at);
  saveAnswer(cfg, id, made, o.ref);
  return [
    `${id}: ${o.confirm ? "still " : ""}${said(made)}`,
    ...elsewhere(cfg, id, made),
  ];
}

/** What an answer given from a list has to name: the branch the list was made from. @param {string} [ref] */
export const atRef = (ref) => (ref ? ` --ref ${ref}` : "");

/** Where the places of a list are, when not in this checkout. @param {string} [ref] @returns {string[]} */
export const readAt = (ref) =>
  ref
    ? [
        `made from ${ref}, not from this checkout: read them at ${ref}, and answer with${atRef(ref)} (--here reads this checkout)`,
      ]
    : [];

/** @param {AppVerdict} a */
const byWhom = (a) => [a.by, a.at].filter(Boolean).join(", ") || "nobody named";

/** @param {AppReport} r */
const toCheckAgain = (r) =>
  Object.entries(r.byFeature).flatMap(([id, { earlier, standing }]) =>
    earlier && standing?.why ? [{ id, earlier, why: standing.why }] : [],
  );

/**
 * The answers whose code changed, each with the places that did.
 * @param {WorkspaceConfig} cfg
 * @param {AppReport} r
 * @param {{ names: Map<string, string>, ref?: string }} o  ref: the branch the report was made from
 * @returns {string[]}
 */
export function againLines(cfg, r, { names, ref }) {
  const list = toCheckAgain(r);
  if (!list.length) return [];
  const view = codeView(cfg, { ref });
  return [
    `to look at again (${list.length}); record each with --confirm <id>${atRef(ref)} if the answer still holds, else with --verdict <id> --state …${atRef(ref)}:`,
    ...list.flatMap(({ id, earlier, why }) => {
      const changed = placesNow(earlier, view).flatMap((p) =>
        p.why ? [`${placeText({ ...p, ref: "" })}: ${WHY_TEXT[p.why]}`] : [],
      );
      return [
        `  ${id} · ${String(names.get(id) || "").slice(0, 90)}`,
        `      ${said(earlier)} (${byWhom(earlier)})`,
        ...(changed.length ? changed : [WHY_TEXT[why]]).map(
          (l) => "      " + l,
        ),
      ];
    }),
  ];
}

/** The same in one line, for a summary. @param {AppReport} r @returns {string[]} */
export function againLine(r) {
  const n = toCheckAgain(r).length;
  return n
    ? [
        `${n} answer${n === 1 ? "" : "s"} to look at again: the code changed since; list ${n === 1 ? "it" : "them"} with --todo`,
      ]
    : [];
}

/** Answers made before they named their code. @param {AppReport} r @param {string} [ref] @returns {string[]} */
export function unrecordedLine(r, ref) {
  const n = Object.values(r.byFeature).filter(
    (x) => x.verdict && !x.standing,
  ).length;
  return n
    ? [
        `${n} answer${n === 1 ? " does" : "s do"} not say which code ${n === 1 ? "it was" : "they were"} read in; app <config> --confirm <feature>${atRef(ref)} records it`,
      ]
    : [];
}

/** What stands behind one feature's answer. @param {AppFeature} x @returns {string[]} */
export function standingLines({ verdict, earlier, standing }) {
  if (earlier && standing?.why)
    return [
      `to look at again: ${said(earlier)} (${byWhom(earlier)}): ${WHY_TEXT[standing.why]}`,
    ];
  return verdict?.commit && standing?.state === "carried"
    ? [
        `the answer was read at ${verdict.commit.slice(0, 7)}, in other code; the code it cites is the same here`,
      ]
    : [];
}
