import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { developmentFixture } from "../../packages/fixtures/development.mjs";
import { serve } from "../../tool/cdp.mjs";
import { build } from "../../tool/lib/build.mjs";
import { loadConfig } from "../../tool/lib/project.mjs";
import { prepareOriginalPanel } from "../../tool/test/helpers/original-panel.mjs";
import { writeEdgeRichRelationships } from "./edge-rich-fixtures.mjs";

export async function measurePerformance({
  mode,
  input,
  subset,
  currentPanelPath,
  work,
  page,
  g6Path,
  sample,
  graphSample,
  settled,
  panelEvidence,
}) {
  async function compare(configFile, fixture, size, graphOptions = {}) {
    const cfg = loadConfig(configFile);
    const selectedPanel = currentPanelPath || path.resolve(cfg.__dir, cfg.page);
    assert.ok(
      fs.statSync(selectedPanel).isFile(),
      `current panel does not exist: ${selectedPanel}`,
    );
    panelEvidence.currentPanel ??= {
      path: selectedPanel,
      sha256: createHash("sha256")
        .update(fs.readFileSync(selectedPanel))
        .digest("hex"),
    };
    const dist = path.join(work, fixture);
    const current = build(
      { ...cfg, page: selectedPanel },
      { out: dist, dry: true },
    );
    await prepareOriginalPanel(cfg, dist);
    if (mode === "graph") {
      const g6 = fs.readFileSync(g6Path);
      const digest =
        "sha384-" + createHash("sha384").update(g6).digest("base64");
      for (const prefix of ["", "original-v011"]) {
        const html = fs.readFileSync(
          path.join(dist, prefix, "index.html"),
          "utf8",
        );
        assert.ok(
          html.includes(digest),
          "the local G6 copy matches the subject’s SRI",
        );
        fs.writeFileSync(path.join(dist, prefix, "g6.min.js"), g6);
      }
    }
    const server = await serve(dist);
    const subjects = {};
    try {
      for (const [label, prefix] of [
        ["0.11.0", "original-v011/"],
        ["current", ""],
      ]) {
        const html = fs.readFileSync(path.join(dist, prefix, "index.html"));
        subjects[label] = {
          bytes: html.length,
          gzipBytes: gzipSync(html).length,
          samples: [],
        };
      }
      // Alternate versions so the same subject doesn't always run first.
      const measuredSamples =
        mode === "graph" ? (subset === "psyght-only" ? 7 : 5) : 3;
      const warmupRuns = mode === "graph" ? 1 : 0;
      const runs = measuredSamples + warmupRuns;
      for (let run = 0; run < runs; run++) {
        const order = run % 2 ? ["current", "0.11.0"] : ["0.11.0", "current"];
        for (const label of order) {
          const prefix = label === "0.11.0" ? "original-v011/" : "";
          const entry = `${server.url}/${prefix}index.html`;
          const result =
            mode === "graph"
              ? await graphSample(
                  page,
                  entry,
                  run,
                  {
                    expectedFeatureCount: current.features.length,
                    ...graphOptions,
                  },
                  settled,
                )
              : await sample(entry, run);
          if (run >= warmupRuns) subjects[label].samples.push(result);
        }
      }
      return {
        fixture,
        features: size ?? current.features.length,
        ...(graphOptions.expectedGraph
          ? { expectedGraph: graphOptions.expectedGraph }
          : {}),
        subjects,
      };
    } finally {
      await server.close();
    }
  }
  const results = [await compare(path.resolve(input), "psyght", null)];
  if (subset === "psyght-only") return results;
  if (mode === "graph" && subset === "edge-rich") {
    for (const size of [100, 250, 500]) {
      const fixture = developmentFixture("large");
      try {
        const cfg = loadConfig(fixture.configFile);
        const file = path.resolve(cfg.__dir, cfg.features.file);
        const rows = JSON.parse(fs.readFileSync(file, "utf8"));
        fs.writeFileSync(
          file,
          JSON.stringify(
            Array.from({ length: size }, (_, index) => {
              const row = rows[index % rows.length];
              return {
                ...row,
                id: `scale-${index + 1}`,
                name: `${row.name} ${index + 1}`,
              };
            }),
          ),
        );
        const expectedGraph = writeEdgeRichRelationships(cfg, size);
        results.push(
          await compare(fixture.configFile, `edge-rich-${size}`, size, {
            expectedGraph,
          }),
        );
      } finally {
        fixture.dispose();
      }
    }
    for (const decisionGroupSize of [10, 25, 50, 100]) {
      const fixture = developmentFixture("large");
      try {
        const cfg = loadConfig(fixture.configFile);
        const file = path.resolve(cfg.__dir, cfg.features.file);
        const rows = JSON.parse(fs.readFileSync(file, "utf8"));
        fs.writeFileSync(
          file,
          JSON.stringify(
            Array.from({ length: 100 }, (_, index) => {
              const row = rows[index % rows.length];
              return {
                ...row,
                id: `scale-${index + 1}`,
                name: `${row.name} ${index + 1}`,
              };
            }),
          ),
        );
        const expectedGraph = writeEdgeRichRelationships(cfg, 100, {
          decisionGroupSize,
          coverAllFeatures: false,
        });
        results.push(
          await compare(
            fixture.configFile,
            `decision-fanout-${decisionGroupSize}`,
            100,
            { expectedGraph },
          ),
        );
      } finally {
        fixture.dispose();
      }
    }
    return results;
  }
  for (const size of [100, 500, 2000, 10000]) {
    const fixture = developmentFixture("large");
    try {
      const cfg = loadConfig(fixture.configFile);
      const file = path.resolve(cfg.__dir, cfg.features.file);
      const rows = JSON.parse(fs.readFileSync(file, "utf8"));
      fs.writeFileSync(
        file,
        JSON.stringify(
          Array.from({ length: size }, (_, index) => {
            const row = rows[index % rows.length];
            return {
              ...row,
              id: `scale-${index + 1}`,
              name: `${row.name} ${index + 1}`,
            };
          }),
        ),
      );
      results.push(
        await compare(fixture.configFile, `synthetic-${size}`, size),
      );
    } finally {
      fixture.dispose();
    }
  }
  return results;
}
