// @ts-check
// Whether all of a map goes to its branch: what its config keeps somewhere else, what a person has in the project's copy
// of the tool, and, once the first commit is made, every file of the old folders against it.

import fs from "node:fs";
import path from "node:path";
import { sha256 } from "../build.mjs";
import { rel } from "../canvas.mjs";
import { gitBytes } from "../git.mjs";
import { TOOL_DIR, inside } from "../paths.mjs";
import { isOfTool, localEdits, ownedFiles } from "../setup.mjs";
import { quoted, real, several, words } from "./git.mjs";
import { blobId, converted } from "./move-bytes.mjs";
import {
  configOf,
  isData,
  latin1,
  leftOut,
  listed,
  rewrites,
  toolFiles,
  utf8,
} from "./move-files.mjs";
import {
  USUAL,
  allPlaced,
  movedData,
  pathsIn,
  placed,
} from "./move-places.mjs";

/** @typedef {import("../types.js").WorkspaceConfig} WorkspaceConfig */
/** @typedef {import("./move-places.mjs").Places} Places */

/** What every build makes again: whoever has it behind a link of their own can keep it there. */
const REBUILT = ["cache", "out"];

/** Where a path really leads, also to what is not there yet. @param {string} file @returns {string} */
const leadsTo = (file) =>
  fs.existsSync(file) || path.dirname(file) === file
    ? real(file)
    : path.join(leadsTo(path.dirname(file)), path.basename(file));

/**
 * The map's own data that is not in its folder, nor in a design's or the tool's: the branch would not have it, and the
 * tool would go on writing it into the code.
 * @param {WorkspaceConfig} cfg
 * @param {string} top
 * @param {Places} places
 */
export function outsideData(cfg, top, places) {
  const data = [
    ...pathsIn({ ...USUAL, ...cfg }).filter(({ own }) => own),
    { key: "log", value: "log", id: "" },
  ];
  const away = data.flatMap(({ key, value, id }) => {
    const file = rel(cfg, value);
    // Also through a link that leads out of the folder.
    const ends = REBUILT.includes(key) ? [file] : [file, leadsTo(file)];
    const lost = ends.find((f) => placed(places, f, id) === null);
    return lost ? `${key}: ${path.relative(top, lost)}` : [];
  });
  const map = path.relative(top, places.map);
  return away.length
    ? [
        `the map keeps data of its own outside ${map}/, and it would stay in the code (${away.join(", ")}). Put them in ${map}/, set their paths in config.json, and commit that`,
      ]
    : [];
}

/** What Git has of some folders, each file by its name in the code. @param {string} top @param {string[]} dirs */
const inIndex = (top, dirs) =>
  listed(top, ["ls-files", "--stage"], dirs).map((line) => {
    const [, id, from] = /^\d+ (\w+) \d\t([^]+)$/.exec(line) || [];
    return { id, from };
  });

/**
 * A person's files and edits in a copy of the tool, by their names in the code.
 * @param {string} top
 * @param {string} dir
 * @returns {{ files: string[], edits: string[] }}
 */
function ownInTool(top, dir) {
  if (!inside(top, dir)) return { files: [], edits: [] };
  const ours = toolFiles();
  const theirs = ownedFiles(dir);
  const all = inIndex(top, [dir]).map(({ id, from }) => {
    const name = path.relative(dir, path.join(top, utf8(from)));
    return { id, from, name: name.split(path.sep).join("/") };
  });
  // Line ends that Git gave a file are no edit of it.
  const kept = converted(
    top,
    all.filter(({ name }) => theirs[name]),
  );
  for (const { from, name } of all) {
    const blob = kept.get(from);
    if (blob) theirs[name] = sha256(blob);
  }
  const edited = real(dir) === real(TOOL_DIR) ? [] : localEdits(dir, theirs);
  const named = (/** @type {(name: string) => boolean} */ is) =>
    all.filter(({ name }) => is(name)).map(({ from }) => utf8(from));
  return {
    files: named(
      (name) => path.basename(name) !== ".DS_Store" && !isOfTool(name),
    ),
    edits: named(
      (name) =>
        isOfTool(name) && edited.includes(name) && theirs[name] !== ours[name],
    ),
  };
}

/**
 * How a project's copy of the tool becomes this one again. This copy has to do it: one never replaces itself.
 * @param {string} dir
 */
function replacing(dir) {
  const root = path.dirname(path.dirname(dir));
  if (path.join(root, "tools", "feature-bind") !== dir)
    return `put the files of ${TOOL_DIR} there`;
  const at = real(root) === real(".") ? [] : [path.relative(".", root)];
  const line = ["node", path.join(TOOL_DIR, "bind.mjs"), "upgrade", ...at];
  return `run \`${line.map(quoted).join(" ")} --force\``;
}

/** What of a person's is in the project's copy of the tool. @param {string} top @param {Places} places */
export const ownTool = (top, { tools }) =>
  tools.flatMap((dir) => {
    const name = `the project's copy of the tool, ${path.relative(top, dir)}/,`;
    try {
      const { files, edits } = ownInTool(top, dir);
      return [
        files.length
          ? `${name} has files of its own, and the branch gets the tool without them: ${several(files)}. Take them out of that folder by hand, and commit that`
          : "",
        edits.length
          ? `${name} was edited, and the branch gets the tool without that: ${several(edits)}. Keep what you need of it somewhere else, ${replacing(dir)}, and commit that`
          : "",
      ].filter(Boolean);
    } catch (e) {
      // The words are those of `upgrade`, and so is the option they name.
      const [why, next = ""] = words(e).split("; ");
      if (/^remove it/.test(next))
        return [
          `${name} cannot be checked: ${why}. Remove it, and commit that`,
        ];
      if (!/--force/.test(next)) return [words(e)];
      return [
        `${name} cannot be checked for edits: ${why}. Keep what you need of that folder somewhere else, ${replacing(dir)}, and commit that`,
      ];
    }
  });

/**
 * Every file of the old folders that the first commit does not have as Git or the disk has it, and that is not one of
 * those the move leaves out or writes anew on purpose. It does not go by the list the commit was made from.
 * @param {WorkspaceConfig} cfg
 * @param {string} top
 * @param {Places} places
 * @param {string} first
 */
export function notArrived(cfg, top, places, first) {
  const has = new Map(
    gitBytes(top, ["ls-tree", "-r", "-z", "--full-tree", first])
      .toString("latin1")
      .split("\0")
      .map((line) => {
        const [, id, to] = /^\d+ \w+ (\w+)\t([^]+)$/.exec(line) || [];
        return [utf8(to || ""), id];
      }),
  );
  const stays = leftOut(cfg);
  /** @param {string} file @param {string} to */
  const onPurpose = (file, to) =>
    [configOf(cfg), path.join(places.map, ".gitignore")].includes(file) ||
    stays(to) ||
    rewrites({ to }) ||
    (to.startsWith("tool/") && isOfTool(to.slice("tool/".length)));
  /** @param {string} id @param {string} from @param {string} to */
  const arrived = (id, from, to) => {
    const now = has.get(to);
    if (!now || now === id) return !!now;
    const at = Buffer.from(`${latin1(top)}/${from}`, "latin1");
    if (!fs.lstatSync(at).isFile()) return false;
    const disk = fs.readFileSync(at);
    if (now === blobId(disk, id)) return true;
    return (
      isData(to) &&
      [disk, gitBytes(top, ["cat-file", "blob", id])]
        .map((old) => Buffer.from(movedData(old.toString(), to)))
        .some((moved) => now === blobId(moved, id))
    );
  };
  const dirs = [places.map, ...places.designs.map((d) => d.dir)];
  const tools = places.tools.filter((dir) => inside(top, dir));
  return inIndex(top, [...new Set([...dirs, ...tools])])
    .map(({ id, from }) => {
      const file = path.join(top, utf8(from));
      const lost = allPlaced(places, file).some(
        (to) => !onPurpose(file, to) && !arrived(id, from, to),
      );
      return lost ? utf8(from) : "";
    })
    .filter(Boolean);
}
