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
export const FOUND = ["none", "mention", "code", "ui"];

/** @type {Record<Why, string>} */
export const WHY_TEXT = {
  around: "the line is still there, the code around it changed",
  gone: "the cited line is gone",
  file: "the cited file changed or is gone",
  unprinted: "the answer does not say what code was there",
  stronger: "the automatic check now finds more than it did",
  uncited: "it cites no code, and was read in other code",
  disagree: "two answers disagree: say which one is right with a new answer",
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
 * @param {Pick<CodeView, "read">} view
 * @returns {Array<{ ref: string, path: string, line: number, why?: Why }>}
 */
export function placesNow(answer, view) {
  return (answer.files || []).map((text) => {
    const { ref, path, line } = citedPlace(text);
    const print = answer.code?.[text];
    if (!print) return { ref, path, line, why: "unprinted" };
    // The branch says where it was read; it is compared with the same path here.
    const now = comparePrint(print, view.read(path), line);
    return { ref, path, line: now.line, ...(now.why ? { why: now.why } : {}) };
  });
}

/** A recorded commit without the mark of uncommitted changes, which Git does not know. @param {AppVerdict} a */
export const hashOf = (a) => (a.commit || "").replace(/\+$/, "");

/** @param {AppVerdict} a */
export const isBuilt = (a) => a.state === "in" || a.state === "partial";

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
  let why = /** @type {Why[]} */ (["file", "gone", "around", "unprinted"]).find(
    (w) => places.some((p) => p.why === w),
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
export function answersIn({ also = [], ...newest }) {
  return [newest, ...also];
}

/** False for an answer made before answers recorded their code. @param {AppVerdict} a */
export const isRecorded = (a) => !!(a.commit || a.code || a.match);

/** @typedef {{ answer: AppVerdict, standing: Standing | null }} Picked */
/** @typedef {Picked & { commit: string, rank: number }} Judged */

/** An older answer is used as it is. @param {Judged} j */
const holds = (j) => j.standing?.state !== "again";

/**
 * Each answer on this code, with whose it is: 0 for one kept for this code, 2 for one kept only for others.
 * @param {AppVerdict[]} list
 * @param {{ auto: string, view: CodeView }} o
 * @returns {Judged[]}
 */
function judge(list, o) {
  const { name } = o.view;
  const chosen = list.some((a) => a.for?.includes(name));
  return list.map((answer) => {
    const standing = isRecorded(answer) ? standingOf(answer, o) : null;
    // Work that was not committed when it was read is in no history: it has come when the code it cites is here.
    const come =
      !chosen &&
      !!answer.commit?.endsWith("+") &&
      isBuilt(answer) &&
      !!answer.files?.length &&
      standing?.state === "here";
    const rank = !answer.for || come ? 1 : answer.for.includes(name) ? 0 : 2;
    return { answer, standing, commit: hashOf(answer), rank };
  });
}

/** @param {Judged} j @param {Judged} other @returns {Picked} */
const disagree = ({ answer, standing }, other) => ({
  answer,
  standing: {
    state: "again",
    why: "disagree",
    files: standing?.files || [],
    other: other.answer,
  },
});

/**
 * Whether the code an answer cites came after another was given; undefined when that cannot be told.
 * @param {AppVerdict} built
 * @param {AppVerdict} other
 * @param {CodeView} view
 */
function cameAfter(built, other, view) {
  // What was not committed then is not in the commit.
  if (!built.files?.length || other.commit?.endsWith("+")) return undefined;
  try {
    const read = (/** @type {string} */ file) =>
      view.readAt(hashOf(other), file);
    const then = placesNow(built, { read });
    if (then.some(({ why }) => why === "gone" || why === "file")) return true;
    return then.some(({ why }) => why) ? undefined : false;
  } catch {
    return undefined;
  }
}

/**
 * On a map of one branch: one read in its history, else one carried over, the newest of each, else the newest.
 * @param {AppVerdict[]} list  newest first
 * @param {{ auto: string, view: CodeView }} o
 * @returns {Picked}
 */
function pickNewest(list, o) {
  // Outside git an answer that cites nothing has `match` alone, and must still be judged.
  if (!isRecorded(list[0])) return { answer: list[0], standing: null };
  const judged = list.map((a) => ({ answer: a, standing: standingOf(a, o) }));
  return (
    judged.find((j) => j.standing.state === "here") ||
    judged.find((j) => j.standing.state === "carried") ||
    judged[0]
  );
}

/**
 * The answer to use on this code. Of those read in its history, the one whose commit holds the others. Where two know
 * nothing of each other, a "not built" says nothing of code that came after it; if they still differ, somebody has to
 * look. One read elsewhere is used when there is none, or when it
 * found built what this code has too and its own is due for another look. When none holds, the newest is to be checked.
 * @param {AppVerdict[]} list  newest first
 * @param {{ auto: string, view: CodeView }} o
 * @returns {Picked}
 */
export function pickFrom(list, o) {
  const { view } = o;
  // Nothing to judge, and perhaps no code to judge it on.
  if (!list.some(isRecorded)) return { answer: list[0], standing: null };
  if (!view.name) return pickNewest(list, o);
  const judged = judge(list, o);
  // Where none is named for this code, those named for others count by the history like any: work that was not committed
  // is in none.
  const chosen = judged.some((j) => j.rank === 0);
  const asked = judged.filter(
    (j) => j.rank < 2 || !(chosen || j.answer.commit?.endsWith("+")),
  );
  const all = asked.length ? asked : judged;
  const here = all.filter((j) => j.standing && view.has(j.commit));
  const tips = here.filter(
    (j, i) =>
      !here.some((k, n) =>
        k.commit === j.commit ? n < i : view.contains(k.commit, j.commit),
      ),
  );
  const last = tips.filter(
    (j) =>
      j.answer.state !== "missing" ||
      !tips.some(
        (k) =>
          isBuilt(k.answer) && holds(k) && cameAfter(k.answer, j.answer, view),
      ),
  );
  const top = last.find(holds) || last[0];
  if (!top) {
    const rank = Math.min(...all.map((j) => j.rank));
    const near = all.filter((j) => j.rank === rank);
    return near.find(holds) || near[0];
  }
  const other = last.find((j) => j.answer.state !== top.answer.state);
  if (other) return disagree(top, other);
  const [brought] = all
    .filter(
      (j) =>
        j.rank <= top.rank &&
        isBuilt(j.answer) &&
        j.standing?.state === "carried",
    )
    .sort((a, b) => a.rank - b.rank);
  if (brought && !holds(top)) return brought;
  // A squash brings the code of a branch without its commits.
  return brought &&
    !isBuilt(top.answer) &&
    cameAfter(brought.answer, top.answer, view) !== false
    ? disagree(top, brought)
    : top;
}

/** @param {AppVerdict} answer @param {{ auto: string, view: CodeView }} o @returns {Picked} */
export function pickAnswer(answer, o) {
  const { answer: used, standing } = pickFrom(answersIn(answer), o);
  return { answer: used, standing };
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
    // The page has no words for a place without a fingerprint.
    return {
      e: {
        ...said(earlier),
        w: standing.why === "unprinted" ? "around" : standing.why,
      },
    };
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
