// Cross-version C2/C11 evidence using the actual 0.11.0 and current CLI fold implementations.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import * as modern from "../bind.mjs";
import { withOriginalTool } from "./helpers/original-panel.mjs";

const features = [
  {
    id: "export",
    name: "Export",
    area: "Share",
    phase: "mvp",
    status: "drawn",
  },
  {
    id: "settings",
    name: "Settings",
    area: "Core",
    phase: "later",
    status: "none",
  },
];
const bindings = {
  rules: [],
  variants: { names: { compact: "Compact", verbose: "Verbose" }, chosen: {} },
};
const pm = {
  pmFeatures: {
    export: {
      phase: "later",
      priority: "must",
      note: "Check wording",
      at: "2026-12-05T10:00:00Z",
    },
  },
  pmSuggestions: { "new-option": { status: "accepted" } },
  pmVariants: {
    export: { chosen: "compact", rejected: ["verbose"], why: "Easier to read" },
  },
  pmLists: { review: { title: "Review", ids: ["export", "settings"] } },
};

function runFold(tool, dir) {
  fs.mkdirSync(dir);
  const file = (name) => path.join(dir, name);
  fs.writeFileSync(file("features.json"), JSON.stringify(features));
  fs.writeFileSync(file("bindings.json"), JSON.stringify(bindings));
  fs.writeFileSync(
    file("pm-data.js"),
    `window.PM_DATA = ${JSON.stringify({
      suggestions: [
        {
          id: "new-option",
          kind: "add",
          title: "New option",
          area: "Share",
          phase: "mvp",
          proposal: "Offer another format",
        },
      ],
    })};`,
  );
  const cfg = {
    __dir: dir,
    features: { file: "features.json" },
    rules: "bindings.json",
    pmData: "pm-data.js",
    snapshot: "snapshot.json",
  };
  const input = fs.readFileSync(file("features.json"), "utf8");
  const dry = tool.fold(cfg, pm);
  assert.equal(
    fs.readFileSync(file("features.json"), "utf8"),
    input,
    "dry fold preserves source",
  );
  assert.ok(
    !fs.existsSync(file("snapshot.json")),
    "dry fold preserves the snapshot",
  );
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
  assert.deepEqual(
    repeat.changes,
    [],
    "replaying the same PM data is idempotent",
  );
  assert.equal(
    repeat.snapshot,
    false,
    "unchanged PM data keeps its previous snapshot",
  );
  for (const name of ["features.json", "bindings.json", "snapshot.json"]) {
    assert.equal(
      fs.readFileSync(file(name), "utf8"),
      output[name.replace(".json", "")],
      `repeat keeps ${name}`,
    );
  }
  return output;
}

test("0.11.0 and current fold produce identical PM round trips", async () => {
  await withOriginalTool(({ temp, tool }) => {
    const original = runFold(tool, path.join(temp, "original-project"));
    const current = runFold(modern, path.join(temp, "current-project"));
    assert.deepEqual(
      original.changes.map((change) => change.kind),
      ["phase", "added", "variant"],
    );
    assert.equal(original.snapshotCreated, true);
    const writtenRows = JSON.parse(original.features);
    assert.equal(writtenRows.find((row) => row.id === "export").phase, "later");
    assert.ok(
      writtenRows.some(
        (row) => row.name === "New option" && row.phase === "mvp",
      ),
    );
    assert.equal(
      JSON.parse(original.bindings).variants.chosen.export.chosen,
      "compact",
    );
    assert.equal(JSON.parse(original.snapshot).pmLists.review.ids[0], "export");
    assert.deepEqual(
      current,
      original,
      "modernized fold diverged from original 0.11.0",
    );
  });
});

test("0.11.0 and current fold preserve the legacy column-based feature format", async () => {
  await withOriginalTool(({ temp, tool }) => {
    const source =
      "// Legacy project feature list\nwindow.FEATURES = [\n" +
      '  ["Share","Export","Download","mvp",0,"drawn","",""],\n\n' +
      '  ["Core","Settings","Configure","later",0,"none","",""]\n];\n';
    const run = (bind, dir) => {
      fs.mkdirSync(dir);
      fs.writeFileSync(path.join(dir, "features.js"), source);
      const cfg = {
        __dir: dir,
        features: {
          file: "features.js",
          global: "FEATURES",
          columns: {
            area: 0,
            name: 1,
            desc: 2,
            phase: 3,
            inferred: 4,
            proto: 5,
            pnote: 6,
            src: 7,
          },
        },
      };
      const moved = bind.fold(
        cfg,
        {
          pmFeatures: {
            export: {
              phase: "later",
              cond: "approved",
              approvedAt: "2026-05-01T12:00:00.000Z",
            },
          },
        },
        { write: true },
      );
      const changed = fs.readFileSync(path.join(dir, "features.js"), "utf8");
      const restored = bind.fold(
        cfg,
        { pmFeatures: { export: { phase: "mvp" } } },
        { write: true },
      );
      return {
        moved: moved.changes,
        changed,
        restored: restored.changes,
        source: fs.readFileSync(path.join(dir, "features.js"), "utf8"),
      };
    };
    const original = run(tool, path.join(temp, "legacy-original"));
    const current = run(modern, path.join(temp, "legacy-current"));
    assert.deepEqual(
      original.moved.map((change) => change.kind),
      ["phase"],
    );
    assert.deepEqual(
      original.restored.map((change) => change.kind),
      ["phase"],
    );
    assert.equal(
      original.source,
      source,
      "the historical fold restores the original feature bytes",
    );
    assert.deepEqual(
      current,
      original,
      "modernized fold changed legacy feature-list formatting",
    );
  });
});

test("0.11.0 and current migrate legacy projects into the same layout", async () => {
  await withOriginalTool(({ temp, tool }) => {
    function migrateProject(bind, dir) {
      fs.mkdirSync(dir);
      const file = (name) => path.join(dir, name);
      const columns = {
        area: 0,
        name: 1,
        desc: 2,
        phase: 3,
        inferred: 4,
        proto: 5,
        pnote: 6,
        src: 7,
      };
      const source =
        'window.FEATURES = [["Share","Export","Download","mvp",0,"drawn","",""], ["Core","Settings","Configure","later",0,"none","",""]];\n';
      fs.writeFileSync(file("features.js"), source);
      fs.writeFileSync(
        file("project.js"),
        'window.PROJECT = { name: "Acme", phases: [{ k: "mvp", t: "MVP" }, { k: "later", t: "Later" }] };\n',
      );
      fs.writeFileSync(
        file("bindings.json"),
        JSON.stringify({ rules: [], variants: {} }),
      );
      fs.writeFileSync(
        file("pm-data.js"),
        'window.PM_DATA = { suggestions: [{ id: "s1", kind: "add", title: "Sharing", area: "Share" }], flows: [] };\n',
      );
      const raw = {
        layout: 2,
        features: { file: "features.js", global: "FEATURES", columns },
        project: "project.js",
        rules: "bindings.json",
        pmData: "pm-data.js",
        canvases: [],
      };
      fs.writeFileSync(file("config.json"), JSON.stringify(raw));
      const cfg = { ...raw, __dir: dir, __file: file("config.json") };
      const dry = bind.migrate(cfg, { root: dir });
      assert.equal(
        fs.readFileSync(file("features.js"), "utf8"),
        source,
        "dry migration preserves the feature source",
      );
      assert.ok(
        dry.moves.some((m) => m.to.endsWith("bindings/bindings.json")),
        "dry migration describes binding moves",
      );
      assert.deepEqual(
        dry.converts.map((c) => c.kind),
        ["features", "project"],
      );
      const written = bind.migrate(cfg, { write: true, root: dir });
      assert.equal(written.written, true);
      const afterConfig = JSON.parse(
        fs.readFileSync(file("config.json"), "utf8"),
      );
      const next = { ...afterConfig, __dir: dir, __file: file("config.json") };
      assert.equal(next.layout, 3);
      assert.equal(
        bind.migrate(next, { write: true, root: dir }).already,
        true,
        "migration is idempotent",
      );
      assert.equal(
        fs.existsSync(file("features.js")),
        false,
        "the converted source is removed after verification",
      );
      assert.equal(
        fs.existsSync(file("pm-data.js")),
        false,
        "the old PM data is replaced by plan files",
      );
      delete afterConfig.$schema;
      const expectedFiles = [
        "product/features.json",
        "product/project.json",
        "bindings/bindings.json",
        "plan/suggestions.json",
        "plan/flows.json",
        "README.md",
      ];
      const files = Object.fromEntries(
        expectedFiles.map((name) => [
          name,
          fs.readFileSync(file(name), "utf8"),
        ]),
      );
      // Its words about where the tool and the designs are have changed since: the map can have a branch of its own.
      files["README.md"] = files["README.md"].match(/^(#|\|).*$/gm).join("\n");
      const plan = bind.loadPlan(next);
      const problems = bind.doctor(next);
      fs.writeFileSync(
        file("plan/flows.json"),
        JSON.stringify([
          {
            id: "bad-flow",
            steps: [{ features: ["missing-feature"], play: ["ghost:1"] }],
          },
        ]),
      );
      fs.writeFileSync(file("notes.txt"), "Stray legacy notes");
      return {
        dry: {
          moves: dry.moves.map((m) => [
            path.relative(dir, m.from),
            path.relative(dir, m.to),
          ]),
          converts: dry.converts.map((c) => [
            path.relative(dir, c.from),
            path.relative(dir, c.to),
          ]),
          planFiles: dry.planFiles.map((name) => path.relative(dir, name)),
        },
        config: afterConfig,
        files,
        features: bind.loadFeatures(next).map((feature) => feature.id),
        plan,
        problems,
        diagnostics: bind.doctor(next),
      };
    }

    const original = migrateProject(
      tool,
      path.join(temp, "migration-original"),
    );
    const current = migrateProject(
      modern,
      path.join(temp, "migration-current"),
    );
    assert.deepEqual(original.features, ["export", "settings"]);
    assert.equal(
      JSON.parse(original.files["plan/suggestions.json"])[0].id,
      "s1",
    );
    assert.deepEqual(
      original.problems,
      [],
      "historical migration keeps the project valid",
    );
    assert.ok(
      original.diagnostics.some((issue) =>
        /unknown feature: missing-feature/.test(issue),
      ),
    );
    assert.ok(
      original.diagnostics.some((issue) =>
        /unknown feature: ghost:1/.test(issue),
      ),
    );
    assert.ok(
      original.diagnostics.some((issue) =>
        /outside the layout: notes.txt/.test(issue),
      ),
    );
    assert.deepEqual(
      current,
      original,
      "modernized migration changed the project layout or data",
    );
  });
});
