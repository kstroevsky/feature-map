// @ts-check
// The files of a map that is kept in the code, and the first tree of its own branch, made of them. They are read from
// the disk, where nothing of the map waits to be committed: a large file that Git keeps elsewhere (LFS) is itself there.
// Names from Git are read byte by byte (`latin1`): they are not always UTF-8.

import fs from "node:fs";
import path from "node:path";
import { rel } from "../canvas.mjs";
import { git, gitBytes } from "../git.mjs";
import { MARKER, TOOL_DIR, inside } from "../paths.mjs";
import { MANIFEST, manifestText, ownedFiles } from "../setup.mjs";
import { withIndex } from "./files.mjs";
import { mapGit, several } from "./git.mjs";
import { movedConfig, movedData, movedMarker } from "./move-places.mjs";

/** @typedef {import("../types.js").WorkspaceConfig} WorkspaceConfig */
/** @typedef {import("./move-places.mjs").Places} Places */
/**
 * flag: how Git looks at the file, "H" when as usual; from: its name in the code; to: on the branch
 * @typedef {{ flag: string, mode: string, id: string, from: string, to: string }} MapFile
 */

export const LINK = "120000";
/** What is about one state of the code: a map of its own makes it again in its cache. */
const REMADE = ["log/app.json", "log/evidence.json"];

/** @param {string} name */
export const utf8 = (name) => Buffer.from(name, "latin1").toString();
/** @param {string} name */
export const latin1 = (name) => Buffer.from(name).toString("latin1");

/**
 * What a Git command lists of some folders of the code.
 * @param {string} top
 * @param {string[]} args
 * @param {string[]} dirs
 */
export const listed = (top, args, dirs) =>
  gitBytes(
    top,
    [...args, "-z", "--", ...dirs.map((d) => path.relative(top, d) || ".")],
    { env: { GIT_LITERAL_PATHSPECS: "1" } },
  )
    .toString("latin1")
    .split("\0")
    .filter(Boolean);

/** The map's folders for what every build makes again. @param {WorkspaceConfig} cfg */
const madeAgain = (cfg) => [
  ...new Set(
    [".cache", "dist", cfg.cache || "", cfg.out || ""]
      .map((p) => path.relative(cfg.__dir, rel(cfg, p)))
      .filter((p) => p && inside(cfg.__dir, path.join(cfg.__dir, p)))
      .map((p) => p.split(path.sep).join("/")),
  ),
];

/** Whether a file, by its name on the branch, does not go there. @param {WorkspaceConfig} cfg */
export function leftOut(cfg) {
  const dirs = madeAgain(cfg);
  return (/** @type {string} */ to) =>
    path.posix.basename(to) === ".DS_Store" ||
    REMADE.includes(to) ||
    dirs.some((dir) => `${to}/`.startsWith(`${dir}/`));
}

/** The map's config in the code, which can have another name there. @param {WorkspaceConfig} cfg */
export const configOf = (cfg) =>
  path.join(cfg.__dir, path.basename(cfg.__file));

/**
 * The files of the map and of its designs, the config first. A folder that two designs share goes to both.
 * @param {WorkspaceConfig} cfg
 * @param {string} top
 * @param {Places} places
 * @returns {MapFile[]}
 */
export function filesOf(cfg, top, places) {
  /** @param {string} dir @param {string} to */
  const under = (dir, to) => {
    const depth = path.relative(top, dir).split(path.sep).length;
    return listed(top, ["ls-files", "--stage", "-v"], [dir]).map((line) => {
      const [, flag, mode, id, from] =
        /^(.) (\d+) (\w+) \d\t([^]+)$/.exec(line) || [];
      const rest = from.split("/").slice(depth).join("/");
      return { flag, mode, id, from, to: path.posix.join(latin1(to), rest) };
    });
  };
  // What is of a design or the tool is not of the map's folder, also when it lies in it.
  const others = [...places.designs.map((d) => d.dir), ...places.tools];
  const stays = leftOut(cfg);
  const config = latin1(path.relative(top, configOf(cfg)));
  const own = under(places.map, "").filter(
    (f) => !others.some((dir) => inside(dir, path.join(top, utf8(f.from)))),
  );
  return [
    ...own
      .filter((f) => f.from === config)
      .map((f) => ({ ...f, to: "config.json" })),
    ...own.filter((f) => f.from !== config),
    ...places.designs.flatMap((d) => under(d.dir, d.to)),
  ].filter((f) => !stays(f.to));
}

/** Whether a file is the map's own data, which can say where its schema is. A design is never written to. @param {string} to */
export const isData = (to) => to.endsWith(".json") && !to.startsWith("design/");

/** Whether a file tells Git to change others on their way: on the branch every file is kept byte for byte. @param {{ to: string }} f */
export const rewrites = ({ to }) =>
  path.posix.basename(to) === ".gitattributes";

/** The files of this copy of the tool. A Finder's file is not one. */
export const toolFiles = () =>
  Object.fromEntries(
    Object.entries(ownedFiles(TOOL_DIR)).filter(
      ([name]) => path.posix.basename(name) !== ".DS_Store",
    ),
  );

/** A path as `--stdin-paths` reads it. @param {string} name */
const quotedPath = (name) =>
  /[\x00-\x1f"\\\x7f-\xff]/.test(name)
    ? `"${name.replace(/[\x00-\x1f"\\\x7f-\xff]/g, (c) => "\\" + c.charCodeAt(0).toString(8).padStart(3, "0"))}"`
    : name;

/** The branch's own list of what Git leaves alone. @param {WorkspaceConfig} cfg */
function ignored(cfg) {
  const file = path.join(cfg.__dir, ".gitignore");
  const own = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
  const lines = own.split(/\r?\n/).filter(Boolean);
  const more = [...madeAgain(cfg).map((dir) => `${dir}/`), ".DS_Store"];
  return [...lines, ...more.filter((l) => !lines.includes(l)), ""].join("\n");
}

/**
 * Stops when Git would still change files when it writes them: this person's settings can ask for it, or the list of the
 * repository that is in no commit.
 * @param {string} top
 * @param {Record<string, string>} env  of the index with the files
 * @param {string[]} names
 */
function keptAsTheyAre(top, env, names) {
  const about = ["text", "filter", "ident", "working-tree-encoding"];
  const said = gitBytes(
    top,
    ["check-attr", "--cached", "-z", "--stdin", ...about],
    { env, input: Buffer.from(names.join("\0"), "latin1") },
  )
    .toString("latin1")
    .split("\0");
  const changed = names.filter((_, i) =>
    about.some((_, k) => {
      const value = said[(i * about.length + k) * 3 + 2];
      return value !== "unset" && (value !== "unspecified" || k === 0);
    }),
  );
  if (changed.length)
    throw new Error(
      `Git would change files of the map when it writes them, and the branch has to keep them as they are: ${several(changed.map(utf8))}. Look for them in ${git(top, ["rev-parse", "--git-path", "info/attributes"])} and in the file of \`git config core.attributesFile\``,
    );
}

/**
 * Writes the map as a tree, through an index of its own: the code's index and files are only read. The bytes go in as
 * they are, whatever a person's settings or the code's attributes say of line ends.
 * @param {WorkspaceConfig} cfg
 * @param {string} top
 * @param {Places} places
 * @param {MapFile[]} files
 * @param {Map<string, Buffer>} kept  the files that are taken as Git has them
 */
export function layOut(cfg, top, places, files, kept) {
  return withIndex((index, env) => {
    /** @type {Array<{ mode: string, to: string, at: string }>} */
    const read = [];
    const own = path.join(path.dirname(index), "text-");
    /** @param {string} to @param {string} text */
    const write = (to, text) => {
      const at = own + read.length;
      fs.writeFileSync(at, text);
      read.push({ mode: "100644", to: latin1(to), at: latin1(at) });
    };
    const made = {
      "config.json": JSON.stringify(movedConfig(cfg, places), null, 2) + "\n",
      [MARKER]: JSON.stringify(movedMarker(top), null, 1) + "\n",
      ".gitattributes": "* -text\n",
      ".gitignore": ignored(cfg),
      [`tool/${MANIFEST}`]: manifestText(toolFiles()),
    };
    for (const [to, text] of Object.entries(made)) write(to, text);
    /** @type {MapFile[]} */
    const known = [];
    for (const file of files) {
      const { mode, from, to } = file;
      if (Object.hasOwn(made, to)) continue;
      const at = `${latin1(top)}/${from}`;
      const data = isData(to) && mode !== LINK;
      const bytes =
        data && (kept.get(from) || fs.readFileSync(Buffer.from(at, "latin1")));
      const text = bytes ? bytes.toString() : "";
      const moved = movedData(text, utf8(to));
      if (moved !== text) write(utf8(to), moved);
      else if (mode === LINK || kept.has(from)) known.push(file);
      else read.push({ mode, to, at });
    }
    for (const name of Object.keys(toolFiles())) {
      const at = path.join(TOOL_DIR, name);
      const mode = fs.statSync(at).mode & 0o100 ? "100755" : "100644";
      read.push({ mode, to: latin1(`tool/${name}`), at: latin1(at) });
    }
    const ids = mapGit(
      top,
      ["hash-object", "-w", "--no-filters", "--stdin-paths"],
      { input: read.map(({ at }) => quotedPath(at) + "\n").join("") },
    ).split("\n");
    const lines = [
      ...known.map(({ mode, id, to }) => `${mode} ${id}\t${to}\0`),
      ...read.map(({ mode, to }, i) => `${mode} ${ids[i]}\t${to}\0`),
    ];
    mapGit(top, ["update-index", "-z", "--index-info"], {
      env,
      input: Buffer.from(lines.join(""), "latin1"),
    });
    keptAsTheyAre(
      top,
      env,
      [...read, ...known.filter((f) => f.mode !== LINK)].map(({ to }) => to),
    );
    return mapGit(top, ["write-tree"], { env });
  });
}
