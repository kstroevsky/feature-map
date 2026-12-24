// Edits, saves and commands on a map that has a branch of its own, for the tests of saving.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { featureRowsJson } from "../../lib/layout.mjs";
import {
  copy,
  folder,
  gone,
  head,
  inFolder,
  linked,
  opened,
  tip,
} from "./map-repos.mjs";

/** @typedef {import("./repo.mjs").Repo} Repo */

export const TOOL = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
export const CONFIG = ".feature-map/config.json";
export const APP = "plan/app.json";
const ROWS = JSON.parse(
  gone.git("show", "feature-map:product/features.json"),
).flatMap((/** @type {object} */ row) =>
  Array.from({ length: 12 }, (_, i) => {
    const id = `mx-${String(i + 1).padStart(2, "0")}`;
    return { ...row, id, name: `Mute drum ${i + 1}` };
  }),
);
/** The map's feature list, without some of them. @param {...string} left */
export const rows = (...left) =>
  featureRowsJson(ROWS.filter((r) => !left.includes(r.id)));
/** A map with twelve features and no answers yet. */
export const many = copy(gone);
many.commitTo("feature-map", "twelve", { "product/features.json": rows() });

/** The project with its map open. */
export const one = () => opened(copy(many));
/** Two checkouts of it. @returns {[Repo, Repo]} */
export const two = () => {
  const p = one();
  return [p, opened(linked(p, "other"))];
};

/** @param {Record<string, unknown>} features */
export const answered = (features) =>
  JSON.stringify({ features }, null, 1) + "\n";
/** @param {string} words */
const answer = (words) => ({ state: "partial", note: words });
/** The answers in a commit, or in the folder without one. @param {Repo} p @param {string} [ref] */
export const answers = (p, ref) => {
  const file = path.join(folder(p), APP);
  if (ref && !p.git("ls-tree", "--name-only", ref, APP)) return {};
  if (!ref && !fs.existsSync(file)) return {};
  const text = ref
    ? p.git("show", `${ref}:${APP}`)
    : fs.readFileSync(file, "utf8");
  return JSON.parse(text).features;
};
/** @param {Repo} p @param {string} id @param {string} [ref] */
export const note = (p, id, ref) => answers(p, ref)[id]?.note;
/** An edit made by hand in the folder. @param {Repo} p @param {string} id @param {string} words */
export const say = (p, id, words) =>
  p.put(
    `.feature-map/${APP}`,
    answered({ ...answers(p), [id]: answer(words) }),
  );
/** A save made in another checkout. @param {Repo} p @param {string} id @param {string} words */
export const elsewhere = (p, id, words) =>
  p.commitTo("feature-map", `${id} elsewhere`, {
    [APP]: answered({ ...answers(p, "feature-map"), [id]: answer(words) }),
  });
/** @param {Repo} p @param {string} [ref] */
export const subject = (p, ref = "feature-map") =>
  p.git("log", "-1", "--format=%s", ref).trim();
/** The folder is at its branch, and has no edits. @param {Repo} p */
export const isLevel = (p) =>
  assert.deepEqual(
    [head(p), inFolder(p, "status", "--porcelain")],
    [tip(p), ""],
  );

/**
 * A command of the tool, in a process of its own.
 * @param {string} cwd
 * @param {string[]} args
 * @param {{ env?: Record<string, string>, tool?: string }} [o]
 * @returns {Promise<{ code: number | null, out: string, err: string }>}
 */
export const command = (cwd, args, { env = {}, tool = TOOL } = {}) =>
  new Promise((resolve) => {
    const child = spawn("node", [path.join(tool, "bind.mjs"), ...args], {
      cwd,
      env: { ...process.env, ...env },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let [out, err] = ["", ""];
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (err += d));
    child.on("close", (code) => resolve({ code, out, err }));
  });
/** Records an answer with the tool. @param {Repo} p @param {string} id @param {string} words */
export const verdict = (p, id, words) =>
  command(p.root, [
    ...["app", CONFIG, "--verdict", id, "--state", "partial"],
    ...["--note", words],
  ]);
/** A program that runs a text as a command of the tool. @param {string} body @param {string[]} [argv] */
export const programOf = (body, argv = ["build", CONFIG]) => [
  "--input-type=module",
  "-e",
  `import fs from "node:fs";
  const { withMap } = await import(${JSON.stringify(path.join(TOOL, "lib/map/commands.mjs"))});
  withMap(${JSON.stringify(argv)}, async () => { ${body} }).catch((e) => {
    console.error("feature-bind: " + e.message);
    process.exit(1);
  });`,
];
/** @param {{ root: string }} p @param {string} body @param {string[]} [argv] */
export const asCommand = (p, body, argv) =>
  spawnSync(process.execPath, programOf(body, argv), {
    cwd: p.root,
    encoding: "utf8",
  });
