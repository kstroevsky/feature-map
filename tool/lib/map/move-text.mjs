// @ts-check
// What `branch` says, to somebody who has not read how it works: what it would do, what it did, and what to do next.

import fs from "node:fs";
import path from "node:path";
import { MAP_DIR, MARKER, inside } from "../paths.mjs";
import { VERSION } from "../setup.mjs";
import { MAP_BRANCH, quoted } from "./git.mjs";

/** @typedef {import("./move-plan.mjs").Look} Look */
/** @typedef {{ from: string, to: string }} Hidden  a file that is not in Git: where it is, and its place on the branch */

/** The first of many names. @param {string[]} names */
export const nameSome = (names) =>
  names.slice(0, 8).join(", ") +
  (names.length > 8 ? ` (and ${names.length - 8} more)` : "");

/** Why the map cannot be moved. @param {string[]} stops */
export const stopText = (stops) =>
  [
    "the map cannot get a branch of its own yet, and nothing was made:",
    ...stops.map((s) => `  - ${s}`),
  ].join("\n");

/** @param {string} id */
const short = (id) => id.slice(0, 7);
/** @param {number} n */
const old = (n) =>
  n === 1
    ? "1 old answer gets the commit it was read at"
    : `${n} old answers get the commit they were read at`;
/** @param {string[]} notes */
const marked = (notes) => notes.map((note) => `  ! ${note}`);

/** @param {Hidden[]} hidden */
const names = (hidden) => nameSome(hidden.map(({ from }) => from));
/** How to get such files into Git. @param {string} top @param {Hidden[]} hidden */
const intoGit = (top, [{ from }, ...more]) =>
  `(\`git add -f ${more.length ? "<file>" : quoted(path.relative(process.cwd(), path.join(top, from)))}\` takes what a .gitignore leaves out)`;

/** What to do about a moved map whose page is not the same, or that builds none. @param {Look} seen */
export const nextStep = ({ top, hidden }) =>
  hidden.length
    ? `The likely reason, files of the map that are not in Git: ${names(hidden)}. Commit those that the page uses ${intoGit(top, hidden)}, and run this again`
    : "Something in the project may have been changed while the pages were built: run this again. When it says the same, that is a fault of the tool, so please report it with this line";

/** The folders of the old copy, as the project calls them: those in the map's own go with it. @param {Look} seen */
const oldFolders = ({ top, places }) => [
  ...new Set(
    [places.map, ...places.designs.map((d) => d.dir), ...places.tools]
      .filter((dir) => dir === places.map || !inside(places.map, dir))
      .map((dir) => path.relative(top, dir).split(path.sep).join("/"))
      .filter((dir) => dir && !dir.startsWith(".."))
      .map((dir) => `${dir}/`),
  ),
];

/** What a dry run says. @param {ReturnType<typeof import("./move-plan.mjs").planMove>} plan */
export function planText({ from, files, answers, seen }) {
  const { top, places, branch, begun, hidden, notes } = seen;
  const designs = places.designs.map(({ dir, to }) => {
    const near = path.relative(top, dir).split(path.sep).join("/");
    return `  design   ${near}/${near === to ? "" : `, as ${to}/`}`;
  });
  return [
    `the map in ${path.relative(top, places.map)}/ can get a branch of its own, ${MAP_BRANCH}`,
    `  from     ${short(from)}${branch ? ` on ${branch}` : ""}, the last committed map`,
    `  files    ${files}, the designs with them`,
    ...designs,
    `  tool     version ${VERSION}, in tool/`,
    ...(answers.filled ? [`  answers  ${old(answers.filled)}`] : []),
    ...marked([
      ...(begun
        ? [
            "an earlier run was stopped before its end: --write finishes it, or takes back what it made and starts again",
          ]
        : []),
      ...answers.left,
      ...(hidden.length
        ? [
            `not in Git, so the branch would not have it: ${names(hidden)}. And the move is refused if the page uses any of that: then commit it first ${intoGit(top, hidden)}`,
          ]
        : []),
      ...notes,
    ]),
    `The branch is opened in ${MAP_DIR}/, which the code's Git does not see. It is kept only if it builds the same page as`,
    "the map does now. The code's own branch, files and history stay as they are.",
    "dry run: add --write",
  ].join("\n");
}

/** Files that tell other tools what to leave alone, and do not know the map's folder yet. @param {string} top */
const ignoreFiles = (top) =>
  fs
    .readdirSync(top, { withFileTypes: true })
    .filter((e) => e.isFile() && e.name !== ".gitignore")
    .map((e) => e.name)
    .filter((n) =>
      /^\.\w+ignore$|^eslint\.config\.\w+$|^biome\.jsonc?$/.test(n),
    )
    .filter(
      // Not when it only names the marker, a file beside the folder.
      (n) =>
        !/\.feature-map(?![\w.-])/.test(
          fs.readFileSync(path.join(top, n), "utf8"),
        ),
    )
    .sort();

/** What was done, and what is next. @param {import("./move.mjs").Moved & { seen: Look }} moved */
export function movedText({
  commit,
  answersCommit,
  page,
  filled,
  notes,
  seen,
}) {
  const { top, hidden } = seen;
  const others = ignoreFiles(top);
  const near = path.relative(process.cwd(), path.join(top, MAP_DIR));
  const [tool, config] = ["tool/bind.mjs", "config.json"].map((f) =>
    quoted(path.join(near, f)),
  );
  return [
    `the map has a branch of its own now, ${MAP_BRANCH}, open in ${near}/`,
    `  commit   ${short(commit)}, the map as it was in the code`,
    ...(answersCommit
      ? [
          `  commit   ${short(answersCommit)}, in which ${filled ? old(filled) : "old answers get the commit they were read at"}`,
        ]
      : []),
    ...(page
      ? [`  page     the same as before the move (content id ${page})`]
      : []),
    ...marked([
      ...notes,
      ...(hidden.length
        ? [
            `not in Git, so the branch does not have it, and the page does not need it. What you want to keep, copy before the old copy is deleted: ${nameSome(hidden.map(({ from, to }) => `${from} to ${MAP_DIR}/${to}`))}`,
          ]
        : []),
    ]),
    "",
    "Next:",
    `  - Work on the map there: node ${tool} check ${config}. What the tool changes is saved to the branch by itself; after an edit by hand, node ${tool} save "<what changed>".`,
    `  - The old copy in the code is no longer read: ${oldFolders(seen).join(", ")} and ${MARKER}. When the new map is approved, delete it in a commit of its own.`,
    ...(others.length
      ? [
          `  - Other tools do not know that the folder is hidden: add ${MAP_DIR}/ to ${others.join(", ")}`,
        ]
      : []),
    `  - Nothing was pushed: until you do, the branch is on this computer only. git push origin ${MAP_BRANCH}`,
  ].join("\n");
}
