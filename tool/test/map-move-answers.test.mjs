// `branch`: which commit of the code an old answer gets, and which answers stay as they are, with the reason.
// Run: node --test tool/test/map-move-answers.test.mjs
import { after, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { datedAnswers } from "../lib/map/move-answers.mjs";
import { placesOf } from "../lib/map/move-places.mjs";
import { loadConfig } from "../lib/project.mjs";
import {
  CFG,
  OWN,
  contentId,
  movable,
  onBranch,
} from "./helpers/map-moves.mjs";
import { nestedProject } from "./helpers/repo.mjs";

/** @typedef {import("./helpers/repo.mjs").Repo} Repo */

const LINE = "app/src/Mixer.tsx:2";
/** The answers of a project whose map says these. @param {Repo} p @param {Record<string, object>} features */
const read = (p, features) => {
  p.put("feature-map/plan/app.json", { features });
  const cfg = loadConfig(path.join(p.root, CFG));
  return datedAnswers(cfg, placesOf(cfg, p.root), { match: true });
};
/** @param {string} at @param {...string} files */
const said = (at, ...files) => ({ state: "in", files, at });

test("each reason for an answer that stays as it is, with the answers it is about", () => {
  const p = movable();
  const { filled, left, features } = read(p, {
    "mx-05": said("2026-01-02", LINE),
    "mx-04": said("2026-01-02", "app/src/Lost.tsx"),
    "mx-03": said("2026-01-02", "app/src/Mixer.tsx:99"),
    "a-1": said("2025-12-31", LINE),
    "a-2": said("", LINE),
    "a-3": said("2026-01-02", "feat/lost:app/src/Mixer.tsx:1"),
    "a-4": said("2026-01-02", LINE, "feat/next:app/src/Mixer.tsx:1", "x:y.ts"),
    "a-5": said("2026-01-02", "app/src/Mixer.tsx:12-20"),
    "a-6": { state: "in" },
  });
  assert.equal(filled, 1);
  assert.deepEqual(
    left.map((l) => l.replace(" (kept, with no commit)", "")),
    [
      "2 answers cite code that was not there then: mx-03, mx-04",
      "2 answers cite something that is not one place in the code: a-4, a-5",
      "1 answer names a branch that is not here: a-3",
      "1 answer is older than the code's history here: a-1",
      "2 answers have no date: a-2, a-6",
    ],
  );
  assert.deepEqual(features["a-1"], said("2025-12-31", LINE));
});

test("the last commit of the day counts, by the clock the dates are written in, and only the app's code", () => {
  const p = movable();
  const zone = process.env.TZ;
  try {
    for (const tz of ["Pacific/Kiritimati", "Pacific/Pago_Pago"]) {
      process.env.TZ = tz;
      const { features } = read(p, {
        day2: said("2026-01-02", LINE),
        day3: said("2026-01-03T09:00:00Z", LINE),
        day4: said("2026-01-04", LINE),
        bare: { state: "in", note: "seen", at: "2026-01-04" },
      });
      const [level, later] = ["level", "later"].map((s) =>
        p.git("log", "-1", "--format=%H", `--grep=^${s}$`, "main").trim(),
      );
      assert.deepEqual(
        Object.values(features).map((a) => a.commit),
        [level, level, later, later],
        tz,
      );
      assert.equal("code" in features.bare, false);
    }
  } finally {
    if (zone === undefined) delete process.env.TZ;
    else process.env.TZ = zone;
  }
});

test("an app in a repository of its own: its commits count, and the moved page is the same", () => {
  const p = nestedProject();
  after(() => fs.rmSync(p.root, { recursive: true, force: true }));
  p.put("feature-map/plan/app.json", {
    features: { "mx-01": said("2026-01-31", "feat/next:app/src/New.tsx:1") },
  });
  p.commit("an answer");
  const id = contentId(p, CFG);
  const out = p.run("branch", CFG, "--write");
  assert.match(out, new RegExp(id));
  assert.match(out, /1 old answer gets the commit it was read at/);
  const { features } = JSON.parse(onBranch(p, "plan/app.json"));
  assert.equal(
    features["mx-01"].commit,
    p.git("-C", "app", "rev-parse", "feat/next").trim(),
  );
});
