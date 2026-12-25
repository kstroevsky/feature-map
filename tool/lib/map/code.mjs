// @ts-check
// Which code a page or an answer was read from: the branch, its commit, and whether what was read was committed.

import path from "node:path";
import { rel } from "../canvas.mjs";
import { CODE_EXT, DOC_EXT, codeView } from "../code-view.mjs";
import { git, gitBytes, repositoryOf } from "../git.mjs";
import { evidenceRoot, inside } from "../paths.mjs";
import { SKIP_DIRS, mapFolders } from "../project-files.mjs";
import { namedSources } from "../ref.mjs";

/** @typedef {import("../types.js").WorkspaceConfig} WorkspaceConfig */

/** The date of a commit. @param {string} top  the repository @param {string} commit */
export const committedAt = (top, commit) =>
  git(top, [
    "log",
    "-1",
    "--no-show-signature",
    "--format=%cI",
    commit,
  ]).replace(/\+00:00$/, "Z");

/**
 * The code read under `ref`, or in this checkout without one; null outside Git and before the first commit. The date
 * is the commit's, so two builds of one state say the same.
 * @param {WorkspaceConfig} cfg
 * @param {string} [ref]
 * @returns {{ branch: string, commit: string, at: string, changed?: true } | null}
 */
export function readCode(cfg, ref = "") {
  try {
    const view = codeView(cfg, ref ? { ref } : {});
    const root = view.root;
    const app = cfg.import?.app?.code;
    const code = Array.isArray(app) ? app.map((p) => rel(cfg, p)) : [];
    const top = (repositoryOf(code) || repositoryOf([root]))?.root;
    if (!top || !view.commit) return null;
    return {
      branch: ref || view.branch,
      commit: view.commit,
      at: committedAt(top, view.commit),
      ...(!ref && changed(cfg, view, top, code) ? { changed: true } : {}),
    };
  } catch {
    return null;
  }
}

/**
 * Whether something a build reads has changes that are not committed. The map's own folders are not the project's
 * code, neither is a file of a kind nobody reads, and without a project root no documents are read at all.
 * @param {WorkspaceConfig} cfg
 * @param {import("../types.js").CodeView} view
 * @param {string} top  the repository
 * @param {string[]} code  the app's folders
 */
function changed(cfg, view, top, code) {
  const found = evidenceRoot(cfg);
  const root = found ? path.resolve(found) : "";
  const home = path.resolve(cfg.__dir);
  // A map at the project's root shares it: the folder is not left out then, only what the build writes there.
  const around = [...(root ? [root] : []), ...code];
  const left = [
    ...mapFolders(cfg, view).filter((d) => !around.some((x) => inside(d, x))),
    ...["FEATURES.md", "DESIGNS.md"].map((f) => path.join(home, f)),
  ];
  const named = namedSources(cfg);
  /** @param {string} file */
  const read = (file) => {
    if (left.some((d) => inside(d, file))) return false;
    if (named.some((d) => inside(d, file))) return true;
    const parts = path.relative(root || top, file).split(path.sep);
    if (parts.slice(0, -1).some((p) => SKIP_DIRS.has(p))) return false;
    if (code.some((d) => inside(d, file))) return true;
    const ext = path.extname(file).toLowerCase();
    return (
      root !== "" &&
      inside(root, file) &&
      !parts.some((p) => p.startsWith(".")) &&
      (DOC_EXT.has(ext) || CODE_EXT.has(ext))
    );
  };
  /** @type {Buffer} */
  let listed;
  try {
    const options = ["--porcelain", "-z", "--no-renames"];
    listed = gitBytes(top, ["status", ...options, "--untracked-files=all"]);
  } catch {
    return true; // nobody can say that all of it is committed
  }
  return listed
    .toString("utf8")
    .split("\0")
    .some((entry) => entry && read(path.join(top, entry.slice(3))));
}
