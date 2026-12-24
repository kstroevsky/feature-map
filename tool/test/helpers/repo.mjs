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

export function project() {
  const root = fs.realpathSync(
    fs.mkdtempSync(path.join(os.tmpdir(), "feature-repo-")),
  );
  /** @param {string} rel @param {string | object} body */
  const put = (rel, body) => {
    const file = path.join(root, rel);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(
      file,
      typeof body === "string" ? body : JSON.stringify(body, null, 1),
    );
  };
  let day = 1;
  /** @param {...string} args */
  const git = (...args) => {
    const at = `2026-01-${String(day).padStart(2, "0")}T12:00:00Z`;
    return execFileSync("git", ["-C", root, ...args], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, GIT_AUTHOR_DATE: at, GIT_COMMITTER_DATE: at },
    });
  };
  const commit = (/** @type {string} */ message) => {
    git("add", "-A");
    git("commit", "-qm", message);
    day += 1;
  };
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
  const file = path.join(root, "feature-map", "config.json");
  const cfg = JSON.parse(fs.readFileSync(file, "utf8"));
  cfg.canvases[0].title = "Drum Kit · Structure";
  cfg.import = { app: { code: ["../app/src"] } };
  put("feature-map/config.json", cfg);
  put("app/src/Mixer.tsx", "export const Mixer = () => <Text>Volume</Text>;\n");
  commit("the map");
  git("checkout", "-qb", "feat/next");
  put(
    "app/src/Mixer.tsx",
    "export const Mixer = () => <Text>Mute the drum</Text>;\n",
  );
  commit("mute");
  git("checkout", "-q", "main");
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
  return { root, put, git, commit, load, edit, run };
}
