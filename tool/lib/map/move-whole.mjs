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
import { real, several, words } from "./git.mjs";
import { blobId, converted } from "./move-bytes.mjs";
import {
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

/** A person's files and edits in a copy of the tool, by their names in the code. @param {string} top @param {string} dir */
function ownInTool(top, dir) {
  if (!inside(top, dir)) return [];
  const ours = toolFiles();
  const theirs = ownedFiles(dir);
  const files = inIndex(top, [dir]).map(({ id, from }) => {
    const name = path.relative(dir, path.join(top, utf8(from)));
    return { id, from, name: name.split(path.sep).join("/") };
  });
  // Line ends that Git gave a file are no edit of it.
  const kept = converted(
    top,
    files.filter(({ name }) => theirs[name]),
  );
  for (const { from, name } of files) {
    const blob = kept.get(from);
    if (blob) theirs[name] = sha256(blob);
  }
  const edits = real(dir) === real(TOOL_DIR) ? [] : localEdits(dir, theirs);
  return files
    .filter(
      ({ name }) =>
        path.basename(name) !== ".DS_Store" &&
        (!isOfTool(name) ||
          (edits.includes(name) && theirs[name] !== ours[name])),
    )
    .map(({ from }) => utf8(from));
}

/** What of a person's is in the project's copy of the tool. @param {string} top @param {Places} places */
export function ownTool(top, { tools }) {
  /** @type {string[]} */
  let names;
  try {
    names = tools.flatMap((dir) => ownInTool(top, dir));
  } catch (e) {
    return [words(e)];
  }
  return names.length
    ? [
        `the project's copy of the tool has files or edits of its own, and the branch gets the tool without them: ${several(names)}. Keep what you need of that somewhere else, take the files out of the tool's folder and undo the edits (\`upgrade --force\` does that), and commit it`,
      ]
    : [];
}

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
  const config = path.join(places.map, path.basename(cfg.__file));
  /** @param {string} file @param {string} to */
  const onPurpose = (file, to) =>
    [config, path.join(places.map, ".gitignore")].includes(file) ||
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
