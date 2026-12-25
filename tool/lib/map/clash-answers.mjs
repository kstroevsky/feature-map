// @ts-check
// Two saves that both answered one feature. A person has to choose one record, and may not see that the two answers are
// about different branches: then neither is wrong, and the one that is not chosen has to be given again.

import path from "node:path";
import { answersIn, hashOf } from "../answers.mjs";
import { git } from "../git.mjs";
import { MAP_DIR } from "../paths.mjs";
import { holds, resolveRef } from "../ref.mjs";
import { codeOf } from "./newest.mjs";
import { content, isObject, parsed } from "./record-names.mjs";
import { mapCommand } from "./save-text.mjs";

/** @typedef {import("../types.js").AppVerdict} AppVerdict */
/** @typedef {import("./merge-commits.mjs").Clash} Clash */
/** @typedef {import("./merge-commits.mjs").Sides} Sides */

const ANSWERS = "plan/app.json";

/** A JSON file of a commit, or {}. @param {string} dir @param {string} commit @param {string} file @returns {Record<string, any>} */
function jsonAt(dir, commit, file) {
  try {
    const value = parsed(git(dir, ["cat-file", "blob", `${commit}:${file}`]));
    return isObject(value) ? value : {};
  } catch {
    return {};
  }
}

/**
 * Which code an answer is about: the branches it names, those the map reads that have its commit, or the commit.
 * @param {AppVerdict} answer
 * @param {{ root: string, refs: string[] }} code
 * @returns {string[]}
 */
function about(answer, { root, refs }) {
  if (answer.for?.length) return answer.for;
  const commit = hashOf(answer);
  if (!commit) return [];
  const on = refs.filter((ref) => {
    const at = root && resolveRef(root, ref)?.commit;
    return at && holds(root, commit, at);
  });
  return on.length ? on : [commit.slice(0, 7)];
}

/** The command that records an answer. @param {string} dir @param {string} id @param {AppVerdict} a @param {string} ref */
const again = (dir, id, a, ref) =>
  mapCommand(dir, [
    ...["app", `${MAP_DIR}/config.json`, "--verdict", id, "--state", a.state],
    ...(a.files?.length ? ["--files", a.files.join(",")] : []),
    ...(a.note ? ["--note", a.note.replace(/\s+/g, " ")] : []),
    ...(a.by ? ["--by", a.by] : []),
    ...["--ref", ref],
  ]);

/**
 * What to say of the clashes that are answers about different code: which code each is about, and the command that
 * gives the one that is not chosen again.
 * @param {string} dir
 * @param {Sides} sides
 * @param {Clash[]} clashes
 * @returns {string[]}
 */
export function answersText(dir, sides, clashes) {
  const ids = clashes.filter((c) => c.file === ANSWERS && c.record);
  if (!ids.length) return [];
  const [base, mine, branch] = [sides.base, sides.mine, sides.branch].map(
    (commit) => jsonAt(dir, commit, ANSWERS).features || {},
  );
  const code = codeOf(
    /** @type {import("../types.js").WorkspaceConfig} */ ({
      ...jsonAt(dir, sides.mine, "config.json"),
      __dir: path.resolve(dir),
    }),
  );
  const out = ids.flatMap(({ record: id }) => {
    const old = base[id] ? answersIn(base[id]).map(content) : [];
    const [here, there] = [mine[id], branch[id]].map((record) => {
      const answer =
        record && answersIn(record).find((a) => !old.includes(content(a)));
      return answer && { answer, refs: about(answer, code) };
    });
    if (!here?.refs.length || !there?.refs.length) return [];
    if (here.refs.some((/** @type {string} */ ref) => there.refs.includes(ref)))
      return [];
    return [
      `${id}: the answer here is about ${here.refs.join(", ")}, the one on the branch about ${there.refs.join(", ")}.`,
      "  After --mine:",
      `  ${again(dir, id, there.answer, there.refs[0])}`,
      "  After --branch:",
      `  ${again(dir, id, here.answer, here.refs[0])}`,
    ];
  });
  return out.length
    ? [
        "Answers about different branches can both stay, but a save keeps one: record the one that was not chosen again.",
        ...out,
      ]
    : [];
}
