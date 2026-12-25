// @ts-check
// Where the parts of a map that is kept in the code go on a branch of its own: the map's folder is its root, each
// design is `design/<canvas id>/`, the tool is `tool/`. And what its files say about one another, said for the new places.
// `.feature-map/` is as deep in the project as the old folder was, so a path into the code means the same in both.

import fs from "node:fs";
import path from "node:path";
import { MAP_DIR, MARKER, TOOL_DIR, inside } from "../paths.mjs";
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
 * The nearest part of the old map around a file.
 * @param {Places} places
 * @param {string} file
 * @param {string} [id]  the design that asks: two may share one folder
 */
function nearest({ all }, file, id) {
  /** @type {Place | null} */
  let best = null;
  for (const p of all) {
    if (!inside(p.dir, file)) continue;
    const nearer = !best || p.dir.length > best.dir.length;
    if (nearer || (p.dir === best?.dir && p.id === id)) best = p;
  }
  return best;
}

/**
 * What a file or folder of the old map is on the branch: the nearest place around it decides.
 * @param {Places} places
 * @param {string} file
 * @param {string} [id]  the design that asks
 * @returns {string | null}  null for what is not of the map
 */
export function placed(places, file, id) {
  const best = nearest(places, file, id);
  if (!best) return null;
  const rest = path.relative(best.dir, file).split(path.sep).join("/");
  return path.posix.join(best.to, rest).replace(/^\.$/, "");
}

/**
 * The config of the old map for a page that names the saved screens of the map by their new place, as the moved one
 * does; null when the map has none of its own.
 * @param {WorkspaceConfig} cfg
 * @param {Places} places
 * @param {string} top
 * @param {(file: string) => string} original  the file that a copy is of
 * @returns {WorkspaceConfig | null}
 */
export function namedAsMoved(cfg, places, top, original) {
  /** @param {string} file */
  const moved = (file) => {
    const to = placed(places, original(file));
    return to === null ? file : path.join(top, MAP_DIR, to);
  };
  const ui = pathsIn(cfg).filter(({ key }) => key === "import.app.ui");
  return ui.some(({ value }) => {
    const file = path.resolve(places.map, value);
    return moved(file) !== file;
  })
    ? { ...cfg, __moved: moved }
    : null;
}

/**
 * Every place of a file on the branch: two designs can share a folder, and each gets its own copy.
 * @param {Places} places
 * @param {string} file
 */
export function allPlaced(places, file) {
  const ids = places.designs.filter((d) => inside(d.dir, file));
  return [
    ...new Set(
      [undefined, ...ids.map(({ id }) => id)].flatMap(
        (id) => placed(places, file, id) ?? [],
      ),
    ),
  ];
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

/** The config's paths to the map's own data: what the tool reads and writes as the map's. */
const OWN = [
  ...["features.file", "project", "reference", "plan", "pmData", "rules"],
  ...["heal", "snapshot", "changelog", "syncFile", "historyDir", "checks"],
  ...["issues", "parity", "cache", "out", "page", "runtimeDir"],
  "canvases.runtime",
];
/** Where the tool keeps what a config does not name. */
export const USUAL = {
  ...{ rules: "bindings.json", heal: "heal.json", changelog: "changelog.json" },
  ...{ snapshot: "pm-snapshot.json", syncFile: "sync.json" },
  historyDir: "history",
};
/** And those to what the map is made from: the code, the documents, saved screens. */
const SOURCES = [
  ...["checklist", "runs", "tests.path", "parity", "evidence.root"],
  ...["app.code", "app.ui"],
].map((key) => `import.${key}`);
const PATHS = new Set([...OWN, ...SOURCES]);
/** @typedef {{ key: string, value: string, id?: string, own: boolean }} ConfigPath  own: of the map's own data */

/** The paths a config names, each with its key. @param {WorkspaceConfig} cfg @returns {ConfigPath[]} */
export function pathsIn(cfg) {
  /** @type {ConfigPath[]} */
  const out = [];
  each(cfg, (value, key, id) => {
    if (PATHS.has(key)) out.push({ key, value, id, own: OWN.includes(key) });
    return value;
  });
  return out;
}

/**
 * A config with each of its texts replaced.
 * @param {WorkspaceConfig} cfg
 * @param {(value: string, key: string, id?: string) => string} change  key: the keys that lead to the text, without the
 *   places in a list; id: of the design it is said of
 * @returns {Record<string, unknown>}
 */
function each({ __dir, __file, __moved, ...said }, change) {
  /** @param {unknown} value @param {string} key @param {string} [id] @returns {unknown} */
  const walk = (value, key, id) => {
    if (typeof value === "string") return change(value, key, id);
    if (Array.isArray(value))
      return value.map((v) => walk(v, key, key === "canvases" ? v?.id : id));
    if (!value || typeof value !== "object") return value;
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [
        k,
        walk(v, key ? `${key}.${k}` : k, id),
      ]),
    );
  };
  return /** @type {Record<string, unknown>} */ (walk(said, ""));
}

/** The parts of a config in which the tool knows every key: what is not a path there only looks like one. */
const KNOWN = /^(features|import|canvases|skipDesigns)\b/;
/** A path that leaves the folder it is written in. */
const LEAVES = /^\.\.([\\/]|$)/;

/**
 * The config for the branch: every path into the map, a design or the tool leads to its new place; every other value is
 * as it was.
 * @param {WorkspaceConfig} cfg
 * @param {Places} places
 */
export const movedConfig = (cfg, places) =>
  each(cfg, (value, key, id) => {
    if (key === "$schema") return schemaFrom(value, "config.json");
    if (key === "canvases.dir") return `design/${id}`;
    const leaves = LEAVES.test(value) || path.isAbsolute(value);
    if (!PATHS.has(key) && (KNOWN.test(key) || !leaves)) return value;
    const to = placed(places, path.resolve(places.map, value), id);
    // Also one that does not leave the folder: a design in it goes to a place of its own.
    return to === null || to === path.posix.normalize(value)
      ? value
      : to || ".";
  });

/**
 * The config of the old map with some of its folders read from copies.
 * @param {WorkspaceConfig} cfg
 * @param {Places} places
 * @param {Map<string, string>} copies  by the real path of the folder
 * @returns {WorkspaceConfig}
 */
export const readFrom = (cfg, places, copies) => ({
  ...cfg,
  ...each({ ...USUAL, ...cfg }, (value, key, id) => {
    if (key !== "canvases.dir" && !PATHS.has(key)) return value;
    const file = path.resolve(places.map, value);
    const at = nearest(places, file, id);
    const copy = at && copies.get(real(at.dir));
    return copy ? path.join(copy, path.relative(at.dir, file)) : value;
  }),
});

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
