import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import * as modern from "../../bind.mjs";
import { withOriginalTool } from "../helpers/original-panel.mjs";

function cli(root, binary, ...args) {
  const result = spawnSync(process.execPath, [binary, ...args], {
    cwd: root,
    encoding: "utf8",
    env: { ...process.env, NODE_PATH: "" },
  });
  assert.equal(
    result.status,
    0,
    `vendored CLI ${args[0]} failed: ${result.stderr}`,
  );
  return result.stdout;
}

function consumerRun(tool, root) {
  fs.mkdirSync(root);
  const result = tool.vendor(root);
  assert.equal(result.copied, true);
  const copied = path.join(root, "tools/feature-bind");
  const binary = path.join(copied, "bind.mjs");
  for (const name of [
    "lib/layout.mjs",
    "lib/setup.mjs",
    "panel/panel.html",
    "runtime/dc-support.js",
    "schemas/config.schema.json",
    "viewer.js",
    "viewer.css",
  ]) {
    assert.ok(
      fs.statSync(path.join(copied, name)).isFile(),
      `missing vendored dependency: ${name}`,
    );
  }
  assert.equal(cli(root, binary, "version").trim(), tool.VERSION);
  assert.match(cli(root, binary, "help"), /migrate <config>/);

  const initOutput = cli(
    root,
    binary,
    "init",
    "feature-map",
    "--name",
    "Acme",
    "--phases",
    "MVP,Beta",
    "--current",
    "MVP",
  );
  assert.match(initOutput, /feature-map/);
  const config = path.join(root, "feature-map/config.json");
  const parsed = JSON.parse(fs.readFileSync(config, "utf8"));
  assert.equal(parsed.layout, 3);
  const built = cli(root, binary, "build", config);
  assert.match(
    cli(root, binary, "doctor", config),
    /the structure and every reference check out/,
  );
  const html = fs.readFileSync(
    path.join(root, "feature-map/dist/index.html"),
    "utf8",
  );
  assert.match(html, /Acme/);
  // 0.11.0 inlines the tool's code; the current builder links it as files beside the page.
  const dist = path.join(root, "feature-map/dist");
  const linked = [
    ...html.matchAll(/<(?:script src|link rel="stylesheet" href)="([^"]+)"/g),
  ]
    .map((m) => m[1])
    .filter((file) => !/^[a-z]+:/i.test(file));
  for (const file of linked)
    assert.ok(
      fs.statSync(path.join(dist, file)).isFile(),
      `the page links ${file}, which the build wrote`,
    );
  assert.ok(
    html.length +
      linked.reduce(
        (sum, file) => sum + fs.statSync(path.join(dist, file)).size,
        0,
      ) >
      200_000,
    "the vendored builder produces the complete page",
  );

  const manifestPath = path.join(copied, ".feature-map-vendor.json");
  if (fs.existsSync(manifestPath)) {
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    assert.equal(manifest.version, tool.VERSION);
    for (const [name, expected] of Object.entries(manifest.files)) {
      const actual = createHash("sha256")
        .update(fs.readFileSync(path.join(copied, name)))
        .digest("hex");
      assert.equal(
        actual,
        expected,
        `vendored ${name} differs from its manifest`,
      );
    }
  }
  return {
    version: tool.VERSION,
    layout: parsed.layout,
    phases: JSON.parse(
      fs.readFileSync(
        path.join(root, "feature-map/product/project.json"),
        "utf8",
      ),
    ).phases,
    features: JSON.parse(
      fs.readFileSync(
        path.join(root, "feature-map/product/features.json"),
        "utf8",
      ),
    ),
    built: /build id:/.test(built) && /wrote /.test(built),
    pageCreated: fs.existsSync(path.join(root, "feature-map/dist/index.html")),
  };
}

test("0.11.0 and current vendored CLIs initialize and build without workspace dependencies", async () => {
  await withOriginalTool(({ temp, tool }) => {
    const original = consumerRun(tool, path.join(temp, "original-consumer"));
    const current = consumerRun(modern, path.join(temp, "current-consumer"));
    assert.deepEqual(
      original.features,
      [],
      "historical init creates an empty feature list",
    );
    assert.equal(original.phases[0].k, "mvp");
    assert.equal(original.phases[1].k, "beta");
    assert.equal(
      original.built,
      true,
      "the historical vendored CLI performs a full build",
    );
    assert.equal(original.pageCreated, true);
    const { version: currentVersion, ...currentBehavior } = current;
    const { version: historicalVersion, ...historicalBehavior } = original;
    assert.equal(currentVersion, modern.VERSION);
    assert.equal(historicalVersion, "0.11.0");
    assert.deepEqual(
      currentBehavior,
      historicalBehavior,
      "the modern vendored CLI changed initialization or build behavior",
    );
  });
});

test("an unchanged 0.11.0 tool upgrades without force and preserves project files", async () => {
  await withOriginalTool(({ temp, tool }) => {
    const root = path.join(temp, "legacy-upgrade");
    fs.mkdirSync(root);
    tool.vendor(root);
    const project = path.join(root, "feature-map");
    fs.mkdirSync(project);
    const userFile = path.join(project, "decisions.json");
    fs.writeFileSync(userFile, '{"userChoice":"keep"}\n');

    const result = modern.vendor(root);
    assert.deepEqual(
      { from: result.from, to: result.to, copied: result.copied },
      { from: "0.11.0", to: modern.VERSION, copied: true },
    );
    assert.equal(fs.readFileSync(userFile, "utf8"), '{"userChoice":"keep"}\n');
    assert.equal(
      JSON.parse(
        fs.readFileSync(
          path.join(root, "tools/feature-bind/.feature-map-vendor.json"),
          "utf8",
        ),
      ).version,
      modern.VERSION,
    );
    const repeated = modern.vendor(root);
    assert.deepEqual(
      { from: repeated.from, to: repeated.to },
      { from: modern.VERSION, to: modern.VERSION },
    );
    assert.equal(fs.readFileSync(userFile, "utf8"), '{"userChoice":"keep"}\n');
  });
});

test("an edited 0.11.0 tool refuses a manifestless upgrade", async () => {
  await withOriginalTool(({ temp, tool }) => {
    const root = path.join(temp, "legacy-edited");
    fs.mkdirSync(root);
    tool.vendor(root);
    const edited = path.join(root, "tools/feature-bind/lib/build.mjs");
    fs.appendFileSync(edited, "\n// User edit\n");

    assert.throws(() => modern.vendor(root), /local changes.*lib\/build\.mjs/);
    assert.equal(
      modern.versionAt(path.join(root, "tools/feature-bind")),
      "0.11.0",
    );
    assert.match(fs.readFileSync(edited, "utf8"), /User edit/);
  });
});

test("0.11.0 upgrade rejects added and missing managed files", async () => {
  await withOriginalTool(({ temp, tool }) => {
    for (const change of ["added", "missing"]) {
      const root = path.join(temp, `legacy-${change}`);
      fs.mkdirSync(root);
      tool.vendor(root);
      const dir = path.join(root, "tools/feature-bind");
      const changed = path.join(dir, "panel", "custom.css");
      if (change === "added") fs.writeFileSync(changed, "/* local */\n");
      else fs.rmSync(path.join(dir, "schemas/boards.schema.json"));

      assert.throws(() => modern.vendor(root), /local changes/);
      assert.equal(modern.versionAt(dir), "0.11.0");
      assert.equal(fs.existsSync(changed), change === "added");
    }
  });
});

test("an unrecognized manifestless version is not silently replaced", async () => {
  await withOriginalTool(({ temp, tool }) => {
    const root = path.join(temp, "unknown-version");
    fs.mkdirSync(root);
    tool.vendor(root);
    const dir = path.join(root, "tools/feature-bind");
    const bind = path.join(dir, "bind.mjs");
    fs.writeFileSync(
      bind,
      fs
        .readFileSync(bind, "utf8")
        .replace('VERSION = "0.11.0"', 'VERSION = "0.10.0"'),
    );

    assert.throws(() => modern.vendor(root), /local changes/);
    assert.equal(modern.versionAt(dir), "0.10.0");
  });
});

test("restoring a 0.11.0 tool backup rolls back builds and permits re-upgrade", async () => {
  await withOriginalTool(({ temp, tool }) => {
    const root = path.join(temp, "rollback-consumer");
    fs.mkdirSync(root);
    tool.vendor(root);
    const dir = path.join(root, "tools/feature-bind");
    const config = path.join(root, "feature-map/config.json");
    cli(
      root,
      path.join(dir, "bind.mjs"),
      "init",
      "feature-map",
      "--name",
      "Rollback",
    );
    const userFile = path.join(root, "feature-map/plan/user-notes.md");
    fs.writeFileSync(userFile, "Keep the user's decisions and notes.\n");
    const originalData = fs.readFileSync(userFile);
    const originalBuild = cli(
      root,
      path.join(dir, "bind.mjs"),
      "build",
      config,
    );
    assert.match(originalBuild, /build id:/);

    const backup = path.join(temp, "tool-backup-0.11.0");
    fs.cpSync(dir, backup, { recursive: true });
    modern.vendor(root);
    assert.equal(modern.versionAt(dir), modern.VERSION);
    assert.match(
      cli(root, path.join(dir, "bind.mjs"), "build", config),
      /build id:/,
    );

    // Restore the exact previous tool directory, including its manifest state.
    fs.rmSync(dir, { recursive: true });
    fs.cpSync(backup, dir, { recursive: true });
    assert.equal(modern.versionAt(dir), "0.11.0");
    assert.equal(
      fs.existsSync(path.join(dir, ".feature-map-vendor.json")),
      false,
    );
    assert.match(
      cli(root, path.join(dir, "bind.mjs"), "build", config),
      /build id:/,
    );
    assert.deepEqual(fs.readFileSync(userFile), originalData);

    modern.vendor(root);
    assert.equal(modern.versionAt(dir), modern.VERSION);
    assert.deepEqual(fs.readFileSync(userFile), originalData);
  });
});
