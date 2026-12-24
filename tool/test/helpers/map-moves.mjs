// A project whose map is still in the code, ready to be moved to a branch of its own, for the tests of `branch`.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { build, sha256 } from "../../lib/build.mjs";
import { loadConfig } from "../../lib/project.mjs";
import { MANIFEST, manifestText, ownedFiles } from "../../lib/setup.mjs";
import { copy, filesIn, holding, inCode, place } from "./map-repos.mjs";
import { command } from "./map-saves.mjs";

/** @typedef {import("./repo.mjs").Repo} Repo */

export const CFG = "feature-map/config.json";
export const OWN = ".feature-map/config.json";
export const BOARD = "design/app/board.html";

/** The project's copy of the tool is one that was released like this: nobody edited it. @param {Repo} p */
export const shipped = (p) =>
  p.put(
    `tools/feature-bind/${MANIFEST}`,
    manifestText(ownedFiles(path.join(p.root, "tools/feature-bind"))),
  );

/** @param {number} n */
const row = (n) => ({
  id: `mx-0${n}`,
  area: "Mixer",
  name: `Mute drum ${n}`,
  desc: n === 1 ? "«Mute the drum» silences it." : `Drum ${n}.`,
  src: `list.md MX-0${n}`,
  phase: "mvp",
  status: "drawn",
});
/** A recorded answer: it has its commit already. */
export const RECORDED = {
  state: "in",
  files: ["app/src/Mixer.tsx:1"],
  at: "2026-01-03",
  commit: "1111111111111111111111111111111111111111",
  code: { "app/src/Mixer.tsx:1": "1.aaaaaaa.aaaaaaa" },
};
/** @param {string} words */
const screen = (words) =>
  `export const Mixer = () => (\n  <Text>${words}</Text>\n);\n`;

const base = copy(inCode);
base.put("feature-map/product/features.json", [1, 2, 3, 4, 5].map(row));
base.commit("five features"); // 1 January
base.put("app/src/Mixer.tsx", screen("Level"));
base.commit("level"); // 2 January
base.put("docs/plan.md", "MX-01 is planned\n");
base.commit("a document"); // 3 January
base.put("app/src/Mixer.tsx", screen("Loudness"));
base.put("app/src/Later.tsx", screen("Later"));
base.commit("later"); // 4 January
base.put("feature-map/plan/app.json", {
  $schema: "../../tools/feature-bind/schemas/app.schema.json",
  features: {
    "mx-01": { state: "in", files: ["app/src/Mixer.tsx:2"], at: "2026-01-03" },
    "mx-02": {
      state: "partial",
      files: ["feat/next:app/src/Mixer.tsx:1"],
      by: "K",
      at: "2026-01-03",
    },
    "mx-03": { state: "in", files: ["app/src/Later.tsx:2"], at: "2026-01-03" },
    "mx-04": { state: "missing", note: "no", at: "2026-01-03" },
    "mx-05": RECORDED,
  },
});
base.commit("answers"); // 5 January

/** The project, with changes that are committed. @param {(p: Repo) => void} [change] @param {string} [name] */
export const movable = (change, name) => {
  const p = copy(base, name);
  if (change) {
    change(p);
    p.commit("changed for this test");
  }
  return p;
};

/** Every branch, tag and fetched branch, and what is checked out. @param {Repo} p */
export const refs = (p) =>
  p.git("for-each-ref") + p.git("rev-parse", "--symbolic-full-name", "HEAD");
/** The code as this checkout has it, without the map's branch and folder: every file with its bytes. @param {Repo} p */
export const code = (p) => [
  refs(p).replace(/.*refs\/heads\/feature-map\n/, ""),
  p.git("status", "--porcelain", "--ignored").replace("!! .feature-map/\n", ""),
  p.git("ls-files", "-s"),
  p.git("stash", "list"),
  filesIn(p.root)
    .filter((f) => !/^(\.git|\.feature-map)[\\/]/.test(f))
    .map((f) => {
      const file = path.join(p.root, f);
      const link = fs.lstatSync(file).isSymbolicLink();
      return `${f} ${link ? fs.readlinkSync(file) : sha256(fs.readFileSync(file))}`;
    }),
];
/** The branch by its whole name: the old copy in the code is a folder that is called the same. */
export const REF = "refs/heads/feature-map";
/** The first commit of the map's branch. @param {Repo} p */
export const firstOf = (p) => p.git("rev-list", "--max-parents=0", REF).trim();
/** A file of the map's branch. @param {Repo} p @param {string} file @param {string} [rev] */
export const onBranch = (p, file, rev = REF) => p.git("show", `${rev}:${file}`);
/** The names in a commit. @param {Repo} p @param {string} rev */
export const namesIn = (p, rev) =>
  p.git("ls-tree", "-r", "--name-only", "-z", rev).split("\0").filter(Boolean);
/** The id of what a page shows, as a build of this config has it now. @param {Repo} p @param {string} file */
export const contentId = (p, file) =>
  build(loadConfig(path.join(p.root, file)), { dry: true, out: place() })
    .contentId;

export const WRITE = ["branch", CFG, "--write"];
/**
 * A process of the tool with something in the way of its Git commands.
 * @param {Repo} p
 * @param {string} body  what to do with `words`, the command, before it is run
 */
export const meddled = (p, body) => {
  const text = `import cp from "node:child_process";
    import fs from "node:fs";
    import { syncBuiltinESMExports } from "node:module";
    const run = cp.execFileSync;
    cp.execFileSync = (file, args, o) => {
      const words = args.join(" ");
      ${body}
      return run(file, args, o);
    };
    syncBuiltinESMExports();`;
  const NODE_OPTIONS = `--import=data:text/javascript,${encodeURIComponent(text)}`;
  return command(p.root, WRITE, { env: { NODE_OPTIONS } });
};
/** Killed right before it starts this Git command. @param {Repo} p @param {string} git */
export const killedAt = async (p, git) => {
  const r = await meddled(
    p,
    `if (words.includes(${JSON.stringify(git)})) process.kill(process.pid, "SIGKILL");`,
  );
  assert.equal(r.code, null, `it was not killed at ${git}: ${r.out}${r.err}`);
};
/** What the repository notes of moves that did not come to their end: a file for each. @param {Repo} p */
export const attempts = (p) => {
  const common = p.git("rev-parse", "--git-common-dir").trim();
  const dir = path.resolve(p.root, common, "feature-map-move");
  return fs.existsSync(dir) ? fs.readdirSync(dir) : [];
};
/** Nothing is left of any run. @param {Repo} p */
export const settled = (p) => {
  assert.deepEqual(attempts(p), []);
  assert.equal(holding(p), "");
};
