// @ts-check
// Whether the last build is of the newest map and code, and what keeps the map from being published. Everybody sees the
// published page: one made of edits nobody saved, or of whatever branch a checkout had out, would replace a newer one.

import fs from "node:fs";
import path from "node:path";
import { rel } from "../canvas.mjs";
import { repositoryOf } from "../git.mjs";
import { MAP_DIR, evidenceRoot } from "../paths.mjs";
import { refOf, resolveRef } from "../ref.mjs";
import { treeOf } from "./files.mjs";
import { standing } from "./forward.mjs";
import { MAP_BRANCH, idOf, words } from "./git.mjs";
import { stoppedHere } from "./unsaved.mjs";

/** @typedef {import("../types.js").WorkspaceConfig} WorkspaceConfig */

/** The repository the config's branches are looked for in, the one a build reads. @param {WorkspaceConfig} cfg */
function repoOf(cfg) {
  const app = cfg.import?.app?.code;
  const code = Array.isArray(app) ? app.map((p) => rel(cfg, p)) : [];
  const root = evidenceRoot(cfg) || path.resolve(cfg.__dir);
  return repositoryOf(code.length ? code : [root])?.root || "";
}

/**
 * The commits of the branches the map is read from: that of `import.app.ref`, then of each in `import.app.branches`.
 * One that is not there is a `-`.
 * @param {WorkspaceConfig} cfg
 */
export function codeCommits(cfg) {
  const app = /** @type {{ branches?: unknown } | undefined} */ (
    cfg.import?.app
  );
  const more = Array.isArray(app?.branches) ? app.branches.map(String) : [];
  const root = repoOf(cfg);
  return [refOf(cfg), ...more]
    .map((name) => (root && name && resolveRef(root, name)?.commit) || "-")
    .join(" ");
}

/**
 * Notes what a build was made from, once it has written everything: the map with the files the build itself changed.
 * @param {WorkspaceConfig} cfg
 * @param {string} file  its build.json
 * @param {string} code  what `codeCommits` said before the build: a commit that came since may not be in it
 */
export function noteBuilt(cfg, file, code) {
  try {
    const from = { map: treeOf(path.resolve(cfg.__dir)), code };
    const built = JSON.parse(fs.readFileSync(file, "utf8"));
    fs.writeFileSync(file, JSON.stringify({ ...built, from }, null, 1) + "\n");
  } catch {
    // Without the note the build counts as an old one, and is made again before it is published.
  }
}

/**
 * How the last build stands to the map and the code as they are now.
 * @param {WorkspaceConfig} cfg
 * @param {string} tree  the folder's files
 * @returns {"none" | "current" | "old"}
 */
function buildState(cfg, tree) {
  const file = path.join(rel(cfg, cfg.out || "dist"), "build.json");
  if (!fs.existsSync(file)) return "none";
  try {
    const { from } = JSON.parse(fs.readFileSync(file, "utf8"));
    return from.map === tree && from.code === codeCommits(cfg)
      ? "current"
      : "old";
  } catch {
    return "old"; // cut short, or made before builds noted this
  }
}

/**
 * Why no build of this map is for publishing, "" when it names a branch. A hash, a tag and HEAD are none: the first two
 * never move, and the last is another commit in every checkout.
 * @param {WorkspaceConfig} cfg
 */
export function namesNoBranch(cfg) {
  const ref = refOf(cfg);
  const root = ref && repoOf(cfg);
  const found = root && resolveRef(root, ref);
  if (
    found &&
    ["heads", "remotes"].some(
      (kind) => idOf(root, `refs/${kind}/${found.name}`) === found.commit,
    )
  )
    return "";
  return [
    "import.app.ref names no branch of this repository:",
    `write the one this map is read from into ${MAP_DIR}/config.json, "import": { "app": { "ref": "<branch>" } },`,
    `or for a project without app code "app": { "code": [], "ref": "<branch>" }`,
  ].join(" ");
}

/** Why the map must not be published as it is in this folder, "" when it may. @param {WorkspaceConfig} cfg @param {string} tree */
function holdOf(cfg, tree) {
  const unnamed = namesNoBranch(cfg);
  if (unnamed) return unnamed;
  const dir = path.resolve(cfg.__dir);
  const { head, tip, why } = standing(dir);
  if (tree !== idOf(dir, `${head}^{tree}`))
    return stoppedHere(dir)
      ? "1 save stopped, and its edits are not on the map's branch: `save` again says what is in the way"
      : `${MAP_DIR}/ has unsaved edits: \`save "<what changed>"\` saves them`;
  if (why) return why;
  return head === tip
    ? ""
    : `${MAP_DIR}/ is behind the branch ${MAP_BRANCH}: \`where --checkout\` moves it forward`;
}

/**
 * For `where --json`, of a map that is open here.
 * @param {() => WorkspaceConfig} load
 * @returns {{ build: "none" | "current" | "old", hold: string }}
 */
export function newest(load) {
  try {
    const cfg = load();
    const tree = treeOf(path.resolve(cfg.__dir));
    return { build: buildState(cfg, tree), hold: holdOf(cfg, tree) };
  } catch (e) {
    return {
      build: "old",
      hold: `what is in ${MAP_DIR}/ cannot be compared with its branch: ${words(e)}`,
    };
  }
}
