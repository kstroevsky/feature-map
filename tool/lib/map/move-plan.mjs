// @ts-check
// What `branch` would do with a map that is kept in the code, and what keeps it from doing it. Nothing is changed here.

import path from "node:path";
import { commitOf } from "../git.mjs";
import { LAYOUT_VERSION } from "../layout.mjs";
import { MAP_DIR, MARKER, isOwnMap } from "../paths.mjs";
import { strayIds, straySources } from "./bounds.mjs";
import { checkoutOf, trackedBy } from "./checkout.mjs";
import { branchOut, quoted, real } from "./git.mjs";
import { whoSaves } from "./message.mjs";
import { datedAnswers } from "./move-answers.mjs";
import {
  configOf,
  filesOf,
  leftOut,
  listed,
  rewrites,
  utf8,
} from "./move-files.mjs";
import { markerIn, placed, placesOf } from "./move-places.mjs";
import {
  branchStops,
  designStops,
  fileStops,
  outsideDesigns,
  outsidePage,
  toolStops,
  uncommitted,
} from "./move-stops.mjs";
import { halfMoved } from "./move-started.mjs";
import { outsideData, ownTool } from "./move-whole.mjs";

/** @typedef {import("../types.js").WorkspaceConfig} WorkspaceConfig */
/** @typedef {import("./move-files.mjs").MapFile} MapFile */
/** @typedef {import("./move-places.mjs").Places} Places */
/** @typedef {import("./move-text.mjs").Hidden} Hidden */
/**
 * cfg: with the real path of its folder; from: the code's commit; branch: the one it is on, or ""; hidden: files of the
 * map that Git ignores, each with its place on the branch; begun: an earlier run was stopped half-way
 * @typedef {{
 *   cfg: WorkspaceConfig, top: string, common: string, from: string, branch: string,
 *   places: Places, files: MapFile[], hidden: Hidden[], stops: string[], notes: string[], begun: boolean,
 * }} Look
 */

/**
 * The files Git ignores in the folders that move.
 * @param {WorkspaceConfig} cfg
 * @param {string} top
 * @param {Places} places
 * @returns {Hidden[]}
 */
function hiddenIn(cfg, top, places) {
  const stays = leftOut(cfg);
  const args = ["ls-files", "--others", "--ignored", "--exclude-standard"];
  const dirs = [places.map, ...places.designs.map((d) => d.dir)];
  const names = [
    ...new Set(listed(top, [...args, "--directory"], dirs).map(utf8)),
  ];
  // Git also names the folder around an ignored one, when nothing else is in it.
  return names
    .filter(
      (name) =>
        !name.endsWith("/") ||
        !names.some((n) => n !== name && n.startsWith(name)),
    )
    .flatMap((from) => {
      const to = placed(places, path.join(top, from)) || "";
      return stays(to) ? [] : { from, to: from.endsWith("/") ? `${to}/` : to };
    });
}

/** What the map's own place says against it, before anything else is looked at. @param {Look} seen */
function placeStop({ cfg, top, common, from }) {
  const config = configOf(cfg);
  const command = (/** @type {string} */ words) =>
    `\`${words} ${quoted(path.relative(process.cwd(), config))} --write\``;
  if (isOwnMap(cfg))
    return (
      (common && halfMoved(path.dirname(cfg.__dir))?.text) ||
      `this map already has a branch of its own, and ${MAP_DIR}/ is where it is open`
    );
  if (!common) return checkoutOf(cfg.__dir).why;
  if (!from) return "nothing is committed yet: commit the map first";
  if ((cfg.layout || 1) < LAYOUT_VERSION)
    return `the map's files are in an older layout: run ${command("migrate")}, look it through and commit it first`;
  if (path.dirname(cfg.__dir) !== top)
    return `the map has to be in the repository's top folder, or its paths into the code would lead somewhere else from ${MAP_DIR}/. It is in ${path.relative(top, cfg.__dir) || "."}: move it to ${path.join(top, "feature-map")}, set the paths in config.json and ${MARKER} right, and commit it`;
  if (path.basename(cfg.__dir) === MAP_DIR)
    return `the map's folder in the code is called ${MAP_DIR}, and a map on a branch of its own is opened under that name: rename the folder, and commit it`;
  const named = markerIn(top).config;
  if (typeof named !== "string" || real(path.join(top, named)) !== real(config))
    return `${path.join(top, MARKER)} does not name this map: its "config" has to be ${path.relative(top, config)}`;
  return "";
}

/** What a map on a branch of its own may not name, and one in the code may. @param {WorkspaceConfig} cfg */
const namedOutside = (cfg) =>
  [...strayIds(cfg), ...straySources(cfg)].map(
    (said) =>
      `config.json names what a map on a branch of its own may not, a place outside the project or an id that is no plain name: ${said}. Correct it, and commit that`,
  );

/**
 * Looks at the map and all around it.
 * @param {WorkspaceConfig} given
 * @returns {Look}
 */
export function look(given) {
  const cfg = { ...given, __dir: real(given.__dir) };
  const { top, common } = checkoutOf(cfg.__dir);
  /** @type {Look} */
  const seen = {
    ...{ cfg, top, common },
    from: common && commitOf(top, "HEAD"),
    branch: common && branchOut(top).replace(/^refs\/heads\//, ""),
    places: { map: cfg.__dir, designs: [], tools: [], all: [] },
    ...{ files: [], hidden: [], stops: [], notes: [], begun: false },
  };
  const { stops } = seen;
  const wrong = placeStop(seen);
  if (wrong) {
    stops.push(wrong);
    return seen;
  }
  const half = halfMoved(top, common);
  // What an earlier run left here is dealt with before the branch is looked at again.
  seen.begun = !!half?.here && !half.branch;
  if (!seen.begun) stops.push(...branchStops(top, common));
  if (half?.here && half.branch) stops.push(half.text);
  if (!whoSaves(top))
    stops.push(
      `Git does not know who makes the commits: git config user.name "Your Name", and git config user.email "you@example.com"`,
    );
  const places = placesOf(cfg, top);
  seen.places = places;
  const designs = designStops(top, places);
  stops.push(...designs);
  if (designs.length) return seen;
  const files = filesOf(cfg, top, places);
  seen.files = files.filter((f) => !rewrites(f));
  const left = files.filter(rewrites).map((f) => utf8(f.from));
  if (left.length)
    seen.notes.push(
      `the branch keeps every file byte for byte, so what tells Git to change them is not taken: ${left.join(", ")}`,
    );
  seen.hidden = hiddenIn(cfg, top, places);
  stops.push(
    ...new Set([
      ...uncommitted(cfg, top, places),
      ...fileStops(top, places, seen.files),
      ...outsideData(cfg, top, places),
      ...outsideDesigns(cfg),
      ...outsidePage(cfg, places),
      ...namedOutside(cfg),
      ...toolStops(cfg, places),
      ...ownTool(top, places),
    ]),
  );
  const { note } = trackedBy(top);
  if (note && !stops.includes(note)) seen.notes.push(note);
  return seen;
}

/**
 * What `branch --write` would do. left: what is said of the answers that stay as they are.
 * @param {WorkspaceConfig} cfg
 * @returns {{ from: string, files: number, stops: string[], answers: { filled: number, left: string[] } } & { seen: Look }}
 */
export function planMove(cfg) {
  const seen = look(cfg);
  const { from, files, stops } = seen;
  const { filled, left } = stops.length
    ? { filled: 0, left: [] }
    : datedAnswers(seen.cfg, seen.places);
  return {
    ...{ from, files: files.length, stops },
    ...{ answers: { filled, left }, seen },
  };
}
