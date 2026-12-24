// @ts-check
// What `evidence` prints about where it read.

import { hereWords } from "./ref.mjs";

/** @typedef {import("./evidence.mjs").EvidenceReport} EvidenceReport */

/** @param {number} docs @param {number} code */
const counted = (docs, code) =>
  `${docs} documents that use feature codes and ${code} source files`;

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
  ];
}
