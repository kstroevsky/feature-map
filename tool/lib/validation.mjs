// @ts-check
// Schema and semantic checks for project data.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadFeatures, rel } from "./project.mjs";
import { NO_MAIN_LINE } from "./ref.mjs";
import { loadProject } from "./settings.mjs";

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
 * @property {number} [minimum]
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
  const matches = types?.some((type) =>
    type === "integer"
      ? typeof v === "number" && Number.isInteger(v)
      : type === t,
  );
  if (types && !matches) {
    out.push(`${where}: expected ${types.join(" or ")}, found ${t}`);
    return out;
  }
  if (
    typeof v === "number" &&
    schema.minimum !== undefined &&
    v < schema.minimum
  )
    out.push(`${where}: must be at least ${schema.minimum}`);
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

/** @typedef {import("./types.js").FeatureWorkspaceConfig & {__file?: string, plan?: string, project?: string, import?: import("./types.js").WorkspaceConfig["import"]}} DataConfig */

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
  const app = cfg.import?.app;
  if (app?.branches?.length && !app.ref) out.push(`config: ${NO_MAIN_LINE}`);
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
      "app",
      "coverage",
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
    const appPhase = cfg.import && cfg.import.app && cfg.import.app.phase;
    if (appPhase && phases.size && !phases.has(appPhase))
      out.push(
        `config: import.app.phase "${appPhase}" is not one of the phases in the settings`,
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
