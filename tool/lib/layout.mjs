// @ts-check
// feature-bind · The project's files in folders by who writes them: migrate, doctor, binding, fold.

import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import crypto from "node:crypto";
import {
  additionId,
  findTarget,
  labelOf,
  liveNorm,
  parseTokens,
  sameSlot,
  slug,
  tokenString,
} from "./html.mjs";
import {
  boardTexts,
  boardsInside,
  elementsFrom,
  findMatches,
  isHtmlBindingRule,
  isLiveBindingRule,
  loadRules,
  locatorFor,
  readBindings,
  readBoard,
  writeBindings,
} from "./rules.mjs";
import {
  check,
  inventoryOf,
  loadCanvas,
  loadFeatures,
  readWindow,
  rel,
} from "./project.mjs";
import { MARKER, TOOL_DIR, checksPath, isOwnMap } from "./paths.mjs";
import { dataProblems } from "./validation.mjs";
import { loadProject } from "./settings.mjs";
import { stray, strayText } from "./map/bounds.mjs";
export { loadProject } from "./settings.mjs";

/** @typedef {import("./types.js").WorkspaceConfig} WorkspaceConfig */
/** @typedef {import("./types.js").ProjectFileConfig} ProjectFileConfig */
/** @typedef {import("./types.js").ProjectSettings} ProjectSettings */
/** @typedef {import("./types.js").PlanData} PlanData */
/** @typedef {import("./types.js").FeatureSourceRow} FeatureSourceRow */
/** @typedef {import("./types.js").FeatureSourceRecord} FeatureSourceRecord */
/** @typedef {import("./types.js").LoadedCanvas} LoadedCanvas */
/** @typedef {import("./types.js").LoadedBoard} LoadedBoard */
/** @typedef {import("./types.js").FindLocator} FindLocator */
/** @typedef {import("./types.js").TagOptions} TagOptions */
/** @typedef {import("./types.js").BindingRule} BindingRule */
/** @typedef {import("./types.js").BindingFile} BindingFile */
/** @typedef {import("./types.js").BindingVariantChoice} BindingVariantChoice */
/** @typedef {import("./types.js").StoredHtmlBindingRule} StoredHtmlBindingRule */
/** @typedef {import("./types.js").PlanSuggestion} PlanSuggestion */

/** @typedef {"reference" | "rules" | "changelog" | "syncFile"} ContentPathKey */
/** @typedef {"project" | "reference" | "rules" | "heal" | "changelog" | "syncFile" | "historyDir" | "cache"} MigrationPathKey */
/** @typedef {Record<string, unknown> & { features: FeatureSourceRecord[], plan: PlanData, project: ProjectSettings | null, reference: string, rules: unknown, heal: unknown, snapshot: unknown, changelog: unknown, sync: unknown, history: Record<string, string> }} ProjectContent */
/** @typedef {{ from: string, to: string }} MigrationMove */
/** @typedef {{ from: string, to: string, kind: "features" | "project" }} MigrationConversion */
/** @typedef {{ file: string, previous: Buffer | null }} WrittenFile */
/** @typedef {{ moves: MigrationMove[], converts: MigrationConversion[], planFiles?: string[], config?: { from: string, to: string }, already?: boolean, written?: boolean }} MigrationResult */
/** @typedef {{ canvas: LoadedCanvas, board: LoadedBoard }} BoardMatch */
/** @typedef {{ canvas: string, board: string, title: string, standing?: string, inside: string[], items: Array<{ tag: string, kind: "heading" | "control", label: string, bound: string[] | null, find: FindLocator }> }} BoardInventory */
/** @typedef {TagOptions & { canvas?: string, variant?: string, view?: string }} BindRuleOptions */
/** @typedef {{ board?: string, variant?: string }} UnbindRuleOptions */
/** @typedef {{ [key: string]: unknown, pmFeatures?: Record<string, { phase?: string | number }>, pmSuggestions?: Record<string, { status?: string }>, pmDecisions?: Record<string, { status?: string, text?: string }>, pmVariants?: Record<string, { chosen?: string, rejected?: string[], why?: string, at?: string }> }} FoldData */
/**
 * @typedef {
 *   | { kind: "phase", id: string, from: unknown, to: unknown }
 *   | { kind: "added", id: string, area?: string, phase?: string | number }
 *   | { kind: "variant", id: string, chosen: string, rejected: string[] }
 * } FoldChange
 */
/** What the product manager answered in the map. `plan` is what the plan recommends or proposes, to read beside it. */
/** @typedef {{ id: string, kind: "question" | "conflict" | "suggestion", title: string, status: string, text: string, plan: string }} FoldAnswer */
/** `answers`: those the last snapshot did not have, or had otherwise. `left`: accepted suggestions the list has no way to hold, since neither the name nor the list gives them an id. */
/** @typedef {{ changes: FoldChange[], file: string, snapshot: boolean, left: Array<{ id: string, title: string }>, answers: FoldAnswer[] }} FoldResult */
/** @typedef {{ rules: BindingRule[], [key: string]: unknown }} RuleFile */

// ---------- the project's files, in folders by who writes them ----------

/**
 * Answers in the map that the last snapshot did not have, or had otherwise; one taken back counts. Nothing in the
 * files follows from them by itself, so somebody has to be told. An accepted addition is left out: it becomes a row.
 * @param {PlanData} plan @param {FoldData} pm @param {FoldData} before @returns {FoldAnswer[]}
 */
function newAnswers(plan, pm, before) {
  /** @type {FoldAnswer[]} */
  const answers = [];
  /**
   * @param {FoldAnswer["kind"]} kind @param {string} settled
   * @param {Record<string, { status?: string, text?: string }> | undefined} now
   * @param {Record<string, { status?: string, text?: string }> | undefined} then
   * @param {{ id: string }} item @param {unknown} title @param {unknown} said
   */
  const add = (kind, settled, now, then, item, title, said) => {
    // An export without the collection says nothing about it.
    if (!now) return;
    const a = now[item.id] || {},
      b = (then || {})[item.id] || {};
    const text = a.text || "";
    const same = a.status === b.status && text === (b.text || "");
    if (same || (a.status !== settled && b.status !== settled)) return;
    answers.push({
      id: item.id,
      kind,
      title: String(title || item.id),
      status: a.status || "open",
      text,
      plan: String(said || ""),
    });
  };
  const now = pm.pmDecisions,
    then = before.pmDecisions;
  for (const q of plan.decisions || [])
    add("question", "decided", now, then, q, q.question, q.default);
  for (const c of plan.conflicts || [])
    add("conflict", "resolved", now, then, c, c.title, c.resolution);
  for (const s of plan.suggestions || [])
    if (s.kind !== "add")
      add(
        "suggestion",
        "accepted",
        pm.pmSuggestions,
        before.pmSuggestions,
        s,
        s.title,
        s.proposal,
      );
  return answers;
}

/**
 * Where each file of a feature map lives (config `layout: 2`), relative to its folder. One folder per writer:
 * product/ is the product as agreed; plan/ is Claude's drafts for the product manager to judge; design/ is how
 * features sit on the designs; decisions/ is the product manager's calls from the map; log/ is what happened.
 * The design copies themselves stay where the project keeps them (the config's canvas dirs).
 */
export const LAYOUT = {
  config: "config.json",
  features: "product/features.json",
  project: "product/project.json",
  reference: "product/reference.html",
  plan: "plan",
  rules: "bindings/bindings.json",
  heal: "bindings/fixes.json",
  snapshot: "decisions/snapshot.json",
  changelog: "log/changelog.json",
  syncFile: "log/sync.json",
  historyDir: "log/history",
  cache: ".cache",
  out: "dist",
};
export const EMPTY_PLAN = {
  links: {},
  screens: {},
  boards: [],
  docs: {},
  suggestions: [],
  decisions: [],
  conflicts: [],
  flows: [],
};
export const LAYOUT_VERSION = 3;
export function layoutPaths() {
  const { config, features, ...rest } = LAYOUT;
  return { features: { file: features }, ...rest };
}
/** A feature list as rows with named fields, one per line (the format imports and fold write too). */
/** @param {FeatureSourceRow[]} rows @returns {string} */
export function featureRowsJson(rows) {
  return "[\n" + rows.map((r) => " " + JSON.stringify(r)).join(",\n") + "\n]\n";
}
/** Any feature list (array rows by column, or objects) as objects with named fields; empty and false fields left out. */
/** @param {WorkspaceConfig} cfg @returns {FeatureSourceRecord[]} */
export function namedRows(cfg) {
  const file = rel(cfg, cfg.features.file);
  if (file.endsWith(".json"))
    return /** @type {FeatureSourceRecord[]} */ (
      JSON.parse(fs.readFileSync(file, "utf8"))
    );
  const ctx = { window: /** @type {Record<string, unknown>} */ ({}) };
  vm.runInNewContext(fs.readFileSync(file, "utf8"), ctx);
  const rows = /** @type {FeatureSourceRow[]} */ (
      ctx.window[cfg.features.global || "FEATURES"]
    ),
    col = cfg.features.columns || {};
  return rows.map((r) => {
    if (!Array.isArray(r)) return r;
    /** @param {string} k */
    const g = (k) => (col[k] != null ? r[col[k]] : undefined);
    /** @type {FeatureSourceRecord} */
    const o = {};
    if (g("id")) o.id = g("id");
    o.area = g("area") || "";
    o.name = g("name");
    o.desc = g("desc") || "";
    o.phase = String(g("phase") ?? "-");
    if (g("inferred")) o.inferred = true;
    o.status = g("proto") || g("status") || "none";
    if (g("pnote") || g("note")) o.note = g("pnote") || g("note");
    if (g("src")) o.src = g("src");
    if (g("quality")) o.quality = true;
    if (g("retired")) o.retired = g("retired");
    return o;
  });
}
/**
 * Adds one row to the feature list, after the last one of its area. Only a list in the current layout: an older one is
 * migrated first.
 * @param {WorkspaceConfig} cfg
 * @param {{ id: string, area: string, name: string, desc: string, phase: string, src: string }} row
 * @returns {string}  the file written
 */
export function addRow(cfg, row) {
  const file = rel(cfg, cfg.features.file);
  if (!file.endsWith(".json"))
    throw new Error(
      "rows are added to a JSON feature list: move the project to the current layout first (migrate)",
    );
  const rows = /** @type {FeatureSourceRecord[]} */ (
    JSON.parse(fs.readFileSync(file, "utf8"))
  );
  const { id, area, name, desc, phase, src } = row;
  const last = rows.map((r) => r.area).lastIndexOf(area);
  rows.splice(last < 0 ? rows.length : last + 1, 0, {
    id,
    area,
    name,
    desc,
    phase,
    inferred: false,
    status: "none",
    note: "",
    src,
  });
  fs.writeFileSync(file, featureRowsJson(rows));
  return file;
}

/** The folder's own README: what each part is and who writes it. Written by init and migrate. */
export function layoutReadme() {
  return `# The feature map's files

Written by the feature-map tool, \`bind.mjs\`: in \`tools/feature-bind/\` when the map is kept in the project's code, and here in \`tool/\` when it has the branch \`feature-map\` of its own. \`bind.mjs doctor\` checks this structure, and the tool's \`schemas/\` describe every file (editors use them for completion).

| Folder | Holds | Written by |
|---|---|---|
| \`config.json\` | where everything is: the designs, these folders, the page template | set up once; Claude |
| \`product/\` | the product as agreed: \`features.json\` (the list, one feature per line), \`project.json\` (settings), \`reference.html\` | Claude, reviewed by the team; \`fold\` writes the product manager's phase moves and additions |
| \`plan/\` | Claude's drafts for the product manager to judge: suggestions, open questions, conflicts, flows, the board catalogue, screens | Claude |
| \`bindings/\` | how features sit on the designs: \`bindings.json\` (rules), \`fixes.json\` (fixes offered for lost bindings) | the tool (\`bind\`, \`heal\`, \`build\`) |
| \`decisions/\` | \`snapshot.json\`: every call recorded in the map (priorities, notes, answers, triage, reviews, choices) | the tool, at each fold |
| \`log/\` | what happened: \`changelog.json\` (per build, per feature), \`sync.json\` (last sync), \`history/\` (replaced design files) | the tool |
| \`FEATURES.md\`, \`DESIGNS.md\` | the features and the designs as tables, for reading anywhere (GitHub, an editor) | the tool, at each build |
| \`.cache/\`, \`dist/\` | pulls, listings, the lock; the built map | the tool; not committed |

The design copies are byte for byte as in Claude, where the canvases in \`config.json\` say: in the project's own folder for them, or here in \`design/\` when the map has a branch of its own.
`;
}
/** The plan (Claude's drafts): from plan/<kind>.json files, or from an older project's single pm-data.js. */
/**
 * What is wrong with user flows: unknown features and screens, and replays the map cannot find. A step replays
 * `feature:step` (a walkthrough step) or `feature@order` (one element bound without a step); the map drops any other
 * reference without a word, so each must name a binding that exists.
 * @param {Array<{ id?: string, title?: string, steps?: Array<{ title?: string, screen?: string, features?: string[], play?: string[] }> }>} flows
 * @param {{ ids: Set<string>, screens: Set<string>, bindings: Record<string, Array<{ step?: number | null, order?: number }>> }} known
 * @returns {string[]}
 */
export function flowProblems(flows, { ids, screens, bindings }) {
  /** @type {string[]} */
  const out = [];
  const seen = new Set();
  for (const fl of flows) {
    // A missing id or title is the schema's to report; two flows with one id play as one.
    if (fl.id && seen.has(fl.id)) out.push(`two flows share the id "${fl.id}"`);
    seen.add(fl.id);
    (fl.steps || []).forEach((st, k) => {
      const at = `flow "${fl.id}" step ${k + 1}`;
      (st.features || []).forEach((id) => {
        if (!ids.has(id)) out.push(`${at} names an unknown feature: ${id}`);
      });
      (st.play || []).forEach((p) => {
        const m = /^([a-z0-9-]+)(?::(\d+)|@(\d+))$/.exec(String(p));
        if (!m) {
          out.push(`${at} plays "${p}": write feature:step or feature@order`);
          return;
        }
        if (!ids.has(m[1])) {
          out.push(`${at} plays an unknown feature: ${p}`);
          return;
        }
        const found = (bindings[m[1]] || []).some((r) =>
          m[2]
            ? r.step === Number(m[2])
            : r.step == null && r.order === Number(m[3]),
        );
        if (!found)
          out.push(
            `${at} plays ${p}, which no binding has: the map would show nothing`,
          );
      });
      if (st.screen && screens.size && !screens.has(st.screen))
        out.push(`${at} is on an unknown screen: ${st.screen}`);
    });
  }
  return out;
}

/** @param {WorkspaceConfig} cfg @returns {PlanData} */
export function loadPlan(cfg) {
  if (cfg.plan) {
    const dir = rel(cfg, cfg.plan),
      out = /** @type {PlanData} */ ({});
    if (fs.existsSync(dir))
      for (const f of fs
        .readdirSync(dir)
        .filter((x) => x.endsWith(".json"))
        .sort())
        out[f.slice(0, -5)] = JSON.parse(
          fs.readFileSync(path.join(dir, f), "utf8"),
        );
    return out;
  }
  return cfg.pmData && fs.existsSync(rel(cfg, cfg.pmData))
    ? /** @type {PlanData} */ (
        readWindow(rel(cfg, cfg.pmData), "PM_DATA") || {}
      )
    : {};
}

/** Everything a feature map holds, read through its config: what a migration must leave exactly as it was. */
/** @param {WorkspaceConfig} cfg @returns {ProjectContent} */
export function contentOf(cfg) {
  // Each file through the same default name the tool itself uses when the config does not name it.
  /** @type {Record<ContentPathKey, string>} */
  const DEF = {
    reference: "",
    rules: "bindings.json",
    changelog: "changelog.json",
    syncFile: "sync.json",
  };
  /** @param {ContentPathKey} k @param {string | null} d @returns {string | null} */
  const read = (k, d) => {
    const p = cfg[k] || DEF[k];
    return p && fs.existsSync(rel(cfg, p))
      ? fs.readFileSync(rel(cfg, p), "utf8")
      : d;
  };
  /** @param {Exclude<ContentPathKey, "reference">} k @param {unknown} d */
  const json = (k, d) => {
    const t = read(k, null);
    return t == null ? d : JSON.parse(t);
  };
  return {
    features: loadFeatures(cfg).map(({ i, ...f }) => f),
    plan: loadPlan(cfg),
    project: loadProject(cfg),
    reference: read("reference", "") || "",
    rules: json("rules", { rules: [] }),
    heal: fs.existsSync(rel(cfg, cfg.heal || "heal.json"))
      ? JSON.parse(fs.readFileSync(rel(cfg, cfg.heal || "heal.json"), "utf8"))
      : null,
    snapshot: fs.existsSync(snapshotPath(cfg))
      ? JSON.parse(fs.readFileSync(snapshotPath(cfg), "utf8"))
      : null,
    changelog: json("changelog", null),
    sync: json("syncFile", null),
    history: fs.existsSync(rel(cfg, cfg.historyDir || "history"))
      ? listTree(rel(cfg, cfg.historyDir || "history"))
      : {},
  };
}
/** @param {string} dir @returns {Record<string, string>} */
export function listTree(dir) {
  const out = /** @type {Record<string, string>} */ ({});
  /** @param {string} d @param {string} pre */
  const walkDir = (d, pre) => {
    for (const n of fs.readdirSync(d).sort()) {
      const f = path.join(d, n);
      if (fs.statSync(f).isDirectory()) walkDir(f, pre + n + "/");
      else
        out[pre + n] = crypto
          .createHash("sha256")
          .update(fs.readFileSync(f))
          .digest("hex");
    }
  };
  walkDir(dir, "");
  return out;
}
/** @param {unknown} a @param {unknown} b @returns {boolean} */
export const same = (a, b) =>
  JSON.stringify(sortDeep(a)) === JSON.stringify(sortDeep(b));
/** @param {unknown} x @returns {unknown} */
export function sortDeep(x) {
  if (Array.isArray(x)) return x.map(sortDeep);
  if (x !== null && typeof x === "object") {
    const record = /** @type {Record<string, unknown>} */ (x);
    return Object.fromEntries(
      Object.keys(record)
        .sort()
        .map((k) => [k, sortDeep(record[k])]),
    );
  }
  return x;
}

/**
 * Moves a project into the layout above. Dry run by default: lists every move. With write: moves the files, splits
 * pm-data.js into plan/<kind>.json, writes config.json (and points .feature-map.json at it), then reads everything
 * back through the new config and compares it with what was there; any difference undoes every move.
 * @param {WorkspaceConfig} cfg
 * @param {{ write?: boolean, root?: string }} [options]
 * @returns {MigrationResult}
 */
export function migrate(
  cfg,
  { write = false, root = path.resolve(cfg.__dir, "..") } = {},
) {
  if ((cfg.layout || 1) >= LAYOUT_VERSION)
    return { moves: [], converts: [], already: true };
  /** @param {MigrationPathKey} k @param {string} d */
  const from = (k, d) => (cfg[k] ? rel(cfg, cfg[k]) : rel(cfg, d));
  /** @type {Record<string, unknown>} */
  const target = {
    $schema: path
      .relative(cfg.__dir, path.join(TOOL_DIR, "schemas", "config.schema.json"))
      .split(path.sep)
      .join("/"),
    ...cfg,
    layout: LAYOUT_VERSION,
    ...layoutPaths(),
  };
  delete target.pmData;
  delete target.__dir;
  delete target.__file;
  if (!fs.existsSync(from("project", "project.js"))) delete target.project;
  if (!fs.existsSync(from("reference", "reference.html")))
    delete target.reference;
  /** @param {string} p */
  const at = (p) => path.join(cfg.__dir, p);
  /** @type {MigrationMove[]} */
  const moves = [];
  /** @type {MigrationConversion[]} */
  const converts = [];
  /** @param {string} src @param {string} dst */
  const plan = (src, dst) => {
    if (fs.existsSync(src) && path.resolve(src) !== path.resolve(dst))
      moves.push({ from: src, to: dst });
  };
  // The feature list and the settings become JSON with named fields; everything else is moved as it is.
  const featSrc = rel(cfg, cfg.features.file);
  if (featSrc.endsWith(".json")) plan(featSrc, at(LAYOUT.features));
  else
    converts.push({ from: featSrc, to: at(LAYOUT.features), kind: "features" });
  const projSrc = from("project", "project.js");
  if (target.project) {
    if (projSrc.endsWith(".json")) plan(projSrc, at(LAYOUT.project));
    else
      converts.push({ from: projSrc, to: at(LAYOUT.project), kind: "project" });
  }
  plan(from("reference", "reference.html"), at(LAYOUT.reference));
  plan(from("rules", "bindings.json"), at(LAYOUT.rules));
  plan(from("heal", "heal.json"), at(LAYOUT.heal));
  plan(snapshotPath(cfg), at(LAYOUT.snapshot));
  plan(from("changelog", "changelog.json"), at(LAYOUT.changelog));
  plan(from("syncFile", "sync.json"), at(LAYOUT.syncFile));
  plan(from("historyDir", "history"), at(LAYOUT.historyDir));
  plan(from("cache", ".pull"), at(LAYOUT.cache));
  if (cfg.checks || fs.existsSync(checksPath(cfg)))
    plan(checksPath(cfg), at("log/checks.json"));
  const pmFile = !cfg.plan && cfg.pmData ? rel(cfg, cfg.pmData) : null;
  const planFiles =
    pmFile && fs.existsSync(pmFile)
      ? Object.keys(loadPlan(cfg)).map((k) =>
          at(path.join(LAYOUT.plan, k + ".json")),
        )
      : [];
  if (cfg.plan && rel(cfg, cfg.plan) !== at(LAYOUT.plan))
    plan(rel(cfg, cfg.plan), at(LAYOUT.plan));
  const cfgFile = cfg.__file,
    newCfg = at(LAYOUT.config);
  if (!write)
    return {
      moves,
      converts,
      planFiles,
      config: { from: cfgFile, to: newCfg },
    };
  const marker = path.join(root, ".feature-map.json");
  const hasMarker = fs.existsSync(marker);
  const markerData = hasMarker
    ? JSON.parse(fs.readFileSync(marker, "utf8"))
    : null;
  if (
    hasMarker &&
    (!markerData || typeof markerData !== "object" || Array.isArray(markerData))
  ) {
    throw new Error("the project marker must be a JSON object: " + marker);
  }
  // Renames overwrite destination files on some platforms. Detect stale or
  // partially migrated targets before moving any source data.
  const destinations = [
    ...moves.map((m) => m.to),
    ...converts.map((c) => c.to),
    ...planFiles,
    newCfg === cfgFile ? newCfg + ".next" : newCfg,
  ];
  for (const destination of destinations) {
    if (fs.existsSync(destination))
      throw new Error(
        "migration destination already exists: " +
          path.relative(cfg.__dir, destination),
      );
  }
  const before = contentOf(cfg),
    rows = namedRows(cfg),
    proj = loadProject(cfg);
  /** @type {MigrationMove[]} */
  const done = [];
  /** @type {WrittenFile[]} */
  const written = [];
  /** @returns {void} */
  const undo = () => {
    for (const { file, previous } of written.reverse()) {
      if (previous === null) fs.rmSync(file, { force: true });
      else fs.writeFileSync(file, previous);
    }
    for (const m of done.reverse()) {
      fs.mkdirSync(path.dirname(m.from), { recursive: true });
      fs.renameSync(m.to, m.from);
    }
  };
  /** @param {string} file @param {string} text */
  const put = (file, text) => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const previous = fs.existsSync(file) ? fs.readFileSync(file) : null;
    written.push({ file, previous });
    fs.writeFileSync(file, text);
  };
  try {
    for (const m of moves) {
      fs.mkdirSync(path.dirname(m.to), { recursive: true });
      fs.renameSync(m.from, m.to);
      done.push(m);
    }
    for (const c of converts)
      put(
        c.to,
        c.kind === "features"
          ? featureRowsJson(rows)
          : JSON.stringify(proj, null, 2) + "\n",
      );
    if (pmFile && fs.existsSync(pmFile))
      for (const [k, v] of Object.entries(
        /** @type {Record<string, unknown>} */ (
          readWindow(pmFile, "PM_DATA") || {}
        ),
      ))
        put(
          at(path.join(LAYOUT.plan, k + ".json")),
          JSON.stringify(v, null, 1) + "\n",
        );
    put(
      newCfg + (newCfg === cfgFile ? ".next" : ""),
      JSON.stringify(target, null, 2) + "\n",
    );
    if (
      !fs.existsSync(at("README.md")) ||
      /^# The feature map's files/.test(
        fs.readFileSync(at("README.md"), "utf8"),
      )
    )
      put(at("README.md"), layoutReadme());
    const after = contentOf(
      /** @type {WorkspaceConfig} */ ({
        ...target,
        __dir: cfg.__dir,
        __file: newCfg,
      }),
    );
    const diff = Object.keys(before).filter((k) => !same(before[k], after[k]));
    if (diff.length)
      throw new Error(
        "after the move these read differently: " +
          diff.join(", ") +
          "; every move was undone",
      );
  } catch (e) {
    undo();
    throw e;
  }
  // Only now that everything reads the same: the old files go, and the marker points at the new config.
  for (const c of converts) if (fs.existsSync(c.from)) fs.rmSync(c.from);
  if (pmFile && fs.existsSync(pmFile)) fs.rmSync(pmFile);
  if (newCfg === cfgFile) fs.renameSync(newCfg + ".next", newCfg);
  else if (fs.existsSync(cfgFile)) fs.rmSync(cfgFile);
  for (const d of ["design"]) {
    const p = at(d);
    try {
      if (fs.existsSync(p) && !fs.readdirSync(p).length) fs.rmdirSync(p);
    } catch {
      /* not empty */
    }
  }
  if (hasMarker) {
    markerData.config = path.relative(root, newCfg).split(path.sep).join("/");
    fs.writeFileSync(marker, JSON.stringify(markerData, null, 1) + "\n");
  }
  return {
    moves,
    converts,
    planFiles,
    config: { from: cfgFile, to: newCfg },
    written: true,
  };
}

/** Checks a feature map's structure and every reference between its files. Returns the problems found. */
/** @param {WorkspaceConfig} cfg @returns {string[]} */
export function doctor(cfg) {
  const wrong = stray(cfg);
  if (wrong.length) return [strayText(wrong)]; // the rest would be read from there
  /** @type {string[]} */
  const out = [];
  /** @param {"project" | "reference" | "rules" | "plan" | "pmData"} k @param {string} label */
  const need = (k, label) => {
    if (cfg[k] && !fs.existsSync(rel(cfg, cfg[k])))
      out.push(`${label} is missing: ${cfg[k]}`);
  };
  if (!fs.existsSync(rel(cfg, cfg.features.file)))
    out.push(`the feature list is missing: ${cfg.features.file}`);
  need("project", "the settings file");
  need("reference", "the Reference page");
  need("rules", "the bindings");
  if (cfg.plan) need("plan", "the plan folder");
  else need("pmData", "the plan file");
  for (const c of cfg.canvases || [])
    if (!fs.existsSync(rel(cfg, c.dir)))
      out.push(`the copy of design "${c.id}" is missing: ${c.dir}`);
  let ids = new Set();
  try {
    ids = new Set(loadFeatures(cfg).map((f) => f.id));
  } catch (e) {
    out.push(e instanceof Error ? e.message : String(e));
  }
  const plan = loadPlan(cfg),
    screens = new Set(Object.keys(plan.screens || {}));
  /** @param {string} kind @param {Array<{ id?: string, title?: string, features?: string[] }> | undefined} list */
  const refs = (kind, list) =>
    (list || []).forEach((x) =>
      (x.features || []).forEach((id) => {
        if (!ids.has(id))
          out.push(
            `${kind} "${x.id || x.title}" names an unknown feature: ${id}`,
          );
      }),
    );
  refs(
    "suggestion",
    (plan.suggestions || []).filter((x) => x.kind !== "add"),
  );
  refs("open question", plan.decisions);
  refs("conflict", plan.conflicts);
  out.push(
    ...flowProblems(plan.flows || [], {
      ids,
      screens,
      bindings: check(cfg).bindings,
    }),
  );
  const checked =
    /** @type {{ features?: Record<string, unknown> } | undefined} */ (
      /** @type {Record<string, unknown>} */ (plan).app
    );
  for (const id of Object.keys((checked && checked.features) || {}))
    if (!ids.has(id))
      out.push(`the app check (plan/app.json) names an unknown feature: ${id}`);
  for (const b of plan.boards || [])
    (b.screens || []).forEach((sc) => {
      if (screens.size && !screens.has(sc))
        out.push(`board "${b.id}" lists an unknown screen: ${sc}`);
    });
  for (const p of check(cfg).problems.filter((x) => x.kind === "unknown"))
    out.push(`a binding names an unknown feature: ${p.id}`);
  for (const p of check(cfg).problems.filter((x) => x.kind === "missing-board"))
    out.push(`design "${p.id}": ${p.detail}`);
  // A rule that belongs to a view needs that view on its board.
  try {
    const views = new Map();
    for (const c of cfg.canvases || [])
      for (const b of c.boards || [])
        if (typeof b === "object")
          views.set(
            c.id + "|" + b.file,
            new Set((b.views || []).map((v) => v.id)),
          );
    for (const r of loadRules(cfg) || [])
      if (
        isHtmlBindingRule(r) &&
        r.view &&
        !(views.get(r.canvas + "|" + r.file) || new Set()).has(r.view)
      )
        out.push(
          `a binding on ${r.file} belongs to an unknown view: ${r.view}`,
        );
  } catch (e) {
    /* the rules' own problems are reported above */
  }
  out.push(...dataProblems(cfg));
  if ((cfg.layout || 1) >= 2) {
    const known = new Set([
      "config.json",
      "README.md",
      "FEATURES.md",
      "DESIGNS.md",
      ...(isOwnMap(cfg)
        ? [MARKER, ".git", ".gitattributes", ".gitignore", "design", "tool"]
        : []),
      ...[
        cfg.features.file,
        cfg.project,
        cfg.reference,
        cfg.plan,
        cfg.rules,
        cfg.heal,
        cfg.snapshot,
        cfg.changelog,
        cfg.syncFile,
        cfg.historyDir,
        cfg.cache,
        cfg.out,
        cfg.page,
      ]
        .filter((p) => typeof p === "string")
        .map((p) => p.split("/")[0]),
    ]);
    for (const c of cfg.canvases || [])
      if (c.dir && !c.dir.startsWith("..")) known.add(c.dir.split("/")[0]);
    for (const n of fs.readdirSync(cfg.__dir))
      if (!known.has(n) && n !== ".DS_Store")
        out.push(
          `a file outside the layout: ${n} (move it into a folder, or remove it)`,
        );
  }
  return out;
}

/** @param {WorkspaceConfig} cfg @param {string} file @param {string} [canvasId] @returns {BoardMatch} */
export function boardFor(cfg, file, canvasId) {
  /** @type {BoardMatch[]} */
  const hits = [];
  for (const raw of cfg.canvases || []) {
    if (canvasId && raw.id !== canvasId) continue;
    const c = loadCanvas(cfg, raw);
    for (const b of c.boards)
      if (b.file === file) hits.push({ canvas: c, board: b });
  }
  if (!hits.length)
    throw new Error(`no board "${file}"${canvasId ? " on " + canvasId : ""}`);
  if (hits.length > 1)
    throw new Error(`"${file}" is on several designs: add --canvas`);
  return hits[0];
}

/**
 * Every button, link, field and heading on each board, with a ready rule and what it is bound to now.
 * @param {WorkspaceConfig} cfg
 * @param {{ board?: string }} [options]
 * @returns {BoardInventory[]}
 */
export function inventory(cfg, { board: only } = {}) {
  const rules = (loadRules(cfg) || []).filter(isHtmlBindingRule);
  /** @type {BoardInventory[]} */
  const out = [];
  for (const raw of cfg.canvases || []) {
    const c = loadCanvas(cfg, raw);
    for (const b of c.boards) {
      if (b.missing) continue;
      if (only && b.file !== only) continue;
      if (!fs.existsSync(b.path)) continue;
      const src = readBoard(c, b);
      const els = elementsFrom(src);
      const own = rules.filter((r) => r.canvas === c.id && r.file === b.file);
      const boundAt = new Map();
      for (const r of own) {
        const hit = findMatches(src, els, r.find)[(r.find.nth || 1) - 1];
        if (hit)
          boundAt.set(
            hit.start,
            (boundAt.get(hit.start) || []).concat(r.feature),
          );
      }
      const items = inventoryOf(src, els).map((x) => {
        let bound = boundAt.get(x.el.start) || null;
        for (
          let e = x.el.parent;
          !bound && e && e.tag !== "#root";
          e = e.parent
        )
          if (boundAt.has(e.start))
            bound = ["(inside " + boundAt.get(e.start).join(" ") + ")"];
        return {
          tag: x.tag,
          kind: x.kind,
          label: x.label,
          bound,
          find: locatorFor(src, els, x.el),
        };
      });
      out.push({
        canvas: c.id,
        board: b.file,
        title: b.title,
        ...(b.standing ? { standing: b.standing.t } : {}),
        // What another board draws here has no element in this file: its words are bound with a text rule.
        inside: boardsInside(c, b).map((x) => x.file),
        items,
      });
    }
  }
  return out;
}

/**
 * Adds a rule for one element of the design as it is now (by its text or a piece of its start tag), checked to be unique.
 * @param {WorkspaceConfig} cfg
 * @param {string} file
 * @param {BindRuleOptions} opts
 * @param {string[]} tokens
 * @returns {{ rule: StoredHtmlBindingRule, merged: boolean, unknown: string[], label: string }}
 */
export function bindRule(cfg, file, opts, tokens) {
  if (opts.variant)
    tokens = parseTokens(tokens.join(" ")).map((t) =>
      tokenString({ ...t, variant: slug(opts.variant) }),
    );
  const { canvas: c, board: b } = boardFor(cfg, file, opts.canvas);
  const views = b.views || [];
  if (opts.view && !views.some((v) => v.id === opts.view))
    throw new Error(
      `${b.file} has no view "${opts.view}"${views.length ? " (its views: " + views.map((v) => v.id).join(", ") + ")" : ": list its views in the config first"}`,
    );
  const src = readBoard(c, b);
  const target = findTarget(src, opts);
  const els = elementsFrom(src);
  const el = els.find((e) => e.start === target.start);
  if (!el) throw new Error(`could not find the selected element in ${b.file}`);
  const find = locatorFor(src, els, el);
  const ids = loadFeatures(cfg).map((f) => f.id);
  const unknown = parseTokens(tokens.join(" "))
    .map((t) => t.id)
    .filter((id) => !ids.includes(id));
  const file_ = path.resolve(rel(cfg, cfg.rules || "bindings.json"));
  const all = /** @type {RuleFile} */ (
    fs.existsSync(file_)
      ? JSON.parse(fs.readFileSync(file_, "utf8"))
      : { rules: [] }
  );
  all.rules = all.rules || [];
  const same = all.rules.find(
    /** @param {BindingRule} r @returns {r is StoredHtmlBindingRule} */
    (r) =>
      isHtmlBindingRule(r) &&
      // Evidence rules are rewritten by every `evidence --bind`: a person's binding is a rule of its own.
      !String(r.note || "").startsWith("evidence: ") &&
      r.canvas === c.id &&
      r.file === b.file &&
      r.find &&
      findMatches(src, els, r.find)[(r.find.nth || 1) - 1] === el,
  );
  /** @type {StoredHtmlBindingRule} */
  let rule;
  if (same) {
    rule = same;
    let list = parseTokens(same.feature);
    for (const t of parseTokens(tokens.join(" "))) {
      list = list.filter((x) => !sameSlot(x, t));
      list.push(t);
    }
    same.feature = list.map(tokenString).join(" ");
    for (const k of /** @type {const} */ (["label", "note", "do", "view"]))
      if (opts[k]) same[k] = opts[k];
  } else {
    /** @type {StoredHtmlBindingRule} */
    const r = { canvas: c.id, file: b.file, find, feature: tokens.join(" ") };
    for (const k of /** @type {const} */ (["label", "note", "do", "view"]))
      if (opts[k]) r[k] = opts[k];
    all.rules.push(r);
    rule = r;
  }
  fs.mkdirSync(path.dirname(file_), { recursive: true });
  fs.writeFileSync(file_, JSON.stringify(all, null, 1) + "\n");
  return {
    rule,
    merged: !!same,
    unknown,
    label: labelOf(src, el),
  };
}

/**
 * Adds a text rule: the feature is the rendered element that shows this text (for controls a script draws, which
 * have no element of their own in the file). The text must appear in the board's file, in its markup or its script.
 * @param {WorkspaceConfig} cfg
 * @param {string} file
 * @param {string} text
 * @param {string[]} tokens
 * @param {{ canvas?: string, tag?: string, label?: string, note?: string, do?: string, view?: string }} [opts]
 * @returns {{ rule: import("./types.js").LiveBindingRule, merged: boolean, unknown: string[], found: number }}
 */
export function bindLiveRule(cfg, file, text, tokens, opts = {}) {
  const { canvas: c, board: b } = boardFor(cfg, file, opts.canvas);
  const want = liveNorm(text);
  if (!want) throw new Error("--live needs the words the element shows");
  const found = boardTexts(c, b).has(want) ? 1 : 0;
  if (!found)
    throw new Error(
      `${b.file} never shows "${text}" as a whole text (checked its markup and script strings)`,
    );
  const ids = loadFeatures(cfg).map((f) => f.id);
  const unknown = parseTokens(tokens.join(" "))
    .map((t) => t.id)
    .filter((id) => !ids.includes(id));
  const all = readBindings(cfg);
  const same = all.rules.find(
    (r) =>
      isLiveBindingRule(r) &&
      !String(r.note || "").startsWith("evidence: ") &&
      r.canvas === c.id &&
      r.file === b.file &&
      liveNorm(r.live.text) === want &&
      (r.live.tag || "") === (opts.tag || ""),
  );
  /** @type {import("./types.js").LiveBindingRule} */
  let rule;
  if (same && isLiveBindingRule(same)) {
    let list = parseTokens(same.feature);
    for (const t of parseTokens(tokens.join(" "))) {
      list = list.filter((x) => !sameSlot(x, t));
      list.push(t);
    }
    same.feature = list.map(tokenString).join(" ");
    rule = same;
  } else {
    rule = {
      canvas: c.id,
      file: b.file,
      live: opts.tag ? { text, tag: opts.tag } : { text },
      feature: tokens.join(" "),
    };
    all.rules.push(rule);
  }
  for (const k of /** @type {const} */ (["label", "note", "do", "view"]))
    if (opts[k]) rule[k] = opts[k];
  writeBindings(cfg, all);
  return { rule, merged: !!same, unknown, found };
}

/**
 * Removes a feature from the rules (of one board, or all), dropping rules left with nothing.
 * @param {WorkspaceConfig} cfg
 * @param {string} featureId
 * @param {UnbindRuleOptions} [options]
 */
export function unbindRule(cfg, featureId, { board, variant } = {}) {
  /** @param {import("./types.js").FeatureToken} t */
  const drop = (t) => t.id === featureId && (!variant || t.variant === variant);
  const file_ = path.resolve(rel(cfg, cfg.rules || "bindings.json"));
  const all = /** @type {RuleFile} */ (
    JSON.parse(fs.readFileSync(file_, "utf8"))
  );
  let removed = 0;
  all.rules = (all.rules || []).filter((r) => {
    if (board && r.file !== board) return true;
    if ("find" in r || "live" in r) {
      const before = parseTokens(r.feature),
        after = before.filter((t) => !drop(t));
      removed += before.length - after.length;
      r.feature = after.map(tokenString).join(" ");
      return after.length > 0;
    }
    const m = /data-feature(['"]?\s*[=,]\s*['"])([^'"]*)/.exec(r.insert || "");
    if (!m) return true;
    const before = parseTokens(m[2]),
      after = before.filter((t) => !drop(t));
    if (after.length === before.length) return true;
    removed += before.length - after.length;
    if (!after.length) return false;
    r.insert = r.insert.replace(m[0], m[1] + after.map(tokenString).join(" "));
    return true;
  });
  fs.mkdirSync(path.dirname(file_), { recursive: true });
  fs.writeFileSync(file_, JSON.stringify(all, null, 1) + "\n");
  return { removed };
}

/**
 * Folds a product manager's calls (exported from the map's database) into the feature list:
 * phase moves become the roadmap phase (no longer "inferred"), accepted additions become features.
 * pm: { pmFeatures: { <id>: { phase, priority, note } }, pmSuggestions: { <id>: { status } } }
 */
/** JSON with every object's keys sorted, so the same data always gives the same bytes. */
/** @param {unknown} v @returns {string} */
export function stableJson(v) {
  return JSON.stringify(sortDeep(v), null, 1) + "\n";
}
/** Where the snapshot of the product manager's calls is kept (committed with the project, so every call has a history). */
/** @param {WorkspaceConfig} cfg @returns {string} */
export function snapshotPath(cfg) {
  return rel(cfg, cfg.snapshot || "pm-snapshot.json");
}
/**
 * @param {WorkspaceConfig} cfg
 * @param {FoldData} pm
 * @param {{ write?: boolean }} [options]
 * @returns {FoldResult}
 */
export function fold(cfg, pm, { write = false } = {}) {
  const file = rel(cfg, cfg.features.file),
    isJson = file.endsWith(".json");
  const text = fs.readFileSync(file, "utf8");
  /** @type {FeatureSourceRow[]} */
  let rows;
  let head = "",
    global = cfg.features.global || "FEATURES";
  if (isJson) rows = JSON.parse(text);
  else {
    const ctx = { window: /** @type {Record<string, unknown>} */ ({}) };
    vm.runInNewContext(text, ctx);
    rows = /** @type {FeatureSourceRow[]} */ (ctx.window[global]);
    head = text.slice(0, text.indexOf("window." + global));
  }
  const col = cfg.features.columns || {};
  /** @param {FeatureSourceRow} r @param {string} k @returns {unknown} */
  const get = (r, k) => (Array.isArray(r) ? r[col[k]] : r[k]);
  /** @param {FeatureSourceRow} r @param {string} k @param {unknown} v */
  const set = (r, k, v) => {
    if (Array.isArray(r)) {
      if (col[k] != null) r[col[k]] = v;
    } else r[k] = v;
  };
  /** The id the list is read with. @param {FeatureSourceRow} r */
  const idOf = (r) => slug(get(r, "id") || "") || slug(get(r, "name"));
  /** @type {FoldChange[]} */
  const changes = [];
  const feats = pm.pmFeatures || {};
  for (const r of rows) {
    const id = idOf(r);
    const d = feats[id];
    if (d && d.phase && String(d.phase) !== String(get(r, "phase"))) {
      changes.push({ kind: "phase", id, from: get(r, "phase"), to: d.phase });
      set(r, "phase", String(d.phase));
      set(r, "inferred", Array.isArray(r) ? 0 : false);
    }
  }
  const pmData = loadPlan(cfg);
  const have = new Set(rows.map(idOf)),
    names = new Set(rows.map((r) => get(r, "name"))),
    /** @type {Set<string>} */
    added = new Set();
  /** @type {FoldResult["left"]} */
  const left = [];
  for (const sg of pmData.suggestions || []) {
    if (
      sg.kind !== "add" ||
      ((pm.pmSuggestions || {})[sg.id] || {}).status !== "accepted" ||
      names.has(sg.title) ||
      have.has(additionId(sg))
    )
      continue;
    const inColumns = Array.isArray(rows[0]) || (!rows.length && !isJson);
    const named = slug(sg.title);
    // Two names of one fold that make the same id are two features, so the second takes the suggestion's own.
    let id = added.has(additionId(sg)) ? slug(sg.id) : additionId(sg);
    // With no place for an id, the name has to make it.
    if (inColumns && col.id == null) id = named;
    if (!id || have.has(id) || added.has(id)) {
      left.push({ id: sg.id, title: sg.title });
      continue;
    }
    added.add(id);
    names.add(sg.title);
    /** @type {FeatureSourceRow} */
    let row;
    if (inColumns) {
      row = [];
      const n = Math.max(...Object.values(col)) + 1;
      for (let i = 0; i < n; i++) row.push("");
      if (id !== named) set(row, "id", id);
      set(row, "area", sg.area || "");
      set(row, "name", sg.title);
      set(row, "desc", sg.proposal || "");
      set(row, "phase", sg.phase || "-");
      set(row, "inferred", 0);
      set(row, "proto", "none");
      set(row, "pnote", "");
      set(row, "src", "Accepted suggestion");
    } else
      row = {
        ...(id === named ? {} : { id }),
        area: sg.area || "",
        name: sg.title,
        desc: sg.proposal || "",
        phase: sg.phase || "-",
        inferred: false,
        status: "none",
        note: "",
        src: "Accepted suggestion",
      };
    const lastOfArea = rows.map((r) => get(r, "area")).lastIndexOf(sg.area);
    rows.splice(lastOfArea < 0 ? rows.length : lastOfArea + 1, 0, row);
    changes.push({
      kind: "added",
      id,
      area: sg.area,
      phase: sg.phase,
    });
  }
  const listChanged = changes.length > 0;
  // Variant choices go into bindings.json, beside the rules they decide between.
  const store = readBindings(cfg),
    chosen = store.variants.chosen;
  for (const [id, d] of Object.entries(pm.pmVariants || {})) {
    const next = {
      chosen: d.chosen || "",
      rejected: (d.rejected || []).slice().sort(),
      why: d.why || "",
    };
    const was = chosen[id]
      ? {
          chosen: chosen[id].chosen || "",
          rejected: (chosen[id].rejected || []).slice().sort(),
          why: chosen[id].why || "",
        }
      : { chosen: "", rejected: [], why: "" };
    if (JSON.stringify(next) === JSON.stringify(was)) continue;
    if (!next.chosen && !next.rejected.length) delete chosen[id];
    else chosen[id] = { ...next, at: d.at || "" };
    changes.push({
      kind: "variant",
      id,
      chosen: next.chosen,
      rejected: next.rejected,
    });
  }
  if (write && changes.some((c) => c.kind === "variant"))
    writeBindings(cfg, store);
  // Every call the map holds, not only the ones folded into the files: the map's database alone is no record.
  let snapshot = false;
  const f = snapshotPath(cfg);
  const answers = newAnswers(
    pmData,
    pm,
    fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : {},
  );
  if (write && pm && Object.keys(pm).length) {
    const text = stableJson(pm);
    if (!fs.existsSync(f) || fs.readFileSync(f, "utf8") !== text) {
      fs.mkdirSync(path.dirname(f), { recursive: true });
      fs.writeFileSync(f, text);
      snapshot = true;
    }
  }
  if (write && listChanged) {
    let out;
    if (isJson) out = featureRowsJson(rows);
    else {
      /** @type {string[]} */
      const lines = [];
      rows.forEach((r, i) => {
        if (i && get(r, "area") !== get(rows[i - 1], "area")) lines.push("");
        lines.push("  " + JSON.stringify(r) + (i < rows.length - 1 ? "," : ""));
      });
      out =
        head +
        "window." +
        global +
        " = [\n" +
        lines.join("\n").replace(/,\n\n/g, ",\n\n") +
        "\n];\n";
    }
    fs.writeFileSync(file, out);
  }
  return { changes, file, snapshot, left, answers };
}
