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
  assert.ok(
    html.length > 200_000,
    "the vendored builder produces the complete standalone page",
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
