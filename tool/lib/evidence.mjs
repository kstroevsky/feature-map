// @ts-check
// Evidence: what a project's own documents and code already say about its features. Feature codes (`ED-05`, `APP-01…04`)
// are found in Markdown and source files; each mention is kept with its line, the boards it names and the on-screen
// labels it quotes. Labels that match a control on a named board become proposed bindings, so a project whose docs
// already map features to screens gets a connected map without binding hundreds of elements by hand.

import fs from "node:fs";
import path from "node:path";
import { loadCanvas, rel } from "./canvas.mjs";
import { loadFeatures } from "./project.mjs";
import { inventory } from "./layout.mjs";
import {
  readBindings,
  boardTexts,
  readBoard,
  ruleTokens,
  writeBindings,
} from "./rules.mjs";
import { liveNorm, parseTokens, shownTexts, tokenString } from "./html.mjs";

/** @typedef {import("./types.js").WorkspaceConfig} WorkspaceConfig */
/** @typedef {import("./types.js").FindLocator} FindLocator */
/** @typedef {{ path: string, line: number, text: string }} DocRef */
/** @typedef {{ path: string, line: number, test: boolean }} CodeRef */
/** @typedef {{ canvas: string, file: string }} BoardRef */
/** @typedef {{ docs: DocRef[], code: CodeRef[], boards: BoardRef[], related: string[] }} FeatureEvidence */
/**
 * @typedef {object} BindingProposal
 * @property {string} feature
 * @property {string} canvas
 * @property {string} file
 * @property {FindLocator} [find]  an element written in the board's file
 * @property {string} [text]  else the words of an element the board's script renders (a text rule)
 * @property {string} label
 * @property {"high" | "medium"} confidence  high: the line names the board and quotes the label; medium: the label is on one board only
 * @property {number | null} step
 * @property {string} from  "<doc>:<line>"
 */
/**
 * @typedef {object} EvidenceReport
 * @property {string | null} root
 * @property {{ docs: string[], code: number }} scanned
 * @property {Record<string, FeatureEvidence>} byFeature
 * @property {BindingProposal[]} proposals
 * @property {Array<{ code: string, refs: DocRef[] }>} unknownCodes  codes the docs use that the feature list lacks
 */

export const EVIDENCE_NOTE = "evidence: ";
export const SKIP_DIRS = new Set([
  "node_modules",
  ".git",
  ".hg",
  "dist",
  "build",
  "out",
  "output",
  "coverage",
  ".cache",
  ".expo",
  ".next",
  ".turbo",
  "Pods",
  "DerivedData",
  ".gradle",
  "vendor",
  ".venv",
  "__pycache__",
  ".playwright-mcp",
]);
const DOC_EXT = new Set([".md", ".markdown", ".mdx"]);
const CODE_EXT = new Set([
  ".ts",
  ".tsx",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
  ".swift",
  ".kt",
  ".java",
  ".py",
  ".dart",
  ".yaml",
  ".yml",
]);
// A line that changes, replaces or supersedes other codes. Not \b: it only knows Latin letters.
const CHANGE_RE =
  /(?<!\p{L})(changes|replaces|supersedes|изменяет|меняет|заменяет)(?!\p{L})/iu;
const MAX_FILES = 20000,
  MAX_BYTES = 2 * 1024 * 1024;

/**
 * The folder to read: `import.evidence.root`, or the nearest folder above the config holding `.feature-map.json`
 * (the project's root). Without either nothing is read, so a map kept loose in a home folder never scans it.
 * @param {WorkspaceConfig} cfg
 * @returns {string | null}
 */
export function evidenceRoot(cfg) {
  const opt = cfg.import && cfg.import.evidence;
  if (opt === false) return null;
  if (opt && opt.root) return rel(cfg, opt.root);
  let dir = path.resolve(cfg.__dir);
  for (let i = 0; i < 4; i++) {
    if (fs.existsSync(path.join(dir, ".feature-map.json"))) return dir;
    const up = path.dirname(dir);
    if (up === dir) break;
    dir = up;
  }
  return null;
}

/**
 * Every file under the root worth reading, in a stable order: documents and source files, skipping dependencies,
 * build output, the map's own folder and the design copies.
 * @param {string} root
 * @param {string[]} skipAbs
 * @returns {{ docs: string[], code: string[] }}
 */
export function listFiles(root, skipAbs) {
  /** @type {string[]} */
  const docs = [];
  /** @type {string[]} */
  const code = [];
  let n = 0;
  /** @param {string} dir */
  const walk = (dir) => {
    if (n > MAX_FILES) return;
    /** @type {fs.Dirent[]} */
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    for (const e of entries) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) {
        // Hidden folders hold tool state, caches and other checkouts (worktrees), never the project's own docs.
        if (
          e.name.startsWith(".") ||
          SKIP_DIRS.has(e.name) ||
          skipAbs.some((s) => p === s)
        )
          continue;
        walk(p);
      } else if (e.isFile()) {
        if (++n > MAX_FILES) return;
        const ext = path.extname(e.name).toLowerCase();
        if (DOC_EXT.has(ext)) docs.push(p);
        else if (CODE_EXT.has(ext) && !/\.min\.js$/.test(e.name)) code.push(p);
      }
    }
  };
  walk(root);
  return { docs, code };
}

export const normLabel = liveNorm;

/**
 * The feature's code: the last code-shaped word of its source (`checklist.md ED-05`), else its id read as a code
 * (`ed-05` → `ED-05`). Codes compare by prefix and number, so `ED-5` and `ED-05` are one.
 * @param {{ id: string, src?: string }} f
 * @returns {string | null}
 */
export function featureCode(f) {
  const m = /([A-Z][A-Z0-9]*)-(\d+)\s*$/.exec(String(f.src || ""));
  if (m) return m[1] + "-" + Number(m[2]);
  const i = /^([a-z][a-z0-9]*)-(\d+)$/.exec(f.id);
  return i ? i[1].toUpperCase() + "-" + Number(i[2]) : null;
}

/**
 * Codes on one line, ranges expanded: `ED-01…04`, `ED-01..04`, `ED-01–ED-04` give four codes.
 * @param {string} line
 * @param {RegExp} re  built by codePattern
 * @returns {string[]}
 */
export function codesIn(line, re) {
  /** @type {string[]} */
  const out = [];
  re.lastIndex = 0;
  let m;
  while ((m = re.exec(line))) {
    const pre = m[1],
      a = Number(m[2]);
    out.push(pre + "-" + a);
    if (m[4] && (!m[3] || m[3] === pre)) {
      const b = Number(m[4]);
      if (b > a && b - a <= 40)
        for (let k = a + 1; k <= b; k++) out.push(pre + "-" + k);
    }
  }
  return [...new Set(out)];
}

/** A row of a table or a list that opens with a code of its own: a document defining a feature. */
const DEFINES_RE =
  /^\s*(?:\|\s*|[-*+]\s+(?:\[[ xX]\]\s+)?|#{1,6}\s+)[`*_]*([A-Z][A-Z0-9]{0,7})-(\d{1,4})(?!\d)/;

/**
 * Codes a document defines under a prefix the list does not have at all (a whole area it lacks). Only a document that
 * also defines codes of the list is read this way: elsewhere a row opening with UTF-8 or RFC-7231 is no feature.
 * @param {string} text
 * @param {Map<string, string>} byCode
 * @returns {Array<{ code: string, line: number, text: string }>}
 */
export function strangeCodes(text, byCode) {
  let known = 0;
  const prefixes = new Set([...byCode.keys()].map((c) => c.split("-")[0]));
  /** @type {Array<{ code: string, line: number, text: string }>} */
  const out = [];
  text.split(/\r?\n/).forEach((line, i) => {
    const m = DEFINES_RE.exec(line);
    if (!m) return;
    const code = m[1] + "-" + Number(m[2]);
    if (byCode.has(code)) known++;
    else if (!prefixes.has(m[1]))
      out.push({ code, line: i + 1, text: snippet(line) });
  });
  return known >= 3 ? out : [];
}

/** @param {string[]} prefixes @returns {RegExp} */
export function codePattern(prefixes) {
  const p = prefixes
    .slice()
    .sort((a, b) => b.length - a.length)
    .join("|");
  return new RegExp(
    `\\b(${p})-(\\d{1,4})(?:\`?\\s*(?:…|\\.\\.\\.?|–|—)\\s*\`?(?:(${p})-)?(\\d{1,4}))?\\b`,
    "g",
  );
}

/**
 * The quoted labels of a line: «…», “…”, "…", and `…` when it reads as words rather than code.
 * @param {string} line
 * @returns {string[]}
 */
export function quotedLabels(line) {
  /** @type {string[]} */
  const out = [];
  const re = /«([^»]{1,80})»|“([^”]{1,80})”|"([^"\n]{1,80})"|`([^`\n]{1,80})`/g;
  let m;
  while ((m = re.exec(line))) {
    const raw = m[1] || m[2] || m[3] || m[4] || "";
    if (m[4] && !/[^\x00-\x7f]/.test(raw) && !/\s/.test(raw)) continue;
    if (/[=<>{}]|\/\//.test(raw)) continue;
    for (const part of raw.split(/\s+\/\s+/)) {
      const t = part.trim();
      if (t.length >= 2) out.push(t);
    }
  }
  return out;
}

/**
 * Reads the project's documents and code for feature codes and proposes bindings from the labels they quote.
 * @param {WorkspaceConfig} cfg
 * @returns {EvidenceReport}
 */
export function gatherEvidence(cfg) {
  /** @type {EvidenceReport} */
  const report = {
    root: null,
    scanned: { docs: [], code: 0 },
    byFeature: {},
    proposals: [],
    unknownCodes: [],
  };
  const root = evidenceRoot(cfg);
  if (!root) return report;
  report.root = root;
  const features = loadFeatures(cfg);
  /** @type {Map<string, string>} */
  const byCode = new Map();
  for (const f of features) {
    const c = featureCode(f);
    if (c && !byCode.has(c)) byCode.set(c, f.id);
  }
  if (!byCode.size) return report;
  const prefixes = [...new Set([...byCode.keys()].map((c) => c.split("-")[0]))];
  const re = codePattern(prefixes);

  // Boards: names a document can use for them, and their controls by label.
  const canvases = (cfg.canvases || []).map((c) => loadCanvas(cfg, c));
  /** The whole texts each board's own file can show: text nodes, attribute values, script strings. @type {Map<string, Set<string>>} */
  const hay = new Map();
  /** The same with what the boards inside it show. A label on six boards that all draw one editor is still that editor's,
   * so this is read only for a board a document names. @type {Map<string, Set<string>>} */
  const whole = new Map();
  for (const c of canvases)
    for (const b of c.boards)
      if (!b.missing && !b.image)
        try {
          hay.set(c.id + "|" + b.file, shownTexts(readBoard(c, b)));
          whole.set(c.id + "|" + b.file, boardTexts(c, b));
        } catch {
          /* unreadable board: no text */
        }
  /** @param {string} n @returns {string[]} keys of the boards that show it */
  const showing = (n) =>
    [...hay.entries()].filter(([, h]) => h.has(n)).map(([k]) => k);
  /** @type {Map<string, string[]>} */
  const showCache = new Map();
  /** @param {string} n */
  const shows = (n) => {
    let v = showCache.get(n);
    if (!v) showCache.set(n, (v = showing(n)));
    return v;
  };
  /** @type {Array<{ canvas: string, file: string, stem: string, strongStem: boolean, head: string, word: string }>} */
  const boards = [];
  for (const c of canvases)
    for (const b of c.boards) {
      if (b.missing || b.image) continue;
      const stem = b.file.replace(/(\.dc)?\.html?$/i, "");
      boards.push({
        canvas: c.id,
        file: b.file,
        stem,
        strongStem: /[A-Z].*[A-Z]|\d/.test(stem),
        head: String(b.title || "")
          .split(/ · | \(|: /)[0]
          .trim()
          .toLowerCase(),
        // A one-word title start ("Settings · …"), matched as written: it names a board only with a label it shows.
        word: /^[A-Z][a-z]{4,}$/.test(
          String(b.title || "")
            .split(/ · | \(|: /)[0]
            .trim(),
        )
          ? String(b.title || "")
              .split(/ · | \(|: /)[0]
              .trim()
          : "",
      });
    }
  const inv = inventory(cfg);
  /** @type {Map<string, Array<{ label: string, find: FindLocator, bound: boolean }>>} */
  const controls = new Map();
  for (const b of inv) {
    const key = b.canvas + "|" + b.board;
    const list = [];
    for (const x of b.items) {
      const n = liveNorm(x.label);
      if (!n || /\{\{|^…$/.test(x.label) || n.length < 2) continue;
      list.push({ label: n, find: x.find, bound: !!x.bound });
    }
    controls.set(key, list);
  }
  const nBoards = Math.max(1, hay.size);
  // A label on most boards ("Done", "Close") says nothing about a feature.
  /** @param {string} n */
  const generic = (n) => shows(n).length > Math.max(3, nBoards * 0.25);

  const skip = [
    path.resolve(cfg.__dir),
    ...canvases.map((c) => path.resolve(c.dir)),
    path
      .resolve(rel(cfg, cfg.page || "."))
      .replace(/[\\/]panel[\\/][^\\/]*$/, ""),
  ];
  const checklist =
    cfg.import && cfg.import.checklist ? rel(cfg, cfg.import.checklist) : "";
  const files = listFiles(root, skip);
  /** @param {string} p */
  const relp = (p) => path.relative(root, p).split(path.sep).join("/");
  /** @param {string} id @returns {FeatureEvidence} */
  const ev = (id) =>
    (report.byFeature[id] ||= { docs: [], code: [], boards: [], related: [] });
  /** @type {Map<string, DocRef[]>} */
  const unknown = new Map();
  /** @type {Map<string, BindingProposal>} */
  const seen = new Map();

  // The checklist the list is imported from quotes labels too; it feeds proposals, not the references a feature shows.
  if (checklist && fs.existsSync(checklist) && !files.docs.includes(checklist))
    files.docs.unshift(checklist);
  for (const file of files.docs) {
    const isList = file === checklist;
    let text;
    try {
      if (fs.statSync(file).size > MAX_BYTES) continue;
      text = fs.readFileSync(file, "utf8");
    } catch {
      continue;
    }
    const p = relp(file);
    let any = false;
    for (const x of strangeCodes(text, byCode)) {
      const list = unknown.get(x.code) || [];
      if (list.length < 3) list.push({ path: p, line: x.line, text: x.text });
      unknown.set(x.code, list);
    }
    text.split(/\r?\n/).forEach((line, i) => {
      const codes = codesIn(line, re);
      if (!codes.length) return;
      any = true;
      const ids = codes.map((c) => byCode.get(c)).filter(Boolean);
      for (const c of codes)
        if (!byCode.has(c)) {
          const list = unknown.get(c) || [];
          if (list.length < 3)
            list.push({ path: p, line: i + 1, text: snippet(line) });
          unknown.set(c, list);
        }
      if (!ids.length) return;
      const ref = { path: p, line: i + 1, text: snippet(line) };
      // A line that names a board: by its file name, a CamelCase name, or the start of its title.
      const low = line.toLowerCase();
      const named = boards.filter(
        (b) =>
          line.includes("`" + b.stem + "`") ||
          line.includes(b.file) ||
          (b.strongStem && new RegExp(`\\b${b.stem}\\b`).test(line)) ||
          (b.head.length >= 8 && /\s/.test(b.head) && low.includes(b.head)),
      );
      const loose = boards.filter(
        (b) =>
          !named.includes(b) &&
          b.word &&
          new RegExp(`(^|[^\\p{L}])${b.word}([^\\p{L}]|$)`, "u").test(line),
      );
      // Codes the line says it changes or replaces are related to the ones it defines: the codes before the word.
      const cw = CHANGE_RE.exec(line);
      const changes = !!cw;
      const subject = cw
        ? /** @type {string[]} */ (
            codesIn(line.slice(0, cw.index), re)
              .map((c) => byCode.get(c))
              .filter(Boolean)
          )
        : [];
      // The checklist's own row of a feature is no reference to show: it only feeds the label proposals below. A line
      // naming more than six codes is an index (a list of ranges), not a description of each, unless it is a row
      // that changes them: that row describes its own code, and the codes it changes are related to it.
      const many = ids.length > 6 && subject.length > 0 && subject.length <= 3;
      if (!isList && many)
        for (const o of /** @type {string[]} */ (ids))
          if (!subject.includes(o)) {
            const e = ev(o);
            if (e.docs.length < 12) e.docs.push(ref);
            for (const id of subject)
              if (!e.related.includes(id)) e.related.push(id);
          }
      if (!isList && (ids.length <= 6 || many))
        for (const id of many ? subject : /** @type {string[]} */ (ids)) {
          const e = ev(id);
          if (e.docs.length < 12) e.docs.push(ref);
          for (const b of named)
            if (
              !e.boards.some((x) => x.canvas === b.canvas && x.file === b.file)
            )
              e.boards.push({ canvas: b.canvas, file: b.file });
          if (changes)
            for (const o of /** @type {string[]} */ (ids))
              if (o !== id && !e.related.includes(o)) e.related.push(o);
        }
      // Labels belong to a code only when the line is about one to three codes.
      if (ids.length > 3) return;
      const quotes = quotedLabels(line).filter((q) => {
        const n = liveNorm(q);
        return n.length >= 2 && !generic(n);
      });
      if (!quotes.length) return;
      // Where the labels are: the boards the line names; else boards a one-word name points at that show a label;
      // else the few boards that show every label of a line quoting two or more; else the one board showing a label.
      const keyOf = (/** @type {{ canvas: string, file: string }} */ b) =>
        b.canvas + "|" + b.file;
      const showsAll = (/** @type {{ canvas: string, file: string }} */ b) =>
        quotes.every((q) => shows(liveNorm(q)).includes(keyOf(b)));
      /** @type {typeof boards} */
      let where = named;
      let strong = named.length > 0;
      if (!where.length) {
        where = loose.filter((b) =>
          quotes.some((q) => shows(liveNorm(q)).includes(keyOf(b))),
        );
        strong = where.length > 0;
      }
      if (!where.length && quotes.length >= 2) {
        const all = boards.filter(showsAll);
        if (all.length && all.length <= 4) {
          where = all;
          strong = true;
        }
      }
      if (!where.length)
        where = boards.filter((b) =>
          quotes.some((q) => {
            const on = shows(liveNorm(q));
            return on.length === 1 && on[0] === keyOf(b);
          }),
        );
      // A loosely named place ("Editor") can be many boards: the first few that show the labels are enough.
      if (where.length > 4)
        where = where
          .filter((b) =>
            quotes.some((q) => shows(liveNorm(q)).includes(keyOf(b))),
          )
          .slice(0, 4);
      for (const b of where) {
        const key = b.canvas + "|" + b.file;
        const list = controls.get(key) || [];
        const h = whole.get(key) || new Set();
        quotes.forEach((q) => {
          const n = liveNorm(q);
          const hit = list.filter((x) => x.label === n);
          /** @type {{ find?: FindLocator, text?: string } | null} */
          let at = null;
          if (hit.length === 1) at = { find: hit[0].find };
          else if (!hit.length && h.has(n)) at = { text: q };
          if (!at) return;
          for (const id of /** @type {string[]} */ (ids)) {
            const k = id + "|" + key + "|" + n;
            if (seen.has(k)) continue;
            /** @type {BindingProposal} */
            const prop = {
              feature: id,
              canvas: b.canvas,
              file: b.file,
              ...at,
              label: q,
              confidence: strong ? "high" : "medium",
              step: null,
              from: p + ":" + (i + 1),
            };
            seen.set(k, prop);
            report.proposals.push(prop);
          }
        });
      }
    });
    if (any && !isList) report.scanned.docs.push(p);
  }

  for (const file of files.code) {
    let text;
    try {
      if (fs.statSync(file).size > MAX_BYTES) continue;
      text = fs.readFileSync(file, "utf8");
    } catch {
      continue;
    }
    report.scanned.code++;
    const p = relp(file);
    const test =
      /(^|\/)(tests?|__tests__|e2e|\.maestro|androidTest|spec)(\/|$)|\.(test|spec)\.[a-z]+$/i.test(
        p,
      );
    text.split(/\r?\n/).forEach((line, i) => {
      for (const c of codesIn(line, re)) {
        const id = byCode.get(c);
        if (!id) continue;
        const e = ev(id);
        if (!e.code.some((x) => x.path === p) && e.code.length < 12)
          e.code.push({ path: p, line: i + 1, test });
      }
    });
  }

  // One walkthrough per feature: the steps of the line that matched most labels on one board, in the line's order.
  /** @type {Map<string, BindingProposal[]>} */
  const groups = new Map();
  for (const x of report.proposals) {
    const k = x.feature + "|" + x.from + "|" + x.canvas + "|" + x.file;
    groups.set(k, (groups.get(k) || []).concat(x));
  }
  /** @type {Map<string, BindingProposal[]>} */
  const best = new Map();
  for (const list of groups.values()) {
    const cur = best.get(list[0].feature);
    if (list[0].confidence === "high" && (!cur || list.length > cur.length))
      best.set(list[0].feature, list);
  }
  for (const list of best.values()) list.forEach((x, i) => (x.step = i + 1));

  report.unknownCodes = [...unknown.entries()]
    .map(([code, refs]) => ({ code, refs }))
    .sort((a, b) => cmpCode(a.code, b.code));
  for (const e of Object.values(report.byFeature)) e.related.sort();
  return report;
}

/** @param {string} a @param {string} b */
function cmpCode(a, b) {
  const [pa, na] = a.split("-"),
    [pb, nb] = b.split("-");
  return pa === pb ? Number(na) - Number(nb) : pa < pb ? -1 : 1;
}

/** @param {string} line */
function snippet(line) {
  const t = line
    .replace(/^\s*[-*>]\s*(\[[ xX]\]\s*)?/, "")
    .replace(/\s*\|\s*/g, " · ")
    .replace(/^ · | · $/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return t.length > 220 ? t.slice(0, 219).trimEnd() + "…" : t;
}

/** Where the evidence is kept between builds. @param {WorkspaceConfig} cfg */
export function evidencePath(cfg) {
  return rel(
    cfg,
    (cfg.layout || 1) >= 2 ? "log/evidence.json" : "evidence.json",
  );
}

/**
 * What the page shows: per feature, the documents, code and boards that mention it.
 * @param {EvidenceReport} r
 */
export function pageEvidence(r) {
  /** @type {Record<string, { d: Array<[string, number, string]>, c: Array<[string, number, number]>, b: string[][], r: string[] }>} */
  const out = {};
  for (const [id, e] of Object.entries(r.byFeature))
    out[id] = {
      d: e.docs.map((x) => [x.path, x.line, x.text]),
      c: e.code.map((x) => [x.path, x.line, x.test ? 1 : 0]),
      b: e.boards.map((x) => [x.canvas, x.file]),
      r: e.related,
    };
  return out;
}

/**
 * Applies the proposals as binding rules marked with their source. Earlier evidence rules are replaced, so running it
 * again follows the documents; a rule whose note no longer starts with "evidence: " is a person's and is never touched,
 * and a feature with such a rule gets no evidence rules.
 * @param {WorkspaceConfig} cfg
 * @param {BindingProposal[]} proposals
 * @param {{ medium?: boolean }} [options]
 * @returns {{ added: number, removed: number, features: string[] }}
 */
export function applyEvidence(cfg, proposals, { medium = false } = {}) {
  const all = readBindings(cfg);
  const before = all.rules.length;
  all.rules = all.rules.filter(
    (r) =>
      !(
        ("find" in r || "live" in r) &&
        String(r.note || "").startsWith(EVIDENCE_NOTE)
      ),
  );
  const removed = before - all.rules.length;
  /** @type {Set<string>} */
  const own = new Set();
  for (const r of all.rules) for (const t of ruleTokens(r)) own.add(t.id);
  const use = proposals.filter(
    (x) => !own.has(x.feature) && (x.confidence === "high" || medium),
  );
  /** @type {Map<string, import("./types.js").StoredHtmlBindingRule | import("./types.js").LiveBindingRule>} */
  const byPlace = new Map();
  for (const x of use) {
    const k =
      x.canvas +
      "|" +
      x.file +
      "|" +
      (x.find
        ? JSON.stringify(x.find, Object.keys(x.find).sort())
        : "text:" + liveNorm(x.text));
    const token = tokenString({ id: x.feature, step: x.step });
    const cur = byPlace.get(k);
    if (cur) {
      const toks = parseTokens(cur.feature);
      if (!toks.some((t) => t.id === x.feature))
        cur.feature = [...toks.map(tokenString), token].join(" ");
      continue;
    }
    const rule = x.find
      ? {
          canvas: x.canvas,
          file: x.file,
          find: x.find,
          feature: token,
          note: EVIDENCE_NOTE + x.from + " «" + x.label + "»",
        }
      : {
          canvas: x.canvas,
          file: x.file,
          live: { text: String(x.text) },
          feature: token,
          note: EVIDENCE_NOTE + x.from + " «" + x.label + "»",
        };
    byPlace.set(k, rule);
    all.rules.push(rule);
  }
  writeBindings(cfg, all);
  return {
    added: byPlace.size,
    removed,
    features: [...new Set(use.map((x) => x.feature))].sort(),
  };
}

/**
 * Removes evidence rules by board and note: the ones whose element did not appear when their board was rendered.
 * @param {WorkspaceConfig} cfg
 * @param {Set<string>} drop  "<canvas>|<file>|<note>"
 * @returns {number}
 */
export function dropEvidenceRules(cfg, drop) {
  if (!drop.size) return 0;
  const all = readBindings(cfg);
  const before = all.rules.length;
  /** @typedef {(typeof all.rules)[number]} Rule */
  /** @param {Rule} r */
  const fromEvidence = (r) =>
    "note" in r && String(r.note || "").startsWith(EVIDENCE_NOTE);
  /** Steps each walkthrough has: "id~variant" → step numbers. @param {Rule[]} rules */
  const stepsOf = (rules) => {
    /** @type {Map<string, Set<number>>} */
    const out = new Map();
    for (const r of rules)
      if ("feature" in r)
        for (const t of parseTokens(r.feature))
          if (t.step != null) {
            const k = t.id + "~" + (t.variant || "");
            (out.get(k) || out.set(k, new Set()).get(k))?.add(t.step);
          }
    return out;
  };
  const had = stepsOf(all.rules);
  all.rules = all.rules.filter(
    (r) =>
      !(
        fromEvidence(r) &&
        "note" in r &&
        drop.has(r.canvas + "|" + r.file + "|" + String(r.note))
      ),
  );
  // A walkthrough that lost a step keeps its order and starts at 1 again, so none begins at step 2. A step drawn on
  // several boards stays one step. Only walkthroughs that evidence wrote are renumbered.
  const left = stepsOf(all.rules.filter(fromEvidence));
  const kept = stepsOf(all.rules);
  /** "id~variant" → old step → new step. @type {Map<string, Map<number, number>>} */
  const moves = new Map();
  for (const [k, set] of left) {
    if ((kept.get(k) || set).size !== set.size) continue; // a person's own steps share the walkthrough: leave it
    const order = [...set].sort((a, b) => a - b);
    const m = new Map(order.map((st, n) => [st, n + 1]));
    if (order.some((st, n) => st !== n + 1)) moves.set(k, m);
  }
  for (const r of all.rules) {
    if (!fromEvidence(r) || !("feature" in r)) continue;
    const toks = parseTokens(r.feature);
    let changed = false;
    toks.forEach((t, i) => {
      const m = t.step != null && moves.get(t.id + "~" + (t.variant || ""));
      if (m && t.step != null && m.has(t.step)) {
        toks[i] = { ...t, step: /** @type {number} */ (m.get(t.step)) };
        changed = true;
      }
    });
    if (changed) r.feature = toks.map(tokenString).join(" ");
  }
  writeBindings(cfg, all);
  // The flows replay walkthrough steps by number: follow the moves, and let go of steps that are gone.
  const flowsFile = cfg.plan ? path.join(rel(cfg, cfg.plan), "flows.json") : "";
  if (flowsFile && fs.existsSync(flowsFile)) {
    const flows = JSON.parse(fs.readFileSync(flowsFile, "utf8"));
    const after = stepsOf(all.rules);
    let touched = false;
    for (const fl of Array.isArray(flows) ? flows : [])
      for (const st of fl.steps || []) {
        if (!Array.isArray(st.play)) continue;
        /** @type {string[]} */
        const next = [];
        for (const ref of st.play) {
          const m = /^([a-z0-9-]+):(\d+)$/.exec(String(ref));
          if (!m) {
            next.push(ref);
            continue;
          }
          const k = m[1] + "~",
            old = Number(m[2]);
          const mv = moves.get(k);
          const gone =
            (had.get(k) || new Set()).has(old) &&
            !(left.get(k) || new Set()).has(old) &&
            !(after.get(k) || new Set()).has(old);
          if (mv && mv.has(old)) next.push(m[1] + ":" + mv.get(old));
          else if (!gone && !(mv && (had.get(k) || new Set()).has(old)))
            next.push(ref);
          // else: the step was dropped, and replaying its number now would show a different element
        }
        if (next.join(" ") !== st.play.join(" ")) {
          st.play = [...new Set(next)];
          touched = true;
        }
      }
    if (touched)
      fs.writeFileSync(flowsFile, JSON.stringify(flows, null, 1) + "\n");
  }
  return before - all.rules.length;
}
