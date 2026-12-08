// feature-bind · Does every board render, and is every data file what its schema says.

import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";
import { loadFeatures, rel } from "./project.mjs";
import { loadProject } from "./layout.mjs";
import { build } from "./build.mjs";

// ---------- does every Claude Design board still render? ----------

/** @typedef {{ canvas: string, board: string, expected: number, rendered: number }} RenderBoard */

/**
 * Renders every bound Claude Design board of the built map in a headless Chrome, with the map's runtime or a candidate,
 * and counts the bound elements that appear. A board whose elements do not appear means the boards' format or the runtime
 * changed. Needs Chrome (CHROME_PATH); without it, says so and checks nothing.
 * @param {any} cfg
 * @param {{ runtime?: string | null }} [options]
 */
export async function renderCheck(cfg, { runtime = null } = {}) {
  const { findChrome, launch, serve } = await import("../cdp.mjs");
  const chrome = findChrome();
  if (!chrome) return { chrome: false, boards: [] };
  // A check: built into a folder of its own, so the project's dist, change log and views stay as they are.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "feature-bind-render-"));
  let srv;
  let page;
  try {
    build(cfg, { out: dir, dry: true });
    if (runtime) fs.copyFileSync(runtime, path.join(dir, "dc-runtime.js"));
    srv = await serve(dir);
    page = await launch(chrome);
    await page.goto(srv.url + "/index.html");
    const boards = /** @type {RenderBoard[]} */ (
      await page.eval(`(async () => {
      const D = window.FEATURE_BIND, out = [], rt = D.runtime ? await (await fetch(D.runtime)).text() : "";
      for (const c of D.canvases.filter((x) => x.kind === "dc")) {
        const pay = await (await fetch(c.src)).json();
        for (const b of pay.boards) {
          const expected = (b.html.match(/data-fb-key=/g) || []).length;
          if (!expected) continue;
          const def = c.boards.find((x) => x.file === b.file) || { w: 1440, h: 900 };
          const f = document.createElement("iframe");
          f.style.cssText = "position:fixed;left:-30000px;top:0;border:0;width:" + def.w + "px;height:" + def.h + "px";
          document.body.appendChild(f);
          await new Promise((r) => { f.onload = r; f.srcdoc = FeatureBind.withRuntime(b.html, rt, c.runtimeRef); });
          let rendered = 0;
          for (let k = 0; k < 40; k++) { rendered = f.contentDocument.querySelectorAll("[data-fb-key]").length; if (rendered >= expected) break; await new Promise((r) => setTimeout(r, 100)); }
          out.push({ canvas: c.id, board: b.file, expected, rendered });
          f.remove();
        }
      }
      return out;
    })()`)
    );
    return { chrome: true, boards, errors: page.errors.slice() };
  } finally {
    try {
      if (page) await page.close();
    } finally {
      if (srv) srv.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
}
/** A board renders when at least half of its bound elements appear (some sit in states a board does not open on). */
/** @param {{ rendered: number, expected: number }} b */
export const RENDERS = (b) => b.rendered >= Math.ceil(b.expected / 2);

// ---------- every data file against its schema (tool/schemas), and the values that depend on the settings ----------

/** Edits between two words (insert, delete, change, or swap two neighbours), for "did you mean". */
/** @param {string} a @param {string} b */
export function editDistance(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [
    i,
    ...Array(b.length).fill(0),
  ]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(
        d[i - 1][j] + 1,
        d[i][j - 1] + 1,
        d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  return d[a.length][b.length];
}
/** @param {string} k @param {string[]} keys */
export function closest(k, keys) {
  let best = null,
    dist = Infinity;
  for (const x of keys) {
    const e = editDistance(k.toLowerCase(), x.toLowerCase());
    if (e < dist) {
      dist = e;
      best = x;
    }
  }
  return best && dist <= Math.max(1, Math.floor(k.length / 3)) ? best : null;
}

/**
 * @typedef {object} JsonSchema
 * @property {string | string[]} [type]
 * @property {unknown[]} [enum]
 * @property {number} [minLength]
 * @property {string[]} [required]
 * @property {Record<string, JsonSchema>} [properties]
 * @property {boolean | JsonSchema} [additionalProperties]
 * @property {JsonSchema} [items]
 * @property {JsonSchema[]} [anyOf]
 */

/** A small JSON Schema check (type, enum, required, properties, additionalProperties, items, anyOf, minLength). */
/**
 * @param {JsonSchema} schema
 * @param {unknown} v
 * @param {string} where
 * @param {string[]} [out]
 * @returns {string[]}
 */
export function validate(schema, v, where, out = []) {
  if (schema.anyOf) {
    if (!schema.anyOf.some((sub) => !validate(sub, v, where).length))
      out.push(`${where}: does not match any allowed shape`);
    return out;
  }
  const t = Array.isArray(v) ? "array" : v === null ? "null" : typeof v;
  const types = schema.type
    ? Array.isArray(schema.type)
      ? schema.type
      : [schema.type]
    : null;
  if (types && !types.includes(t)) {
    out.push(`${where}: expected ${types.join(" or ")}, found ${t}`);
    return out;
  }
  if (schema.enum && !schema.enum.includes(v))
    out.push(
      `${where}: ${JSON.stringify(v)} is not one of ${schema.enum.join(", ")}`,
    );
  if (
    t === "string" &&
    schema.minLength &&
    /** @type {string} */ (v).length < schema.minLength
  )
    out.push(`${where}: empty`);
  if (t === "object") {
    const value = /** @type {Record<string, unknown>} */ (v);
    for (const k of schema.required || [])
      if (!(k in value)) out.push(`${where}: missing "${k}"`);
    const props = schema.properties || {};
    for (const [k, val] of Object.entries(value)) {
      if (props[k]) validate(props[k], val, `${where}.${k}`, out);
      else if (schema.additionalProperties === false) {
        const near = closest(k, Object.keys(props));
        out.push(
          `${where}: unknown field "${k}"${near ? ` (did you mean "${near}"?)` : ""}`,
        );
      } else if (
        schema.additionalProperties &&
        typeof schema.additionalProperties === "object"
      )
        validate(schema.additionalProperties, val, `${where}.${k}`, out);
    }
  }
  const itemSchema = schema.items;
  if (t === "array" && itemSchema)
    /** @type {unknown[]} */ (v).forEach((x, i) =>
      validate(itemSchema, x, `${where}[${i}]`, out),
    );
  return out;
}
export const SCHEMA_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../schemas",
);
/** @param {string} name @returns {JsonSchema | null} */
export function schemaOf(name) {
  const f = path.join(SCHEMA_DIR, name + ".schema.json");
  return fs.existsSync(f)
    ? /** @type {JsonSchema} */ (JSON.parse(fs.readFileSync(f, "utf8")))
    : null;
}

/** @typedef {import("./types.js").FeatureWorkspaceConfig & {__file?: string, plan?: string, project?: string}} DataConfig */

/** Problems in the data files: shapes and field names by schema, then phases and statuses by the settings. */
/** @param {DataConfig} cfg @returns {string[]} */
export function dataProblems(cfg) {
  /** @type {string[]} */
  const out = [];
  /** @param {string} n */
  const sch = (n) => schemaOf(n);
  const fFile = rel(cfg, cfg.features.file);
  const configSchema = sch("config");
  if (configSchema) {
    const raw =
      cfg.__file && fs.existsSync(cfg.__file)
        ? JSON.parse(fs.readFileSync(cfg.__file, "utf8"))
        : null;
    if (raw) validate(configSchema, raw, "config", out);
  }
  const featureSchema = sch("features");
  if (fs.existsSync(fFile) && fFile.endsWith(".json") && featureSchema?.items) {
    const rows = /** @type {unknown[]} */ (
        JSON.parse(fs.readFileSync(fFile, "utf8"))
      ),
      item = featureSchema.items;
    rows.forEach((r, i) => {
      const row =
        r && typeof r === "object"
          ? /** @type {Record<string, unknown>} */ (r)
          : null;
      const name = row?.name || row?.id || `#${i + 1}`;
      validate(item, r, `feature "${name}"`, out);
    });
  }
  /** @type {{ phases?: Array<{ k: string }>, statuses?: Array<{ k: string }> } | null} */
  const proj = loadProject(cfg);
  const projectSchema = sch("project");
  if (proj && projectSchema) validate(projectSchema, proj, "settings", out);
  if (cfg.plan)
    for (const k of [
      "suggestions",
      "decisions",
      "conflicts",
      "flows",
      "boards",
    ]) {
      const f = path.join(rel(cfg, cfg.plan), k + ".json");
      const schema = sch(k);
      if (fs.existsSync(f) && schema)
        validate(schema, JSON.parse(fs.readFileSync(f, "utf8")), k, out);
    }
  try {
    const phases = new Set(
        ((proj && proj.phases) || []).map((p) => String(p.k)),
      ),
      statuses = new Set(
        (
          (proj && proj.statuses) || [
            { k: "live" },
            { k: "clickable" },
            { k: "drawn" },
            { k: "none" },
          ]
        ).map((x) => x.k),
      );
    for (const f of /** @type {Array<{ name: string, phase: string, status?: string }>} */ (
      loadFeatures(cfg)
    )) {
      if (phases.size && f.phase !== "-" && !phases.has(f.phase))
        out.push(
          `feature "${f.name}": phase "${f.phase}" is not one of the phases in the settings`,
        );
      if (f.status && !statuses.has(f.status))
        out.push(
          `feature "${f.name}": status "${f.status}" is not one of the statuses in the settings`,
        );
    }
  } catch (e) {
    out.push(e instanceof Error ? e.message : String(e));
  }
  return out;
}
