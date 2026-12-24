// @ts-check
// `app --verdict`: takes an answer about the app from the command line and says what it means.

import {
  matchAt,
  answerRef,
  makeAnswer,
  saveAnswer,
} from "./answer-record.mjs";
import { readVerdicts, writeVerdict } from "./app.mjs";
import { loadFeatures } from "./project.mjs";

/** @typedef {import("./types.js").WorkspaceConfig} WorkspaceConfig */
/** @typedef {import("./types.js").AppVerdict} AppVerdict */
/** @typedef {{ verdict?: string, state?: string, note?: string, files?: string, by?: string, ref?: string }} AnswerOptions */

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

/**
 * Records what someone saw in the code: this checkout's, or that of the branch named with --ref.
 * @param {WorkspaceConfig} cfg
 * @param {AnswerOptions} o
 * @returns {string[]}  the lines to print
 */
export function answerCommand(cfg, o) {
  const id = String(o.verdict);
  if (!loadFeatures(cfg).some((f) => f.id === id))
    throw new Error(`unknown feature "${id}"`);
  const state = String(o.state || "");
  if (state === "clear") return clear(cfg, id);
  if (!["in", "partial", "missing", "removed"].includes(state))
    throw new Error("--state must be in, partial, missing, removed or clear");
  const files = String(o.files || "")
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);
  const answer = makeAnswer(
    cfg,
    {
      state: /** @type {AppVerdict["state"]} */ (state),
      note: o.note,
      files,
      by: o.by || "claude",
      at: new Date().toISOString().slice(0, 10),
    },
    { ref: o.ref, auto: matchAt(cfg, id, answerRef(files, o.ref)) },
  );
  saveAnswer(cfg, id, answer, o.ref);
  return [`${id}: ${said(answer)}`];
}
