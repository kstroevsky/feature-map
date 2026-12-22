#!/usr/bin/env node
// Read-only compatibility check against a real project or a synthetic fixture.
// Every output goes into a temporary directory, never the project's dist or plan.
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";
import { build } from "../tool/lib/build.mjs";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const configFile = process.argv[2] || process.env.FEATURE_MAP_CONFIG;
if (!configFile)
  throw new Error(
    "usage: node scripts/measure-build.mjs /path/to/feature-map/config.json",
  );
const absoluteConfig = path.resolve(configFile);
const cfg = JSON.parse(fs.readFileSync(absoluteConfig, "utf8"));
cfg.__file = absoluteConfig;
cfg.__dir = path.dirname(absoluteConfig);
// Exercise the current source template without rewriting any consumer's vendored copy.
cfg.page = path.join(repo, "tool", "panel", "panel.html");

const temp = fs.mkdtempSync(path.join(os.tmpdir(), "feature-map-verify-"));
const sha = (p) =>
  crypto.createHash("sha256").update(fs.readFileSync(p)).digest("hex");
try {
  const runs = [];
  for (const n of [1, 2]) {
    const out = path.join(temp, `run-${n}`);
    const start = performance.now();
    const result = build(cfg, { out, dry: true });
    runs.push({
      buildId: result.buildId,
      timeMs: Math.round(performance.now() - start),
      pageBytes: fs.statSync(result.page).size,
      pageSha256: sha(result.page),
      files: JSON.parse(fs.readFileSync(path.join(out, "build.json"), "utf8"))
        .files,
      page: result.page,
    });
  }
  assert.equal(
    runs[0].buildId,
    runs[1].buildId,
    "build IDs differ for the same project",
  );
  assert.equal(
    runs[0].pageSha256,
    runs[1].pageSha256,
    "generated HTML differs",
  );
  assert.deepEqual(
    runs[0].files,
    runs[1].files,
    "published asset hashes differ",
  );
  const { buildId, pageBytes, pageSha256, timeMs } = runs[0];
  console.log(
    JSON.stringify(
      {
        project: absoluteConfig,
        buildId,
        pageBytes,
        pageSha256,
        timeMs,
        repeatTimeMs: runs[1].timeMs,
        deterministic: true,
      },
      null,
      2,
    ),
  );
} finally {
  fs.rmSync(temp, { recursive: true, force: true });
}
