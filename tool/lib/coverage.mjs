// @ts-check
// What the map leaves out. Every board, every note on a canvas and every screen of the app either leads to something on
// the map (a feature, a suggestion, a question, a conflict, a flow), or has a reason not to (`plan/coverage.json`). A
// build can be green with half the product missing: this is the check that says so.

import fs from "node:fs";
import path from "node:path";
import { builtOnBranch, savedAnswers } from "./answer-record.mjs";
import { appOptions, gatherApp, readApp } from "./app.mjs";
import { codeView } from "./code-view.mjs";
import { limitText } from "./app-limits.mjs";
import { discoverApp } from "./discover.mjs";
import { unlistedUnits } from "./discover-report.mjs";
import { loadPlan } from "./layout.mjs";
import { gatherEvidence } from "./evidence.mjs";
import { slug } from "./html.mjs";
import { check, rel } from "./project.mjs";
import { boardsInside } from "./rules.mjs";
import { shortHash } from "./fingerprint.mjs";

/** @typedef {import("./types.js").WorkspaceConfig} WorkspaceConfig */
/** @typedef {import("./types.js").CheckResult} CheckResult */
/** @typedef {import("./types.js").StandingKey} StandingKey */
/** @typedef {import("./types.js").CoverageReasons} CoverageReasons */
/** @typedef {import("./types.js").CoverageReport} CoverageReport */

/** Where the reasons are kept: Claude's drafts, beside the other plan files. @param {WorkspaceConfig} cfg */
export const reasonsPath = (cfg) =>
  cfg.plan ? path.join(rel(cfg, cfg.plan), "coverage.json") : "";

/** @param {string} s */
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** A reason may cover a family of boards: "app/Land*". @param {string} key */
const keyRe = (key) =>
  new RegExp("^" + key.split("*").map(escapeRe).join(".*") + "$");

/** A board's name without its ending. @param {string} file */
const stemOf = (file) => file.replace(/(\.dc)?\.html?$/i, "");
/** "TriPhoto" and "Exp2" name a board wherever they stand; "Main" and "Help" are words too. @param {string} stem */
const isName = (stem) => /[A-Z].*[A-Z]|\d/.test(stem);

/** @param {string} text @param {string} file */
function names(text, file) {
  const stem = stemOf(file);
  return new RegExp(
    `(^|[^\\p{L}\\p{N}_])${escapeRe(isName(stem) ? stem : file)}(?![\\p{L}\\p{N}_])`,
    "u",
  ).test(text);
}

/** Standings that say a decision was made: something proposed as open over them is out of date. */
const SETTLED = new Set(["done", "agreed", "refused"]);

/**
 * @param {WorkspaceConfig} cfg
 * @param {{ checked?: CheckResult, app?: boolean, here?: boolean }} [options]  app: false leaves the app's screens and
 *   the documents out (they take a full read of the project); here: read this checkout, not the map's branch
 * @returns {CoverageReport}
 */
export function gatherCoverage(cfg, { checked, app = true, here } = {}) {
  const own = here ? codeView(cfg) : undefined;
  const res = checked || check(cfg);
  const plan = /** @type {Record<string, any>} */ (loadPlan(cfg));
  const reasons = /** @type {CoverageReasons} */ (plan.coverage || {});
  /** @type {Set<string>} */
  const bound = new Set();
  for (const list of Object.values(res.bindings))
    for (const b of list) bound.add(b.canvas + "/" + b.board);

  /** What each thing on the map says, to find the boards it names. @type {Array<{ what: string, text: string }>} */
  const said = [
    ...res.features.map((f) => ({
      what: f.id,
      text: [f.name, f.desc, f.note, f.src].join("\n"),
    })),
    ...["suggestions", "decisions", "conflicts", "flows"].flatMap((k) =>
      (Array.isArray(plan[k]) ? plan[k] : []).map(
        (/** @type {{ id: string }} */ x) => ({
          what: x.id,
          text: JSON.stringify(x),
        }),
      ),
    ),
  ];
  const boardReasons = Object.entries(reasons.boards || {}).map(
    ([key, why]) => ({ key, why, re: keyRe(key), used: false }),
  );

  /** @type {CoverageReport["boards"]} */
  const boards = [];
  /** @type {CoverageReport["notes"]} */
  const notes = [];
  /** @type {Set<string>} */
  const noteKeys = new Set();
  for (const c of res.canvases) {
    const own = c.boards.filter((b) => !b.missing);
    const shows = new Map(
      own.map((b) => [b.file, boardsInside(c, b).map((x) => x.file)]),
    );
    /** @type {Map<string, string[]>} */
    const namedBy = new Map();
    for (const b of own)
      namedBy.set(
        b.file,
        said.filter((s) => names(s.text, b.file)).map((s) => s.what),
      );
    const reached = (/** @type {string} */ file) =>
      bound.has(c.id + "/" + file) || !!namedBy.get(file)?.length;
    for (const b of own) {
      const key = c.id + "/" + b.file;
      const why = boardReasons.filter((r) => r.re.test(key));
      for (const r of why) r.used = true;
      const by = namedBy.get(b.file) || [];
      const k = b.standing?.k;
      const parent = (shows.get(b.file) || []).find(reached);
      boards.push({
        key,
        canvas: c.id,
        file: b.file,
        title: b.title,
        ...(k ? { standing: k } : {}),
        by,
        ...(why.length ? { why: why[0].why } : {}),
        how: bound.has(key)
          ? "bound"
          : by.length
            ? "named"
            : why.length
              ? "explained"
              : k === "refused"
                ? "refused"
                : // A board that only shows another one in some state adds nothing, unless its own mark is still news.
                  parent && (!k || k === "done")
                  ? "state"
                  : "open",
        ...(parent ? { of: parent } : {}),
      });
    }
    for (const n of c.notes) {
      if (n.heading) continue;
      const key = c.id + "/" + n.id;
      noteKeys.add(key);
      const r = reasons.notes?.[key];
      notes.push({
        key,
        title: n.title,
        text: n.text,
        sha: n.sha,
        ...(n.near ? { near: n.near } : {}),
        ...(r ? { why: r.why } : {}),
        how: !r ? "open" : r.sha === n.sha ? "read" : "changed",
      });
    }
  }

  const named = app ? appOptions(cfg) : null;
  const options = named && here ? { ...named, ref: undefined } : named;
  const read = options && readApp(cfg, options);
  const report =
    options &&
    read &&
    gatherApp(cfg, {
      options,
      app: read,
      bindings: res.bindings,
      limit: Infinity,
    });
  const units =
    options && read && report
      ? discoverApp(cfg, options, { app: read, report })
      : null;
  /** @type {CoverageReport["app"]} */
  const screens =
    units &&
    unlistedUnits(units).map((u) => {
      const why = reasons.app?.[u.key];
      return {
        key: u.key,
        title: u.title,
        path: u.path,
        features: u.features,
        ...(why ? { why } : {}),
        how: why ? "explained" : "open",
      };
    });

  // Features the project's documents define and the list does not have.
  /** @type {CoverageReport["docs"]} */
  const docs = app
    ? gatherEvidence(cfg, {
        view: read?.view || own,
      }).unknownCodes.map(({ code, refs }) => {
        const why = reasons.docs?.[code];
        return {
          key: code,
          path: refs[0].path,
          line: refs[0].line,
          text: refs[0].text,
          ...(why ? { why } : {}),
          how: why ? "explained" : "open",
        };
      })
    : [];

  // Where two sources say different things about the same feature.
  /** @type {CoverageReport["disagree"]} */
  const disagree = [];
  const standing = new Map(boards.map((b) => [b.key, b]));
  const answers = report ? null : savedAnswers(cfg, own);
  // The map shows what only another of its branches has as built there. This checkout speaks for itself.
  const elsewhere = here ? () => false : builtOnBranch(cfg);
  for (const f of res.features) {
    // A verdict that says "partly" or "missing" has already said what differs.
    const x = report?.byFeature[f.id];
    if (x && (!x.verdict || x.verdict.state === "in"))
      for (const l of x.limits || [])
        if (l.how === "differ") disagree.push({ id: f.id, text: limitText(l) });
    const on = (res.bindings[f.id] || []).map((b) =>
      standing.get(b.canvas + "/" + b.board),
    );
    const marks = on.map((b) => b?.standing);
    if (!marks.length || marks.some((m) => !m)) continue;
    const verdict = (answers ? answers(f.id) : x)?.verdict?.state;
    const at = [...new Set(on.map((b) => b?.file))].join(", ");
    if (marks.every((m) => m === "refused"))
      disagree.push({
        id: f.id,
        text: `drawn only on refused boards (${at}): unbind it or say why it stays`,
      });
    else if (
      verdict === "missing" &&
      marks.every((m) => m === "done") &&
      !elsewhere(f.id)
    )
      disagree.push({
        id: f.id,
        text: `the canvas marks ${at} as built, the code check says it is missing`,
      });
    else if (
      verdict === "in" &&
      marks.every((m) => m === "agreed" || m === "discuss" || m === "later")
    )
      disagree.push({
        id: f.id,
        text: `the code check says the app has it, the canvas marks ${at} as not built`,
      });
  }
  for (const [kind, list] of /** @type {const} */ ([
    ["suggestion", plan.suggestions],
    ["question", plan.decisions],
    ["conflict", plan.conflicts],
  ]))
    for (const x of Array.isArray(list) ? list : []) {
      if (x.outcome) {
        if (
          kind === "suggestion" &&
          x.kind === "add" &&
          x.outcome === "accepted" &&
          !res.features.some(
            (f) =>
              f.id === slug(x.title) ||
              f.name === x.title ||
              (!!f.src && f.src === x.outcomeFrom),
          )
        )
          disagree.push({
            id: x.id,
            text: `an addition already agreed${x.outcomeFrom ? ` (${x.outcomeFrom})` : ""} that the list does not have: add its row`,
          });
        continue;
      }
      const on = boards.filter((b) => b.by.includes(x.id));
      if (on.length && on.every((b) => b.standing && SETTLED.has(b.standing)))
        disagree.push({
          id: x.id,
          text: `an open ${kind} about boards the canvas has settled (${on.map((b) => `${stemOf(b.file)}: ${b.standing}`).join(", ")}): give it an outcome, or say what is still open`,
        });
    }

  // A dispute someone has looked into stays closed until it says something else.
  /** One entry per thing on the map, whatever is wrong with it. @type {CoverageReport["disagree"]} */
  const byId = [];
  for (const d of disagree) {
    const same = byId.find((x) => x.id === d.id);
    if (same) same.text += "; " + d.text;
    else byId.push({ ...d });
  }
  // Without the app its half of a dispute is not known, so the text cannot be compared: a reason is enough then.
  const disputes = byId.filter((d) => {
    const r = reasons.map?.[d.id];
    return !r || (app && r.sha !== shortHash(d.text));
  });

  /** Reasons for things that are no longer there. */
  const stale = [
    ...boardReasons.filter((r) => !r.used).map((r) => "boards: " + r.key),
    ...Object.keys(reasons.notes || {})
      .filter((k) => !noteKeys.has(k))
      .map((k) => "notes: " + k),
    ...Object.keys(reasons.map || {})
      .filter((k) => !disagree.some((d) => d.id === k))
      .map((k) => "map: " + k),
    ...(screens
      ? Object.keys(reasons.app || {})
          .filter((k) => !screens.some((s) => s.key === k))
          .map((k) => "app: " + k)
      : []),
    ...(app
      ? Object.keys(reasons.docs || {})
          .filter((k) => !docs.some((d) => d.key === k))
          .map((k) => "doc: " + k)
      : []),
  ];
  return {
    boards,
    notes,
    app: screens,
    screensRead: units ? units.length : 0,
    docs,
    disagree: disputes,
    stale,
    unknownMarks: res.canvases.flatMap((c) =>
      c.unknownMarks.map((u) => ({ canvas: c.id, ...u })),
    ),
    open: {
      boards: boards.filter((b) => b.how === "open").length,
      notes: notes.filter((n) => n.how !== "read").length,
      app: screens ? screens.filter((s) => s.how === "open").length : 0,
      docs: docs.filter((d) => d.how === "open").length,
    },
  };
}

/** @param {CoverageReasons} v */
const ordered = (v) => {
  /** @type {Record<string, Record<string, unknown>>} */
  const out = {};
  for (const [k, group] of Object.entries(v))
    if (group && Object.keys(group).length)
      out[k] = Object.fromEntries(
        Object.entries(group).sort(([a], [b]) => (a < b ? -1 : 1)),
      );
  return out;
};

/**
 * Records why a board, a note or an app screen needs nothing more, or what it led to. A note keeps a print of its text,
 * so rewording it on the canvas opens it again.
 * @param {WorkspaceConfig} cfg
 * @param {string} key  "<canvas>/<board file, or a pattern with *>", "<canvas>/<note id>", "app/<screen key>",
 *   "doc/<code>", or "map/<id>" for something the sources disagree about
 * @param {string | null} why  null takes the reason back
 * @returns {{ kind: keyof CoverageReasons, key: string, count: number }}
 */
export function explain(cfg, key, why) {
  if (!cfg.plan)
    throw new Error(
      "reasons are kept in the plan folder: move the project to the current layout first (migrate)",
    );
  if (why !== null && !why.trim()) throw new Error("say why, in a few words");
  const r = gatherCoverage(cfg, { app: /^(app|doc|map)\//.test(key) });
  const file = reasonsPath(cfg);
  const all = /** @type {CoverageReasons} */ (
    fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : {}
  );
  /** @type {{ kind: keyof CoverageReasons, key: string, count: number }} */
  let done;
  const note = r.notes.find((n) => n.key === key);
  const dispute = key.startsWith("map/")
    ? r.disagree.find((d) => "map/" + d.id === key)
    : undefined;
  const unit = r.app?.find((u) => "app/" + u.key === key);
  const re = keyRe(key);
  const hits = r.boards.filter(
    (b) => re.test(b.key) || b.key.replace(/(\.dc)?\.html?$/i, "") === key,
  );
  /** @template V @param {Record<string, V>} group @param {string} k @param {V | null} v */
  const put = (group, k, v) => {
    if (v === null) delete group[k];
    else group[k] = v;
    return group;
  };
  /** @param {string} text */
  const read = (text) => (why === null ? null : { why, sha: shortHash(text) });
  const rest = key.slice(4);
  /** A reason to take back whose subject is gone from the project. @param {"app" | "docs" | "map"} kind */
  const kept = (kind) =>
    why === null &&
    key.startsWith(kind.slice(0, 3) + "/") &&
    !!all[kind]?.[rest];
  if (note) {
    all.notes = put(all.notes || {}, key, read(note.text));
    done = { kind: "notes", key, count: 1 };
  } else if (unit || kept("app")) {
    all.app = put(all.app || {}, rest, why);
    done = { kind: "app", key: rest, count: 1 };
  } else if (r.docs.some((d) => "doc/" + d.key === key) || kept("docs")) {
    all.docs = put(all.docs || {}, rest, why);
    done = { kind: "docs", key: rest, count: 1 };
  } else if (dispute || kept("map")) {
    all.map = put(all.map || {}, rest, read(dispute?.text || ""));
    done = { kind: "map", key: rest, count: 1 };
  } else if (hits.length || (why === null && all.boards?.[key])) {
    const k = key.includes("*") || !hits.length ? key : hits[0].key;
    all.boards = put(all.boards || {}, k, why);
    done = { kind: "boards", key: k, count: hits.length };
  } else
    throw new Error(
      `nothing is called "${key}": name it as \`coverage <config>\` prints it`,
    );
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(ordered(all), null, 1) + "\n");
  return done;
}
