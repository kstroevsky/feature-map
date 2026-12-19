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
// The page and state runtime include durable agent-task tracking as of Dec 2026.
// React islands have a separate budget because their independently hashed asset
// is measured separately. Keep both caps explicit as new functionality lands.
export const PAGE_BUDGET = { raw: 560_000, gzip: 150_000 };
export const ISLAND_BUDGET = { raw: 300_000, gzip: 90_000 };

const measure = (contents) => ({
  raw: contents.byteLength,
  gzip: gzipSync(contents).byteLength,
});

function assertWithinBudget(label, size, budget) {
  for (const [kind, bytes] of Object.entries(size)) {
    if (bytes > budget[kind]) {
      throw new Error(
        `${label} ${kind} size ${bytes} exceeds budget ${budget[kind]}`,
      );
    }
  }
}

export function checkPageBudget(configFile, out) {
  const config = JSON.parse(fs.readFileSync(configFile, "utf8"));
  config.__file = configFile;
  config.__dir = path.dirname(configFile);
  config.page = path.resolve("tool/panel/panel.html");
  const result = build(config, { out, dry: true });
  // The page links the tool's scripts and styles beside it; a first load fetches all of them, so they count together.
  const page = fs.readFileSync(result.page);
  const appFiles = Object.keys(result.files)
    .filter((served) => served.startsWith(APP_DIR + "/"))
    .sort();
  const islandFiles = appFiles.filter((served) =>
    /^app\/fm-islands\.js$/.test(served),
  );
  if (islandFiles.length !== 1)
    throw new Error(
      `expected one React island asset, found ${islandFiles.length}`,
    );

  const pageContents = Buffer.concat([
    page,
    ...appFiles
      .filter((served) => !islandFiles.includes(served))
      .map((served) => fs.readFileSync(path.resolve(result.files[served]))),
  ]);
  const islands = fs.readFileSync(path.resolve(result.files[islandFiles[0]]));
  const pageSize = measure(pageContents);
  const islandSize = measure(islands);
  const firstLoadSize = measure(Buffer.concat([pageContents, islands]));

  assertWithinBudget("page and legacy assets", pageSize, PAGE_BUDGET);
  assertWithinBudget("React island bundle", islandSize, ISLAND_BUDGET);
  return {
    page: { ...pageSize, html: page.byteLength },
    islands: islandSize,
    firstLoad: firstLoadSize,
  };
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const fixture = developmentFixture();
  const output = fs.mkdtempSync(path.join(os.tmpdir(), "feature-map-budget-"));
  try {
    console.log(
      "Shipped page and React islands budgets",
      checkPageBudget(fixture.configFile, output),
    );
  } finally {
    fs.rmSync(output, { recursive: true, force: true });
    fixture.dispose();
  }
}
