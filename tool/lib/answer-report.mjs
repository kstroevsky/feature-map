// @ts-check
// Answers about the app on the command line: `app --verdict` and `app --confirm` take one, and the lists say which to
// look at again, and on which branch.

import { isDeepStrictEqual } from "node:util";
import {
  WHY_TEXT,
  answersIn,
  hashOf,
  onAnotherBranch,
  placeText,
  placesNow,
  readAnswer,
  standingOf,
} from "./answers.mjs";
import {
  answerRef,
  clearAnswer,
  confirmAnswer,
  confirmRef,
  makeAnswer,
  matchAt,
  saveAnswer,
} from "./answer-record.mjs";
import { appOptions, inApp, readVerdicts, writeVerdict } from "./app.mjs";
import { codeView, listedName } from "./code-view.mjs";
import { loadFeatures } from "./project.mjs";

/** @typedef {import("./types.js").WorkspaceConfig} WorkspaceConfig */
/** @typedef {import("./types.js").AppVerdict} AppVerdict */
/** @typedef {import("./types.js").CodeView} CodeView */
/** @typedef {import("./app.mjs").AppReport} AppReport */
/** @typedef {import("./app.mjs").AppFeature} AppFeature */
/** @typedef {import("./app.mjs").AppState} AppState */
/** @typedef {{ verdict?: string, confirm?: string, state?: string, note?: string, files?: string, by?: string, ref?: string }} AnswerOptions */

/** @param {AppVerdict} a */
const said = (a) => `${a.state}${a.note ? " · " + a.note : ""}`;

/** @param {WorkspaceConfig} cfg @param {string} id @param {string} [ref] */
function clear(cfg, id, ref) {
  const left = ref ? clearAnswer(cfg, id, ref) : null;
  if (left?.users.length)
    return [
      `not cleared: ${left.users.join(" and ")} use${left.users.length === 1 ? "s" : ""} it too. Record another answer about ${ref}, or clear all of ${id} without --ref`,
    ];
  if (left) {
    const stay = left.record ? answersIn(left.record) : [];
    return [
      `cleared the app verdict of ${id} on ${ref}${stay.length ? `; ${stay.length} stay${stay.length === 1 ? "s" : ""}: ${stay.map(whole).join(", ")}` : ""}`,
    ];
  }
  const others = readVerdicts(cfg)[id]?.also?.length || 0;
  writeVerdict(cfg, id, null);
  return [
    `cleared the app verdict of ${id}${others ? `, with ${others} of other branches` : ""}`,
  ];
}

/** @param {WorkspaceConfig} cfg @param {string} id @param {AnswerOptions} o @param {string} at */
function confirm(cfg, id, o, at) {
  if (o.verdict || o.state || o.note || o.files)
    throw new Error(
      `--confirm keeps the answer as it is: to change it use --verdict ${id} --state …`,
    );
  const auto = matchAt(cfg, id, confirmRef(cfg, id, o.ref)) || "";
  return confirmAnswer(cfg, id, { ref: o.ref, auto, by: o.by || "claude", at });
}

/** @param {WorkspaceConfig} cfg @param {string} id @param {AnswerOptions} o @param {string} at */
function answer(cfg, id, o, at) {
  const state = String(o.state || "");
  if (!["in", "partial", "missing", "removed"].includes(state))
    throw new Error("--state must be in, partial, missing, removed or clear");
  const files = String(o.files || "")
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);
  return makeAnswer(
    cfg,
    {
      state: /** @type {AppVerdict["state"]} */ (state),
      note: o.note,
      files,
      by: o.by || "claude",
      at,
    },
    { ref: o.ref, auto: matchAt(cfg, id, answerRef(files, o.ref)) },
  );
}

/** The code a map or a list is made from. @param {string} [ref]  as Git knows it */
const readIn = (ref) => (ref ? `at ${ref}` : "in this checkout");

/**
 * What the map uses of a feature's answers on one code, and whether it is the one just saved.
 * @param {WorkspaceConfig} cfg
 * @param {string} id
 * @param {AppVerdict} made
 * @param {{ auto: string, view: CodeView }} there
 */
function usedThere(cfg, id, made, there) {
  const { verdict, earlier } = readAnswer(readVerdicts(cfg)[id], there);
  if (verdict) delete verdict.for; // the record's own, not a part of what was said
  return { used: verdict, earlier, mine: isDeepStrictEqual(verdict, made) };
}

/**
 * This checkout's branch, when the map reads it too and has the answer there: it reads what is committed.
 * @param {WorkspaceConfig} cfg
 * @param {string} id
 * @param {AppVerdict} made
 * @param {string[]} [branches]
 */
function branchHere(cfg, id, made, branches) {
  const { branch } = codeView(cfg);
  if (!branches?.includes(branch)) return undefined;
  const there = {
    auto: made.match || "",
    view: codeView(cfg, { ref: branch }),
  };
  return usedThere(cfg, id, made, there).mine ? branch : undefined;
}

/**
 * The map may be made from other code than the code just read: another branch, or this checkout when a branch was read.
 * When it does not use the answer there, whoever gave it is told why.
 * @param {WorkspaceConfig} cfg
 * @param {string} id
 * @param {AppVerdict} made  the answer just saved
 * @param {string} [ref]
 * @returns {string[]}
 */
function elsewhere(cfg, id, made, ref) {
  const app = appOptions(cfg);
  if (!app) return [];
  const about =
    answerRef(made.files, ref) || branchHere(cfg, id, made, app.branches);
  /** @type {{ auto: string, view: CodeView }} */
  let there;
  try {
    const auto = about === app.ref ? made.match : matchAt(cfg, id, app.ref);
    there = { auto: auto || "", view: codeView(cfg, { ref: app.ref }) };
  } catch (e) {
    return [/** @type {Error} */ (e).message];
  }
  const { used, earlier, mine } = usedThere(cfg, id, made, there);
  if (mine) return [];
  if (about && app.branches?.includes(about)) {
    if (used?.state === "removed")
      return [
        `the map shows it as removed: that is the answer given on ${app.ref}`,
      ];
    const has = used
      ? used.state !== "missing"
      : inApp(/** @type {AppState} */ (there.auto || "none"));
    return has
      ? [
          `the map shows what ${app.ref} has: an answer about ${about} counts for a feature ${app.ref} does not have`,
        ]
      : [];
  }
  // One the config names, also under another name (`origin/x`), is not one to add.
  const known = [app.ref || "", ...(app.branches || [])].map(listedName);
  const other = about && !known.includes(listedName(about)) ? about : "";
  const from = `the map is made from ${app.ref || "this checkout"}`;
  const keeps = used && `keeps the answer given there (${used.state})`;
  const { why } = standingOf(made, there);
  if (!why)
    return [
      `${from}, which ${keeps || `still asks to look again at the answer given there (${earlier?.state})`}`,
    ];
  const differ = placesNow(made, there.view).filter((p) => p.why);
  const reason = differ.length
    ? `${differ.map((p) => placeText({ ...p, ref: "" })).join(", ")} is not the same`
    : why === "stronger"
      ? "the automatic check finds more"
      : "an answer that cites no code does not count";
  return [
    `${from}, where ${reason}: it ${keeps || `does not use this answer. Read it ${readIn(there.view.ref)} too, and record it with --verdict ${id} --state …${atRef(app.ref)}${other ? `, or ${app.branches ? `add ${other} to import.app.branches to read it too` : `name ${other} in import.app.ref to make the map from it`}` : ""}`}`,
  ];
}

/**
 * Records what someone saw in the code: this checkout's, or that of the branch named with --ref.
 * @param {WorkspaceConfig} cfg
 * @param {AnswerOptions} o
 * @returns {string[]}  the lines to print
 */
export function answerCommand(cfg, o) {
  const id = String(o.confirm || o.verdict);
  if (!loadFeatures(cfg).some((f) => f.id === id))
    throw new Error(`unknown feature "${id}"`);
  if (!o.confirm && o.state === "clear") return clear(cfg, id, o.ref);
  const at = new Date().toISOString().slice(0, 10);
  const made = (o.confirm ? confirm : answer)(cfg, id, o, at);
  saveAnswer(cfg, id, made, o.ref);
  return [
    `${id}: ${o.confirm ? "still " : ""}${said(made)}`,
    ...elsewhere(cfg, id, made, o.ref),
  ];
}

/** What an answer given from a list has to name: the branch the list was made from. @param {string} [ref] */
export const atRef = (ref) => (ref ? ` --ref ${ref}` : "");

/**
 * Where the places of a list are, when not in this checkout.
 * @param {string} [ref]
 * @param {string} [copy]  the copy of that branch that was read, as Git knows it
 * @returns {string[]}
 */
export const readAt = (ref, copy = ref) =>
  ref
    ? [
        `made from ${copy}, not from this checkout: read them at ${copy}, and answer with${atRef(ref)} (--here reads this checkout)`,
      ]
    : [];

/** @param {AppVerdict} a */
const byWhom = (a) => [a.by, a.at].filter(Boolean).join(", ") || "nobody named";

/** @param {AppVerdict} a */
const whole = (a) =>
  `${said(a)} (${byWhom(a)}${a.commit ? `, read at ${a.commit.slice(0, 7)}` : ""})`;

/** @typedef {Pick<AppReport, "byFeature">} Answered */

/** @param {Answered} r */
const toCheckAgain = (r) =>
  Object.entries(r.byFeature).flatMap(([id, { earlier, standing }]) =>
    earlier && standing?.why
      ? [{ id, earlier, why: standing.why, other: standing.other }]
      : [],
  );

/**
 * The answers whose code changed, each with the places that did. One read on another branch is listed apart: confirming
 * it would say again what holds there, and the map would still not use it.
 * @param {WorkspaceConfig} cfg
 * @param {Answered} r
 * @param {{ names: Map<string, string>, ref?: string }} o  ref: the branch the report was made from
 * @returns {string[]}
 */
export function againLines(cfg, r, { names, ref }) {
  const list = toCheckAgain(r);
  if (!list.length) return [];
  const view = codeView(cfg, { ref });
  const anew = `--verdict <id> --state …${atRef(ref)}`;
  /** @param {(typeof list)[number]} item @param {boolean} [apart] */
  const lines = ({ id, earlier, why, other }, apart) => {
    const head = `  ${id} · ${String(names.get(id) || "").slice(0, 90)}`;
    if (other)
      return [head, ...[whole(earlier), whole(other)].map((l) => "      " + l)];
    const places = placesNow(earlier, view);
    const changed = places.flatMap((p) =>
      p.why ? [`${placeText({ ...p, ref: "" })}: ${WHY_TEXT[p.why]}`] : [],
    );
    const named = places.find((p) => p.ref)?.ref;
    const on = apart && !named ? view.branchesWith(hashOf(earlier)) : [];
    const from =
      named ||
      (earlier.commit || "").slice(0, 7) +
        (on.length ? ` on ${on.slice(0, 3).join(", ")}` : "");
    return [
      head,
      `      ${said(earlier)} (${byWhom(earlier)}${apart ? `, read at ${from}` : ""})`,
      ...(changed.length ? changed : [WHY_TEXT[why]]).map((l) => "      " + l),
    ];
  };
  const apart = list.filter((x) => onAnotherBranch(x.earlier, view));
  const own = list.filter((x) => !x.other && !apart.includes(x));
  const differ = list.filter((x) => x.other);
  return [
    ...(own.length
      ? [
          `to look at again (${own.length}); record each with --confirm <id>${atRef(ref)} if the answer still holds, else with ${anew}:`,
        ]
      : []),
    ...own.flatMap((x) => lines(x)),
    ...(differ.length
      ? [
          `to look at again (${differ.length}); two answers disagree about each, record the one that is right with ${anew}:`,
        ]
      : []),
    ...differ.flatMap((x) => lines(x)),
    ...(apart.length
      ? [
          `to look at again, read on another branch (${apart.length}): read each ${readIn(view.ref)} and record it with ${anew}, or ${appOptions(cfg)?.branches ? "add its branch to import.app.branches to read it too" : "name its branch in import.app.ref to make the map from it"}:`,
        ]
      : []),
    ...apart.flatMap((x) => lines(x, true)),
  ];
}

/**
 * What to read on another branch: its words are there, and somebody did not find the feature on the main line.
 * @param {Answered & { ref: string }} group
 * @param {{ names: Map<string, string>, main?: string }} o
 * @returns {string[]}
 */
export function toReadLines({ ref, byFeature }, { names, main }) {
  const list = Object.entries(byFeature);
  return [
    `to read on ${ref} (${list.length}): only words of it were found there, and an answer given on ${main} says it is not built; record each with --verdict <id> --state …${atRef(ref)}:`,
    ...list.flatMap(([id, x]) => {
      const at = x.hits.map((h) => h.path + (h.line ? ":" + h.line : ""));
      return [
        `  ${id} · ${String(names.get(id) || "").slice(0, 90)}`,
        `      look at: ${[...new Set(at)].slice(0, 4).join(", ")}`,
      ];
    }),
  ];
}

/** The same for a summary. @param {Answered[]} reports @returns {string[]} */
export function againLine(reports) {
  const all = reports.flatMap(toCheckAgain);
  const differ = all.filter((x) => x.other).length;
  /** @param {number} n @param {string} what @param {string} why */
  const line = (n, what, why) =>
    n
      ? [
          `${n} ${what}${n === 1 ? "" : "s"} to look at again: ${why}; list ${n === 1 ? "it" : "them"} with --todo`,
        ]
      : [];
  return [
    ...line(all.length - differ, "answer", "the code changed since"),
    ...line(differ, "feature", "two answers disagree"),
  ];
}

/** Answers made before they named their code. @param {AppReport} r @param {string} [ref] @returns {string[]} */
export function unrecordedLine(r, ref) {
  const n = Object.values(r.byFeature).filter(
    (x) => x.verdict && !x.standing,
  ).length;
  return n
    ? [
        `${n} answer${n === 1 ? " does" : "s do"} not say which code ${n === 1 ? "it was" : "they were"} read in; app <config> --confirm <feature>${atRef(ref)} records it`,
      ]
    : [];
}

/** What stands behind one feature's answer. @param {AppFeature} x @returns {string[]} */
export function standingLines({ verdict, earlier, standing }) {
  if (earlier && standing?.why)
    return [
      `to look at again: ${[earlier, standing.other || []]
        .flat()
        .map((a) => `${said(a)} (${byWhom(a)})`)
        .join(" or ")}: ${WHY_TEXT[standing.why]}`,
    ];
  return verdict?.commit && standing?.state === "carried"
    ? [
        `the answer was read at ${verdict.commit.slice(0, 7)}, in other code; the code it cites is the same here`,
      ]
    : [];
}
