// feature-bind · The tool's copy in a project, and a new feature map.

import fs from "node:fs";
import crypto from "node:crypto";
import path from "node:path";
import { slug } from "./html.mjs";
import { legacyVendorHashes } from "./legacy-vendor-hashes.mjs";
import { TOOL_DIR } from "./paths.mjs";
export { TOOL_DIR } from "./paths.mjs";
import {
  EMPTY_PLAN,
  LAYOUT,
  LAYOUT_VERSION,
  layoutPaths,
  layoutReadme,
} from "./layout.mjs";

// ---------- deterministic project setup and binding ----------

/** This tool's version, as bind.mjs states it (read, so the version lives in one place). */
export const VERSION = versionAt(TOOL_DIR);
// What a project's copy holds: the tool, the page template, the pinned design runtime, the schemas. The tests stay in
// the plugin (they check a project through FEATURE_MAP_CONFIG), so a copy left by an older version loses them.
export const TOOL_FILES = [
    "bind.mjs",
    "viewer.js",
    "viewer.css",
    "cdp.mjs",
    "README.md",
    "SYNC.md",
  ],
  TOOL_DIRS = ["lib", "panel", "runtime", "schemas"],
  TOOL_GONE = ["test"];

/**
 * @param {string} file
 * @returns {import("node:fs").Stats | null}
 */
function lstatIfPresent(file) {
  try {
    return fs.lstatSync(file);
  } catch (error) {
    if (
      error &&
      typeof error === "object" &&
      "code" in error &&
      error.code === "ENOENT"
    )
      return null;
    throw error;
  }
}

/** The version of the tool copy in `dir`, read from its bind.mjs without running it ("" when there is none). */
/** @param {string} dir */
export function versionAt(dir) {
  const f = path.join(dir, "bind.mjs");
  const stat = lstatIfPresent(f);
  if (!stat) return "";
  if (stat.isSymbolicLink())
    throw new Error(
      "symlink in managed tool files: bind.mjs; remove it before upgrading",
    );
  if (!stat.isFile()) throw new Error(`${f} must be a regular file`);
  return (
    (/export const VERSION = "([^"]+)"/.exec(fs.readFileSync(f, "utf8")) ||
      [])[1] || "0.0.0"
  );
}

/** @param {string | number | null | undefined} v */
export const vparts = (v) =>
  String(v || "0")
    .split(".")
    .map((n) => parseInt(n, 10) || 0);
/** -1, 0 or 1 as version a is older than, the same as, or newer than b. */
/**
 * @param {string} a
 * @param {string} b
 */
export function compareVersions(a, b) {
  const x = vparts(a),
    y = vparts(b);
  for (let i = 0; i < 3; i++)
    if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) < (y[i] || 0) ? -1 : 1;
  return 0;
}

/** Beside a project's copy of the tool: the version it is, and its files as they were then. */
export const MANIFEST = ".feature-map-vendor.json";
/** @param {Record<string, string>} files */
export const manifestText = (files) =>
  JSON.stringify({ format: 1, version: VERSION, files }, null, 2) + "\n";
/** @param {string} file */
const digest = (file) =>
  crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");

/** Hash each shipped file, including the contents of the copied tool directories. A Finder's file is not one. */
/** @param {string} dir @returns {Record<string, string>} */
export function ownedFiles(dir) {
  /** @type {string[]} */
  const files = [];
  /** @param {string} rel */
  function walk(rel) {
    if (path.basename(rel) === ".DS_Store") return;
    const full = path.join(dir, rel);
    const stat = lstatIfPresent(full);
    if (!stat) return;
    if (stat.isSymbolicLink()) {
      throw Object.assign(
        new Error(
          `symlink in managed tool files: ${rel}; remove it before upgrading`,
        ),
        { file: rel },
      );
    }
    if (stat.isDirectory()) {
      for (const name of fs.readdirSync(full).sort())
        walk(path.join(rel, name));
    } else if (stat.isFile()) files.push(rel.split(path.sep).join("/"));
    else
      throw Object.assign(
        new Error(`unsupported file type in managed tool files: ${rel}`),
        { file: rel },
      );
  }
  for (const name of [...TOOL_FILES, ...TOOL_DIRS]) walk(name);
  return Object.fromEntries(
    files.map((file) => [file, digest(path.join(dir, file))]),
  );
}

/** What the releases before 0.9.0 brought of the folders that an upgrade takes away. */
const GONE_FILES = ["test/bind.test.mjs", "test/cdp.mjs", "test/ui.test.mjs"];

/** Whether a copy of the tool brings a file of that name, or an older one did. @param {string} name */
export const isOfTool = (name) =>
  [...TOOL_FILES, MANIFEST, ...GONE_FILES].includes(name) ||
  TOOL_DIRS.includes(name.split("/")[0]);

/** Report edits to a previous install before any files are replaced. */
/**
 * @param {string} dir
 * @param {Record<string, string>} [installed]
 * @returns {string[]}
 */
export function localEdits(dir, installed = ownedFiles(dir)) {
  const file = path.join(dir, MANIFEST);
  const manifestStat = lstatIfPresent(file);
  if (manifestStat?.isSymbolicLink())
    throw new Error(`${MANIFEST} is a symlink; remove it before upgrading`);
  if (!manifestStat) {
    // Historical copies lack a manifest. Compare against their original release,
    // so an unmodified old install can upgrade without bypassing local-edit checks.
    const historical = legacyVendorHashes[versionAt(dir)];
    if (historical) {
      return [
        ...new Set([...Object.keys(installed), ...Object.keys(historical)]),
      ].filter((name) => installed[name] !== historical[name]);
    }
    // An unrecognized copy is still protected from accidental replacement.
    const source = ownedFiles(TOOL_DIR);
    return Object.keys(installed).filter(
      (name) => installed[name] !== source[name],
    );
  }
  let baseline;
  try {
    baseline = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    throw new Error(`invalid ${MANIFEST}; use --force to replace this tool`);
  }
  if (
    !baseline ||
    typeof baseline !== "object" ||
    Array.isArray(baseline) ||
    baseline.format !== 1 ||
    !baseline.files ||
    typeof baseline.files !== "object" ||
    Array.isArray(baseline.files) ||
    Object.values(baseline.files).some(
      (sha) => typeof sha !== "string" || !/^[a-f0-9]{64}$/.test(sha),
    )
  ) {
    throw new Error(
      `unsupported ${MANIFEST}; use --force to replace this tool`,
    );
  }
  return [
    ...new Set([...Object.keys(installed), ...Object.keys(baseline.files)]),
  ].filter(
    (name) =>
      installed[name] !== baseline.files[name] &&
      // An older version took the Finder's for its own.
      path.basename(name) !== ".DS_Store",
  );
}

/**
 * A person's files in those folders.
 * @param {string} dir
 * @param {string[]} [names]
 * @returns {string[]}
 */
const ownInGone = (dir, names = TOOL_GONE) =>
  names.flatMap((name) => {
    const full = path.join(dir, name);
    const stat = lstatIfPresent(full);
    if (stat?.isDirectory()) {
      const inside = fs.readdirSync(full).sort();
      return ownInGone(
        dir,
        inside.map((n) => `${name}/${n}`),
      );
    }
    const ours =
      GONE_FILES.includes(name) || path.basename(name) === ".DS_Store";
    return stat && !ours ? [name] : [];
  });

/** Where a project whose map is in its code has its copy of the tool. */
export const VENDORED = "tools/feature-bind";

/** Stage a replacement and protect local edits to a project's vendored tool. */
/**
 * @param {string} root
 * @param {{ force?: boolean, folder?: string }} [options]  folder: where the copy is, from the root
 */
export function vendor(root, { force = false, folder = VENDORED } = {}) {
  const toolHere = path.join(root, folder);
  if (path.resolve(TOOL_DIR) === path.resolve(toolHere))
    return { dir: toolHere, from: VERSION, to: VERSION, copied: false };
  const toolStat = lstatIfPresent(toolHere);
  if (toolStat?.isSymbolicLink()) {
    throw new Error(
      `${folder} is a symlink; replace it with a directory before upgrading`,
    );
  }
  if (toolStat && !toolStat.isDirectory())
    throw new Error(`${folder} must be a directory before upgrading`);
  const manifestStat = toolStat
    ? lstatIfPresent(path.join(toolHere, MANIFEST))
    : null;
  if (manifestStat?.isSymbolicLink())
    throw new Error(`${MANIFEST} is a symlink; remove it before upgrading`);
  const installed = toolStat ? ownedFiles(toolHere) : {};
  const from = toolStat ? versionAt(toolHere) : "";
  const edits =
    toolStat && !force
      ? [...localEdits(toolHere, installed), ...ownInGone(toolHere)]
      : [];
  if (edits.length) {
    throw new Error(
      `local changes in ${folder}: ${edits.slice(0, 8).join(", ")}${edits.length > 8 ? ` (+${edits.length - 8} more)` : ""}. Back them up or use --force to replace them`,
    );
  }
  const sourceFiles = ownedFiles(TOOL_DIR);
  const parent = path.dirname(toolHere);
  fs.mkdirSync(parent, { recursive: true });
  const tmp = fs.mkdtempSync(path.join(parent, ".feature-bind-stage-"));
  const staged = path.join(tmp, "feature-bind");
  const backup = path.join(tmp, "previous");
  let removeStage = true;
  try {
    if (toolStat) fs.cpSync(toolHere, staged, { recursive: true });
    else fs.mkdirSync(staged);
    for (const f of TOOL_FILES) {
      const destination = path.join(staged, f);
      const source = path.join(TOOL_DIR, f);
      fs.rmSync(destination, { recursive: true, force: true });
      const sourceStat = lstatIfPresent(source);
      if (sourceStat) {
        if (sourceStat.isSymbolicLink() || !sourceStat.isFile())
          throw new Error(`invalid managed tool source file: ${f}`);
        fs.copyFileSync(source, destination);
      }
    }
    for (const sub of TOOL_GONE)
      fs.rmSync(path.join(staged, sub), { recursive: true, force: true });
    for (const sub of TOOL_DIRS) {
      const destination = path.join(staged, sub);
      const source = path.join(TOOL_DIR, sub);
      fs.rmSync(destination, { recursive: true, force: true });
      const sourceStat = lstatIfPresent(source);
      if (sourceStat) {
        if (sourceStat.isSymbolicLink() || !sourceStat.isDirectory())
          throw new Error(`invalid managed tool source directory: ${sub}`);
        fs.cpSync(source, destination, { recursive: true });
      }
    }
    fs.rmSync(path.join(staged, MANIFEST), { recursive: true, force: true });
    fs.writeFileSync(path.join(staged, MANIFEST), manifestText(sourceFiles));
    if (toolStat) fs.renameSync(toolHere, backup);
    try {
      fs.renameSync(staged, toolHere);
    } catch (error) {
      if (fs.existsSync(backup)) {
        try {
          fs.renameSync(backup, toolHere);
        } catch (restoreError) {
          removeStage = false;
          throw new AggregateError(
            [error, restoreError],
            `upgrade failed; previous tool retained at ${backup}`,
          );
        }
      }
      throw error;
    }
  } finally {
    if (removeStage) fs.rmSync(tmp, { recursive: true, force: true });
  }
  return { dir: toolHere, from, to: VERSION, copied: true };
}

/**
 * Creates a feature map for a project: config, empty lists, settings, the sync marker; copies this tool in if needed.
 * @param {string} folder
 * @param {{ name?: string, map?: string, canvases?: Array<{ id: string, title?: string, kind?: string, url?: string }>, root?: string, phases?: string[], current?: string }} [options]
 */
export function init(
  folder,
  {
    name,
    map = "",
    canvases = [],
    root = process.cwd(),
    phases = [],
    current = "",
  } = {},
) {
  if (!name) throw new Error("give --name");
  const dir = path.resolve(root, folder);
  if (
    fs.existsSync(path.join(dir, LAYOUT.config)) ||
    fs.existsSync(path.join(dir, "feature-bind.config.json"))
  )
    throw new Error(`${path.relative(root, dir)} already has a feature map`);
  /** @param {string} n */
  const schemaRef = (n) =>
    path
      .relative(
        dir,
        path.join(
          path.resolve(root, "tools/feature-bind"),
          "schemas",
          n + ".schema.json",
        ),
      )
      .split(path.sep)
      .join("/");
  fs.mkdirSync(dir, { recursive: true });
  const toolHere = vendor(root).dir;
  /** @param {string} f */
  const relTool = (f) =>
    path.relative(dir, path.join(toolHere, f)).split(path.sep).join("/");
  const cfg = {
    $schema: schemaRef("config"),
    layout: LAYOUT_VERSION,
    ...layoutPaths(),
    page: relTool("panel/panel.html"),
    canvases: canvases.map((c) => ({
      id: c.id,
      title: c.title || c.id,
      kind: c.kind || "dc",
      dir: "../design/" + c.id,
      url: c.url,
      artifact: { root: "project/" },
      ...(c.kind === "html"
        ? { boards: [] }
        : { runtime: relTool("runtime/dc-support.js") }),
    })),
  };
  /** @param {string} f @param {string} body */
  const w = (f, body) => {
    fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
    fs.writeFileSync(path.join(dir, f), body);
  };
  w(LAYOUT.config, JSON.stringify(cfg, null, 2) + "\n");
  w(cfg.features.file, "[]\n");
  w(cfg.rules, JSON.stringify({ rules: [] }, null, 1) + "\n");
  const ph = phases.length
    ? phases.map((t) => ({ k: slug(t), t, s: "" }))
    : [1, 2, 3].map((n) => ({ k: String(n), t: "Phase " + n, s: "" }));
  const cur = current
    ? (ph.find((p) => p.k === slug(current) || p.t === current) || {}).k
    : ph[0].k;
  if (!cur) throw new Error(`--current "${current}" is not one of the phases`);
  w(
    cfg.project,
    JSON.stringify(
      {
        $schema: path.posix.join("..", schemaRef("project")),
        name,
        logo: name.toUpperCase(),
        url: map,
        summary: "",
        rules: [],
        phases: ph.concat([{ k: "-", t: "Not phased", s: "No phase yet" }]),
        currentPhase: cur,
      },
      null,
      2,
    ) + "\n",
  );
  for (const [k, v] of Object.entries(EMPTY_PLAN))
    w(`${cfg.plan}/${k}.json`, JSON.stringify(v, null, 1) + "\n");
  w(
    cfg.reference,
    '<section class="view" id="v-product" hidden aria-labelledby="prod-h">\n  <div class="vhead"><h1 id="prod-h">Reference</h1><p>Product rules, how this map was made, and its sources.</p></div>\n</section>\n',
  );
  w("README.md", layoutReadme());
  const marker = {
    config: path
      .relative(root, path.join(dir, LAYOUT.config))
      .split(path.sep)
      .join("/"),
    map,
    tool: "tools/feature-bind/bind.mjs",
    every: 5,
  };
  fs.writeFileSync(
    path.join(root, ".feature-map.json"),
    JSON.stringify(marker, null, 1) + "\n",
  );
  return { dir, cfg, marker };
}
