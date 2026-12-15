#!/usr/bin/env node
// Measure the shipped HTML on a fixed local fixture, including inlined assets.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { developmentFixture } from "../packages/fixtures/development.mjs";
import { APP_DIR, build } from "../tool/lib/build.mjs";

// Phase 0 baseline (2026-12-04): 503,218 raw and 129,834 gzip bytes.
// Review commands and host lifecycle safeguards retain roughly 12.5% headroom over Phase 0.
// Native comments, agent-task adapters and the Board, Decisions, Flows and
// Drawer migration bridges add a small amount of shipped code. The React bundle stays excluded.
export const PAGE_BUDGET = { raw: 560_000, gzip: 148_200 };

export function checkPageBudget(configFile, out) {
  const config = JSON.parse(fs.readFileSync(configFile, "utf8"));
  config.__file = configFile;
  config.__dir = path.dirname(configFile);
  config.page = path.resolve("tool/panel/panel.html");
  const result = build(config, { out, dry: true });
  // The page links the tool's scripts and styles beside it; a first load fetches all of them, so they count together.
  const page = fs.readFileSync(result.page);
  const contents = Buffer.concat([
    page,
    ...Object.keys(result.files)
      .filter((served) => served.startsWith(APP_DIR + "/"))
      .sort()
      .map((served) => fs.readFileSync(path.resolve(result.files[served]))),
  ]);
  const size = {
    raw: contents.byteLength,
    gzip: gzipSync(contents).byteLength,
  };
  for (const [kind, bytes] of Object.entries(size)) {
    if (bytes > PAGE_BUDGET[kind]) {
      throw new Error(
        `shipped HTML ${kind} size ${bytes} exceeds budget ${PAGE_BUDGET[kind]}`,
      );
    }
  }
  return { ...size, page: page.byteLength };
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const fixture = developmentFixture();
  const output = fs.mkdtempSync(path.join(os.tmpdir(), "feature-map-budget-"));
  try {
    console.log(
      "Shipped HTML budget",
      checkPageBudget(fixture.configFile, output),
    );
  } finally {
    fs.rmSync(output, { recursive: true, force: true });
    fixture.dispose();
  }
}
