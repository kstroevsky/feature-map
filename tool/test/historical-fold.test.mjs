// Cross-version C2/C11 evidence using the actual 0.11.0 and current CLI fold implementations.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import * as modern from "../bind.mjs";
import { withOriginalTool } from "./helpers/original-panel.mjs";

const features = [
  { id: "export", name: "Export", area: "Share", phase: "mvp", status: "drawn" },
  { id: "settings", name: "Settings", area: "Core", phase: "later", status: "none" },
];
const bindings = {
  rules: [],
  variants: { names: { compact: "Compact", verbose: "Verbose" }, chosen: {} },
};
const pm = {
  pmFeatures: { export: { phase: "later", priority: "must", note: "Check wording", at: "2026-12-05T10:00:00Z" } },
  pmSuggestions: { "new-option": { status: "accepted" } },
  pmVariants: { export: { chosen: "compact", rejected: ["verbose"], why: "Easier to read" } },
  pmLists: { review: { title: "Review", ids: ["export", "settings"] } },
};

function runFold(tool, dir) {
  fs.mkdirSync(dir);
  const file = (name) => path.join(dir, name);
  fs.writeFileSync(file("features.json"), JSON.stringify(features));
  fs.writeFileSync(file("bindings.json"), JSON.stringify(bindings));
  fs.writeFileSync(file("pm-data.js"), `window.PM_DATA = ${JSON.stringify({
    suggestions: [{ id: "new-option", kind: "add", title: "New option", area: "Share", phase: "mvp", proposal: "Offer another format" }],
  })};`);
  const cfg = {
    __dir: dir,
    features: { file: "features.json" },
    rules: "bindings.json",
    pmData: "pm-data.js",
    snapshot: "snapshot.json",
  };
  const input = fs.readFileSync(file("features.json"), "utf8");
  const dry = tool.fold(cfg, pm);
  assert.equal(fs.readFileSync(file("features.json"), "utf8"), input, "dry fold preserves source");
  assert.ok(!fs.existsSync(file("snapshot.json")), "dry fold preserves the snapshot");
  const written = tool.fold(cfg, pm, { write: true });
  const output = {
    dry: dry.changes,
    changes: written.changes,
    snapshotCreated: written.snapshot,
    features: fs.readFileSync(file("features.json"), "utf8"),
    bindings: fs.readFileSync(file("bindings.json"), "utf8"),
    snapshot: fs.readFileSync(file("snapshot.json"), "utf8"),
  };
  const repeat = tool.fold(cfg, pm, { write: true });
  assert.deepEqual(repeat.changes, [], "replaying the same PM data is idempotent");
  assert.equal(repeat.snapshot, false, "unchanged PM data keeps its previous snapshot");
  for (const name of ["features.json", "bindings.json", "snapshot.json"]) {
    assert.equal(fs.readFileSync(file(name), "utf8"), output[name.replace(".json", "")], `repeat keeps ${name}`);
  }
  return output;
}

test("0.11.0 and current fold produce identical PM round trips", async () => {
  await withOriginalTool(({ temp, tool }) => {
    const original = runFold(tool, path.join(temp, "original-project"));
    const current = runFold(modern, path.join(temp, "current-project"));
    assert.deepEqual(original.changes.map((change) => change.kind), ["phase", "added", "variant"]);
    assert.equal(original.snapshotCreated, true);
    const writtenRows = JSON.parse(original.features);
    assert.equal(writtenRows.find((row) => row.id === "export").phase, "later");
    assert.ok(writtenRows.some((row) => row.name === "New option" && row.phase === "mvp"));
    assert.equal(JSON.parse(original.bindings).variants.chosen.export.chosen, "compact");
    assert.equal(JSON.parse(original.snapshot).pmLists.review.ids[0], "export");
    assert.deepEqual(current, original, "modernized fold diverged from original 0.11.0");
  });
});

test("0.11.0 and current fold preserve the legacy column-based feature format", async () => {
  await withOriginalTool(({ temp, tool }) => {
    const source = '// Legacy project feature list\nwindow.FEATURES = [\n' +
      '  ["Share","Export","Download","mvp",0,"drawn","",""],\n\n' +
      '  ["Core","Settings","Configure","later",0,"none","",""]\n];\n';
    const run = (bind, dir) => {
      fs.mkdirSync(dir);
      fs.writeFileSync(path.join(dir, "features.js"), source);
      const cfg = {
        __dir: dir,
        features: { file: "features.js", global: "FEATURES", columns: {
          area: 0, name: 1, desc: 2, phase: 3, inferred: 4, proto: 5, pnote: 6, src: 7,
        } },
      };
      const moved = bind.fold(cfg, { pmFeatures: { export: { phase: "later" } } }, { write: true });
      const changed = fs.readFileSync(path.join(dir, "features.js"), "utf8");
      const restored = bind.fold(cfg, { pmFeatures: { export: { phase: "mvp" } } }, { write: true });
      return {
        moved: moved.changes,
        changed,
        restored: restored.changes,
        source: fs.readFileSync(path.join(dir, "features.js"), "utf8"),
      };
    };
    const original = run(tool, path.join(temp, "legacy-original"));
    const current = run(modern, path.join(temp, "legacy-current"));
    assert.deepEqual(original.moved.map((change) => change.kind), ["phase"]);
    assert.deepEqual(original.restored.map((change) => change.kind), ["phase"]);
    assert.equal(original.source, source, "the historical fold restores the original feature bytes");
    assert.deepEqual(current, original, "modernized fold changed legacy feature-list formatting");
  });
});
