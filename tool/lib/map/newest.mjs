// @ts-check
// Whether the last build is of the newest map and code, and what keeps the map from being published. Everybody sees the
// published page: one made of edits nobody saved, or of whatever branch a checkout had out, would replace a newer one.

import fs from "node:fs";
import path from "node:path";
import { rel } from "../canvas.mjs";
import { commitOf, repositoryOf } from "../git.mjs";
import { MAP_DIR, evidenceRoot, inside } from "../paths.mjs";
import { holds, refOf, resolveRef } from "../ref.mjs";
import { changes, treeOf } from "./files.mjs";
import { mapAt } from "./folder.mjs";
import { standing } from "./forward.mjs";
import { FETCHED_REF, MAP_BRANCH, gitLine, idOf, words } from "./git.mjs";
import { nameOf } from "./merge-commits.mjs";
import { isGenerated } from "./merge-records.mjs";
import { saveCommand } from "./save-text.mjs";
import { stoppedHere, unsavedRef } from "./unsaved.mjs";

/** @typedef {import("../types.js").WorkspaceConfig} WorkspaceConfig */

/** The repository the config's branches are looked for in, the one a build reads. @param {WorkspaceConfig} cfg */
function repoOf(cfg) {
  const app = cfg.import?.app?.code;
  const code = Array.isArray(app) ? app.map((p) => rel(cfg, p)) : [];
  const root = evidenceRoot(cfg) || path.resolve(cfg.__dir);
  return repositoryOf(code.length ? code : [root])?.root || "";
}

/** The branches the map is read from, and the repository they are in, or "". @param {WorkspaceConfig} cfg */
export function codeOf(cfg) {
  const { branches } = /** @type {{ branches?: unknown }} */ (
    cfg.import?.app || {}
  );
  const more = Array.isArray(branches) ? branches.map(String) : [];
  return { root: repoOf(cfg), refs: [refOf(cfg), ...more].filter(Boolean) };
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

/** What a build is about to read. @param {WorkspaceConfig} cfg @returns {{ map: string, code: string }} */
export function builtFrom(cfg) {
  const code = codeCommits(cfg);
  try {
    return { map: treeOf(path.resolve(cfg.__dir)), code };
  } catch {
    return { map: "", code }; // no note is written then
  }
}

/**
 * The map after a build: with the files that the build itself changed, but not with an edit that came while it ran. That
 * may not be in the page.
 * @param {WorkspaceConfig} cfg
 * @param {string} before
 */
function mapBuilt(cfg, before) {
  const dir = path.resolve(cfg.__dir);
  const after = treeOf(dir);
  const own = ["heal", "out", "cache"].flatMap((key) => {
    const name = cfg[/** @type {"heal" | "out" | "cache"} */ (key)];
    return name ? [rel(cfg, name)] : [];
  });
  const edited = changes(dir, "diff-tree", before, after).some((c) => {
    const name = nameOf(c.file);
    const at = path.join(dir, name);
    return !isGenerated(name) && !own.some((place) => inside(place, at));
  });
  return edited ? before : after;
}

/**
 * Notes what a build was made from, once it has written everything.
 * @param {WorkspaceConfig} cfg
 * @param {string} file  its build.json
 * @param {{ map: string, code: string }} before  what `builtFrom` said before the build
 */
export function noteBuilt(cfg, file, before) {
  try {
    const from = { ...before, map: mapBuilt(cfg, before.map) };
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

/** What in the folder is not saved, for people; "" when it is as its commit has it. @param {string} dir @param {string} tree */
function editsIn(dir, tree) {
  if (tree === idOf(dir, `${commitOf(dir, "HEAD")}^{tree}`)) return "";
  return stoppedHere(dir)
    ? "1 save stopped, and its edits are not on the map's branch: `save` again says what is in the way"
    : `${MAP_DIR}/ has unsaved edits: \`save "<what changed>"\` saves them`;
}

/**
 * The saves of another computer that were fetched and are not on the branch here, for people; "" without any. What
 * nobody has fetched cannot be known.
 * @param {string} dir
 * @param {string} tip  the branch's commit
 */
function notFetched(dir, tip) {
  const fetched = commitOf(dir, FETCHED_REF);
  if (!fetched || holds(dir, fetched, tip) || mapAt(dir, fetched) === "no")
    return "";
  const top = path.dirname(dir);
  const said = `the map of origin has saves that the branch ${MAP_BRANCH} here lacks`;
  if (holds(dir, tip, fetched))
    return `${said}: ${gitLine(top, `fetch origin ${MAP_BRANCH}:${MAP_BRANCH}`)} brings them`;
  // Git refuses that fetch. As a save that stopped, they are put together record by record.
  const kept = gitLine(
    top,
    `update-ref ${unsavedRef("origin")} ${FETCHED_REF}`,
  );
  const save = saveCommand(dir, "saves of another computer", [
    "--from",
    "origin",
  ]);
  return `${said}, and the other way round: ${kept.slice(0, -1)} && ${save}\` puts them together`;
}

/** Why the map must not be published as it is in this folder, "" when it may. @param {WorkspaceConfig} cfg @param {string} edits */
function holdOf(cfg, edits) {
  const said = namesNoBranch(cfg) || edits;
  if (said) return said;
  const { head, tip, why } = standing(path.resolve(cfg.__dir));
  if (why) return why;
  return head === tip
    ? notFetched(path.resolve(cfg.__dir), tip)
    : `${MAP_DIR}/ is behind the branch ${MAP_BRANCH}: \`where --checkout\` moves it forward`;
}

/**
 * For `where --json`, of a map that is open here.
 * @param {string} dir  its folder
 * @param {() => WorkspaceConfig} load
 * @returns {{ build: "none" | "current" | "old", hold: string, edits: string }}  edits: said also when `hold` names
 *   something else, or the config is half-typed
 */
export function newest(dir, load) {
  /** @type {string | undefined} */
  let edits;
  try {
    const tree = treeOf(dir);
    edits = editsIn(dir, tree);
    const cfg = load();
    return { build: buildState(cfg, tree), hold: holdOf(cfg, edits), edits };
  } catch (e) {
    const hold = `what is in ${MAP_DIR}/ cannot be compared with its branch: ${words(e)}`;
    return { build: "old", hold, edits: edits ?? hold };
  }
}
