// A project in a real repository, for the tests that need Git: the map on `main`, the app gone on, on `feat/next`.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import * as B from "../../bind.mjs";
import { loadConfig } from "../../lib/project.mjs";

const BIND = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "bind.mjs",
);

// The developer's own Git settings stay out of the test repositories, and so does the repository of a hook that
// may have started the tests.
process.env.GIT_CONFIG_GLOBAL = "/dev/null";
for (const name of ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE"])
  delete process.env[name];

/** What the tests do in a checkout, whichever folder it is in. @param {string} root */
export function at(root) {
  const file = path.join(root, "feature-map", "config.json");
  /** @param {string} rel @param {string | object} body */
  const put = (rel, body) => {
    const to = path.join(root, rel);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.writeFileSync(
      to,
      typeof body === "string" ? body : JSON.stringify(body, null, 1),
    );
  };
  let day = 1;
  /** @param {string[]} args @param {import("node:child_process").ExecFileSyncOptions} [o] */
  const call = (args, o = {}) => {
    const now = `2026-01-${String(day).padStart(2, "0")}T12:00:00Z`;
    return String(
      execFileSync("git", ["-C", root, ...args], {
        stdio: ["pipe", "pipe", "pipe"],
        ...o,
        env: {
          ...process.env,
          GIT_AUTHOR_DATE: now,
          GIT_COMMITTER_DATE: now,
          ...o.env,
        },
      }),
    );
  };
  /** @param {...string} args */
  const git = (...args) => call(args);
  const commit = (/** @type {string} */ message) => {
    git("add", "-A");
    git("commit", "-qm", message);
    day += 1;
  };
  const load = () => loadConfig(file);
  /** @param {(c: any) => void} change */
  const edit = (change) => {
    const c = JSON.parse(fs.readFileSync(file, "utf8"));
    change(c);
    put("feature-map/config.json", c);
  };
  /** The tool's command, run in the project. @param {...string} args */
  const run = (...args) =>
    execFileSync("node", [BIND, ...args], { cwd: root, encoding: "utf8" });
  /**
   * A commit on a branch that nobody has checked out. The files are changes to those the branch has, or to `start`.
   * @param {string} branch
   * @param {string} message
   * @param {Record<string, string | null>} files  null: removed
   * @param {string[][]} [start]  for a new branch, what `read-tree` takes, one after the other
   */
  const commitTo = (branch, message, files, start) => {
    const own = fs.mkdtempSync(path.join(os.tmpdir(), "feature-index-"));
    const env = { GIT_INDEX_FILE: path.join(own, "index") };
    const plumb = (
      /** @type {string[]} */ args,
      /** @type {string} */ input = "",
    ) => call(args, { env, input }).trim();
    for (const from of start || [[branch]]) plumb(["read-tree", ...from]);
    for (const [name, body] of Object.entries(files))
      if (body === null) plumb(["update-index", "--force-remove", name]);
      else {
        const sha = plumb(["hash-object", "-w", "--stdin"], body);
        plumb([
          "update-index",
          "--add",
          "--cacheinfo",
          `100644,${sha},${name}`,
        ]);
      }
    const tree = plumb(["write-tree"]);
    fs.rmSync(own, { recursive: true });
    const parent = start ? [] : ["-p", branch];
    const sha = plumb(["commit-tree", tree, ...parent, "-m", message]);
    git("update-ref", `refs/heads/${branch}`, sha);
    day += 1;
    return sha;
  };
  return { root, put, git, commit, commitTo, load, edit, run };
}

/** @typedef {ReturnType<typeof at>} Repo */

/** The folders of the projects made here, removed when the process that made them ends. @type {string[]} */
const made = [];
process.once("exit", () => {
  for (const dir of made) fs.rmSync(dir, { recursive: true, force: true });
});

export function project() {
  const root = fs.realpathSync(
    fs.mkdtempSync(path.join(os.tmpdir(), "feature-repo-")),
  );
  made.push(root);
  const p = at(root);
  const { put, git, commit } = p;
  git("init", "-qb", "main");
  git("config", "user.name", "t");
  git("config", "user.email", "t@example.invalid");
  B.init("feature-map", {
    name: "Drum Kit",
    canvases: [
      { id: "app", url: "https://example.invalid/artifact/AAAAAAAAAAAAAAAAAA" },
    ],
    phases: ["MVP"],
    current: "MVP",
    root,
  });
  put(".gitignore", ".cache/\n"); // the tool's cache is never committed
  put("design/app/Main.dc.html", "<x-dc><h1>Mixer</h1></x-dc>");
  put("design/app/canvas.json", {
    boards: { "Main.dc.html": { x: 0, y: 0, w: 400, h: 800, title: "Mixer" } },
  });
  put("feature-map/product/features.json", [
    {
      id: "mx-01",
      area: "Mixer",
      name: "Mute a drum",
      desc: "«Mute the drum» silences it.",
      src: "list.md MX-01",
      phase: "mvp",
      status: "drawn",
    },
  ]);
  p.edit((c) => {
    c.canvases[0].title = "Drum Kit · Structure";
    c.import = { app: { code: ["../app/src"] } };
  });
  put("app/src/Mixer.tsx", "export const Mixer = () => <Text>Volume</Text>;\n");
  commit("the map");
  git("checkout", "-qb", "feat/next");
  put(
    "app/src/Mixer.tsx",
    "export const Mixer = () => <Text>Mute the drum</Text>;\n",
  );
  commit("mute");
  git("checkout", "-q", "main");
  return p;
}

/**
 * The same project with the app in a repository of its own, `app/`, inside it: `feat/next` is a branch of that one,
 * and the project around it has no such branch. Both sides have documents, code and a flowchart.
 */
export function nestedProject() {
  const p = project();
  const chart = (/** @type {string} */ edge) =>
    "```mermaid\ngraph TD\n  " + edge + "\n```\n";
  const inApp = (/** @type {string[]} */ ...args) =>
    p.git("-C", "app", ...args);
  p.git("branch", "-qD", "feat/next");
  p.git("rm", "-rq", "app");
  p.put(".gitignore", ".cache/\napp/\n");
  p.put("docs/plan.md", "MX-01 as planned\n" + chart("P --> Q"));
  p.put("docs/words.md", "words\n");
  p.put("scripts/make.js", "// MX-01\n");
  p.edit((c) => (c.import.app.ref = "feat/next"));
  p.commit("the project around the app");
  p.put("app/docs/spec.md", "MX-01 as the checkout says\n" + chart("A --> B"));
  p.put("app/src/Mixer.tsx", "// MX-01\n");
  inApp("init", "-qb", "main");
  inApp("config", "user.name", "t");
  inApp("config", "user.email", "t@example.invalid");
  inApp("add", "-A");
  inApp("commit", "-qm", "the app");
  inApp("checkout", "-qb", "feat/next");
  p.put("app/docs/spec.md", "MX-01 as it is there\n" + chart("C --> D"));
  inApp("mv", "src/Mixer.tsx", "src/New.tsx");
  inApp("commit", "-qam", "next");
  inApp("checkout", "-q", "main");
  return p;
}

/**
 * The project's map put on a branch of its own as `branch` does it, with the checkout and its branches as they were:
 * they still have the old copy.
 * @template {Repo} T
 * @param {T} p
 */
export function ownMap(p) {
  const text = (/** @type {string} */ file) =>
    fs
      .readFileSync(path.join(p.root, "feature-map", file), "utf8")
      .replaceAll("../tools/feature-bind/", "tool/")
      .replaceAll("../design/", "design/");
  p.commitTo(
    "feature-map",
    "the map on a branch of its own",
    {
      "config.json": text("config.json"),
      "product/project.json": text("product/project.json"),
      ".feature-map.json": JSON.stringify({
        config: "config.json",
        map: "",
        tool: "tool/bind.mjs",
      }),
      ".gitignore": ".cache/\ndist/\n",
      ".gitattributes": "* -text\n",
    },
    [
      ["HEAD:feature-map"],
      ["--prefix=design/", "HEAD:design"],
      ["--prefix=tool/", "HEAD:tools/feature-bind"],
    ],
  );
  return p;
}
