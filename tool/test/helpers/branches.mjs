// A product on a main line and on branches made from it, each with the features it shows, and one map that reads them.
import fs from "node:fs";
import path from "node:path";
import { answerCommand } from "../../lib/answer-report.mjs";
import { gatherBranches } from "../../lib/app-branches.mjs";
import { appOptions, gatherApp } from "../../lib/app.mjs";
import { project } from "./repo.mjs";

export const CONFIG = path.join("feature-map", "config.json");
export const LABELS = {
  "mx-01": "Mute the drum",
  "mx-02": "Share a song",
  "mx-03": "Invite some friends",
  "mx-04": "Undo last change",
};
/** @typedef {keyof typeof LABELS} Id */
/** @typedef {import("../../lib/app.mjs").AppReport} AppReport */

export const file = (/** @type {string} */ id) => `app/src/${id}.tsx`;
/** The file that shows a feature, or its removal. @param {Id} id @param {boolean} [there] */
export const shows = (id, there = true) => ({
  [file(id)]: there
    ? `// top\nexport const X = () => <Text>${LABELS[id]}</Text>;\n`
    : null,
});

/**
 * The product on `main` and on branches made from it, each with the features it shows.
 * @param {Id[]} main
 * @param {Record<string, Id[]>} branches
 */
export function product(main, branches) {
  const p = project();
  p.git("branch", "-qD", "feat/next");
  p.put(
    "feature-map/product/features.json",
    Object.entries(LABELS).map(([id, label]) => ({
      id,
      area: "Mixer",
      name: `«${label}»`,
      phase: "mvp",
      status: "drawn",
    })),
  );
  p.edit((c) => {
    c.import.app.ref = "main";
    c.import.app.branches = Object.keys(branches);
  });
  for (const id of main) p.put(file(id), String(shows(id)[file(id)]));
  p.commit("the product");
  for (const [name, ids] of Object.entries(branches)) {
    p.git("branch", name, "main");
    if (ids.length)
      p.commitTo(name, "more", Object.assign({}, ...ids.map((x) => shows(x))));
  }
  const report = () => {
    const cfg = p.load();
    const options = appOptions(cfg);
    const base = /** @type {AppReport} */ (gatherApp(cfg, { options }));
    return gatherBranches(cfg, base, { options });
  };
  /** @param {Id} id @param {string} state @param {string} ref @param {string} [files] */
  const answer = (id, state, ref, files) =>
    answerCommand(p.load(), { verdict: id, state, ref, files, by: "t" });
  const saved = (/** @type {Id} */ id) =>
    JSON.parse(
      fs.readFileSync(path.join(p.root, "feature-map/plan/app.json"), "utf8"),
    ).features[id];
  const out = path.join(p.root, "feature-map", "dist");
  const build = (/** @type {string[]} */ ...args) =>
    p.run("build", CONFIG, ...args);
  const app = (/** @type {string[]} */ ...args) =>
    p.run("app", CONFIG, ...args);
  const head = (/** @type {string} */ ref) => p.git("rev-parse", ref).trim();
  return { ...p, report, answer, saved, out, build, app, head };
}
