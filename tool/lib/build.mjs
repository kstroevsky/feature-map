// @ts-check
// feature-bind · Sync with the live designs, the map's news, the views for reading outside it, and the build.

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { localAssets } from "./html.mjs";
import { collectBoard } from "./board.mjs";
import { shortHash } from "./fingerprint.mjs";
export { shortHash, elementPrint } from "./fingerprint.mjs";
export { withKeys } from "./html.mjs";
import { boundSource, embeddedScreens, loadRules } from "./rules.mjs";
import {
  check,
  elementChanges,
  historyDir,
  loadCanvas,
  rel,
  unboundOf,
} from "./project.mjs";
import { checksPath, issuesPath, parityPath } from "./imports.mjs";
import { loadPlan, loadProject, snapshotPath } from "./layout.mjs";
import { healProposals, screensOf, variantGroups } from "./heal.mjs";
import { codeView } from "./code-view.mjs";
import { evidencePath, gatherEvidence, pageEvidence } from "./evidence.mjs";
import { readCode } from "./map/code.mjs";
import { INLINE, refuseInlines } from "./map/bounds.mjs";
import { builtFrom, noteBuilt } from "./map/newest.mjs";
import { isOwnMap } from "./paths.mjs";
import { refOf } from "./ref.mjs";
import { goneLines } from "./evidence-report.mjs";
import { gatherBranches, whereText } from "./app-branches.mjs";
import { appOptions, appPath, gatherApp, pageApp, placeByApp } from "./app.mjs";
import { gatherAreas, recordAreas } from "./areas.mjs";
import { packBindings, unpackBindings } from "./page-data.mjs";

/** @typedef {import("./types.js").BindingIndex} BindingIndex */
/** @typedef {import("./types.js").BuildChange} BuildChange */
/** @typedef {import("./types.js").BuildNews} BuildNews */
/** @typedef {import("./types.js").BuildNewsChanges} BuildNewsChanges */
/** @typedef {import("./types.js").BuildNewsLog} BuildNewsLog */
/** @typedef {import("./types.js").BuildResult} BuildResult */
/** @typedef {import("./types.js").CanvasDependency} CanvasDependency */
/** @typedef {import("./types.js").CanvasSyncStatus} CanvasSyncStatus */
/** @typedef {import("./types.js").CheckProblem} CheckProblem */
/** @typedef {import("./types.js").CheckResult} CheckResult */
/** @typedef {import("./types.js").FeatureBinding} FeatureBinding */
/** @typedef {import("./types.js").FeatureRecord} FeatureRecord */
/** @typedef {import("./types.js").HealProposal} HealProposal */
/** @typedef {import("./types.js").HtmlNode} HtmlNode */
/** @typedef {import("./types.js").LiveState} LiveState */
/** @typedef {import("./types.js").SyncState} SyncState */
/** @typedef {import("./types.js").WorkspaceConfig} WorkspaceConfig */

/** @typedef {{ phase?: string | number, confirmed?: boolean, priority?: string | number }} SnapshotFeature */

// ---------- sync with the live designs ----------
//
// Claude lists each design's files in Claude (with their sha256) and writes them to a "live" file:
//   { "<canvas id>": { "version": "<artifact version>", "files": { "project/Export.dc.html": "<sha256 or its first 32 hex>" } } }
// status() compares that with the local copies: what to pull, which boards are new, what is gone.
// With --record it writes sync.json, which the build puts on the page.

/** @param {Buffer} buf @returns {string} */
export const sha256 = (buf) =>
  crypto.createHash("sha256").update(buf).digest("hex");

/** Every local file a design depends on: canvas.json, its boards, and the stylesheets and scripts plain boards load. */
/** @param {WorkspaceConfig} cfg @returns {CanvasDependency[]} */
export function deps(cfg) {
  return (cfg.canvases || []).map((raw) => {
    const c = loadCanvas(cfg, raw);
    /** @type {Set<string>} */
    const files = new Set();
    const cj = path.join(c.dir, raw.canvas || "canvas.json");
    if (fs.existsSync(cj) || c.kind === "dc") files.add(cj);
    for (const b of c.boards) {
      files.add(b.path);
      if (c.kind === "html" && fs.existsSync(b.path))
        for (const a of localAssets(
          fs.readFileSync(b.path, "utf8"),
          path.dirname(b.path),
        ))
          files.add(a.path);
    }
    return {
      canvas: c,
      root: (raw.artifact && raw.artifact.root) || "",
      files: [...files].map((abs) => ({
        abs,
        rel: path.relative(c.dir, abs).split(path.sep).join("/"),
        sha: fs.existsSync(abs) ? sha256(fs.readFileSync(abs)) : null,
      })),
    };
  });
}

/** Where a Claude Design canvas keeps its runtime, newest first. */
/** @type {string[]} */
export const RUNTIME_PATHS = [
  "artifact-type/dc-runtime.js",
  "artifact-type/compat/support.js",
];
/** @param {WorkspaceConfig} cfg @param {LiveState | null | undefined} live @returns {CanvasSyncStatus[]} */
export function status(cfg, live) {
  const prev = readSync(cfg) || { canvases: [] };
  return deps(cfg).map(({ canvas: c, root, files }) => {
    const L = live && live[c.id];
    const before = (prev.canvases || []).find((x) => x.id === c.id) || null;
    /** @type {CanvasSyncStatus} */
    const res = {
      id: c.id,
      title: c.title,
      url: c.url,
      version: L ? L.version : before ? before.version : null,
      lastVersion: before ? before.version : null,
      files: {},
      pull: [],
      gone: [],
      newBoards: [],
      changedSinceLast: [],
      runtime: null,
      runtimeChanged: false,
    };
    for (const f of files) {
      res.files[f.rel] = f.sha;
      if (!L) continue;
      const lv = L.files[root + f.rel];
      if (lv == null) res.gone.push(root + f.rel);
      else if (!f.sha || !f.sha.startsWith(String(lv).toLowerCase()))
        res.pull.push(root + f.rel);
    }
    if (L && c.kind === "dc")
      for (const p of Object.keys(L.files))
        if (
          p.startsWith(root) &&
          /\.dc\.html$/.test(p) &&
          !files.some((f) => root + f.rel === p)
        )
          res.newBoards.push(p);
    const beforeFiles = before?.files;
    res.changedSinceLast = beforeFiles
      ? Object.keys(res.files).filter((k) => beforeFiles[k] !== res.files[k])
      : [];
    // The design's own runtime (the canvas ships it beside the boards): its hash is recorded; a change is said, never followed.
    const rt = L
      ? Object.entries(L.files).find(([p]) => RUNTIME_PATHS.includes(p))
      : null;
    res.runtime = rt
      ? { path: rt[0], sha: String(rt[1]).toLowerCase() }
      : (before && before.runtime) || null;
    res.runtimeChanged = !!(
      rt &&
      before &&
      before.runtime &&
      res.runtime &&
      !res.runtime.sha.startsWith(before.runtime.sha) &&
      !before.runtime.sha.startsWith(res.runtime.sha)
    );
    return res;
  });
}

// ---------- build ----------

/**
 * The plan files the page reads: the app check's verdicts reach it once, inside the check's own data, and the reasons
 * for what the map leaves out are for whoever keeps it.
 */
/** @param {WorkspaceConfig} cfg */
function pagePlan(cfg) {
  const {
    app: _verdicts,
    coverage: _reasons,
    ...plan
  } = /** @type {Record<string, unknown>} */ (loadPlan(cfg));
  return Object.fromEntries(
    Object.entries(plan).map(([kind, data]) => [kind, withoutSchema(data)]),
  );
}

/**
 * A file's data without the line that tells an editor where its schema is: that is about the file's place, and the page
 * would become another one when the map moves.
 * @template T
 * @param {T} data
 * @returns {T}
 */
function withoutSchema(data) {
  if (!data || typeof data !== "object" || !Object.hasOwn(data, "$schema"))
    return data;
  const { $schema: _, ...rest } = /** @type {{ $schema?: unknown }} */ (data);
  return /** @type {T} */ (rest);
}

/** What the last sync with the live designs recorded (written by the sync procedure), if any. */
/** @param {WorkspaceConfig} cfg @returns {SyncState | null} */
export function readSync(cfg) {
  const f = rel(cfg, cfg.syncFile || "sync.json");
  try {
    return /** @type {SyncState} */ (JSON.parse(fs.readFileSync(f, "utf8")));
  } catch {
    return null;
  }
}

// ---------- the map's news: what changed for each feature since the previous build ----------

export const NEWS_KEEP = 100;
/** @param {number} n @param {string} word @returns {string} */
export const plural = (n, word) => n + " " + word + (n === 1 ? "" : "s");
/** Per feature, one hash of how its elements look on every design, variants included. */
/** @param {BindingIndex} bindings @returns {Record<string, string>} */
export function designPrints(bindings) {
  /** @type {Record<string, string>} */
  const out = {};
  for (const [id, list] of Object.entries(bindings))
    out[id] = shortHash(
      list
        .map((b) => `${b.canvas}/${b.board}~${b.variant || ""}:${b.sig || ""}`)
        .sort()
        .join("|"),
    );
  return out;
}
/**
 * Records what changed since the previous build in the change log (changelog.json beside the config):
 * features whose elements changed on a design, features put on or taken off the design, features added,
 * removed, moved to another phase or edited in the list, and the boards whose files changed. A build that
 * changes nothing adds nothing; the first build only records where things stand. Returns the kept entries.
 * @param {WorkspaceConfig} cfg
 * @param {CheckResult} res
 * @param {BuildChange[]} [boardChanges]
 * @param {string} [now]
 * @param {{ write?: boolean }} [options]
 * @returns {{ entries: BuildNews[], entry: BuildNews | null }}
 */
export function recordNews(
  cfg,
  res,
  boardChanges = [],
  now = new Date().toISOString(),
  { write = true } = {},
) {
  const file = rel(cfg, cfg.changelog || "changelog.json");
  let raw = "",
    /** @type {BuildNewsLog | null} */
    log = null;
  try {
    raw = fs.readFileSync(file, "utf8");
    log = /** @type {BuildNewsLog} */ (JSON.parse(raw));
  } catch {
    log = null;
  }
  const prints = designPrints(res.bindings);
  /** @type {Record<string, [string, string, string]>} */
  const rows = {};
  /** @type {Record<string, string>} */
  const boards = {};
  /** @type {Record<string, string>} */
  const titles = {};
  for (const f of res.features)
    rows[f.id] = [
      f.phase,
      shortHash([f.name, f.area, f.desc, f.status, f.note].join("\u0001")),
      f.name,
    ];
  for (const c of res.canvases)
    for (const b of c.boards) {
      if (!fs.existsSync(b.path)) continue;
      boards[c.id + "/" + b.file] = shortHash(fs.readFileSync(b.path));
      titles[c.id + "/" + b.file] = b.title;
    }
  // What the canvases say about their boards: the marks by board, and the notes with a print of their text.
  /** @type {Record<string, string>} */
  const marks = {};
  /** @type {Record<string, [string, string]>} */
  const notes = {};
  for (const c of res.canvases) {
    for (const b of c.boards)
      if (b.standing) marks[c.id + "/" + b.file] = b.standing.k;
    for (const n of c.notes)
      if (!n.heading) notes[c.id + "/" + n.id] = [n.sha, n.title];
  }
  const entries = log && Array.isArray(log.entries) ? log.entries.slice() : [];
  /** @type {BuildNews | null} */
  let entry = null;
  if (log && log.prints && log.rows) {
    const was = log.prints,
      had = log.rows,
      hadBoards = log.boards || {};
    /** @param {string} id @returns {boolean} */
    const known = (id) => !!rows[id];
    /** @type {BuildNewsChanges} */
    const e = {
      changed: Object.keys(prints).filter(
        (id) => known(id) && was[id] && was[id] !== prints[id],
      ),
      bound: Object.keys(prints).filter((id) => known(id) && !was[id]),
      unbound: Object.keys(was).filter((id) => known(id) && !prints[id]),
      added: Object.keys(rows).filter((id) => !had[id]),
      removed: Object.keys(had)
        .filter((id) => !rows[id])
        .map((id) => ({ id, name: had[id][2] || id })),
      moved: Object.keys(rows)
        .filter((id) => had[id] && had[id][0] !== rows[id][0])
        .map((id) => ({ id, from: had[id][0], to: rows[id][0] })),
      edited: Object.keys(rows).filter(
        (id) => had[id] && had[id][1] !== rows[id][1],
      ),
      boards: Object.keys(boards)
        .filter((k) => hadBoards[k] !== boards[k])
        .map((k) => {
          const cut = k.indexOf("/"),
            canvas = k.slice(0, cut),
            board = k.slice(cut + 1);
          const ch = boardChanges.find(
            (x) => x.canvas === canvas && x.board === board,
          );
          /** @type {NonNullable<BuildNews["boards"]>[number]} */
          const out = { canvas, board, title: titles[k] };
          if (!hadBoards[k]) out.new = true;
          else if (ch) {
            out.added = ch.added.length;
            out.removed = ch.removed.length;
          }
          return out;
        }),
      // An older log has neither: the first build with them only records where they stand.
      marks: log.marks
        ? [...new Set([...Object.keys(log.marks), ...Object.keys(marks)])]
            .filter(
              (k) =>
                (log.marks || {})[k] !== marks[k] && titles[k] !== undefined,
            )
            .map((k) => ({
              canvas: k.slice(0, k.indexOf("/")),
              board: k.slice(k.indexOf("/") + 1),
              title: titles[k],
              from: (log.marks || {})[k] || "",
              to: marks[k] || "",
            }))
        : [],
      notes: log.notes
        ? [
            ...new Set([...Object.keys(log.notes), ...Object.keys(notes)]),
          ].flatMap((k) => {
            const was = (log.notes || {})[k],
              is = notes[k];
            if (was && is && was[0] === is[0]) return [];
            return [
              {
                canvas: k.slice(0, k.indexOf("/")),
                id: k.slice(k.indexOf("/") + 1),
                title: (is || was)[1],
                change: /** @type {"new" | "changed" | "gone"} */ (
                  !was ? "new" : is ? "changed" : "gone"
                ),
              },
            ];
          })
        : [],
    };
    for (const k of /** @type {(keyof BuildNewsChanges)[]} */ (Object.keys(e)))
      if (!e[k]?.length) delete e[k];
    if (Object.keys(e).length) entry = { at: now, ...e };
  }
  if (entry) entries.push(entry);
  const kept = entries.slice(-NEWS_KEEP);
  const text =
    JSON.stringify(
      { prints, rows, boards, marks, notes, entries: kept },
      null,
      1,
    ) + "\n";
  if (write && text !== raw) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
  }
  return { entries: kept, entry };
}
/** One line for the build's output: what this build recorded as news. */
/** @param {BuildNews | null} entry @returns {string} */
export function newsLine(entry) {
  if (!entry) return "";
  /** @param {unknown[] | undefined} items */
  const n = (items) => items?.length || 0;
  const parts = [];
  if (n(entry.changed))
    parts.push(plural(n(entry.changed), "feature") + " changed on the design");
  if (n(entry.bound)) parts.push(n(entry.bound) + " now on the design");
  if (n(entry.unbound)) parts.push(n(entry.unbound) + " off the design");
  if (n(entry.added)) parts.push(n(entry.added) + " added");
  if (n(entry.removed)) parts.push(n(entry.removed) + " removed");
  if (n(entry.moved)) parts.push(n(entry.moved) + " moved to another phase");
  if (n(entry.edited)) parts.push(n(entry.edited) + " edited in the list");
  if (n(entry.boards))
    parts.push(plural(n(entry.boards), "board") + " changed");
  if (n(entry.marks))
    parts.push(plural(n(entry.marks), "board mark") + " changed");
  if (n(entry.notes))
    parts.push(plural(n(entry.notes), "canvas note") + " changed");
  return parts.join(", ");
}

export const BUILD_ID_SLOT = "__feature_map_build_id__";
const CONTENT_ID_SLOT = "__feature_map_content_id__";
const SYNC_SLOT = "__feature_map_sync__";
const CODE_SLOT = "__feature_map_code__";
/**
 * Where the tool's scripts and styles (APP_DIR) and the project's data (DATA_DIR) are published beside the page, one
 * file each under a fixed name. Claude serves each version of a map from an address of its own, so a fixed name never
 * reaches a viewer stale, and each publish overwrites the same files instead of leaving the previous ones on the map,
 * as a publish keeps the files it does not name.
 */
export const APP_DIR = "app";
export const DATA_DIR = "data";
/** The files a build generates beside the page and may replace, including the hash-named ones older builds wrote. */
const GENERATED_FILE = /^(?:app\/[^/]+\.(?:js|css)|data\/[^/]+\.js)$/;

// ---------- views for reading outside the map: FEATURES.md and DESIGNS.md, generated at each build ----------

/** @param {unknown} t @returns {string} */
export const mdCell = (t) =>
  String(t == null ? "" : t)
    .replace(/\|/g, "\\|")
    .replace(/\r?\n/g, " ");
/** Writes FEATURES.md and DESIGNS.md beside the config: the same data as the map, as tables; never edited by hand. */
/** @param {WorkspaceConfig} cfg @param {CheckResult} res @param {BuildNews[]} entries @returns {string[]} */
export function writeViews(cfg, res, entries) {
  if (cfg.views === false) return [];
  const project = loadProject(cfg) || {},
    name = project.name || "Project",
    map = /^https:\/\//.test(project.url || "") ? project.url : "";
  /** @type {{ pmFeatures?: Record<string, SnapshotFeature> }} */
  const snap = fs.existsSync(snapshotPath(cfg))
      ? JSON.parse(fs.readFileSync(snapshotPath(cfg), "utf8"))
      : {},
    pmF = snap.pmFeatures || {};
  /** @type {Record<string, Record<string, { v: string }>>} */
  const checks = fs.existsSync(checksPath(cfg))
    ? JSON.parse(fs.readFileSync(checksPath(cfg), "utf8")).status || {}
    : {};
  /** @type {Record<string, Array<{ state: string }>>} */
  const issues = fs.existsSync(issuesPath(cfg))
    ? JSON.parse(fs.readFileSync(issuesPath(cfg), "utf8")).byFeature || {}
    : {};
  const plats = project.platforms || [];
  /** @type {Record<string, string>} */
  const checkMarks = { works: "✓", differs: "≈", fails: "✗" };
  /** @type {Record<string, string | undefined>} */
  const phases = Object.fromEntries(
    (project.phases || []).map((p) => [String(p.k), p.short || p.t]),
  );
  /** @type {Record<string, string | undefined>} */
  const statuses = Object.fromEntries(
    (project.statuses || []).map((x) => [x.k, x.t]),
  );
  /** @param {string} title @returns {string} */
  const head = (title) =>
    `# ${name}: ${title}\n\nGenerated by the feature-map tool at each build from the files in this folder; do not edit it here${map ? ` (work in [the map](${map}))` : ""}.\n`;
  /** @param {FeatureRecord} f @returns {string} */
  const link = (f) =>
    map ? `[${mdCell(f.name)}](${map}#f-${f.id})` : mdCell(f.name);
  /** @type {Map<string, FeatureRecord[]>} */
  const byArea = new Map();
  for (const f of res.features) {
    const group = byArea.get(f.area);
    if (group) group.push(f);
    else byArea.set(f.area, [f]);
  }
  /** @param {string} id @returns {number} */
  const walk = (id) =>
    (res.bindings[id] || []).filter((b) => b.step != null).length;
  let F =
    head("features") +
    `\n${res.features.length} features · ${res.bound.length} on the design · ${res.features.filter((f) => walk(f.id)).length} with a walkthrough\n`;
  for (const [area, list] of byArea) {
    F += `\n## ${area || "No area"}\n\n| Feature | Phase | Status | Priority | On the design |${plats.length ? " Checks |" : ""} Issues |\n|---|---|---|---|---|${plats.length ? "---|" : ""}---|\n`;
    for (const f of list) {
      const d = pmF[f.id] || {},
        n = (res.bindings[f.id] || []).length,
        w = walk(f.id),
        open = (issues[f.id] || []).filter((x) => x.state === "open").length;
      const design = f.quality
        ? "a quality, no screen"
        : w
          ? `${w}-step walkthrough`
          : n
            ? `${n} outlined`
            : "not on the design";
      const ck = plats
        .map((p) => {
          const c = (checks[f.id] || {})[p.k];
          return `${p.t} ${c ? checkMarks[c.v] : "—"}`;
        })
        .join(" ");
      F += `| ${link(f)}${f.retired ? " (no longer in the checklist)" : ""}${d.confirmed ? "" : " ·draft"} | ${mdCell(phases[d.phase || f.phase] || d.phase || f.phase)} | ${mdCell(statuses[f.status] || f.status)} | ${mdCell(d.priority || "")} | ${design} |${plats.length ? ` ${ck} |` : ""} ${open ? open + " open" : ""} |\n`;
    }
  }
  F += "\n·draft: drafted by Claude, not yet confirmed in the map.\n";
  /** @type {Record<string, string>} */
  const lastChange = {};
  for (const e of entries || [])
    for (const b of e.boards || [])
      lastChange[b.canvas + "/" + b.board] = String(e.at || "").slice(0, 10);
  let D = head("designs");
  for (const c of res.canvases) {
    const marked = c.boards.some((b) => b.standing);
    D += `\n## ${mdCell(c.title)}${/^https:\/\//.test(c.url || "") ? ` · [open in Claude](${c.url})` : ""}\n\n| Board |${marked ? " Mark |" : ""} Features on it | Last changed |\n|---|${marked ? "---|" : ""}---|---|\n`;
    for (const b of c.boards.filter((x) => !x.missing)) {
      const on = res.features
        .filter((f) =>
          (res.bindings[f.id] || []).some(
            (x) => x.canvas === c.id && x.board === b.file,
          ),
        )
        .map((f) => f.name);
      D += `| ${mdCell(b.title)} (\`${mdCell(b.file)}\`) |${marked ? ` ${b.standing ? mdCell([b.standing.t, b.standing.why].filter(Boolean).join(" · ")) : ""} |` : ""} ${mdCell(on.join(", ")) || "none"} | ${lastChange[c.id + "/" + b.file] || ""} |\n`;
    }
  }
  /** @type {string[]} */
  const out = [];
  for (const [file, text] of [
    ["FEATURES.md", F],
    ["DESIGNS.md", D],
  ]) {
    const f = path.join(cfg.__dir, file);
    if (!fs.existsSync(f) || fs.readFileSync(f, "utf8") !== text)
      fs.writeFileSync(f, text);
    out.push(f);
  }
  return out;
}

/** How the summary's line about canvas notes starts. The plugin looks for it: nobody sees these notes on the map. */
export const CANVAS_NOTES_CHANGED = "Canvas notes to read: ";

/**
 * What a build changed, in feature names, written by code: the change log's entry for this build and the
 * binding problems now open. It is what the plugin shows and reports, so no model rewrites it.
 * @param {CheckResult} res
 * @param {BuildNews | null} entry
 * @returns {string[]}
 */
export function summaryOf(res, entry) {
  /** @type {Record<string, string>} */
  const names = Object.fromEntries(res.features.map((f) => [f.id, f.name]));
  /** @param {string | { id: string, name: string }} x @returns {string} */
  const name = (x) =>
    typeof x === "string" ? names[x] || x : x.name || names[x.id] || x.id;
  /** @param {string} t @returns {string} */
  const ofToken = (t) => name(String(t).split(/\s+/)[0].split(/[:~]/)[0]);
  /** @type {string[]} */
  const out = [];
  if (entry) {
    /** @param {Array<string | { id: string, name: string }> | undefined} items @param {string} label */
    const list = (items, label) => {
      if (items?.length) out.push(label + ": " + items.map(name).join(", "));
    };
    list(entry.changed, "Changed on the design");
    list(entry.bound, "Now on the design");
    list(entry.unbound, "No longer on the design");
    list(entry.added, "Added to the list");
    list(entry.removed, "Removed from the list");
    if (entry.moved?.length)
      out.push(
        "Moved to another phase: " +
          entry.moved
            .map((m) => `${name(m.id)} (${m.from} → ${m.to})`)
            .join(", "),
      );
    list(entry.edited, "Edited in the list");
    if (entry.boards?.length)
      out.push(
        "Boards changed: " +
          entry.boards
            .map(
              (b) =>
                b.title +
                (b.new
                  ? " (new)"
                  : b.added != null
                    ? ` (+${b.added} / −${b.removed} elements)`
                    : ""),
            )
            .join(", "),
      );
    if (entry.marks?.length)
      out.push(
        "Marks changed on the canvas: " +
          entry.marks
            .map((m) => `${m.title} (${m.from || "none"} → ${m.to || "none"})`)
            .join(", "),
      );
    if (entry.notes?.length)
      out.push(
        CANVAS_NOTES_CHANGED +
          entry.notes
            .map((n) => `${n.canvas}/${n.id} ${n.change} “${n.title}”`)
            .join("; "),
      );
  }
  /** @type {Array<[CheckProblem["kind"], string]>} */
  const kinds = [
    ["broken", "Bindings lost"],
    ["shifted", "Bindings that may point elsewhere"],
    ["variant-gone", "Ways no longer on the design"],
    ["unknown", "Bindings to features not in the list"],
  ];
  for (const [k, label] of kinds) {
    const ps = res.problems.filter((p) => p.kind === k);
    if (ps.length)
      out.push(
        label +
          ": " +
          ps
            .map(
              (p) =>
                `${ofToken(p.id)} (${p.detail || (p.where || []).join(", ")})`,
            )
            .join("; "),
      );
  }
  return out.length ? out : ["No change to any feature."];
}

/**
 * Builds the map into the out folder. With `dry` (and an `out` of its own) it is a build for checking: the project's
 * dist, change log, offered fixes and FEATURES.md / DESIGNS.md are left as they are. `here` is a local page of this
 * checkout, whatever branch the map describes: it writes only under the cache and opens from there by itself. `now` and
 * `toolFile` are for two builds that are compared: the time of a change that is not in the log yet, and where a file of
 * the tool is read that the config names.
 * @param {WorkspaceConfig} cfg
 * @param {{out?: string | null, dry?: boolean, here?: boolean, now?: string, toolFile?: (file: string) => string}} [options]
 * @returns {BuildResult}
 */
export function build(
  cfg,
  {
    out: outDir = null,
    dry: checking = false,
    here = false,
    now,
    toolFile = (file) => file,
  } = {},
) {
  if (!cfg.page) throw new Error("Build configuration is missing 'page'");
  const dry = checking || here;
  const from = !dry && isOwnMap(cfg) ? builtFrom(cfg) : null;
  const res = check(cfg);
  const out =
    outDir ||
    (here
      ? path.join(rel(cfg, cfg.cache || ".cache"), "here")
      : rel(cfg, cfg.out || "dist"));
  fs.mkdirSync(path.join(out, "boards"), { recursive: true });
  // Keep the previous build's generated assets until the replacement page is ready.
  // This also lets a data-only rebuild leave unchanged code files untouched.
  /** @type {string[]} */
  let previousAppFiles = [];
  try {
    const previousBuild = JSON.parse(
      fs.readFileSync(path.join(out, "build.json"), "utf8"),
    );
    previousAppFiles = Object.keys(previousBuild.files || {}).filter((file) =>
      GENERATED_FILE.test(file),
    );
  } catch {
    // A first build or an unreadable prior manifest has no trusted asset list to prune.
  }
  /** @type {Record<string, string>} */
  const files = {};
  /** @type {BuildChange[]} */
  const changes = [];
  /** @type {BuildResult["unbound"]} */
  const unbound = [];
  const heal = healProposals(cfg, res.variantsGone);
  const vg = variantGroups(cfg, res);
  /** @type {ReturnType<typeof screensOf>} */
  const screens = [];
  /** @type {Set<string>} */
  const seenCode = new Set();
  const healFile = rel(cfg, cfg.heal || "heal.json");
  if (dry) {
    /* a check leaves the offered fixes as they are */
  } else if (heal.length) {
    fs.mkdirSync(path.dirname(healFile), { recursive: true });
    fs.writeFileSync(healFile, JSON.stringify(heal, null, 1) + "\n");
  } else if (fs.existsSync(healFile)) fs.unlinkSync(healFile);
  /** @type {string | null} */
  let runtimeName = null;
  for (const c of res.canvases) {
    const ctx = { rules: loadRules(cfg) };
    const hdir = path.join(historyDir(cfg), c.id);
    /** @type {Record<string, { replacedAt?: string }>} */
    const meta = fs.existsSync(path.join(hdir, ".meta.json"))
      ? JSON.parse(fs.readFileSync(path.join(hdir, ".meta.json"), "utf8"))
      : {};
    /** Screens drawn inside a board that are no board of the canvas. @type {Map<string, string>} */
    const parts = new Map();
    /**
     * What the board draws inside itself: the address the design runtime asks for each screen at, and its entry in this
     * payload. A board inside itself is left out, as the runtime draws nothing there.
     * @param {(typeof c.boards)[number]} b
     * @param {string} src
     */
    const insideOf = (b, src) => {
      /** @type {Record<string, string>} */
      const inside = {};
      for (const [name, file] of embeddedScreens(path.dirname(b.path), src)
        .files) {
        if (file === b.path) continue;
        const board = c.boards.find((o) => o.path === file);
        const entry =
          board?.file ?? path.relative(c.dir, file).split(path.sep).join("/");
        if (!board) parts.set(entry, file);
        inside["./" + encodeURIComponent(name) + ".dc.html"] = entry;
      }
      return Object.keys(inside).length ? inside : undefined;
    };
    /** @type {{ id: string, boards: Array<{file: string, html: string | undefined, prev?: string, prevAt?: string, inside?: Record<string, string>}> }} */
    const payload = {
      id: c.id,
      boards: c.boards
        .filter((b) => !b.missing)
        .map((b) => {
          /** @type {(typeof payload.boards)[number]} */
          const entry = {
            file: b.file,
            html: collectBoard(c, b, { build: true, ctx }).html,
          };
          const relFile = path
            .relative(c.dir, b.path)
            .split(path.sep)
            .join("/");
          const hf = path.join(hdir, relFile);
          if (fs.existsSync(hf) && !b.image) {
            const prevSrc = fs.readFileSync(hf, "utf8"),
              curSrc = fs.readFileSync(b.path, "utf8");
            if (prevSrc !== curSrc) {
              entry.prev = collectBoard(c, b, {
                build: true,
                src: prevSrc,
              }).html;
              entry.prevAt = (meta[relFile] || {}).replacedAt || "";
              changes.push({
                canvas: c.id,
                board: b.file,
                title: b.title,
                at: entry.prevAt,
                ...elementChanges(prevSrc, curSrc),
              });
            }
          }
          if (c.kind === "dc" && !b.image)
            entry.inside = insideOf(
              b,
              fs.readFileSync(b.path, "utf8") + (entry.prev || ""),
            );
          unbound.push({
            canvas: c.id,
            board: b.file,
            title: b.title,
            items: b.image ? [] : unboundOf(boundSource(c, b.path, ctx)),
          });
          if (fs.existsSync(b.path) && !b.image)
            for (const sc of screensOf(c, b, fs.readFileSync(b.path, "utf8")))
              if (!seenCode.has(sc.code)) {
                seenCode.add(sc.code);
                screens.push(sc);
              }
          return entry;
        }),
    };
    for (const [file, from] of parts)
      payload.boards.push({ file, html: fs.readFileSync(from, "utf8") });
    const name = "boards/" + c.id + ".json";
    fs.writeFileSync(path.join(out, name), JSON.stringify(payload));
    for (const b of c.boards.filter((x) => x.image && !x.missing)) {
      const pub = `img/${c.id}/${b.file}`;
      fs.mkdirSync(path.dirname(path.join(out, pub)), { recursive: true });
      fs.copyFileSync(b.path, path.join(out, pub));
      files[pub] = path.relative(process.cwd(), path.join(out, pub));
    }
    files[name] = path.relative(process.cwd(), path.join(out, name));
    if (c.runtime && !runtimeName) {
      runtimeName = "dc-runtime.js";
      fs.copyFileSync(toolFile(c.runtime), path.join(out, runtimeName));
      files[runtimeName] = path.relative(
        process.cwd(),
        path.join(out, runtimeName),
      );
    }
  }
  /** @type {Record<string, Pick<FeatureRecord, "name" | "area" | "phase">>} */
  const featureMeta = {};
  for (const f of res.features)
    featureMeta[f.id] = { name: f.name, area: f.area, phase: f.phase };
  const news = recordNews(cfg, res, changes, now, { write: !dry });
  // Element prints only serve the change log; the page does not need them.
  /** @type {Record<string, Array<Omit<FeatureBinding, "sig">>>} */
  const pageBindings = {};
  for (const [id, list] of Object.entries(res.bindings))
    pageBindings[id] = list.map(({ sig, ...b }) => b);
  const data = {
    runtime: runtimeName,
    canvases: res.canvases.map((c) => ({
      id: c.id,
      title: c.title,
      url: c.url,
      kind: c.kind === "images" ? "html" : c.kind,
      clearStorage: c.clearStorage,
      src: "boards/" + c.id + ".json",
      runtimeRef: c.kind === "dc" ? "support.js" : null,
      boards: c.boards
        .filter((b) => !b.missing)
        .map((b) => ({
          file: b.file,
          title: b.title,
          w: b.w,
          h: b.h,
          live: b.live || undefined,
          views: b.views || undefined,
          standing: b.standing
            ? { k: b.standing.k, t: b.standing.t, why: b.standing.why }
            : undefined,
        })),
    })),
    features: featureMeta,
    variants: vg.groups,
    variantsGone: res.variantsGone,
    screens,
    bindings: pageBindings,
    problems: res.problems,
    rules: res.rules ? res.rules.length : 0,
    changes,
    unbound,
    heal,
    // The canvas's notes are for whoever keeps the map: an entry about nothing else is no news to its readers.
    news: news.entries.flatMap(({ notes, ...entry }) =>
      Object.keys(entry).length > 1 ? [entry] : [],
    ),
    checks: fs.existsSync(checksPath(cfg))
      ? JSON.parse(fs.readFileSync(checksPath(cfg), "utf8"))
      : null,
    issues: fs.existsSync(issuesPath(cfg))
      ? JSON.parse(fs.readFileSync(issuesPath(cfg), "utf8")).byFeature
      : null,
    parity: fs.existsSync(parityPath(cfg))
      ? JSON.parse(fs.readFileSync(parityPath(cfg), "utf8")).byFeature
      : null,
    evidence: /** @type {ReturnType<typeof pageEvidence> | null} */ (null),
    app: /** @type {ReturnType<typeof pageApp> | null} */ (null),
  };
  // What the project's own docs and code say about each feature, read again at every build so the map follows them.
  const evidence =
    cfg.import && cfg.import.evidence === false
      ? null
      : gatherEvidence(cfg, here ? { view: codeView(cfg) } : {});
  /** @type {{ features: number, proposed: string[], unknownCodes: string[], missing: string[] } | null} */
  let evidenceNote = null;
  if (evidence && evidence.root) {
    data.evidence = pageEvidence(evidence);
    if (!dry) {
      fs.mkdirSync(path.dirname(evidencePath(cfg)), { recursive: true });
      fs.writeFileSync(
        evidencePath(cfg),
        JSON.stringify(evidence, null, 1) + "\n",
      );
    }
    evidenceNote = {
      features: Object.keys(evidence.byFeature).length,
      proposed: [
        ...new Set(
          evidence.proposals
            .filter((x) => x.confidence === "high" && !res.bindings[x.feature])
            .map((x) => x.feature),
        ),
      ].sort(),
      unknownCodes: evidence.unknownCodes.map((x) => x.code),
      missing: goneLines(evidence),
    };
  }
  // What the app itself has: read from its source (and saved screens of a built app) when the project names it.
  const named = appOptions(cfg);
  const appOpts =
    named && here ? { ...named, ref: undefined, branches: undefined } : named;
  const main = appOpts
    ? gatherApp(cfg, { options: appOpts, bindings: res.bindings })
    : null;
  const app =
    main && appOpts
      ? gatherBranches(cfg, main, { options: appOpts, bindings: res.bindings })
      : null;
  /** @type {{ inApp: number, features: number, checked: number, words: number, placed: number, phase: string, where: string, missing: string[] } | null} */
  let appNote = null;
  if (app) {
    data.app = pageApp(app);
    if (!dry) {
      fs.mkdirSync(path.dirname(appPath(cfg)), { recursive: true });
      fs.writeFileSync(appPath(cfg), JSON.stringify(app, null, 1) + "\n");
    }
    appNote = {
      inApp: app.counts.inApp,
      features: app.counts.features,
      checked: app.counts.checked,
      words: app.counts.words,
      placed: 0,
      phase: appOpts ? appOpts.phase : "",
      where: whereText(app.counts, appOpts?.ref),
      missing: app.missing || [],
    };
  }
  const page = toolFile(rel(cfg, cfg.page));
  let html = fs.readFileSync(page, "utf8");
  /**
   * The tool's code and styles and the project's data go beside the page under fixed names, and the page links them.
   * Code changes only with the tool and each kind of data only with its own source, and a file is rewritten only when
   * its content changes, so the page (all that is read again before each publish) holds the project's markup and what
   * identifies this build.
   * @param {string} name
   * @param {"js" | "css"} ext
   * @param {string} body
   * @param {string} [dir]
   */
  const asset = (name, ext, body, dir = APP_DIR) => {
    const pub = `${dir}/${name}.${ext}`;
    fs.mkdirSync(path.join(out, dir), { recursive: true });
    const target = path.join(out, pub);
    if (!fs.existsSync(target) || fs.readFileSync(target, "utf8") !== body)
      fs.writeFileSync(target, body);
    files[pub] = path.relative(process.cwd(), target);
    return ext === "css"
      ? `<link rel="stylesheet" href="${pub}">`
      : `<script src="${pub}"></script>`;
  };
  // The template's own stylesheet (the first in it) is the tool's too.
  html = html.replace(/<style>([\s\S]*?)<\/style>/, (_, css) =>
    asset("fm-page", "css", css.trim() + "\n"),
  );
  // A shared panel template takes the project's name, logo and intro text, then its settings, rows and notes below.
  const project = loadProject(cfg) || {};
  /** @param {unknown} t @returns {string} */
  const escHtml = (t) =>
    String(t)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  // JSON embedded in HTML script elements must not contain a literal '<'. Escaping only
  // </script> also leaves HTML comment and parser-state injection paths open.
  /** @param {unknown} value @returns {string} */
  const json = (value) =>
    /** @type {string} */ (JSON.stringify(value)).replace(/</g, "\\u003c");
  html = html
    .replace(/__PROJECT_NAME__/g, escHtml(project.name || "Project"))
    .replace(
      /__PROJECT_LOGO__/g,
      escHtml(project.logo || String(project.name || "Project").toUpperCase()),
    )
    .replace(
      /__BOARDS_INTRO__/g,
      () =>
        project.boardsIntro ||
        "Where each feature is drawn, and which screens open inside this page.",
    );
  refuseInlines(cfg, page, html);
  html = html.replace(INLINE, (_, p) => {
    const f = path.resolve(path.dirname(page), p);
    const ext = f.endsWith(".css") ? "css" : "js";
    return asset(path.basename(f, "." + ext), ext, fs.readFileSync(f, "utf8"));
  });
  // The bindings and the rest of what the design view needs go beside the page; the page keeps only what changes with
  // every build (its id, the id of what viewers see, and the last sync with the designs) and adds it on load.
  const bound = packBindings(data);
  /** @param {string} name @param {string} code @returns {string} */
  const dataFile = (name, code) => asset(name, "js", code + "\n", DATA_DIR);
  html = html.replace(
    /<!--\s*@feature-bind-data\s*-->/,
    () =>
      dataFile(
        "feature-bind",
        bound.packed
          ? "window.FEATURE_BIND = (" +
              unpackBindings.toString() +
              ")(" +
              json(bound.data) +
              ");"
          : "window.FEATURE_BIND = " + json(bound.data) + ";",
      ) +
      "\n<script>Object.assign(window.FEATURE_BIND, " +
      json({
        buildId: BUILD_ID_SLOT,
        contentId: CONTENT_ID_SLOT,
        sync: SYNC_SLOT,
        code: CODE_SLOT,
      }) +
      ");</script>",
  );
  /** @param {string} name @param {string} code @returns {string} */
  const script = (name, code) => dataFile(name, code);
  const rows = res.features.map(({ i, ...row }) => ({ ...row }));
  // Features the app has and the list leaves unplaced go to the project's phase for them, on the page only.
  if (app && appNote && appNote.phase)
    appNote.placed = placeByApp(
      /** @type {Array<{ id: string, phase: string, phaseFrom?: string }>} */ (
        /** @type {unknown} */ (rows)
      ),
      app,
      appNote.phase,
    ).length;
  html = html.replace(/<!--\s*@project\s*-->/, () =>
    [
      cfg.project && fs.existsSync(rel(cfg, cfg.project))
        ? script(
            "project",
            cfg.project.endsWith(".json")
              ? "window.PROJECT = " +
                  json(withoutSchema(loadProject(cfg))) +
                  ";"
              : fs.readFileSync(rel(cfg, cfg.project), "utf8"),
          )
        : script("project", "window.PROJECT = {};"),
      script("feature-rows", "window.FEATURE_ROWS = " + json(rows) + ";"),
      cfg.plan
        ? script("plan", "window.PM_DATA = " + json(pagePlan(cfg)) + ";")
        : cfg.pmData
          ? script("plan", fs.readFileSync(rel(cfg, cfg.pmData), "utf8"))
          : script("plan", "window.PM_DATA = {};"),
    ].join("\n"),
  );
  // Dark by default: set before the styles apply, so the page never flashes light.
  html = html.replace(
    /<meta charset="utf-8">/,
    (m) =>
      m + '\n<script>document.documentElement.dataset.theme = "dark";</script>',
  );
  // The interface in the project's language, when the template has a dictionary for it; English otherwise.
  html = html.replace(/<!--\s*@i18n\s*-->/, () => {
    const dict =
      project.language &&
      path.join(path.dirname(page), "i18n", project.language + ".json");
    if (!dict || !fs.existsSync(dict)) return "";
    return (
      asset(
        "i18n-" + project.language,
        "js",
        "window.FEATURE_MAP_I18N = " +
          json(JSON.parse(fs.readFileSync(dict, "utf8"))) +
          ";\n",
      ) +
      "\n" +
      asset(
        "translate",
        "js",
        fs.readFileSync(
          path.join(path.dirname(page), "i18n", "translate.js"),
          "utf8",
        ),
      )
    );
  });
  html = html.replace(/<!--\s*@project-reference\s*-->/, () => {
    if (!cfg.reference || !fs.existsSync(rel(cfg, cfg.reference)))
      return '<section class="view" id="v-product" data-fallback-reference hidden aria-labelledby="prod-h"><div class="vhead"><h1 id="prod-h">Reference</h1><p>Product rules and notes go in reference.html, next to the feature list.</p></div></section>';
    const own = fs.readFileSync(rel(cfg, cfg.reference), "utf8");
    // The project's reference is most of the page's own markup. Beside the page it is read again only when it changes;
    // its script puts it back in place as the page is read, before the panel starts. One with scripts of its own stays
    // in the page, where they run.
    return /<script/i.test(own)
      ? own
      : dataFile(
          "reference",
          'document.currentScript.insertAdjacentHTML("beforebegin", ' +
            json(own) +
            ");",
        );
  });
  // The build's id: a hash of the page and every file published with it. Same inputs, same id; the plugin finds it in
  // the published page and compares the other files by hash, so a publish can be checked rather than trusted.
  /** @type {Record<string, string>} */
  const fileHashes = {};
  for (const k of Object.keys(files).sort())
    fileHashes[k] = crypto
      .createHash("sha256")
      .update(fs.readFileSync(path.resolve(process.cwd(), files[k])))
      .digest("hex");
  /** @param {string} text */
  const id16 = (text) =>
    crypto.createHash("sha256").update(text).digest("hex").slice(0, 16);
  // What viewers see: everything but the record of the last sync, which changes with every design version, even one
  // that only moved a board on the canvas. A build with the same content id as the map shows nothing new.
  const contentId = id16(html + "\n" + JSON.stringify(fileHashes));
  html = html
    .replace(CONTENT_ID_SLOT, contentId)
    .replace(JSON.stringify(SYNC_SLOT), () => json(readSync(cfg)));
  // Beside the sync record, outside the content id: a new commit that changes nothing shown is no new publication.
  const code = readCode(cfg, here ? "" : refOf(cfg));
  const branches = app?.branches?.filter((b) => "commit" in b);
  html = html.replace(JSON.stringify(CODE_SLOT), () =>
    json(
      code && {
        ...code,
        ...(here ? { here: true } : {}),
        ...(branches?.length ? { branches } : {}),
      },
    ),
  );
  const buildId = id16(html + "\n" + JSON.stringify(fileHashes));
  html = html.replace(BUILD_ID_SLOT, buildId);
  // Opened from disk, a page cannot fetch the files beside it, so a local page carries those it would ask for.
  const fetched = Object.fromEntries(
    Object.entries(files).filter(
      ([k]) => !k.startsWith(APP_DIR + "/") && !k.startsWith(DATA_DIR + "/"),
    ),
  );
  fs.writeFileSync(
    path.join(out, "index.html"),
    here ? standalonePage(html, fetched) : html,
  );
  const standalone = path.join(out, standaloneName(project));
  fs.writeFileSync(standalone, standalonePage(html, files));
  const summary = summaryOf(res, news.entry);
  if (!dry) writeViews(cfg, res, news.entries);
  fs.writeFileSync(
    path.join(out, "build.json"),
    JSON.stringify(
      {
        buildId,
        contentId,
        ...(code ? { code: { branch: code.branch, commit: code.commit } } : {}),
        page: "index.html",
        files: fileHashes,
        summary,
      },
      null,
      1,
    ) + "\n",
  );
  // The new page and manifest now point at the replacement assets. Remove only
  // generated assets recorded by the previous manifest, leaving unrelated files alone.
  for (const previous of previousAppFiles) {
    if (Object.hasOwn(files, previous)) continue;
    const target = path.resolve(out, previous);
    if (
      [APP_DIR, DATA_DIR].some((dir) =>
        target.startsWith(path.resolve(out, dir) + path.sep),
      )
    )
      fs.rmSync(target, { force: true });
  }
  // Record only completed builds. Area advice remains optional, so its failure is reported without breaking the build.
  /** @type {ReturnType<typeof recordAreas> | null} */
  let areasNote = null;
  /** @type {string | null} */
  let areasError = null;
  if ((cfg.layout || 1) >= 2)
    try {
      areasNote = recordAreas(
        cfg,
        gatherAreas(cfg, {
          features: res.features,
          app,
          bindings: res.bindings,
        }),
        { write: !dry },
      );
    } catch (error) {
      areasError = error instanceof Error ? error.message : String(error);
    }
  if (from) noteBuilt(cfg, path.join(out, "build.json"), from);
  return {
    ...res,
    out,
    files,
    changes,
    unbound,
    heal,
    variants: vg,
    screens,
    news: news.entry,
    buildId,
    contentId,
    summary,
    evidence: evidenceNote,
    app: appNote,
    areas: areasNote,
    areasError,
    page: path.join(out, "index.html"),
    standalone,
  };
}

/**
 * The single-file map's name: the product's name, then "-feature-map.html".
 * @param {{ name?: string }} project
 */
export function standaloneName(project) {
  const base = String((project && project.name) || "")
    .replace(/[^\p{L}\p{N}._-]+/gu, "-")
    .replace(/^-+|-+$/g, "");
  return (base || "feature") + "-feature-map.html";
}

/**
 * The map as one file to send outside Claude. The tool's scripts and styles the page links go back inline; the other
 * files published beside the page (boards, runtime, images) travel inside it, and the page's own requests for them
 * are answered from there. Text files only; anything else is left to load from beside the file.
 * @param {string} html
 * @param {Record<string, string>} files served path → path from the working folder
 */
export function standalonePage(html, files) {
  /** @param {string} k */
  const read = (k) =>
    fs.readFileSync(path.resolve(process.cwd(), files[k]), "utf8");
  /** @type {Set<string>} */
  const linked = new Set();
  const page = html
    .replace(/<script src="([^"]+)"><\/script>/g, (tag, k) => {
      if (!Object.hasOwn(files, k)) return tag;
      linked.add(k);
      return (
        "<script>\n" +
        read(k).replace(/<\/script/gi, "<\\/script") +
        "\n</script>"
      );
    })
    .replace(/<link rel="stylesheet" href="([^"]+)">/g, (tag, k) => {
      if (!Object.hasOwn(files, k)) return tag;
      linked.add(k);
      return (
        "<style>\n" + read(k).replace(/<\/style/gi, "<\\/style") + "\n</style>"
      );
    });
  const blobs = Object.keys(files)
    .sort()
    .filter((k) => !linked.has(k) && /\.(json|js|css|svg|html)$/i.test(k))
    .map(
      (k) =>
        `<script type="application/json" data-fm-file="${k.replace(/"/g, "&quot;")}">` +
        JSON.stringify(read(k)).replace(/<\//g, "<\\/") +
        "</script>",
    );
  // The files come after the page, so one that opens at a link asks for its board before they are read: a request with
  // no answer yet waits until the whole page is in, and only then goes out as an ordinary one.
  const shim =
    "<script>(function(){var f=window.fetch;" +
    'function own(u){var k=[].find.call(document.querySelectorAll("script[data-fm-file]"),function(s){return s.getAttribute("data-fm-file")===u;});' +
    "return k&&new Response(JSON.parse(k.textContent),{status:200});}" +
    "window.fetch=function(u){var w=this,a=arguments;" +
    'var r=typeof u==="string"&&own(u);if(r)return Promise.resolve(r);' +
    'if(typeof u!=="string"||document.readyState!=="loading")return f.apply(w,a);' +
    'return new Promise(function(y){document.addEventListener("DOMContentLoaded",y,{once:true});})' +
    ".then(function(){return own(u)||f.apply(w,a);});};})();</script>";
  return (
    page.replace(/<meta charset="utf-8">/, (m) => m + "\n" + shim) +
    "\n" +
    blobs.join("\n") +
    "\n"
  );
}
