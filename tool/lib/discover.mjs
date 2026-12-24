// @ts-check
// What the app has and the feature list does not: the app check read the other way round. Each screen, sheet and panel
// of the source is a unit; its own words are those no other unit shows. A unit whose own words belong to no feature is
// a candidate for the list. Nothing is added here: a candidate becomes a proposal (plan/suggestions.json) that the
// product manager accepts or declines in the map.

import fs from "node:fs";
import path from "node:path";
import { citedPlace } from "./answers.mjs";
import {
  contentWords,
  gatherApp,
  listDumps,
  readApp,
  readUiDump,
  sameWord,
} from "./app.mjs";
import { quotedLabels } from "./evidence.mjs";
import { liveNorm, slug } from "./html.mjs";
import { loadPlan } from "./layout.mjs";

/** @typedef {import("./types.js").WorkspaceConfig} WorkspaceConfig */
/** @typedef {import("./app.mjs").AppOptions} AppOptions */
/** @typedef {import("./app.mjs").SourceFile} SourceFile */
/**
 * @typedef {object} AppUnit
 * @property {string} key  what --propose and --unit take
 * @property {"screen" | "part" | "seen"} kind  a screen, a sheet or panel, or a saved screen no source file explains
 * @property {string} title  its heading, else its name
 * @property {string} path
 * @property {"listed" | "partly" | "unlisted"} state
 * @property {string[]} features  features whose code, verdict or words are here
 * @property {string[]} texts  its own words that no feature describes
 * @property {number} own  how many own words it has
 * @property {string[]} from  the screens that open it
 * @property {boolean} opened  false when nothing in the app imports it
 * @property {string[]} seen  the saved screens of the running app that show it
 * @property {string[]} suggested  proposals made before: its own, or one that names its file
 * @property {string[]} similar  other proposals that may mean it
 * @property {Array<{ path: string, line: number, text: string }>} unfinished  places that say the work is not done
 * @property {string} area  the area most features of the screens around it belong to
 */

const PART_RE = /(Sheet|Modal|Dialog|Panel|Popover|Drawer|Wizard|Tab)$/;
// Folders whose files the framework opens by their place, without an import (Next, Expo Router).
// An `app/` that holds a `src/` is the whole project, not such a folder.
const ROUTED_RE = /(^|\/)(app|pages|routes)\/(?!(.*\/)?src\/)/;
const JS_RE = /\.(tsx?|jsx?|mjs|cjs|vue|svelte)$/;
// What an app says where something is not done yet: a stub's error, or a promise on the screen.
const UNFINISHED_RE =
  /\bcoming soon\b|\bnot (?:yet )?implemented\b|\bnot available yet\b|\bunder (?:construction|development)\b|\bplaceholder screen\b|скоро (?:будет|появится|добавим)|^\s*скоро\s*$|в разработке|ещ[её] не (?:готово|реализован)|пока (?:недоступ|не готов|не работает)/i;
/** Below this share of own words, the features found on a unit do not describe it. */
const PARTLY = 0.15;

/** One shared word is a coincidence unless the unit hardly has more. @param {number} covered @param {number} share @param {unknown[]} own */
const describes = (covered, share, own) =>
  share >= PARTLY && (covered >= 2 || own.length <= 2);

/** @param {string} abs */
const stemOf = (abs) => path.basename(abs).replace(/\.[^.]+$/, "");

/** `MusicXmlImport` → Music xml import. @param {string} name */
function humanize(name) {
  const words = name
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[-_]+/g, " ")
    .trim()
    .toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

const SCREEN_BAR = "Header|NavBar|TopBar|AppBar|Screen|Page|Scaffold";
const PART_BOX = "Sheet|Modal|Dialog|Panel|Popover|Drawer";

/**
 * The heading a unit gives itself: the title of its own bar or box, not of an alert or a section inside it.
 * @param {SourceFile} f
 */
function headingOf(f) {
  const src = fs.readFileSync(f.abs, "utf8");
  const shown = new Map(f.strings.map((s) => [s.n, s.text]));
  const value =
    "\\s*(?:=|:|\\()\\s*\\{?\\s*(?:\\w+\\(\\s*)?(['\"`])([^'\"`\\n]{2,60})\\1";
  const box = f.screen ? SCREEN_BAR : PART_BOX;
  for (const re of [
    new RegExp(`\\b(?:headerTitle|navigationTitle)${value}`, "g"),
    new RegExp(`<\\w*(?:${box})\\b[^<]*?\\b(?:title|label)${value}`, "g"),
  ])
    for (const m of src.matchAll(re)) {
      const text = shown.get(liveNorm(m[2]));
      if (text) return text;
    }
  return "";
}

/**
 * What the comment right above the unit's component calls it: `/** «Where to get samples». *\/`.
 * @param {SourceFile} f
 */
function namesInComment(f) {
  const src = fs.readFileSync(f.abs, "utf8");
  const at = src.search(
    new RegExp(
      `^\\s*(?:export\\s+)?(?:default\\s+)?(?:async\\s+)?(?:function|const|class)\\s+${stemOf(f.abs).replace(/[^\w$]/g, "")}\\b`,
      "m",
    ),
  );
  if (at < 0) return [];
  const above = src.slice(0, at).trimEnd();
  const comment = above.endsWith("*/")
    ? above.slice(above.lastIndexOf("/*"))
    : (above.match(/(?:(?:^|\n)[ \t]*\/\/[^\n]*)+$/)?.[0] ?? "");
  return comment.split("\n").flatMap(quotedLabels);
}

/**
 * The files only one unit uses, itself included: a helper two screens share belongs to neither.
 * @param {SourceFile} unit
 * @param {Map<string, string[]>} deps
 * @param {Map<string, Set<string>>} importers
 * @param {Set<string>} units
 */
function ownFiles(unit, deps, importers, units) {
  const own = new Set([unit.abs]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const from of [...own])
      for (const d of deps.get(from) || []) {
        if (own.has(d) || units.has(d)) continue;
        if (![...(importers.get(d) || [])].every((x) => own.has(x))) continue;
        own.add(d);
        grew = true;
      }
  }
  return own;
}

/**
 * Compares the app with the feature list and returns every unit of the app, the unlisted ones first.
 * @param {WorkspaceConfig} cfg
 * @param {AppOptions} options
 * @param {{ app: ReturnType<typeof readApp>, report: NonNullable<ReturnType<typeof gatherApp>> }} [known]  the app and
 *   its check (every match kept), when they were already read
 * @returns {AppUnit[]}
 */
export function discoverApp(cfg, options, known) {
  /** @param {Iterable<string>} own */
  const unfinishedIn = (own) =>
    [...own].flatMap((abs) => {
      const f = app.byAbs.get(abs);
      return (f?.strings || [])
        .filter((s) => UNFINISHED_RE.test(s.text))
        .map((s) => ({
          path: /** @type {SourceFile} */ (f).path,
          line: s.line,
          text: s.text,
        }));
    });
  const app = known?.app || readApp(cfg, options);
  const report =
    known?.report || gatherApp(cfg, { options, app, limit: Infinity });
  if (!report) return [];
  const areaOf = new Map(app.features.map((f) => [f.id, f.area || ""]));
  const source = app.files.filter((f) => f.kind === "source");
  const byPath = new Map(app.files.map((f) => [f.path, f.abs]));

  // Tests import screens too: only the app's own imports say what opens what.
  /** @type {Map<string, Set<string>>} */
  const importers = new Map();
  /** @type {Map<string, string[]>} */
  const deps = new Map();
  for (const [to, list] of app.importers)
    for (const from of list) {
      if (app.byAbs.get(from)?.kind !== "source") continue;
      (importers.get(to) || importers.set(to, new Set()).get(to))?.add(from);
      (deps.get(from) || deps.set(from, []).get(from))?.push(to);
    }

  const unitFiles = source.filter(
    (f) => f.strings.length && (f.screen || PART_RE.test(stemOf(f.abs))),
  );
  const unitPaths = new Set(unitFiles.map((f) => f.abs));
  const units = unitFiles.map((f) => ({
    f,
    own: ownFiles(f, deps, importers, unitPaths),
  }));

  // How many units show each text: a word two of them show ("Project name") describes neither.
  /** @type {Map<string, number>} */
  const shownIn = new Map();
  const textsOf = units.map(({ own }) => {
    /** @type {Map<string, string>} */
    const texts = new Map();
    for (const abs of own)
      for (const s of app.byAbs.get(abs)?.strings || []) {
        const shown =
          app.variants(s.n).find((v) => !v.startsWith("@string/")) || s.n;
        if (!texts.has(shown)) texts.set(shown, s.text);
      }
    for (const n of texts.keys()) shownIn.set(n, (shownIn.get(n) || 0) + 1);
    return texts;
  });

  // What the features claim: texts by file, and files their code or a verdict names.
  /** @type {Map<string, Array<{ id: string, n: string }>>} */
  const claims = new Map();
  /** @type {Array<{ id: string, file: string }>} */
  const named = [];
  /** @type {Map<string, Set<string>>} */
  const labels = new Map();
  for (const [id, r] of Object.entries(report.byFeature)) {
    for (const h of r.hits) {
      if (h.neg) continue;
      if (h.kind === "label" || h.kind === "bound") {
        const n = liveNorm(h.text);
        (labels.get(n) || labels.set(n, new Set()).get(n))?.add(id);
      }
      const abs = byPath.get(h.path);
      if (!abs) continue;
      if (h.kind === "code") named.push({ id, file: abs });
      else if (["label", "bound", "phrase"].includes(h.kind))
        (claims.get(abs) || claims.set(abs, []).get(abs))?.push({
          id,
          n: liveNorm(h.text),
        });
    }
    // An answer to check again still says which screen its feature is on: a change there does not take it off the list.
    const answer = r.verdict || r.earlier;
    if (answer && answer.state !== "missing")
      for (const file of r.standing
        ? r.standing.files.map((f) => citedPlace(f).path)
        : (answer.files || []).map((f) => f.replace(/:\d+(-\d+)?$/, "")))
        named.push({ id, file });
  }

  const dumps = listDumps(options.ui).map((p) => ({
    name: stemOf(p),
    path: app.relp(p),
    ...readUiDump(p),
  }));
  /** @type {Set<string>} */
  const explained = new Set();
  const plan = /** @type {{ suggestions?: Array<Record<string, any>> }} */ (
    loadPlan(cfg) || {}
  );
  const additions = (plan.suggestions || []).filter((s) => s.kind === "add");
  /** Every word of the shorter one is in the other. @param {string[]} words @param {string[]} among */
  const within = (words, among) =>
    words.length > 1 && words.every((w) => among.some((x) => sameWord(w, x)));
  /** @param {string} key @param {string} file @param {string} title @param {string[]} texts */
  const proposedFor = (key, file, title, texts) => {
    const name = path.basename(file);
    /** @param {Record<string, any>} s */
    const own = (s) =>
      s.id === "app-" + key ||
      `${s.problem || ""} ${s.proposal || ""}`
        .split(/[^\p{L}\p{N}_.-]+/u)
        .some((w) => w.replace(/\.+$/, "") === name);
    const shown = contentWords(liveNorm([title, ...texts].join(" ")));
    const suggested = additions.filter(own).map((s) => String(s.id));
    const similar = additions
      .filter((s) => {
        if (own(s)) return false;
        const name = String(s.title || "").replace(/\([^)]*\)/g, " ");
        return (
          within(contentWords(liveNorm(name)), shown) ||
          within(
            contentWords(liveNorm(title)),
            contentWords(liveNorm([s.title, s.proposal].join(" "))),
          )
        );
      })
      .map((s) => String(s.id));
    return { suggested, similar };
  };
  /** @param {string[]} ids */
  const commonArea = (ids) => {
    /** @type {Map<string, number>} */
    const n = new Map();
    for (const id of ids) {
      const a = areaOf.get(id);
      if (a) n.set(a, (n.get(a) || 0) + 1);
    }
    return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] || "";
  };

  const measured = units.map(({ f, own }, i) => {
    const texts = [...textsOf[i]].filter(([n]) => shownIn.get(n) === 1);
    /** @type {Map<string, Set<string>>} */
    const claimed = new Map();
    /** @type {Set<string>} */
    const touching = new Set();
    for (const abs of own)
      for (const c of claims.get(abs) || []) {
        touching.add(c.id);
        for (const n of app.variants(c.n))
          (claimed.get(n) || claimed.set(n, new Set()).get(n))?.add(c.id);
      }
    const calls = namesInComment(f);
    const byName = named
      .filter((x) =>
        [...own].some((abs) => abs === x.file || abs.endsWith("/" + x.file)),
      )
      .map((x) => x.id)
      .concat(calls.flatMap((c) => [...(labels.get(liveNorm(c)) || [])]));
    const covered = texts.filter(([n]) => claimed.has(n));
    const features = new Set(byName);
    for (const [n] of covered)
      for (const id of claimed.get(n) || []) features.add(id);
    const share = texts.length ? covered.length / texts.length : 0;
    for (const d of dumps) {
      const shared = texts.filter(([n]) => d.texts.has(n)).length;
      if (shared >= Math.min(2, texts.length)) explained.add(d.name);
    }
    return {
      f,
      own,
      texts,
      claimed,
      touching,
      byName,
      calls,
      features,
      share,
      covered: covered.length,
    };
  });

  /** @type {AppUnit[]} */
  const out = measured.map((u) => {
    const { f, texts } = u;
    /** @type {string[]} */
    const openers = [...(importers.get(f.abs) || [])];
    const from = [
      ...new Set(
        openers.flatMap((abs) => {
          const x = app.byAbs.get(abs);
          if (!x) return [];
          const screens = app.screensOf(x);
          return screens.length ? screens : [stemOf(abs)];
        }),
      ),
    ].filter((s) => s !== f.screen);
    const around = measured
      .filter((x) => x !== u && openers.some((abs) => x.own.has(abs)))
      .flatMap((x) => [...x.touching]);
    const title =
      headingOf(f) || u.calls[0] || humanize(f.screen || stemOf(f.abs));
    const key = slug(humanize(f.screen || stemOf(f.abs)));
    return {
      key,
      kind: /** @type {AppUnit["kind"]} */ (f.screen ? "screen" : "part"),
      title,
      path: f.path,
      state: /** @type {AppUnit["state"]} */ (
        u.byName.length || !texts.length || describes(u.covered, u.share, texts)
          ? "listed"
          : u.features.size
            ? "partly"
            : "unlisted"
      ),
      features: [...u.features].sort(),
      texts: texts.filter(([n]) => !u.claimed.has(n)).map(([, t]) => t),
      own: texts.length,
      from: from.sort(),
      opened:
        !JS_RE.test(f.abs) || ROUTED_RE.test(f.path) || openers.length > 0,
      seen: dumps
        .filter(
          (d) =>
            texts.filter(([n]) => d.texts.has(n)).length >=
            Math.min(2, texts.length || 2),
        )
        .map((d) => d.name),
      unfinished: unfinishedIn(u.own),
      ...proposedFor(
        key,
        f.path,
        title,
        texts.map(([, t]) => t),
      ),
      area: commonArea(around),
    };
  });

  // A screen of the running app that no source file and no feature explains (another team's code, a web view).
  const seenBy = new Set(
    Object.values(report.byFeature).flatMap((r) =>
      r.hits.filter((h) => h.kind === "ui").map((h) => h.path),
    ),
  );
  for (const d of dumps) {
    if (explained.has(d.name) || seenBy.has(d.path) || !d.texts.size) continue;
    const key = slug(d.name);
    out.push({
      key,
      kind: "seen",
      title: humanize(d.name),
      path: d.path,
      state: "unlisted",
      features: [],
      texts: [...d.texts],
      own: d.texts.size,
      from: [],
      opened: true,
      seen: [d.name],
      unfinished: [],
      ...proposedFor(key, d.path, humanize(d.name), [...d.texts]),
      area: "",
    });
  }

  // Two files of one name get their folder in the key, so each can be named.
  /** @type {Map<string, number>} */
  const keys = new Map();
  for (const u of out) keys.set(u.key, (keys.get(u.key) || 0) + 1);
  for (const u of out)
    if ((keys.get(u.key) || 0) > 1)
      u.key = slug(path.basename(path.dirname(u.path)) + " " + u.key);
  const rank = { unlisted: 0, partly: 1, listed: 2 };
  return out.sort(
    (a, b) =>
      rank[a.state] - rank[b.state] ||
      b.texts.length - a.texts.length ||
      (a.path < b.path ? -1 : 1),
  );
}
