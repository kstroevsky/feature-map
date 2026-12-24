// @ts-check
// What stays in a record when an answer is saved or cleared. The map may read several branches: an answer about one of
// them never changes which answer another uses. The history of the code mostly says which that is; where it would say
// another, the answers name their branches in `for`.

import {
  FOUND,
  answersIn,
  hashOf,
  onAnotherBranch,
  pickFrom,
} from "./answers.mjs";

/** @typedef {import("./types.js").AppVerdict} AppVerdict */
/** @typedef {import("./types.js").CodeView} CodeView */
/** The branches the map reads. absent: the names of those not here. @typedef {{ main: string, views: CodeView[], absent: string[] }} Listed */
/** A code, and the answers it uses. @typedef {{ view: CodeView, auto: string, use: AppVerdict[] }} Want */

/** Every outcome of the automatic check, on any code. */
const EVERY = FOUND.map((found) => () => found);

/** Two when they disagree. @param {AppVerdict[]} list @param {CodeView} view @param {string} auto */
function inUse(list, view, auto) {
  const { answer, standing } = pickFrom(list, { auto, view });
  return standing?.other ? [answer, standing.other] : [answer];
}

/** @param {AppVerdict[]} a @param {AppVerdict[]} b */
const same = (a, b) => a.length === b.length && a.every((x) => b.includes(x));

/**
 * What each listed branch other than the one answered uses now, and has to use afterwards. What the automatic check
 * finds there is not asked for: every outcome is kept.
 * @param {AppVerdict[]} list
 * @param {CodeView} view  the code answered
 * @param {Listed} listed
 * @param {{ next?: AppVerdict, checks?: Array<(view: CodeView) => string> }} [o]  next: the new answer; checks: what
 *   the automatic check finds
 * @returns {Want[]}
 */
function wanted(list, view, { main, views }, { next, checks = EVERY } = {}) {
  if (!list.length) return [];
  const mine = checks.map((check) => inUse(list, view, check(view)));
  // What the check finds on the code answered; the new answer says it.
  const auto = next ? next.match || "" : checks[0](view);
  const mains =
    view.name === main &&
    pickFrom(list, { auto, view }).standing?.state !== "again" &&
    mine.flat().every((a) => !a.commit || view.has(hashOf(a)));
  return views.flatMap((v) => {
    if (v.name === view.name) return [];
    const wants = checks.map((check) => {
      const found = check(v);
      return { view: v, auto: found, use: inUse(list, v, found) };
    });
    // A branch that only had the main line's answer follows it, while that one still held there: one the main line gave
    // up may hold on the branch.
    if (mains && wants.every(({ use }, i) => same(use, mine[i])))
      return next && v.has(hashOf(next))
        ? wants.map((w) => ({ ...w, use: [next] }))
        : [];
    // One read on another listed branch, that does not hold here, is no answer about this one.
    return wants.filter(
      ({ auto: found, use }) =>
        pickFrom(list, { auto: found, view: v }).standing?.state !== "again" ||
        !use.every((a) => {
          const commit = hashOf(a);
          return !v.has(commit) && views.some((o) => o.has(commit));
        }),
    );
  });
}

/**
 * The answers with `for` only where the history would choose another than the one wanted.
 * @param {AppVerdict[]} list  its answers are changed
 * @param {Want[]} wants
 * @param {string[]} names  the branches `for` is written anew for
 * @param {string[]} absent
 */
function settle(list, wants, names, absent) {
  for (const a of list) {
    const rest = a.for?.filter((n) => !names.includes(n));
    if (rest?.length) a.for = rest;
    else delete a.for;
  }
  /** Names the branches that use each. @param {AppVerdict[]} answers @returns {boolean} false when they were named */
  const mark = (answers) =>
    answers.filter((a) => {
      const users = wants.flatMap((w) =>
        w.use.includes(a) ? [w.view.name] : [],
      );
      const all = [...new Set([...(a.for || []), ...users])].sort();
      if (a.for?.length === all.length) return false;
      a.for = all;
      return true;
    }).length > 0;
  for (;;) {
    const wrong = wants.find((w) => !same(inUse(list, w.view, w.auto), w.use));
    if (!wrong) break;
    const { view, auto, use } = wrong;
    const now = inUse(list, view, auto);
    const held = list.filter((a) => !use.includes(a) && view.has(hashOf(a)));
    // One this history holds is kept for its own branches; before one it does not hold, the one wanted goes first.
    if (!mark(held.filter((a) => now.includes(a))) && !mark(use) && !mark(held))
      break;
  }
  // Nothing can be asked of a branch that is not here: what others use must not reach one that has its own.
  if (list.some((a) => a.for?.some((n) => absent.includes(n))))
    mark(list.filter((a) => wants.some((w) => w.use.includes(a))));
  return list.filter((a) => a.for?.length !== 0); // nobody uses it
}

/** @param {AppVerdict[]} list @returns {AppVerdict} */
const recordOf = ([newest, ...also]) =>
  also.length ? { ...newest, also } : newest;

/** @param {AppVerdict} record */
const copies = (record) => answersIn(record).map((a) => ({ ...a }));

/** @param {CodeView} view @param {Listed} listed */
const namesOf = (view, { views }) => [view, ...views].map((v) => v.name);

/**
 * The record after a new answer. The answers of other branches stay beside it: not those of this history, nor those of
 * code no branch holds any more, unless a branch the map reads uses one.
 * @param {AppVerdict | undefined} previous
 * @param {AppVerdict} next
 * @param {CodeView} view  the code answered
 * @param {Listed} [listed]  when the map reads several branches
 * @returns {AppVerdict}
 */
export function replaceAnswer(previous, next, view, listed) {
  const before = previous ? copies(previous) : [];
  if (!listed)
    return recordOf([next, ...before.filter((a) => onAnotherBranch(a, view))]);
  const made = { ...next };
  const wants = wanted(before, view, listed, { next: made });
  const kept = before.filter(
    (a) =>
      wants.some((w) => w.use.includes(a)) ||
      onAnotherBranch(a, view) ||
      a.for?.some((name) => listed.absent.includes(name)) ||
      // It may be of a branch that is not here.
      (listed.absent.length > 0 && !!a.commit && !view.onABranch(hashOf(a))),
  );
  const own = FOUND.map((auto) => ({ view, auto, use: [made] }));
  return recordOf(
    settle(
      [made, ...kept],
      [...own, ...wants],
      namesOf(view, listed),
      listed.absent,
    ),
  );
}

/**
 * The record without the answer used on one branch. One that other branches use too is not that branch's: it stays.
 * @param {AppVerdict} previous
 * @param {CodeView} view
 * @param {Listed} listed
 * @param {(view: CodeView) => string} check  what the automatic check finds on a branch
 * @returns {{ users: string[], record?: AppVerdict }}  users: those other branches; record: none when nothing is left
 */
export function withoutAnswer(previous, view, listed, check) {
  const before = copies(previous);
  const [gone] = inUse(before, view, check(view));
  const wants = wanted(before, view, listed, { checks: [check] });
  const users = [
    ...wants.flatMap((w) => (w.use.includes(gone) ? [w.view.name] : [])),
    ...(gone.for || []).filter((name) => listed.absent.includes(name)),
  ];
  if (users.length) return { users, record: previous };
  const rest = settle(
    before.filter((a) => a !== gone),
    wants,
    namesOf(view, listed),
    listed.absent,
  );
  return { users, ...(rest.length ? { record: recordOf(rest) } : {}) };
}
