// feature-bind · A coded checklist as the feature list; test runs, issues and parity from outside.

import fs from "node:fs";
import path from "node:path";
import { slug } from "./html.mjs";
import { loadFeatures, rel } from "./project.mjs";
import { loadProject, stableJson } from "./layout.mjs";

/**
 * @typedef {object} ImportConfig
 * @property {string} __dir
 * @property {{ file: string }} features
 * @property {string} [project]
 * @property {number} [layout]
 * @property {string} [checks]
 * @property {string} [issues]
 * @property {string} [parity]
 */
/** @typedef {{ code: string, ticked: boolean, text: string, area: string, note: string }} ChecklistItem */
/** @typedef {Record<string, unknown>} FeatureRowInput */
/** @typedef {{ k: string, t: string, match?: string }} ProjectPlatform */
/** @typedef {{ platforms?: ProjectPlatform[] }} ProjectSettings */
/** @typedef {"works" | "fails" | "differs" | "unchecked"} CheckResult */
/** @typedef {{ file: string, platform: string, device: string, build: string, date: string, tester: string, source?: string, results: Record<string, CheckResult>, notes: Record<string, string> }} TestRun */
/** @typedef {Omit<TestRun, "results" | "notes"> & { checked: number }} TestRunSummary */
/** @typedef {{ v: CheckResult, run: string, date?: string, build?: string, note?: string }} PlatformFeatureStatus */
/** @typedef {{ path: string, platform: string }} JUnitTest */
/** @typedef {{ number: number, title: string, state: string, url?: string, labels?: Array<string | { name?: string }> }} GitHubIssue */
/** @typedef {{ number: number, title: string, state: string, url?: string }} IssueSummary */
/** @typedef {{ state: "matches" | "different", ref?: string, note?: string }} ParityEntry */

// ---------- a coded checklist as the feature list; test runs filled from it ----------

export const CHECK_ITEM =
  /^\s*[-*]\s+\[([ xX])\]\s+`([A-Za-z][A-Za-z0-9]*-[0-9A-Za-z]+)`\s*[—–-]\s*(.+?)\s*$/;
/**
 * A Markdown checklist: items `- [ ] \`CODE\` — text` under `##` headings (the area). Text after an item, up to the
 * next item or heading, is its note. `- Label: value` lines before the first item are the header (build, platform, …).
 * @param {string} text
 * @returns {{ items: ChecklistItem[], header: Record<string, string> }}
 */
export function parseChecklist(text) {
  /** @type {ChecklistItem[]} */
  const items = [];
  /** @type {Record<string, string>} */
  const header = {};
  let area = "",
    /** @type {ChecklistItem | null} */
    cur = null;
  for (const line of text.split(/\r?\n/)) {
    const h = /^#{2,4}\s+(.+?)\s*$/.exec(line);
    if (h) {
      area = h[1];
      cur = null;
      continue;
    }
    const m = CHECK_ITEM.exec(line);
    if (m) {
      cur = { code: m[2], ticked: m[1] !== " ", text: m[3], area, note: "" };
      items.push(cur);
      continue;
    }
    if (!items.length) {
      const f = /^\s*[-*]\s+([^:\[\]]{2,40}):\s*(.*?)\s*$/.exec(line);
      if (f) header[f[1].trim()] = f[2].replace(/^_+$/, "").trim();
      continue;
    }
    if (cur && line.trim() && !/^\s*[-*]\s+\[/.test(line))
      cur.note =
        (cur.note ? cur.note + " " : "") + line.trim().replace(/^[-*>]\s*/, "");
  }
  return { items, header };
}
/**
 * A short name from a checklist line: up to its first colon, at most 80 characters, cut at a word.
 * @param {unknown} text
 * @returns {string}
 */
export function shortName(text) {
  let t = String(text)
    .split(/:\s/)[0]
    .replace(/[.;,]\s*$/, "");
  if (t.length > 80) {
    t = t.slice(0, 80);
    t = t.slice(0, Math.max(40, t.lastIndexOf(" "))) + "…";
  }
  return t;
}
/**
 * Brings a coded checklist into the feature list (a .json file of rows, one per line). Matched by code: changed text is
 * updated, new codes are added (phase and status left for people to set), and codes that left the checklist are marked
 * `retired` with the date, never deleted, so what was decided about them stays. Everything else in a row is kept.
 * @param {ImportConfig} cfg
 * @param {string} file
 * @param {{ write?: boolean, today?: string }} [options]
 * @returns {{ changes: { added: string[], updated: string[], retired: string[], back: string[] }, count: number }}
 */
export function importChecklist(
  cfg,
  file,
  { write = false, today = new Date().toISOString().slice(0, 10) } = {},
) {
  const { items } = parseChecklist(fs.readFileSync(file, "utf8"));
  if (!items.length)
    throw new Error(`${file}: no items of the form - [ ] \`CODE\` — text`);
  const featFile = rel(cfg, cfg.features.file);
  if (!featFile.endsWith(".json"))
    throw new Error(
      "import writes rows with named fields: point features.file in the config at a .json file",
    );
  /** @type {FeatureRowInput[]} */
  const rows = fs.existsSync(featFile)
    ? JSON.parse(fs.readFileSync(featFile, "utf8"))
    : [];
  /** @param {FeatureRowInput} r */
  const idOf = (r) => slug(r.id || "") || slug(r.name || "");
  const byId = new Map(rows.map((r) => [idOf(r), r]));
  /** @type {{ added: string[], updated: string[], retired: string[], back: string[] }} */
  const changes = { added: [], updated: [], retired: [], back: [] };
  const src = path.basename(file),
    seen = new Set();
  for (const it of items) {
    const id = slug(it.code);
    if (seen.has(id))
      throw new Error(`${src}: the code ${it.code} appears twice`);
    seen.add(id);
    /** @type {{ area: string, name: string, desc: string, src: string }} */
    const next = {
      area: it.area,
      name: shortName(it.text),
      desc: it.text,
      src: `${src} ${it.code}`,
    };
    const r = byId.get(id);
    if (!r) {
      const row = { id, ...next, phase: "-", status: "none" };
      rows.push(row);
      byId.set(id, row);
      changes.added.push(id);
      continue;
    }
    if (r.retired) {
      delete r.retired;
      changes.back.push(id);
    }
    /** @type {Array<keyof typeof next>} */
    const fields = ["area", "name", "desc", "src"];
    if (fields.some((key) => r[key] !== next[key])) {
      Object.assign(r, next);
      changes.updated.push(id);
    }
  }
  for (const r of rows)
    if (
      String(r.src || "").startsWith(src + " ") &&
      !seen.has(idOf(r)) &&
      !r.retired
    ) {
      r.retired = today;
      changes.retired.push(idOf(r));
    }
  if (write) {
    fs.mkdirSync(path.dirname(featFile), { recursive: true });
    fs.writeFileSync(
      featFile,
      "[\n" + rows.map((r) => " " + JSON.stringify(r)).join(",\n") + "\n]\n",
    );
  }
  return { changes, count: items.length };
}
/** @param {unknown} s @returns {string} */
export function isoDate(s) {
  const t = String(s || "");
  let m = /(\d{4})-(\d{1,2})-(\d{1,2})/.exec(t);
  if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  m = /(\d{1,2})[./](\d{1,2})[./](\d{4})/.exec(t);
  return m ? `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : "";
}
/**
 * Where the per-platform results of the test runs are kept.
 * @param {ImportConfig} cfg
 * @returns {string}
 */
export function checksPath(cfg) {
  return rel(
    cfg,
    cfg.checks || ((cfg.layout || 1) >= 2 ? "log/checks.json" : "checks.json"),
  );
}
/**
 * Reads filled copies of the checklist (one .md file per test run) into a status per feature per platform.
 * A ticked item works; ticked with a note it differs; a note without a tick means it does not work; neither, not checked.
 * The run's platform is found from its header ("Platform / device" in any language) by the platforms in project.js
 * (`{ k, t, match }`, match a regular expression); per platform, the latest run that checked a feature decides.
 */
export const CODE_RE = /\b([A-Z][A-Z0-9]*-\d+)\b/g;
/**
 * An automated test report (JUnit XML: <testcase name classname> with <failure>, <error> or <skipped>) as a run: every
 * feature code in a test's name or class takes its result; a code with any failing test fails, else works. Skipped tests
 * check nothing. The date is the report's timestamp.
 * @param {string} xml
 * @param {string} file
 * @param {string} platform
 * @returns {TestRun}
 */
export function junitRun(xml, file, platform) {
  /** @type {Record<string, CheckResult>} */
  const results = {};
  /** @type {Record<string, string>} */
  const notes = {};
  const date = isoDate(
    (/<testsuites?\b[^>]*\btimestamp="([^"]+)"/.exec(xml) || [])[1] || "",
  );
  /** @param {string} tag @param {string} k @returns {string} */
  const attr = (tag, k) => {
    const m = new RegExp("\\b" + k + '="([^"]*)"').exec(tag);
    return m
      ? m[1]
          .replace(/&quot;/g, '"')
          .replace(/&amp;/g, "&")
          .replace(/&lt;/g, "<")
          .replace(/&gt;/g, ">")
      : "";
  };
  const re = /<testcase\b([^>]*?)(\/>|>([\s\S]*?)<\/testcase>)/g;
  let m;
  while ((m = re.exec(xml))) {
    const head = m[1],
      body = m[3] || "",
      label = attr(head, "classname") + " " + attr(head, "name");
    if (/<skipped\b/.test(body)) continue;
    const failed = /<(failure|error)\b/.test(body);
    for (const code of new Set([...label.matchAll(CODE_RE)].map((x) => x[1]))) {
      const id = slug(code);
      if (failed) {
        results[id] = "fails";
        notes[id] =
          (notes[id] ? notes[id] + "; " : "") +
          attr(head, "name") +
          ": " +
          (attr(body, "message") || "failed").slice(0, 160);
      } else if (results[id] !== "fails") results[id] = "works";
    }
  }
  return {
    file,
    platform,
    device: "",
    build: "",
    date,
    tester: "tests",
    source: "tests",
    results,
    notes,
  };
}
/**
 * @param {ImportConfig} cfg
 * @param {string | null | undefined} dir
 * @param {{ write?: boolean, tests?: JUnitTest[] }} [options]
 * @returns {{ runs: TestRunSummary[], status: Record<string, Record<string, PlatformFeatureStatus>>, unmapped: string[] }}
 */
export function importRuns(cfg, dir, { write = false, tests = [] } = {}) {
  const project = /** @type {ProjectSettings | null} */ (loadProject(cfg));
  const plats = project?.platforms || [];
  if (!plats.length)
    throw new Error(
      'name the platforms in project.json first: platforms: [{ k: "ios", t: "iOS", match: "iphone|ipad|ios" }, …]',
    );
  /** @type {TestRun[]} */
  const runs = [];
  for (const t of tests) {
    const f = rel(cfg, t.path);
    if (!fs.existsSync(f)) continue;
    if (!plats.some((p) => p.k === t.platform))
      throw new Error(
        `${t.path}: platform "${t.platform}" is not one of the platforms in the settings`,
      );
    runs.push(
      junitRun(fs.readFileSync(f, "utf8"), path.basename(f), t.platform),
    );
  }
  const runsDir = dir && fs.existsSync(dir) ? dir : "";
  for (const f of runsDir
    ? fs
        .readdirSync(runsDir)
        .filter((x) => x.endsWith(".md"))
        .sort()
    : []) {
    const { items, header } = parseChecklist(
      fs.readFileSync(path.join(runsDir, f), "utf8"),
    );
    if (!items.some((i) => i.ticked || i.note)) continue;
    /** @param {RegExp} re @returns {string} */
    const val = (re) =>
      (Object.entries(header).find(([k]) => re.test(k)) || [])[1] || "";
    const device = val(/platform|device|платформ|устройств/i);
    const p = plats.find((x) =>
      new RegExp(x.match || "\\b" + x.k + "\\b", "i").test(device + " " + f),
    );
    /** @type {Record<string, CheckResult>} */
    const results = {};
    /** @type {Record<string, string>} */
    const notes = {};
    for (const it of items) {
      const id = slug(it.code);
      results[id] = it.ticked
        ? it.note
          ? "differs"
          : "works"
        : it.note
          ? "fails"
          : "unchecked";
      if (it.note) notes[id] = it.note;
    }
    runs.push({
      file: f,
      platform: p ? p.k : "",
      device,
      build: val(/build|version|сборк|верси/i),
      date: isoDate(val(/date|дат/i)),
      tester: val(/tester|тестиров/i),
      results,
      notes,
    });
  }
  /** @type {Record<string, Record<string, PlatformFeatureStatus>>} */
  const status = {};
  for (const r of runs
    .slice()
    .sort(
      (a, b) => a.date.localeCompare(b.date) || a.file.localeCompare(b.file),
    )) {
    if (!r.platform) continue;
    for (const [id, v] of Object.entries(r.results))
      if (v !== "unchecked")
        (status[id] ||= {})[r.platform] = {
          v,
          run: r.file,
          date: r.date || undefined,
          build: r.build || undefined,
          note: r.notes[id],
        };
  }
  const out = {
    runs: runs.map(({ results, notes, ...r }) => ({
      ...r,
      checked: Object.values(results).filter((v) => v !== "unchecked").length,
    })),
    status,
  };
  if (write) {
    const f = checksPath(cfg);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, stableJson(out));
  }
  return {
    ...out,
    unmapped: runs.filter((r) => !r.platform).map((r) => r.file),
  };
}

/**
 * Where the issues matched to features, and the parity with an original, are kept.
 * @param {ImportConfig} cfg
 * @returns {string}
 */
export function issuesPath(cfg) {
  return rel(
    cfg,
    cfg.issues || ((cfg.layout || 1) >= 2 ? "log/issues.json" : "issues.json"),
  );
}
/** @param {ImportConfig} cfg @returns {string} */
export function parityPath(cfg) {
  return rel(
    cfg,
    cfg.parity || ((cfg.layout || 1) >= 2 ? "log/parity.json" : "parity.json"),
  );
}
/**
 * Issues (as `gh issue list --json number,title,labels,state,url` gives them) matched to features: by a code in the
 * title or a label (APP-01), or by a label `feature:<id>`. Open ones first, then by number.
 * @param {ImportConfig} cfg
 * @param {GitHubIssue[] | null | undefined} issues
 * @param {{ write?: boolean }} [options]
 * @returns {{ byFeature: Record<string, IssueSummary[]>, total: number, matched: number }}
 */
export function importIssues(cfg, issues, { write = false } = {}) {
  const ids = new Set(loadFeatures(cfg).map((f) => f.id));
  /** @type {Record<string, IssueSummary[]>} */
  const byFeature = {};
  let matched = 0;
  for (const it of issues || []) {
    const labels = (it.labels || []).map((l) =>
      typeof l === "string" ? l : l.name || "",
    );
    const hit = new Set(
      [
        ...String(it.title || "").matchAll(CODE_RE),
        ...labels.join(" ").matchAll(CODE_RE),
      ]
        .map((m) => slug(m[1]))
        .filter((id) => ids.has(id)),
    );
    for (const l of labels) {
      const m = /^feature:(.+)$/i.exec(l);
      if (m && ids.has(slug(m[1]))) hit.add(slug(m[1]));
    }
    if (hit.size) matched++;
    const url = /^https:\/\//.test(it.url || "") ? it.url : undefined;
    for (const id of hit)
      (byFeature[id] ||= []).push({
        number: it.number,
        title: it.title,
        state: String(it.state || "").toLowerCase(),
        url,
      });
  }
  for (const id of Object.keys(byFeature))
    byFeature[id].sort(
      (a, b) =>
        (a.state === "open" ? 0 : 1) - (b.state === "open" ? 0 : 1) ||
        a.number - b.number,
    );
  const out = { byFeature };
  if (write) {
    const f = issuesPath(cfg);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, stableJson(out));
  }
  return { ...out, total: (issues || []).length, matched };
}
/**
 * Parity with an original, from a Markdown document of tables "| `CODE` | what the original does |": every such row is the
 * original's behaviour for that feature (it matches unless said otherwise); rows under a heading about intentional
 * changes or deltas mark the features they name (ranges like PR-09…PR-22 included) as intentionally different.
 * @param {ImportConfig} cfg
 * @param {string} file
 * @param {{ write?: boolean }} [options]
 * @returns {{ byFeature: Record<string, ParityEntry>, baseline: number, different: number }}
 */
export function importParity(cfg, file, { write = false } = {}) {
  const ids = new Set(loadFeatures(cfg).map((f) => f.id));
  /** @type {Record<string, ParityEntry>} */
  const byFeature = {};
  let deltas = false,
    baseline = 0;
  /** @param {string} text @returns {Set<string>} */
  const expand = (text) => {
    const out = new Set();
    for (const m of text.matchAll(
      /\b([A-Z][A-Z0-9]*)-(\d+)\s*(?:…|\.\.\.|–|—)\s*\1-(\d+)\b/g,
    ))
      for (let n = +m[2]; n <= +m[3]; n++)
        out.add(slug(`${m[1]}-${String(n).padStart(m[2].length, "0")}`));
    for (const m of text.matchAll(CODE_RE)) out.add(slug(m[1]));
    return out;
  };
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const h = /^#{1,4}\s+(.+)$/.exec(line);
    if (h) {
      deltas = /intentional|delta|намерен|отлич|change/i.test(h[1]);
      continue;
    }
    const row = /^\|\s*`([A-Z][A-Z0-9]*-\d+)`\s*\|\s*(.+?)\s*\|\s*$/.exec(line);
    if (!row) continue;
    const id = slug(row[1]),
      text = row[2].replace(/`/g, "");
    if (!deltas) {
      if (ids.has(id)) {
        const existing = byFeature[id];
        byFeature[id] = {
          ...existing,
          state: existing?.state || "matches",
          ref: text,
        };
        baseline++;
      }
      continue;
    }
    for (const x of new Set([id, ...expand(text)])) {
      if (ids.has(x))
        byFeature[x] = {
          ...byFeature[x],
          state: "different",
          note: `${row[1]}: ${text}`.slice(0, 240),
        };
    }
  }
  const out = { byFeature };
  if (write) {
    const f = parityPath(cfg);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, stableJson(out));
  }
  return {
    ...out,
    baseline,
    different: Object.values(byFeature).filter((x) => x.state === "different")
      .length,
  };
}
