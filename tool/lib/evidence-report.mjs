// @ts-check
// What `evidence` and `build` print about where the documents were read, and about those that were not.

import path from "node:path";
import { git, repositoryOf } from "./git.mjs";
import { hereWords, notOn } from "./ref.mjs";

/** @typedef {import("./evidence.mjs").EvidenceReport} EvidenceReport */

/** @param {number} docs @param {number} code */
const counted = (docs, code) =>
  `${docs} documents that use feature codes and ${code} source files`;

/**
 * The link on the branch that a document is, or that leads to its folder; "" when there is none. A branch is read without
 * its links, since one could point outside it.
 * @param {import("./types.js").CodeView} view
 * @param {string} name  from the project's folder
 */
export function linkTo(view, name) {
  const parts = name.split("/");
  const names = parts.map((_, i) => parts.slice(0, i + 1).join("/"));
  // The branch may be of a repository that is only a part of the project: ask in the nearest folder that knows it.
  for (const from of [view.root, path.dirname(path.join(view.root, name))]) {
    const repo = repositoryOf([from]);
    if (!repo) continue;
    try {
      for (const p of names) {
        const at = path.relative(repo.root, path.join(view.root, p));
        if (!at || at.startsWith("..")) continue;
        const entry = git(repo.root, [
          "ls-tree",
          view.commit,
          "--",
          at.split(path.sep).join("/"),
        ]);
        if (entry.startsWith("120000 ")) return p;
      }
      return "";
    } catch {
      // The commit is not in this repository.
    }
  }
  return "";
}

/** What to say about documents the branch does not have. @param {EvidenceReport} r */
export const goneLines = (r) =>
  (r.gone || []).map((name) => {
    const link = r.links?.[name];
    return link
      ? `${link === name ? "" : name + ": "}${link} is a link on ${r.ref}, which is not followed`
      : notOn(r.ref || "", name);
  });

/** What `evidence --bind` did. @param {ReturnType<typeof import("./evidence.mjs").applyEvidence>} a @param {EvidenceReport} r */
export const boundLine = (a, r) =>
  `bound ${a.features.length} features with ${a.added} evidence rules${a.removed ? ` (replacing ${a.removed})` : ""}${a.kept ? `; kept ${a.kept} as they were, since ${r.gone?.join(", ")} ${r.links ? "was not read" : "is not"} on ${r.ref}` : ""}; rules without an "evidence:" note are left as they are`;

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
