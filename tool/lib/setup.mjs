// feature-bind · The tool's copy in a project, and a new feature map.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { slug } from "./html.mjs";
import { EMPTY_PLAN, LAYOUT, LAYOUT_VERSION, layoutPaths, layoutReadme } from "./layout.mjs";

// ---------- deterministic project setup and binding ----------

export const TOOL_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
/** This tool's version, as bind.mjs states it (read, so the version lives in one place). */
export const VERSION = versionAt(TOOL_DIR);
// What a project's copy holds: the tool, the page template, the pinned design runtime, the schemas. The tests stay in
// the plugin (they check a project through FEATURE_MAP_CONFIG), so a copy left by an older version loses them.
export const TOOL_FILES = ["bind.mjs", "viewer.js", "viewer.css", "cdp.mjs", "README.md", "SYNC.md"], TOOL_DIRS = ["lib", "panel", "runtime", "schemas"], TOOL_GONE = ["test"];

/** The version of the tool copy in `dir`, read from its bind.mjs without running it ("" when there is none). */
export function versionAt(dir) {
  const f = path.join(dir, "bind.mjs");
  return fs.existsSync(f) ? ((/export const VERSION = "([^"]+)"/.exec(fs.readFileSync(f, "utf8")) || [])[1] || "0.0.0") : "";
}

export const vparts = (v) => String(v || "0").split(".").map((n) => parseInt(n, 10) || 0);
/** -1, 0 or 1 as version a is older than, the same as, or newer than b. */
export function compareVersions(a, b) {
  const x = vparts(a), y = vparts(b);
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) < (y[i] || 0) ? -1 : 1;
  return 0;
}

/** Copies this tool into `root`/tools/feature-bind, replacing only the tool's own files; a project's data is never touched. */
export function vendor(root) {
  const toolHere = path.join(root, "tools", "feature-bind");
  if (path.resolve(TOOL_DIR) === path.resolve(toolHere)) return { dir: toolHere, from: VERSION, to: VERSION, copied: false };
  const from = versionAt(toolHere);
  fs.mkdirSync(toolHere, { recursive: true });
  for (const f of TOOL_FILES) if (fs.existsSync(path.join(TOOL_DIR, f))) fs.copyFileSync(path.join(TOOL_DIR, f), path.join(toolHere, f));
  for (const sub of TOOL_GONE) fs.rmSync(path.join(toolHere, sub), { recursive: true, force: true });
  for (const sub of TOOL_DIRS) {
    if (!fs.existsSync(path.join(TOOL_DIR, sub))) continue;
    fs.rmSync(path.join(toolHere, sub), { recursive: true, force: true });
    fs.cpSync(path.join(TOOL_DIR, sub), path.join(toolHere, sub), { recursive: true });
  }
  return { dir: toolHere, from, to: VERSION, copied: true };
}

/** Creates a feature map for a project: config, empty lists, settings, the sync marker; copies this tool in if needed. */
export function init(folder, { name, map = "", canvases = [], root = process.cwd(), phases = [], current = "" } = {}) {
  if (!name) throw new Error("give --name");
  const dir = path.resolve(root, folder);
  if (fs.existsSync(path.join(dir, LAYOUT.config)) || fs.existsSync(path.join(dir, "feature-bind.config.json"))) throw new Error(`${path.relative(root, dir)} already has a feature map`);
  const schemaRef = (n) => path.relative(dir, path.join(path.resolve(root, "tools/feature-bind"), "schemas", n + ".schema.json")).split(path.sep).join("/");
  fs.mkdirSync(dir, { recursive: true });
  const toolHere = vendor(root).dir;
  const relTool = (f) => path.relative(dir, path.join(toolHere, f)).split(path.sep).join("/");
  const cfg = {
    $schema: schemaRef("config"), layout: LAYOUT_VERSION, ...layoutPaths(), page: relTool("panel/panel.html"),
    canvases: canvases.map((c) => ({ id: c.id, title: c.title || c.id, kind: c.kind || "dc", dir: "../design/" + c.id, url: c.url, artifact: { root: "project/" },
      ...(c.kind === "html" ? { boards: [] } : { runtime: relTool("runtime/dc-support.js") }) }))
  };
  const w = (f, body) => { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), body); };
  w(LAYOUT.config, JSON.stringify(cfg, null, 2) + "\n");
  w(cfg.features.file, "[]\n");
  w(cfg.rules, JSON.stringify({ rules: [] }, null, 1) + "\n");
  const ph = phases.length ? phases.map((t) => ({ k: slug(t), t, s: "" })) : [1, 2, 3].map((n) => ({ k: String(n), t: "Phase " + n, s: "" }));
  const cur = current ? (ph.find((p) => p.k === slug(current) || p.t === current) || {}).k : ph[0].k;
  if (!cur) throw new Error(`--current "${current}" is not one of the phases`);
  w(cfg.project, JSON.stringify({ $schema: path.posix.join("..", schemaRef("project")), name, logo: name.toUpperCase(), url: map, summary: "", rules: [], phases: ph.concat([{ k: "-", t: "Not phased", s: "No phase yet" }]), currentPhase: cur }, null, 2) + "\n");
  for (const [k, v] of Object.entries(EMPTY_PLAN)) w(`${cfg.plan}/${k}.json`, JSON.stringify(v, null, 1) + "\n");
  w(cfg.reference, '<section class="view" id="v-product" hidden aria-labelledby="prod-h">\n  <div class="vhead"><h1 id="prod-h">Reference</h1><p>Product rules, how this map was made, and its sources.</p></div>\n</section>\n');
  w("README.md", layoutReadme());
  const marker = { config: path.relative(root, path.join(dir, LAYOUT.config)).split(path.sep).join("/"), map, tool: "tools/feature-bind/bind.mjs", every: 5 };
  fs.writeFileSync(path.join(root, ".feature-map.json"), JSON.stringify(marker, null, 1) + "\n");
  return { dir, cfg, marker };
}
