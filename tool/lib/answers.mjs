// @ts-check
// Whether an answer about the app still holds on the code in front of the reader. A commit is only a record of where
// it was checked; a fingerprint of the cited code decides. Nothing here reads files or asks Git: the view does.

import { shortHash } from "./fingerprint.mjs";

/** @typedef {import("./types.js").AppVerdict} AppVerdict */
/** @typedef {import("./types.js").CodeView} CodeView */
/** @typedef {import("./types.js").Standing} Standing */
/** @typedef {import("./types.js").Why} Why */

/** What is saved about a feature, on the code being read. @typedef {{ standing?: Standing, verdict?: AppVerdict, earlier?: AppVerdict }} Read */
/** @typedef {{ s: AppVerdict["state"], n?: string, by?: string, at?: string }} PageAnswer */

/** Lines kept on each side of a cited one. */
const NEAR = 8;
/** How much the automatic check found, weakest first. */
const FOUND = ["none", "mention", "code", "ui"];

/** @type {Record<Why, string>} */
export const WHY_TEXT = {
  around: "the line is still there, the code around it changed",
  gone: "the cited line is gone",
  file: "the cited file changed or is gone",
  stronger: "the automatic check now finds more than it did",
  uncited: "it cites no code, and was read in other code",
};

/** `[branch:]path[:line]`; line 0 is the whole file. A branch's name cannot hold a colon. @param {string} text */
export function citedPlace(text) {
  const at = /:(\d+)$/.exec(text);
  const rest = at ? text.slice(0, at.index) : text;
  const colon = rest.indexOf(":");
  return {
    ref: colon < 0 ? "" : rest.slice(0, colon),
    path: rest.slice(colon + 1),
    line: at ? Number(at[1]) : 0,
  };
}

/** The reverse of `citedPlace`. @param {{ ref: string, path: string, line: number }} place */
export const placeText = ({ ref, path, line }) =>
  (ref ? ref + ":" : "") + path + (line ? ":" + line : "");

/** The lines as they are compared: spacing does not count. @param {string} text */
function linesOf(text) {
  const lines = text.split("\n");
  if (lines[lines.length - 1] === "") lines.pop();
  return lines.map((l) => l.replace(/\s+/g, " ").trim());
}

/**
 * A whole file is one hash; a line is `<lines>.<near>.<own>`: the window around it, which decides, and the line
 * alone, which explains.
 * @param {string} text
 * @param {number} line  from 1; 0 for the whole file
 */
export function printOf(text, line) {
  const lines = linesOf(text);
  if (!line) return shortHash(lines.join("\n"));
  if (line < 1 || line > lines.length)
    throw new RangeError(
      `it has ${lines.length} lines, so there is no line ${line}`,
    );
  const near = lines.slice(Math.max(0, line - 1 - NEAR), line + NEAR);
  return `${near.length}.${shortHash(near.join("\n"))}.${shortHash(lines[line - 1])}`;
}

/** The one nearest the old line. @param {number[]} found @param {number} line */
const nearest = (found, line) =>
  found.sort((a, b) => Math.abs(a - line) - Math.abs(b - line))[0];

/**
 * Looks for the fingerprinted code anywhere in the file.
 * @param {string} print
 * @param {string | null} text  the file now, null when it is not there
 * @param {number} line  where it was
 * @returns {{ holds: boolean, line: number, why?: Why }}
 */
export function comparePrint(print, text, line) {
  if (text === null) return { holds: false, line, why: "file" };
  if (!line)
    return printOf(text, 0) === print
      ? { holds: true, line }
      : { holds: false, line, why: "file" };
  const [size, near, own] = print.split(".");
  const length = Number(size);
  const lines = linesOf(text);
  // The window is cut short at the start of a file, so this is where the cited line stands in it.
  const offset = Math.min(NEAR, line - 1);
  /** @param {number} i */
  const same = (i) => shortHash(lines.slice(i, i + length).join("\n")) === near;
  // Every build asks this of every answer, and most code stays where it was.
  if (same(line - 1 - offset)) return { holds: true, line };
  /** @type {number[]} */
  const found = [];
  for (let i = 0; i + length <= lines.length; i++)
    if (same(i)) found.push(i + offset + 1);
  if (found.length) return { holds: true, line: nearest(found, line) };
  const alone = lines.flatMap((l, i) => (shortHash(l) === own ? [i + 1] : []));
  return alone.length
    ? { holds: false, line: nearest(alone, line), why: "around" }
    : { holds: false, line, why: "gone" };
}

/**
 * Each cited place as this code has it: today's line, and why it no longer holds.
 * @param {AppVerdict} answer
 * @param {CodeView} view
 * @returns {Array<{ ref: string, path: string, line: number, why?: Why }>}
 */
export function placesNow(answer, view) {
  return (answer.files || []).map((text) => {
    const { ref, path, line } = citedPlace(text);
    const print = answer.code?.[text];
    if (!print) return { ref, path, line, why: "around" };
    // The branch says where it was read; it is compared with the same path here.
    const now = comparePrint(print, view.read(path), line);
    return { ref, path, line: now.line, ...(now.why ? { why: now.why } : {}) };
  });
}

/** A recorded commit without the mark of uncommitted changes, which Git does not know. @param {AppVerdict} a */
export const hashOf = (a) => (a.commit || "").replace(/\+$/, "");

/** @param {AppVerdict} a */
const isBuilt = (a) => a.state === "in" || a.state === "partial";

/**
 * @param {AppVerdict} answer
 * @param {{ auto: string, view: CodeView }} o  auto: what the automatic check finds now
 * @returns {Standing}
 */
export function standingOf(answer, { auto, view }) {
  const places = placesNow(answer, view);
  const files = places.map(placeText);
  const here = !view.commit || view.has(hashOf(answer));
  const built = isBuilt(answer);
  // The worst first: a place that is gone needs a new answer, whatever the others say.
  let why = /** @type {Why[]} */ (["file", "gone", "around"]).find((w) =>
    places.some((p) => p.why === w),
  );
  if (!why && built && !files.length && !here) why = "uncited";
  if (
    !why &&
    !built &&
    answer.match &&
    FOUND.indexOf(auto) > FOUND.indexOf(answer.match)
  )
    why = "stronger";
  if (why) return { state: "again", why, files };
  return { state: here ? "here" : "carried", files };
}

/** One record as its answers, newest first. @param {AppVerdict} answer @returns {AppVerdict[]} */
function answersIn({ also = [], ...newest }) {
  return [newest, ...also];
}

/** False for an answer made before answers recorded their code. @param {AppVerdict} a */
export const isRecorded = (a) => !!(a.commit || a.code || a.match);

/**
 * The answer to use on this code: one read in its history, else one carried over, the newest of each. When none holds,
 * the newest, to be checked again.
 * @param {AppVerdict} answer
 * @param {{ auto: string, view: CodeView }} o
 * @returns {{ answer: AppVerdict, standing: Standing | null }}
 */
export function pickAnswer(answer, o) {
  const all = answersIn(answer);
  // An older one is used as it is.
  // Outside git an answer that cites nothing has `match` alone, and must still be judged.
  if (!isRecorded(answer)) return { answer: all[0], standing: null };
  // What somebody read on this branch goes before the main line's answer, which its history may hold too.
  const own = all.filter((a) => o.view.own(hashOf(a)));
  const judged = all
    .filter((a) => !own.length || own.includes(a) || !o.view.has(hashOf(a)))
    .map((a) => ({ answer: a, standing: standingOf(a, o) }));
  return (
    judged.find((j) => j.standing.state === "here") ||
    judged.find((j) => j.standing.state === "carried") ||
    judged.find((j) => own.includes(j.answer)) ||
    judged[0]
  );
}

/**
 * What is saved about a feature, as the reports carry it: `verdict` is there only while it holds, so a reader that
 * knows nothing else stays right, and `earlier` is the one to check again.
 * @param {AppVerdict | undefined} saved
 * @param {{ auto: string, view: CodeView }} o
 * @returns {Read}
 */
export function readAnswer(saved, o) {
  if (!saved) return {};
  const { answer, standing } = pickAnswer(saved, o);
  if (!standing) return { verdict: answer };
  return standing.state === "again"
    ? { standing, earlier: answer }
    : { standing, verdict: answer };
}

/**
 * The places of an answer that holds, as this code has them. An older answer's place on another branch is left out:
 * nothing says that it is the same here.
 * @param {Read | undefined} read
 */
export function placesHeld(read) {
  if (!read?.verdict) return [];
  const files = read.standing?.files || read.verdict.files || [];
  return files.map(citedPlace).filter((p) => read.standing || !p.ref);
}

/**
 * An answer as the page shows it: what it says, and where it was read or why it has to be checked again.
 * @param {Read} read
 * @returns {{ v?: PageAnswer & { f?: string[], st?: "here" | "carried", c?: string }, e?: PageAnswer & { w: Why } }}
 */
export function pageAnswer({ verdict, standing, earlier }) {
  /** @param {AppVerdict} a @returns {PageAnswer} */
  const said = (a) => ({ s: a.state, n: a.note, by: a.by, at: a.at });
  if (earlier && standing?.why)
    return { e: { ...said(earlier), w: standing.why } };
  if (!verdict) return {};
  return {
    v: {
      ...said(verdict),
      f: verdict.files && (standing?.files || verdict.files),
      ...(standing && standing.state !== "again" ? { st: standing.state } : {}),
      ...(verdict.commit ? { c: verdict.commit.slice(0, 7) } : {}),
    },
  };
}

/**
 * True for an answer read on a branch that this history does not hold: not for one whose commit a rebase or a squash
 * replaced, which no branch holds any more.
 * @param {AppVerdict} answer
 * @param {CodeView} view
 */
export function onAnotherBranch(answer, view) {
  const commit = hashOf(answer);
  return commit !== "" && !view.has(commit) && view.onABranch(commit);
}

/** Whether code that was read and is there is the same here. @param {AppVerdict} answer @param {CodeView} view */
const holdsBuilt = (answer, view) =>
  isBuilt(answer) &&
  !!answer.files?.length &&
  placesNow(answer, view).every((p) => !p.why);

/**
 * The record after a new answer. Only the answers of other branches stay beside it: not those of this history, nor
 * those of code no branch holds any more. When the map reads other branches beside a main line, an answer about one of
 * them leaves the main line's in place, unless the code it cites is the same there.
 * @param {AppVerdict | undefined} previous
 * @param {AppVerdict} next
 * @param {CodeView} view
 * @param {CodeView} [main]  the main line, when there are other branches
 * @returns {AppVerdict}
 */
export function replaceAnswer(previous, next, view, main) {
  const apart = main && !main.has(hashOf(next)) && !holdsBuilt(next, main);
  const also = (previous ? answersIn(previous) : []).filter(
    (a) => onAnotherBranch(a, view) || (apart && main.has(hashOf(a))),
  );
  return also.length ? { ...next, also } : next;
}
