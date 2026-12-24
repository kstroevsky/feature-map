// @ts-check
// Where the parts of a map that is kept in the code go on a branch of its own: the map's folder is its root, each
// design is `design/<canvas id>/`, the tool is `tool/`. And what its files say about one another, said for the new places.
// `.feature-map/` is as deep in the project as the old folder was, so a path into the code means the same in both.

import fs from "node:fs";
import path from "node:path";
import { MARKER, TOOL_DIR, inside } from "../paths.mjs";
import { real } from "./git.mjs";

/** @typedef {import("../types.js").WorkspaceConfig} WorkspaceConfig */
/** @typedef {{ dir: string, to: string, id?: string }} Place  a folder, and what it is on the branch; id: of a design */
/** @typedef {{ map: string, designs: Array<Place & { id: string }>, tools: string[], all: Place[] }} Places */

/** What the code's marker says; {} when it cannot be read. @param {string} top @returns {Record<string, unknown>} */
export function markerIn(top) {
  try {
    const said = JSON.parse(fs.readFileSync(path.join(top, MARKER), "utf8"));
    return said && typeof said === "object" ? said : {};
  } catch {
    return {};
  }
}

/** The project's copies of the tool, by the marker and by the page's template. @param {WorkspaceConfig} cfg @param {string} top */
function toolsOf(cfg, top) {
  const { tool } = markerIn(top);
  const page = /^(.+)[\\/]panel[\\/][^\\/]+$/.exec(cfg.page || "")?.[1];
  return [
    ...(typeof tool === "string" ? [path.dirname(path.join(top, tool))] : []),
    ...(page ? [path.resolve(cfg.__dir, page)] : []),
  ].filter((dir) => fs.existsSync(path.join(dir, "bind.mjs")));
}

/**
 * @param {WorkspaceConfig} cfg  with the real path of its folder
 * @param {string} top  the code's checkout
 * @returns {Places}
 */
export function placesOf(cfg, top) {
  const map = cfg.__dir;
  const named = (cfg.canvases || []).map(({ id, dir }) => ({
    ...{ id, to: `design/${id}` },
    dir: path.resolve(map, dir),
  }));
  const designs = named.map((d) => ({ ...d, dir: real(d.dir) }));
  const tools = [...new Set(toolsOf(cfg, top))];
  // A folder can be named through a link: both of its names count.
  const all = [
    ...[...named, ...designs],
    ...tools.flatMap((dir) =>
      [dir, real(dir)].map((d) => ({ dir: d, to: "tool" })),
    ),
    { dir: map, to: "" },
  ];
  return { map, designs, tools, all };
}

/**
 * What a file or folder of the old map is on the branch: the nearest place around it decides.
 * @param {Places} places
 * @param {string} file
 * @param {string} [id]  the design that asks: two may share one folder
 * @returns {string | null}  null for what is not of the map
 */
export function placed({ all }, file, id) {
  /** @type {Place | null} */
  let best = null;
  for (const p of all) {
    if (!inside(p.dir, file)) continue;
    const nearer = !best || p.dir.length > best.dir.length;
    if (nearer || (p.dir === best?.dir && p.id === id)) best = p;
  }
  if (!best) return null;
  const rest = path.relative(best.dir, file).split(path.sep).join("/");
  return path.posix.join(best.to, rest).replace(/^\.$/, "");
}

/** The old copy's file of the tool, as this copy of the tool has it. @param {Places} places @returns {(file: string) => string} */
export const toolFile = (places) => (file) => {
  const dir = places.tools.find((d) => inside(d, file));
  return dir ? path.join(TOOL_DIR, path.relative(dir, file)) : file;
};

/**
 * Where a file of the branch finds a schema. The line was written by a copy of the tool, wherever that was.
 * @param {string} said
 * @param {string} to  the file on the branch
 */
function schemaFrom(said, to) {
  const name = /(?:^|[\\/])schemas[\\/]([\w.-]+\.schema\.json)$/.exec(
    said,
  )?.[1];
  if (!name || /^\w+:\/\//.test(said)) return said;
  if (!fs.existsSync(path.join(TOOL_DIR, "schemas", name))) return said;
  return path.posix.relative(path.posix.dirname(to), `tool/schemas/${name}`);
}

/** The text of a data file for the branch: only its line about its schema changes. @param {string} text @param {string} to */
export function movedData(text, to) {
  if (!text.includes('"$schema"')) return text;
  /** @type {unknown} */
  let said;
  try {
    said = JSON.parse(text).$schema;
  } catch {
    return text;
  }
  if (typeof said !== "string") return text;
  return text.replace(
    /("\$schema"\s*:\s*)("(?:[^"\\]|\\.)*")/g,
    (all, before, value) =>
      JSON.parse(value) === said
        ? before + JSON.stringify(schemaFrom(said, to))
        : all,
  );
}

/** A path that leaves the folder it is written in. */
const LEAVES = /^\.\.([\\/]|$)/;

/**
 * The config for the branch: every path into the map, a design or the tool leads to its new place; every other is as it
 * was.
 * @param {WorkspaceConfig} cfg
 * @param {Places} places
 */
export function movedConfig(cfg, places) {
  /** @param {unknown} value @param {string} [id] @returns {unknown} */
  const walk = (value, id) => {
    if (Array.isArray(value)) return value.map((v) => walk(v, id));
    if (value && typeof value === "object")
      return Object.fromEntries(
        Object.entries(value).map(([k, v]) => [k, walk(v, id)]),
      );
    if (typeof value !== "string") return value;
    if (!LEAVES.test(value) && !path.isAbsolute(value)) return value;
    const to = placed(places, path.resolve(places.map, value), id);
    return to === null ? value : to || ".";
  };
  /** @param {string} key @param {unknown} value */
  const moved = (key, value) => {
    if (key === "$schema" && typeof value === "string")
      return schemaFrom(value, "config.json");
    if (key !== "canvases" || !cfg.canvases) return walk(value);
    return cfg.canvases.map((c) => ({
      .../** @type {object} */ (walk(c, c.id)),
      dir: `design/${c.id}`,
    }));
  };
  return Object.fromEntries(
    Object.entries(cfg)
      .filter(([key]) => !["__dir", "__file"].includes(key))
      .map(([key, value]) => [key, moved(key, value)]),
  );
}

/**
 * The marker for the branch: what the code's says, with the two paths of the new places. A branch named in `commit` is
 * the one a map in the code is committed to.
 * @param {string} top
 */
export function movedMarker(top) {
  const said = markerIn(top);
  if (typeof said.commit === "string") delete said.commit;
  return { ...said, config: "config.json", tool: "tool/bind.mjs" };
}
