// @ts-check
// What `evidence` and `build` print about where the documents were read, and about those that were not.

import { hereWords, notOn } from "./ref.mjs";

/** @typedef {import("./evidence.mjs").EvidenceReport} EvidenceReport */

/** @param {number} docs @param {number} code */
const counted = (docs, code) =>
  `${docs} documents that use feature codes and ${code} source files`;

/** What to say about documents the branch does not have. @param {EvidenceReport} r */
export const goneLines = (r) =>
  (r.gone || []).map((name) => notOn(r.ref || "", name));

/** What `evidence --bind` did. @param {ReturnType<typeof import("./evidence.mjs").applyEvidence>} a @param {EvidenceReport} r */
export const boundLine = (a, r) =>
  `bound ${a.features.length} features with ${a.added} evidence rules${a.removed ? ` (replacing ${a.removed})` : ""}${a.kept ? `; kept ${a.kept} as they were, since ${r.gone?.join(", ")} is not on ${r.ref}` : ""}; rules without an "evidence:" note are left as they are`;

/** What was read, and where: on the branch, and beside it. @param {EvidenceReport} r @returns {string[]} */
export function readLines(r) {
  const { docs, code, here } = r.scanned;
  if (!r.ref) return [`read ${counted(docs.length, code)}`];
  const beside = here || { docs: [], code: 0 };
  return [
    `read at ${r.ref}: ${counted(docs.length - beside.docs.length, code - beside.code)}`,
    ...(here
      ? [
          `${hereWords(r.ref)}: ${counted(here.docs.length, here.code)}${here.docs.length ? ` (${here.docs.slice(0, 8).join(", ")}${here.docs.length > 8 ? ", …" : ""})` : ""}`,
        ]
      : []),
    ...goneLines(r).map((l) => "  ! " + l),
  ];
}
