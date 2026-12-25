// @ts-check
// Where the config of a map on a branch of its own may lead. Nobody reviews that branch, and a session builds and
// publishes from it by itself: a path out of the map's folder would put a file of this computer into the page, or write
// over one. What the map is made from is in the code, and may be there; nothing may be outside the project.

import fs from "node:fs";
import path from "node:path";
import { rel } from "../canvas.mjs";
import { localAssets } from "../html.mjs";
import { MAP_DIR, inside, isOwnMap } from "../paths.mjs";
import { real, several } from "./git.mjs";
import { USUAL, pathsIn } from "./move-places.mjs";

/** @typedef {import("../types.js").WorkspaceConfig} WorkspaceConfig */
/** @typedef {import("../types.js").LoadedCanvas} LoadedCanvas */

/** How many links one after the other are followed when what they lead to is not there. */
const LINKS = 40;

/**
 * Where a path really leads, also to what is not there yet: a file written through a link is made where that leads.
 * @param {string} file
 * @param {number} [links]
 * @returns {string}
 */
export function leadsTo(file, links = LINKS) {
  if (fs.existsSync(file)) return real(file);
  const dir = path.dirname(file);
  if (dir === file) return file;
  if (links && fs.lstatSync(file, { throwIfNoEntry: false })?.isSymbolicLink())
    return leadsTo(
      path.resolve(leadsTo(dir, links - 1), fs.readlinkSync(file)),
      links - 1,
    );
  return path.join(leadsTo(dir, links), path.basename(file));
}

/** A canvas id is a file's and a folder's name. @param {WorkspaceConfig} cfg */
export const strayIds = (cfg) =>
  (cfg.canvases || [])
    .filter(({ id }) => !/^(?!\.\.?$)[A-Za-z0-9._-]+$/.test(String(id)))
    .map(
      ({ id }) =>
        `canvases.id: ${JSON.stringify(id)}, where only letters from a to z, digits, ".", "_" and "-" can be`,
    );

/** The code and the documents that are outside the project. @param {WorkspaceConfig} cfg */
export const straySources = (cfg) => {
  const project = real(path.dirname(path.resolve(cfg.__dir)));
  return pathsIn(cfg)
    .filter(({ own }) => !own)
    .filter(({ value }) => !inside(project, leadsTo(rel(cfg, value))))
    .map(({ key, value }) => `${key}: ${value}`);
};

/** The links in the map's folder that lead out of it. @param {string} map @param {string} cache */
function strayLinks(map, cache) {
  /** @type {string[]} */
  const out = [];
  /** @param {string} dir */
  const look = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const file = path.join(dir, e.name);
      if (e.isSymbolicLink()) {
        if (!inside(map, leadsTo(file)))
          out.push(`${path.relative(map, file)} is a link`);
        // The branches that are read are unpacked in the cache, without their links.
      } else if (e.isDirectory() && dir !== cache) look(file);
    }
  };
  look(map);
  return out;
}

/** A line of the page's template that takes in the file it names. */
export const INLINE = /<!--\s*@inline\s+(\S+)\s*-->/g;

/** The files a template takes in from outside the map. @param {string} map @param {string} page @param {string} html */
const strayInlines = (map, page, html) =>
  [...html.matchAll(INLINE)]
    .filter(
      ([, to]) => !inside(map, leadsTo(path.resolve(path.dirname(page), to))),
    )
    .map(([, to]) => `page, @inline: ${to}`);

/** The same at the time of the build: words of the project are in the template by then. @param {WorkspaceConfig} cfg @param {string} page @param {string} html */
export function refuseInlines(cfg, page, html) {
  if (!isOwnMap(cfg)) return;
  const away = strayInlines(real(cfg.__dir), page, html);
  if (away.length) throw new Error(strayText(away));
}

/**
 * What in a map leads where it must not: each named as the config has it. Nothing for a map in the code, which is
 * reviewed with it.
 * @param {WorkspaceConfig} cfg
 * @returns {string[]}
 */
export function stray(cfg) {
  if (!isOwnMap(cfg)) return [];
  const map = real(cfg.__dir);
  const own = [
    ...pathsIn({ ...USUAL, ...cfg }).filter((p) => p.own),
    ...(cfg.canvases || []).map(({ dir }) => ({
      key: "canvases.dir",
      value: String(dir),
    })),
  ]
    .filter(({ value }) => !inside(map, leadsTo(rel(cfg, value))))
    .map(({ key, value }) => `${key}: ${value}`);
  const lists = (cfg.canvases || []).flatMap(
    ({ dir, canvas = "canvas.json", regions = "regions.json" }) => {
      const at = rel(cfg, String(dir));
      if (!inside(map, leadsTo(at))) return []; // said already
      return Object.entries({ canvas, regions })
        .filter(([, file]) => !inside(map, leadsTo(path.join(at, file))))
        .map(([key, file]) => `canvases.${key}: ${file}`);
    },
  );
  const page = cfg.page ? rel(cfg, cfg.page) : "";
  const inlines =
    page && inside(map, leadsTo(page)) && fs.existsSync(page)
      ? strayInlines(map, page, fs.readFileSync(page, "utf8"))
      : [];
  const cache = leadsTo(rel(cfg, cfg.cache || ".cache"));
  return [
    ...strayIds(cfg),
    ...own,
    ...lists,
    ...inlines,
    ...straySources(cfg),
    ...strayLinks(map, cache),
  ];
}

/** @param {string[]} names  of `stray` */
export const strayText = (names) =>
  `${MAP_DIR}/ names something outside the map's folder, or outside the project, so it is not used: ${names.join("; ")}. Correct that in ${MAP_DIR}/, then \`save\``;

/** A design's files are in its folder, as the design has them. @param {WorkspaceConfig} cfg @param {LoadedCanvas[]} canvases */
export function refuseOutside(cfg, canvases) {
  if (!isOwnMap(cfg)) return;
  for (const c of canvases) {
    const dir = leadsTo(c.dir);
    const files = c.boards.flatMap((b) => [
      b.path,
      ...(c.kind === "html" && !b.missing
        ? localAssets(
            fs.readFileSync(b.path, "utf8"),
            path.dirname(b.path),
          ).map((a) => a.path)
        : []),
    ]);
    const away = files.filter((file) => !inside(dir, leadsTo(file)));
    if (away.length)
      throw new Error(
        `the design "${c.id}" uses a file outside its folder: ${several(away.map((f) => path.relative(cfg.__dir, f)))}`,
      );
  }
}
