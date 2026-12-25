// @ts-check
// A product being built on several branches: the app is read on each, and what the main line does not have is taken from
// the branch that has it. The rest of the map (documents, lists, saved screens) stays the main line's.

import { hashOf, isBuilt } from "./answers.mjs";
import { appView, countStates, gatherApp, inApp, readApp } from "./app.mjs";
import { repositoryOf } from "./git.mjs";
import { committedAt } from "./map/code.mjs";
import { scan } from "./project.mjs";
import { NO_MAIN_LINE, resolveRef, sourceAt } from "./ref.mjs";

/** @typedef {import("./types.js").WorkspaceConfig} WorkspaceConfig */
/** @typedef {import("./types.js").AppOptions} AppOptions */
/** @typedef {import("./types.js").BindingIndex} BindingIndex */
/** @typedef {import("./types.js").CodeView} CodeView */
/** @typedef {import("./app.mjs").AppReport} AppReport */
/** @typedef {import("./app.mjs").AppFeature} AppFeature */
/** @typedef {{ branch: string, commit: string, at: string, report: AppReport }} BranchRead */
/** @typedef {{ main: AppReport, branches: Array<BranchRead | { branch: string, missing: true }> }} BranchReads */
/** @typedef {{ options: AppOptions, bindings?: BindingIndex }} ReadOptions */

/** The answers to look at again: one, or two that disagree. @param {AppFeature} x */
const toLookAt = ({ earlier, standing }) =>
  [earlier, standing?.other].flatMap((a) => a || []);

/**
 * A report with only the answers to check again that `keep` accepts: one read on another branch says nothing here.
 * @param {AppReport} report
 * @param {(commit: string) => boolean} keep
 * @returns {AppReport}
 */
function withAnswers(report, keep) {
  const byFeature = Object.fromEntries(
    Object.entries(report.byFeature).map(([id, x]) => {
      if (!x.earlier || toLookAt(x).some((a) => keep(hashOf(a))))
        return [id, x];
      const { earlier: _, standing: __, ...rest } = x;
      return [id, rest];
    }),
  );
  return { ...report, byFeature };
}

/**
 * The app on each listed branch. One at a commit already read is not read again.
 * @param {WorkspaceConfig} cfg
 * @param {AppReport} base  the main line's report
 * @param {ReadOptions} o
 * @returns {BranchReads}
 */
export function readBranches(cfg, base, { options, bindings }) {
  const { ref, branches: names } = options;
  if (!names?.length) return { main: base, branches: [] };
  if (!ref) throw new Error(NO_MAIN_LINE);
  const top = repositoryOf(options.code)?.root || "";
  const view = appView(cfg, options);
  // The saved screens show the app that was running, not a branch: they are the main line's for all.
  const ui = options.uiTyped
    ? options.ui
    : options.ui.map((p) => sourceAt(cfg, view, p));
  const bound = bindings || scan(cfg).bindings;
  /** @type {Map<string, AppReport>} */
  const read = new Map([[view.commit, base]]);
  /** @type {CodeView[]} */
  const views = [];
  const found = names.map((branch) => {
    const commit = resolveRef(top, branch)?.commit;
    if (!commit) return { branch, missing: /** @type {const} */ (true) };
    let report = read.get(commit);
    if (!report) {
      const its = { ...options, ref: branch, ui, uiTyped: true };
      const app = readApp(cfg, its);
      const relp = (/** @type {string} */ p) => app.relp(view.real(p));
      report = withAnswers(
        /** @type {AppReport} */ (
          gatherApp(cfg, {
            options: its,
            bindings: bound,
            app: { ...app, relp },
          })
        ),
        app.view.own,
      );
      views.push(app.view);
      read.set(commit, report);
    }
    return { branch, commit, at: committedAt(top, commit), report };
  });
  const main = withAnswers(base, (c) => !views.some((v) => v.own(c)));
  return {
    main,
    branches: found.map((b) =>
      "report" in b && b.report === base ? { ...b, report: main } : b,
    ),
  };
}

/** How sure it is that a branch has a feature: read or seen, read in part, found by words. @param {AppFeature} x */
const strength = ({ state, verdict }) =>
  state === "ui" || (state === "code" && verdict)
    ? 3
    : state === "partial"
      ? 2
      : state === "code"
        ? 1
        : 0;

/** @param {BranchReads["branches"]} branches */
const readOnes = (branches) =>
  branches.flatMap((b) => ("report" in b ? [b] : []));

/**
 * The branch that has a feature, when the main line does not: none when it was removed there, or somebody who found it
 * there has to look again.
 * @param {AppFeature} mine  the main line's record
 * @param {Array<{ branch: string, x: AppFeature }>} there  the branches' records, in the order of the config
 */
function strongest(mine, there) {
  if (inApp(mine.state) || mine.state === "removed") return undefined;
  if (toLookAt(mine).some(isBuilt)) return undefined;
  const best = Math.max(0, ...there.map(({ x }) => strength(x)));
  return best ? there.find(({ x }) => strength(x) === best) : undefined;
}

/** Words alone do not outweigh what a person said. @param {AppFeature} mine @param {AppFeature} x */
const outweighed = (mine, x) =>
  strength(x) === 1 && !!(mine.verdict || mine.earlier);

/** The branch a feature is taken from. @type {typeof strongest} */
function holder(mine, there) {
  const from = strongest(mine, there);
  return from && outweighed(mine, from.x) ? undefined : from;
}

/** @param {BranchReads} reads @param {string} id */
const recordsOf = ({ branches }, id) =>
  readOnes(branches).map((b) => ({
    branch: b.branch,
    x: b.report.byFeature[id],
  }));

/**
 * The answers to look at again, for each code they were read in. Of a branch, those of the features taken from it, or
 * that would be if the answer still held.
 * @param {BranchReads} reads
 * @param {string} [ref]  the main line, or the only code read
 * @returns {Array<{ ref?: string, byFeature: AppReport["byFeature"] }>}
 */
export function answerGroups(reads, ref) {
  const { main } = reads;
  return [
    { ref, byFeature: main.byFeature },
    ...readOnes(reads.branches).flatMap(({ branch, report }) => {
      if (report === main) return [];
      const mine = Object.entries(report.byFeature).filter(([id, x]) => {
        const asked = toLookAt(x);
        const earlier = asked.find(isBuilt) || asked[0];
        if (!earlier) return false;
        const there = recordsOf(reads, id);
        /** @type {AppFeature["state"]} */
        const state = earlier.state === "in" ? "code" : earlier.state;
        const held = there.map((r) =>
          r.branch === branch
            ? { branch, x: { ...x, state, verdict: earlier } }
            : r,
        );
        return [there, held].some(
          (list) => holder(main.byFeature[id], list)?.branch === branch,
        );
      });
      return mine.length
        ? [{ ref: branch, byFeature: Object.fromEntries(mine) }]
        : [];
    }),
  ];
}

/**
 * The features somebody did not find on the main line, and a branch has the words of: to be read on that branch.
 * @param {BranchReads} reads
 * @returns {Array<{ ref: string, byFeature: AppReport["byFeature"] }>}
 */
export function readGroups(reads) {
  /** @type {Map<string, AppReport["byFeature"]>} */
  const groups = new Map();
  for (const [id, mine] of Object.entries(reads.main.byFeature)) {
    const from = strongest(mine, recordsOf(reads, id));
    if (!from || !outweighed(mine, from.x)) continue;
    groups.set(from.branch, { ...groups.get(from.branch), [id]: from.x });
  }
  return [...groups].map(([ref, byFeature]) => ({ ref, byFeature }));
}

/**
 * One report of all that was read.
 * @param {BranchReads} reads
 * @returns {AppReport}
 */
export function combine(reads) {
  const { main, branches } = reads;
  if (!branches.length) return main;
  const again = answerGroups(reads).slice(1);
  /** @type {AppReport["byFeature"]} */
  const byFeature = {};
  for (const [id, mine] of Object.entries(main.byFeature)) {
    const there = recordsOf(reads, id);
    const from = holder(mine, there);
    const on = there
      .filter(({ x }) => x.state !== mine.state)
      .map(
        ({ branch, x }) =>
          /** @type {[string, AppFeature["state"]]} */ ([branch, x.state]),
      );
    // Nobody has it, and somebody had read it on a branch: that answer is still one to look at.
    const old =
      !from && !mine.verdict && !mine.earlier
        ? again.find((g) => g.byFeature[id])?.byFeature[id]
        : undefined;
    byFeature[id] = {
      ...(from ? from.x : mine),
      ...(old ? { earlier: old.earlier, standing: old.standing } : {}),
      ...(from ? { only: from.branch } : {}),
      ...(from && mine.state !== "none" ? { main: mine.state } : {}),
      ...(on.length ? { on } : {}),
    };
  }
  const missing = [
    ...new Set([
      ...(main.missing || []),
      ...branches.flatMap((b) =>
        "report" in b
          ? b.report.missing || []
          : `not read: ${b.branch} (no such branch here: deleted, or not fetched)`,
      ),
    ]),
  ];
  const counts = countStates(byFeature, main.counts.features);
  return {
    ...main,
    ...(missing.length ? { missing } : {}),
    byFeature,
    counts: {
      ...counts,
      main: main.counts.inApp,
      elsewhere: counts.inApp - main.counts.inApp,
    },
    branches: branches.map((b) =>
      "report" in b ? { branch: b.branch, commit: b.commit, at: b.at } : b,
    ),
  };
}

/**
 * The main line's report with what only the other branches of the config have; as it is when none are listed.
 * @param {WorkspaceConfig} cfg
 * @param {AppReport} base
 * @param {ReadOptions} o
 * @returns {AppReport}
 */
export const gatherBranches = (cfg, base, o) =>
  combine(readBranches(cfg, base, o));

/** Both totals, after how many features the app has. @param {AppReport["counts"]} counts @param {string} [ref] */
export const whereText = ({ main, elsewhere }, ref) =>
  main === undefined
    ? ""
    : `: ${main} on ${ref}, ${elsewhere} only on other branches`;
