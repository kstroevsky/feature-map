// @ts-check
// Which binding rules came from the project's documents, and which of those stay when a document cannot be read.

import { ruleTokens } from "./rules.mjs";

/** @typedef {import("./types.js").BindingRule} BindingRule */

/** How the note of a rule made from a document starts; the document's path and line follow. */
export const EVIDENCE_NOTE = "evidence: ";

/** @param {BindingRule} r */
export const fromEvidence = (r) =>
  "note" in r && String(r.note || "").startsWith(EVIDENCE_NOTE);

/**
 * The evidence rules to leave as they are because the branch being read does not have their document. A rule names one
 * document though another may have led to it too, so a feature that would be left with none keeps its own as well. A
 * walkthrough is numbered as a whole, so a feature's rules are all kept or all made again; features that share a rule go
 * together.
 * @template {BindingRule} R
 * @param {R[]} rules
 * @param {string[]} gone  documents by their paths in the project
 * @param {Set<string>} again  the features that the documents read now give rules
 * @returns {Set<R>}
 */
export function rulesToKeep(rules, gone, again) {
  if (!gone.length) return new Set();
  const own = rules.filter(fromEvidence);
  /** What a person bound needs no evidence. */
  const bound = new Set(
    rules
      .filter((r) => !fromEvidence(r))
      .flatMap((r) => ruleTokens(r).map((t) => t.id)),
  );
  const kept = new Set(
    own.filter(
      (r) =>
        "note" in r &&
        (gone.some((p) => String(r.note).startsWith(`${EVIDENCE_NOTE}${p}:`)) ||
          ruleTokens(r).some((t) => !again.has(t.id) && !bound.has(t.id))),
    ),
  );
  /** @type {Set<string>} */
  const features = new Set();
  for (let size = -1; size !== kept.size; ) {
    size = kept.size;
    for (const r of kept) for (const t of ruleTokens(r)) features.add(t.id);
    for (const r of own)
      if (ruleTokens(r).some((t) => features.has(t.id))) kept.add(r);
  }
  return kept;
}
