// @ts-check
// Resolve project paths and load canvas manifests independently of binding rules.

import fs from "node:fs";
import path from "node:path";
import { readMarks } from "./marks.mjs";

/** @typedef {import("./types.js").WorkspacePathConfig} WorkspacePathConfig */
/** @typedef {import("./types.js").WorkspaceConfig} WorkspaceConfig */
/** @typedef {import("./types.js").CanvasConfig} CanvasConfig */
/** @typedef {import("./types.js").LoadedCanvas} LoadedCanvas */
/** @typedef {import("./types.js").LoadedBoard} LoadedBoard */
/** @typedef {import("./types.js").LoadedBoardDraft} LoadedBoardDraft */
/** @typedef {import("./types.js").ImageRegionSpec} ImageRegionSpec */
/** @typedef {import("./types.js").CanvasManifest} CanvasManifest */

/** @param {WorkspacePathConfig} cfg @param {string} p */
export const rel = (cfg, p) => path.resolve(cfg.__dir, p);

/** @param {WorkspaceConfig} cfg @param {CanvasConfig} c @returns {LoadedCanvas} */
export function loadCanvas(cfg, c) {
  const dir = rel(cfg, c.dir);
  /** @type {LoadedBoardDraft[]} */
  let boards;
  /** @type {ReturnType<typeof readMarks> | null} */
  let marks = null;
  const cj = path.join(dir, c.canvas || "canvas.json");
  const explicit =
    Array.isArray(c.boards) &&
    c.boards.length &&
    typeof c.boards[0] === "object";
  if (c.kind === "images") {
    // Screenshots: regions.json names each image's size and regions ({ "<image>": { title, w, h, regions: [{ id, label, x, y, w, h }] } }).
    const rf = path.join(dir, c.regions || "regions.json"),
      /** @type {Record<string, ImageRegionSpec>} */
      spec = fs.existsSync(rf) ? JSON.parse(fs.readFileSync(rf, "utf8")) : {};
    boards = Object.entries(spec).map(([file, v]) => ({
      file,
      title: v.title || file,
      w: v.w || 1170,
      h: v.h || 2532,
      image: true,
      regions: v.regions || [],
    }));
  } else if (explicit) {
    const configuredBoards = /** @type {import("./types.js").BoardConfig[]} */ (
      c.boards
    );
    boards = configuredBoards.map((b) => ({
      file: b.file,
      title: b.title || b.file,
      w: b.w || 1440,
      h: b.h || 900,
      live: !!b.live,
      views: b.views || undefined,
    }));
  } else if (fs.existsSync(cj)) {
    /** @type {CanvasManifest} */
    const j = JSON.parse(fs.readFileSync(cj, "utf8"));
    const manifestBoards = j.boards || {};
    const order = j.order || Object.keys(manifestBoards);
    marks = readMarks(j, c.marks);
    const { standings } = marks;
    boards = order.map((f) => {
      const board = manifestBoards[f];
      return {
        file: f,
        title: board?.title || f,
        w: board?.w || 1440,
        h: board?.h || 900,
        ...(standings[f] ? { standing: standings[f] } : {}),
      };
    });
  } else {
    boards = fs
      .readdirSync(dir)
      .filter((f) => /\.html$/.test(f))
      .sort()
      .map((f) => ({
        file: f,
        title: f.replace(/(\.dc)?\.html$/, ""),
        w: 1440,
        h: 900,
      }));
  }
  const configuredBoardFiles = c.boards;
  if (configuredBoardFiles && !explicit)
    boards = boards.filter((b) => configuredBoardFiles.includes(b.file));
  for (const b of boards) {
    b.path = path.join(dir, b.file);
    b.missing = !fs.existsSync(b.path);
  }
  const loadedBoards = /** @type {LoadedBoard[]} */ (boards);
  const kind =
    c.kind || (boards.every((b) => /\.dc\.html$/.test(b.file)) ? "dc" : "html");
  return {
    id: c.id,
    title: c.title || c.id,
    url: c.url || "",
    kind,
    dir,
    clearStorage: c.clearStorage || [],
    runtime: c.runtime ? rel(cfg, c.runtime) : null,
    boards: loadedBoards,
    notes: marks ? marks.notes : [],
    unknownMarks: marks ? marks.unknown : [],
  };
}
