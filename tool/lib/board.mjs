// @ts-check
// Assemble a board with its binding rules and local assets.

import fs from "node:fs";
import path from "node:path";
import {
  boundElements,
  localAssets,
  scriptBindings,
  scriptWithKeys,
  withKeys,
} from "./html.mjs";
import { elementPrint, shortHash } from "./fingerprint.mjs";
import { boundSource, readBoard } from "./rules.mjs";

/** @typedef {import("./types.js").LoadedCanvas} LoadedCanvas */
/** @typedef {import("./types.js").LoadedBoard} LoadedBoard */
/** @typedef {import("./types.js").CollectBoardOptions} CollectBoardOptions */
/** @typedef {import("./types.js").CollectBoardResult} CollectBoardResult */
/** @typedef {import("./types.js").BoardRecord} BoardRecord */
/** @typedef {import("./types.js").ScriptAsset} ScriptAsset */

/**
 * Everything bound on one board, and (with build) the self-contained HTML the viewer renders:
 * data-fb-key on each binding, and for plain HTML boards the local CSS and JS inlined.
 * @param {LoadedCanvas} canvas
 * @param {LoadedBoard} board
 * @param {CollectBoardOptions} [options]
 * @returns {CollectBoardResult}
 */
export function collectBoard(
  canvas,
  board,
  { build = false, ctx = null, src: override = null } = {},
) {
  const src =
    override != null
      ? override
      : boundSource(
          canvas,
          board.path,
          ctx,
          board.image ? readBoard(canvas, board) : null,
        );
  /** @type {Array<{tokens: Array<{id: string, step?: number | null, variant?: string}>, label: string, note: string, do?: string, view?: string, tag: string, sig: string}>} */
  /** @type {BoardRecord[]} */
  const records = boundElements(src).map((x) => ({
    tokens: x.tokens,
    label: x.label,
    note: x.note,
    do: x.do,
    view: x.view,
    tag: x.tag,
    sig: elementPrint(src, x.el),
  }));
  /** @type {ScriptAsset[]} */
  const scripts = [];
  if (canvas.kind === "html") {
    for (const asset of localAssets(src, path.dirname(board.path))) {
      if (asset.kind !== "js" || !fs.existsSync(asset.path)) continue;
      const js = boundSource(canvas, asset.path, ctx);
      const list = scriptBindings(js);
      scripts.push({ path: asset.path, js, list, first: records.length });
      list.forEach((b) =>
        records.push({
          tokens: b.tokens,
          label: b.label,
          note: b.note,
          do: b.do,
          tag: b.tag,
          sig: shortHash(b.tag + "\u0001" + b.label),
        }),
      );
    }
  }
  if (!build) return { records };
  let html = withKeys(src);
  if (canvas.kind === "html") {
    const assets = localAssets(html, path.dirname(board.path));
    for (const asset of assets.reverse()) {
      if (!fs.existsSync(asset.path))
        throw new Error(
          `${board.file}: missing ${path.relative(process.cwd(), asset.path)}`,
        );
      let body;
      if (asset.kind === "css")
        body = "<style>\n" + fs.readFileSync(asset.path, "utf8") + "\n</style>";
      else {
        const s = scripts.find((x) => x.path === asset.path);
        const js = s
          ? scriptWithKeys(s.js, s.list, s.first)
          : fs.readFileSync(asset.path, "utf8");
        body =
          "<script>\n" +
          js.replace(/<\/script/gi, "<\\/script") +
          "\n</script>";
      }
      html = html.slice(0, asset.el.start) + body + html.slice(asset.el.end);
    }
  }
  return { records, html };
}
