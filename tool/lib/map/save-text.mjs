// @ts-check
// A save that has to stop: which version was chosen, and what a person is told to do. The commands it prints work when
// they are pasted into a shell.

import path from "node:path";
import { MAP_DIR, TOOL_DIR, inside } from "../paths.mjs";
import { quoted, real } from "./git.mjs";
import { unsavedRef } from "./unsaved.mjs";

/** @typedef {import("./merge-commits.mjs").Clash} Clash */
/** @typedef {import("./merge-commits.mjs").Choose} Choose */

/** How many names or problems are listed. */
const SHOWN = 20;

/** What a clash is called. @param {Clash} clash */
const called = ({ file, record }) => (record ? `${file}#${record}` : file);

/** @param {string[]} lines */
const list = (lines) => [
  ...lines.slice(0, SHOWN).map((line) => `  ${line}`),
  ...(lines.length > SHOWN ? [`  … and ${lines.length - SHOWN} more`] : []),
];

/**
 * The command that saves the map of this project, from wherever a person is.
 * @param {string} dir
 * @param {string} message
 * @param {string[]} args
 */
export function saveCommand(dir, message, args) {
  // It must not look like an option.
  const first = message.split("\n")[0].replace(/^[-\s]+/, "");
  return mapCommand(dir, ["save", first, ...args]);
}

/** A command of the tool on the map of this project, from wherever a person is. @param {string} dir @param {string[]} args */
export function mapCommand(dir, args) {
  const top = path.dirname(dir);
  const tool = path.join(TOOL_DIR, "bind.mjs");
  const near = inside(real(top), tool) ? path.relative(real(top), tool) : tool;
  return `cd ${quoted(top)} && ${["node", near, ...args].map(quoted).join(" ")}`;
}

/**
 * Whose version stands, by the names a person gave: a record's before its file's, and that before "all".
 * @param {{ mine?: string[], branch?: string[] }} o
 * @returns {{ choose: Choose, unknown: () => string[], given: () => string[] }}  unknown: names that nothing asked for;
 *   given: the options for the others, without what was said for both sides
 */
export function chooser({ mine = [], branch = [] }) {
  /** @type {Set<string>} */
  const asked = new Set(["all"]);
  return {
    choose(file, record) {
      const names = [called({ file, record }), file, "all"];
      for (const name of names) {
        asked.add(name);
        const [m, b] = [mine.includes(name), branch.includes(name)];
        if (m !== b) return m ? "mine" : "branch";
        if (m) return null; // both were said
      }
      return null;
    },
    unknown: () => [...mine, ...branch].filter((name) => !asked.has(name)),
    given: () => {
      const one = (/** @type {string} */ name) =>
        asked.has(name) && mine.includes(name) !== branch.includes(name);
      return [
        ...mine.filter(one).flatMap((name) => ["--mine", name]),
        ...branch.filter(one).flatMap((name) => ["--branch", name]),
      ];
    },
  };
}

/** Where a stopped save is. @param {string} name @param {string} [from] */
const kept = (name, from) =>
  from
    ? `It is still kept as ${name}.`
    : `Nothing is lost: it stays in ${MAP_DIR}/${name && `, and is kept as ${name}`}.`;

/**
 * @param {string} dir
 * @param {string} message
 * @param {string} name
 * @param {string | undefined} from
 * @param {Clash[]} clashes
 * @param {ReturnType<typeof chooser>} chosen  what is settled already
 * @param {string[]} [more]  what else there is to know before choosing
 */
export function clashText(
  dir,
  message,
  name,
  from,
  clashes,
  chosen,
  more = [],
) {
  const names = clashes.map(called);
  const one = names.length === 1;
  const args = [...(from ? ["--from", from] : []), ...chosen.given()];
  /** @param {string} side */
  const command = (side) =>
    `  ${saveCommand(dir, message, [...args, side, one ? names[0] : "all"])}`;
  return [
    `${one ? "one record was" : `${names.length} records were`} changed here and in another save, each in its own way`,
    ...list(one ? names : names.map(quoted)),
    kept(name, from),
    ...chosen
      .unknown()
      .map((n) => `Nothing that was changed twice is called ${n}.`),
    "Take this version:",
    command("--mine"),
    "or the one that is on the branch:",
    command("--branch"),
    ...(one
      ? []
      : [
          "To choose for each, give --mine or --branch once for every name above, written as it is there.",
        ]),
    ...more,
  ].join("\n");
}

/**
 * What to say when choosing is not enough: the save itself has to change.
 * @param {string} dir
 * @param {string} message
 * @param {string} name
 * @param {string | undefined} from
 * @param {string[]} why  a line of its own, and what is under it
 */
export const mendText = (dir, message, name, from, [why, ...more]) =>
  [
    why,
    ...list(more),
    kept(name, from),
    ...(from
      ? [
          `Put it together by hand, when all else in ${MAP_DIR}/ is saved:`,
          `  git -C ${quoted(dir)} merge ${quoted(unsavedRef(name))}`,
          "Mend the files there and commit them, then save:",
        ]
      : [`Mend it in ${MAP_DIR}/, then save again:`]),
    `  ${saveCommand(dir, message, [])}`,
  ].join("\n");

/** Of a stopped save that is not all in the one that was made now. @param {string} dir @param {string} message @param {string} name */
export const leftText = (dir, message, name) =>
  [
    `An earlier save of this folder stopped, and not all of it is in this one: it is still kept as ${name}. Bring it too:`,
    `  ${saveCommand(dir, message, ["--from", name])}`,
    "or let it go for good:",
    `  git -C ${quoted(dir)} update-ref -d ${quoted(unsavedRef(name))}`,
  ].join("\n");

/** When Git was not told who works here. @param {string} dir */
export const nobody = (dir) =>
  [
    `Git does not know who is saving. The edits stay in ${MAP_DIR}/. Tell it, then save again:`,
    `  cd ${quoted(path.dirname(dir))}`,
    '  git config user.email "you@example.com"',
    '  git config user.name "Your Name"',
  ].join("\n");
