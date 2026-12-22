import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { migrate } from "../bind.mjs";

function withLegacyProject(
  run,
  {
    projectSource = 'window.PROJECT = { name: "Acme", phases: [{ k: "mvp", t: "MVP" }] };',
  } = {},
) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "feature-map-migrate-"));
  const dir = path.join(root, "feature-map");
  fs.mkdirSync(dir);
  const file = (name) => path.join(dir, name);
  const write = (name, contents) => {
    fs.mkdirSync(path.dirname(file(name)), { recursive: true });
    fs.writeFileSync(file(name), contents);
  };
  write(
    "features.js",
    'window.FEATURES = [["Share","Export","Download","mvp"]];\n',
  );
  write("project.js", projectSource);
  write("bindings.json", '{"rules":[]}\n');
  write(
    "config.json",
    JSON.stringify({
      layout: 2,
      features: {
        file: "features.js",
        global: "FEATURES",
        columns: { area: 0, name: 1, desc: 2, phase: 3 },
      },
      project: "project.js",
      rules: "bindings.json",
      canvases: [],
    }),
  );
  const cfg = {
    ...JSON.parse(fs.readFileSync(file("config.json"), "utf8")),
    __dir: dir,
    __file: file("config.json"),
  };
  try {
    return run({ cfg, root, file, write, dir });
  } finally {
    fs.rmSync(root, { force: true, recursive: true });
  }
}

function filesIn(directory) {
  const results = {};
  const walk = (dir, prefix = "") => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const key = prefix + entry.name;
      if (entry.isDirectory()) walk(path.join(dir, entry.name), key + "/");
      else
        results[key] = fs
          .readFileSync(path.join(dir, entry.name))
          .toString("hex");
    }
  };
  walk(directory);
  return results;
}

test("migration rejects occupied target paths before changing any legacy data", () => {
  withLegacyProject(({ cfg, root, write, dir }) => {
    write(
      "bindings/bindings.json",
      '{"rules":[{"id":"valuable-existing-rule"}]}\n',
    );
    const before = filesIn(dir);
    assert.throws(
      () => migrate(cfg, { write: true, root }),
      /already exists|occupied/i,
    );
    assert.deepEqual(
      filesIn(dir),
      before,
      "a destination collision must preserve every original byte",
    );
  });
});

test("failed migration validation restores existing README and all source bytes", () => {
  withLegacyProject(({ cfg, root, write, dir }) => {
    // A Date in a legacy JS project becomes a string in JSON. Validation must
    // detect that changed representation and undo the entire migration.
    write(
      "project.js",
      'window.PROJECT = { name: "Acme", phases: [{ k: "mvp", t: "MVP" }], released: new Date("2026-01-01") };',
    );
    write("README.md", "# The feature map's files\nMy existing content.\n");
    const before = filesIn(dir);
    assert.throws(
      () => migrate(cfg, { write: true, root }),
      /read differently/,
    );
    assert.deepEqual(
      filesIn(dir),
      before,
      "rollback restores all original files and README contents",
    );
  });
});

test("malformed project marker prevents migration before legacy files change", () => {
  for (const invalid of ["{invalid-json", "null"]) {
    withLegacyProject(({ cfg, root, dir }) => {
      fs.writeFileSync(path.join(root, ".feature-map.json"), invalid);
      const before = filesIn(root);
      assert.throws(() => migrate(cfg, { write: true, root }));
      assert.deepEqual(
        filesIn(root),
        before,
        "a malformed root marker leaves source files intact",
      );
      assert.equal(
        fs.existsSync(path.join(dir, "product/features.json")),
        false,
      );
    });
  }
});
