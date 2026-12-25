// @ts-check
// What keeps a map from being moved out of the code: each reason in one line, with what to do about it. All of them are
// looked for, and only looked for: nothing is changed here.

import fs from "node:fs";
import path from "node:path";
import { deps } from "../build.mjs";
import { commitOf, git } from "../git.mjs";
import { MAP_DIR, MARKER, inside } from "../paths.mjs";
import { VERSION, compareVersions, versionAt } from "../setup.mjs";
import { INLINE } from "./bounds.mjs";
import { trackedBy } from "./checkout.mjs";
import { mapAt, restoring } from "./folder.mjs";
import {
  FETCHED_REF,
  MAP_BRANCH,
  MAP_REF,
  gitLine,
  quoted,
  several,
  words,
} from "./git.mjs";
import { LINK, leftOut, listed, toolFiles, utf8 } from "./move-files.mjs";
import { pathsIn, placed } from "./move-places.mjs";
import { halfMoved } from "./move-started.mjs";
import { lockedAway, placeOf } from "./place.mjs";

/** @typedef {import("../types.js").WorkspaceConfig} WorkspaceConfig */
/** @typedef {import("./move-files.mjs").MapFile} MapFile */
/** @typedef {import("./move-places.mjs").Places} Places */

/** Branches that leave no room for the map's own. @param {string} top */
function branchesBelow(top) {
  const found = git(top, [
    "for-each-ref",
    "--format=%(refname)",
    `${MAP_REF}/`,
    `${FETCHED_REF}/`,
  ]);
  return found
    .split("\n")
    .filter(Boolean)
    .map((ref) => {
      const own = ref.startsWith("refs/heads/");
      const name = ref.replace(/^refs\/(heads|remotes\/origin)\//, "");
      return own
        ? `Git cannot have a branch ${MAP_BRANCH} beside the branch ${name}: rename that one, ${gitLine(top, `branch -m ${quoted(name)} <new name>`)}`
        : `origin has the branch ${name}, so a branch ${MAP_BRANCH} could not be pushed there: rename that one on origin, then ${gitLine(top, "fetch --prune origin")}`;
    });
}

/** A branch of that name, here or fetched, or one that was deleted. @param {string} top @returns {string[]} */
function branchThere(top) {
  const own = commitOf(top, MAP_REF);
  const tip = own || commitOf(top, FETCHED_REF);
  if (!tip)
    return [restoring(top) || halfMoved(top)?.text || ""].filter(Boolean);
  const where = own ? "this repository" : "origin";
  return [
    mapAt(top, tip) === "no"
      ? `${where} already has a branch ${MAP_BRANCH}, and it is not a map: rename it first`
      : `the map already has a branch of its own, ${MAP_BRANCH}, in ${where}: \`where --checkout\` opens it in ${MAP_DIR}/`,
  ];
}

/** What is in the place of the map's folder. @param {string} top @param {string} common */
function folderThere(top, common) {
  const dir = path.join(top, MAP_DIR);
  const { place, whose } = placeOf(dir, common);
  if (place !== "free")
    return `there is a ${MAP_DIR} in the project already${whose ? `, and Git keeps it for ${whose}` : ""}: move it away, the map is opened there`;
  return lockedAway(dir, common)
    ? `${dir} is gone, and somebody locked it in Git: ${gitLine(top, `worktree unlock ${quoted(dir)}`)}`
    : "";
}

/** Whether the branch and its folder can be made. @param {string} top @param {string} common @returns {string[]} */
export function branchStops(top, common) {
  const there = branchThere(top);
  const tracked = trackedBy(top);
  return [
    ...there,
    ...branchesBelow(top),
    ...(tracked.near ? [tracked.note] : []),
    // A map that has a branch has its folder, too.
    ...(there.length ? [] : [folderThere(top, common)].filter(Boolean)),
  ];
}

/** Design folders and names that cannot become `design/<canvas id>`. @param {string} top @param {Places} places */
export function designStops(top, { map, designs }) {
  /** @type {string[]} */
  const out = [];
  const names = new Set();
  for (const { id, dir } of designs) {
    const near = path.relative(top, dir) || ".";
    if (!id || /[\\/:*?"<>|\x00-\x1f]|^\.|[. ]$/.test(id))
      out.push(
        `the design "${id}" becomes a folder of that name, and it cannot be one: give it another id in config.json`,
      );
    if (names.has(id.toLowerCase()))
      out.push(`two designs are called "${id}": give one another id`);
    names.add(id.toLowerCase());
    if (!inside(top, dir))
      out.push(
        `the folder of the design "${id}" is outside the repository: ${dir}. Move it in and commit it`,
      );
    else if (!fs.existsSync(dir))
      out.push(`the folder of the design "${id}" is not there: ${near}`);
    else if (inside(dir, map))
      out.push(
        `the folder of the design "${id}" holds more than the design: ${near}. Give the design a folder of its own`,
      );
    else if (!listed(top, ["ls-files"], [dir]).length)
      out.push(
        `the folder of the design "${id}" is not in Git: ${near}. Commit it${isIgnored(top, dir) ? ", a .gitignore leaves it out now" : ""}`,
      );
  }
  return out;
}

/** @param {string} top @param {string} dir */
function isIgnored(top, dir) {
  try {
    git(top, ["check-ignore", "--quiet", path.relative(top, dir)]);
    return true;
  } catch {
    return false;
  }
}

/**
 * What is not committed yet in the folders that move, and would go to the branch.
 * @param {WorkspaceConfig} cfg
 * @param {string} top
 * @param {Places} places
 */
export function uncommitted(cfg, top, places) {
  const { map, designs } = places;
  const stays = leftOut(cfg);
  const names = listed(
    top,
    ["status", "--porcelain", "--untracked-files=all", "--no-renames"],
    [map, ...designs.map((d) => d.dir), path.join(top, MARKER)],
  )
    .map((line) => utf8(line.slice(3)))
    .filter((name) => !stays(placed(places, path.join(top, name)) || ""));
  return names.length
    ? [
        `not committed yet: ${several(names)}. The branch is made from the last committed map: commit that first, or undo it`,
      ]
    : [];
}

/** Files that Git has in a way that cannot be taken over. @param {string} top @param {Places} places @param {MapFile[]} files */
export function fileStops(top, places, files) {
  /** @type {string[]} */
  const out = [];
  /** @param {string[]} names @param {(names: string) => string} say */
  const stop = (names, say) => {
    if (names.length) out.push(say(several(names.map(utf8))));
  };
  stop(
    files.filter((f) => f.flag !== "H").map((f) => f.from),
    (names) =>
      `Git does not look at the file here, so its last edits may be missing: ${names}. Undo that: git update-index --no-assume-unchanged, --no-skip-worktree, or git sparse-checkout disable`,
  );
  stop(
    files.filter((f) => f.mode === "160000").map((f) => f.from),
    (names) => `a repository of its own (a submodule): ${names}`,
  );
  /** @type {Set<string>} */
  const seen = new Set();
  const twice = files.filter(({ to }) => {
    const key = to.toLowerCase();
    const own = /^(tool|\.feature-map\.json|\.git)(\/|$)/.test(key);
    if (own || seen.has(key)) return true;
    seen.add(key);
    return false;
  });
  stop(
    twice.map((f) => f.from),
    (names) =>
      `the branch has something else in that place: ${names}. Rename it`,
  );
  const links = files.filter((f) => f.mode === LINK);
  stop(
    links.filter((f) => linkOf(top, places, f).to === null).map((f) => f.from),
    (names) =>
      `a link out of the map, which one on a branch of its own cannot have: ${names}. Put the file itself there, or remove the link`,
  );
  stop(
    links.filter((f) => leadsAway(top, places, f)).map((f) => f.from),
    (names) =>
      `a link that would lead somewhere else from the branch: ${names}. Put the file itself there`,
  );
  return out;
}

/**
 * What a link says, and what that is on the branch: null when it leads out of the map.
 * @param {string} top @param {Places} places @param {MapFile} link
 */
function linkOf(top, places, { id, from, to }) {
  const said = git(top, ["cat-file", "blob", id]);
  const old = path.resolve(path.dirname(path.join(top, utf8(from))), said);
  const design = /^design\/([^/]+)\//.exec(utf8(to))?.[1];
  return { said, to: placed(places, old, design) };
}

/** Whether a link means something else in its new place. @param {string} top @param {Places} places @param {MapFile} link */
function leadsAway(top, places, link) {
  const { said, to } = linkOf(top, places, link);
  const dir = path.join(top, MAP_DIR);
  return (
    to !== null &&
    path.resolve(path.dirname(path.join(dir, utf8(link.to))), said) !==
      path.join(dir, to)
  );
}

/** What a design uses beside its own folder: it would not be found from the new place. @param {WorkspaceConfig} cfg */
export function outsideDesigns(cfg) {
  /** @type {string[]} */
  const out = [];
  for (const { canvas, files } of deps(cfg)) {
    const c = cfg.canvases?.find(({ id }) => id === canvas.id);
    const away = [
      ...files.map((f) => f.abs),
      path.join(canvas.dir, c?.regions || ""),
      path.join(canvas.dir, c?.canvas || ""),
    ].filter((file) => !inside(canvas.dir, file) && fs.existsSync(file));
    if (away.length)
      out.push(
        `the design "${canvas.id}" uses a file outside its folder: ${several(away.map((f) => path.relative(cfg.__dir, f)))}. Put it in that folder`,
      );
  }
  return out;
}

/** What the page's template takes in from outside the map. @param {WorkspaceConfig} cfg @param {Places} places */
export function outsidePage(cfg, places) {
  const page = path.resolve(cfg.__dir, cfg.page || "");
  if (!cfg.page || !fs.existsSync(page)) return []; // the build says so
  const away = [...fs.readFileSync(page, "utf8").matchAll(INLINE)]
    .map(([, to]) => path.resolve(path.dirname(page), to))
    .filter((file) => placed(places, file) === null);
  return away.length
    ? [
        `the page's template takes in what is not of the map: ${several(away.map((f) => path.relative(cfg.__dir, f)))}. Put it beside the template`,
      ]
    : [];
}

/** Whether this copy of the tool can take the place of the project's. @param {WorkspaceConfig} cfg @param {Places} places */
export function toolStops(cfg, places) {
  /** @type {string[]} */
  const out = [];
  for (const dir of places.tools)
    try {
      const has = versionAt(dir);
      if (compareVersions(VERSION, has) < 0)
        out.push(
          `the project has a newer tool, ${has}, and this is ${VERSION}: run the command with ${path.join(dir, "bind.mjs")}`,
        );
    } catch (e) {
      out.push(words(e));
    }
  const has = Object.keys(toolFiles()).map((name) => `tool/${name}`);
  const lost = pathsIn(cfg)
    .filter(({ value, id }) => {
      const to = placed(places, path.resolve(places.map, value), id) || "";
      return (
        to.startsWith("tool/") && !has.some((f) => `${f}/`.startsWith(`${to}/`))
      );
    })
    .map(({ value }) => value);
  if (lost.length)
    out.push(
      `config.json names a file of the tool that this version, ${VERSION}, does not have: ${several(lost)}. Copy it into the map's folder, set its path in config.json, and commit that`,
    );
  return out;
}
