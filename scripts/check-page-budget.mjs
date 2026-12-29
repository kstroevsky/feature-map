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
// Pre-Phase-8 baseline (03e25d6): page 503,288/149,669, islands 298,933/89,211,
// combined firstLoad 802,221 raw / 238,439 gzip.
// Per ADR 0002 (docs/adr/0002-phase8-shell-flip.md), Phase 8 retired legacy
// panel fallbacks and apps/panel/legacy/panel.js into modular TypeScript under
// apps/panel/src/app/ + React views under apps/panel/src/ui/, landing parity at
// 758,054 raw / 229,981 gzip. Post-parity backlog features (§5.2 outdated
// approval, §12.1 command palette) add an explicit +3,000 gzip allocation
// (233,000 gzip cap), staying 5,439 gzip bytes below pre-Phase-8 (238,439).
// Per ADR 0003, Preact replaced React: islands 134,053/40,064, firstLoad
// 551,367/170,483. The islands and firstLoad caps are that plus about 3%.
// Per ADR 0005, the Workspace is drawn by islands instead of AntV G6 and page
// code: weight moved from the page to the islands and the first load did not
// grow. The islands cap went up by 11,500 raw / 3,500 gzip, the page cap went
// down by the same amount, and the firstLoad cap stayed.
// Per ADR 0006, Roadmap, Flows, Decisions, Boards and Reference show what is
// left first: the raw firstLoad cap went up by 4,000, every other cap stayed.
export const PAGE_BUDGET = { raw: 423_500, gzip: 131_500 };
export const ISLAND_BUDGET = { raw: 150_500, gzip: 45_000 };
export const FIRST_LOAD_BUDGET = { raw: 572_000, gzip: 176_000 };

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
  assertWithinBudget("combined first load", firstLoadSize, FIRST_LOAD_BUDGET);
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
