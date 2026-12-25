// @ts-check
// Which code the map is made from: the branch the config names, which copy of that branch, and where the files the
// config names are in it. What the project holds follows that branch; the map's own folder does not.

import fs from "node:fs";
import path from "node:path";
import { rel } from "./canvas.mjs";
import { commitOf, git } from "./git.mjs";
import { inside } from "./paths.mjs";

/** @typedef {import("./types.js").WorkspaceConfig} WorkspaceConfig */
/** @typedef {import("./types.js").CodeView} CodeView */
/** @typedef {NonNullable<WorkspaceConfig["import"]>} Import */

/** The branch the map describes, or "" for the checkout; the app check need not be set up. @param {WorkspaceConfig} cfg */
export function refOf(cfg) {
  const ref = cfg.import?.app?.ref;
  return typeof ref === "string" ? ref : "";
}

/** What `doctor` and the build say about `import.app.branches` with no `ref` beside it. */
export const NO_MAIN_LINE =
  "import.app.branches lists the other branches the product is being built on: name the main line in import.app.ref";

/** Whether a commit is in the history of another. @param {string} root @param {string} commit @param {string} holder */
export function holds(root, commit, holder) {
  try {
    git(root, ["merge-base", "--is-ancestor", commit, holder]);
    return true;
  } catch {
    return false;
  }
}

/**
 * The commit a name stands for. A branch may be here and, fetched, as `origin/` has it: the copy that holds the other
 * is read, and the remote one when they have parted.
 * @param {string} root  a folder of the repository
 * @param {string} ref
 * @returns {{ commit: string, name: string } | null}  name: the copy read, as Git knows it
 */
export function resolveRef(root, ref) {
  const own = commitOf(root, ref);
  /** @type {Map<string, string>} */
  let refs;
  try {
    refs = new Map(
      git(root, [
        "for-each-ref",
        "--format=%(refname) %(objectname)",
        `refs/tags/${ref}`,
        `refs/heads/${ref}`,
        `refs/remotes/origin/${ref}`,
      ])
        .split("\n")
        .map((l) => /** @type {[string, string]} */ (l.split(" "))),
    );
  } catch {
    return null;
  }
  const local = refs.get(`refs/heads/${ref}`);
  const remote = refs.get(`refs/remotes/origin/${ref}`);
  // HEAD, a hash, `origin/x` and a tag, which Git puts before a branch, say which commit they mean.
  const itself = refs.has(`refs/tags/${ref}`) || (own && !local);
  if (!remote || itself || (local && holds(root, remote, local)))
    return own ? { commit: own, name: ref } : null;
  return { commit: remote, name: `origin/${ref}` };
}

/**
 * The paths the config's "import" names beside the app's code. Those in the map's own folder are not the project's.
 * @param {WorkspaceConfig} cfg
 * @returns {string[]}
 */
export function namedSources(cfg) {
  const { checklist, runs, parity, tests, app } = cfg.import || {};
  return [
    checklist,
    runs,
    parity,
    ...(tests || []).map((t) => t.path),
    ...(app?.ui || []),
  ]
    .flatMap((p) => (p ? [rel(cfg, p)] : []))
    .filter((p) => !inside(path.resolve(cfg.__dir), p));
}

/**
 * Where the code being read has a file or folder the config names. One in the map's own folder stays where it is.
 * @param {WorkspaceConfig} cfg
 * @param {CodeView} view
 * @param {string} p  relative to the config, or absolute
 */
export function sourceAt(cfg, view, p) {
  const file = rel(cfg, p);
  return inside(path.resolve(cfg.__dir), file) ? file : view.at(file);
}

/**
 * The paths the config names that the branch being read does not have, as they are in the project.
 * @param {WorkspaceConfig} cfg
 * @param {CodeView} view
 * @param {string[]} paths
 */
export function goneFrom(cfg, view, paths) {
  return paths.flatMap((p) => {
    const file = sourceAt(cfg, view, p);
    return file === rel(cfg, p) || fs.existsSync(file)
      ? []
      : [nameOf(view, file)];
  });
}

/** How to say so. @param {string} ref @param {string} name */
export const notOn = (ref, name) => `not on ${ref}: ${name}`;

/** Both at once. @param {WorkspaceConfig} cfg @param {CodeView} view @param {string[]} paths */
export const notThere = (cfg, view, paths) =>
  goneFrom(cfg, view, paths).map((name) =>
    view.linked(name)
      ? `not read on ${view.ref}: ${name} (a link there; name the file it leads to)`
      : notOn(view.ref, name),
  );

/**
 * Whether a file is read in the checkout although a branch is named: the branch is of one repository, and says nothing
 * about what is outside it.
 * @param {CodeView} view
 * @param {string} file  where it is read
 */
export const readHere = (view, file) =>
  view.ref !== "" && view.real(file) === file;

/** How to say so. @param {string} ref */
export const hereWords = (ref) =>
  `read in this checkout, outside the repository of ${ref}`;

/** What a person calls a file of this view: its path in the project. @param {CodeView} view @param {string} file */
const nameOf = (view, file) =>
  path.relative(view.root, view.real(file)).split(path.sep).join("/");

/**
 * The sources to import, where the code being read has them. One that the branch does not have is left out and said in
 * `missing`: the checkout's own could be about other code. `here` names those outside the branch's repository.
 * @param {WorkspaceConfig} cfg
 * @param {Pick<Import, "checklist" | "runs" | "tests" | "parity">} named  what to look for, as the config names it
 * @param {() => CodeView} read  the code; asked for only when a source is outside the map's folder
 */
export function importSources(cfg, { checklist, runs, tests, parity }, read) {
  /** @type {CodeView | undefined} */
  let view;
  /** @type {string[]} */
  const missing = [];
  /** @type {string[]} */
  const here = [];
  /** @param {string | undefined} p @returns {string}  "" when it is not named, or not there */
  const find = (p) => {
    if (!p) return "";
    const own = rel(cfg, p);
    if (inside(path.resolve(cfg.__dir), own)) return own;
    view ||= read();
    const lost = notThere(cfg, view, [p]);
    missing.push(...lost);
    if (lost.length) return "";
    const file = view.at(own);
    if (readHere(view, file) && fs.existsSync(file))
      here.push(nameOf(view, file));
    return file;
  };
  const list = find(checklist);
  const folder = find(runs);
  return {
    checklist: list,
    /** What a message calls it, when it is read from the cache. */
    checklistName:
      list && view && view.real(list) !== list
        ? `${view.ref}:${nameOf(view, list)}`
        : undefined,
    runs: folder,
    runsGone: !!runs && !folder,
    tests: tests?.map((t) => {
      const file = find(t.path);
      return { ...t, file, gone: !file };
    }),
    parity: find(parity),
    missing,
    here,
  };
}
