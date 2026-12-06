import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import {
  developmentFixture,
  developmentScenarios,
} from "../../../packages/fixtures/development.mjs";
import { findChrome, launch, serve } from "../../cdp.mjs";
import { build } from "../../lib/build.mjs";
import { loadConfig } from "../../lib/project.mjs";
import { prepareOriginalPanel } from "../helpers/original-panel.mjs";

const chrome = findChrome();
const golden = new URL("../fixtures/baseline-scenarios.json", import.meta.url);

async function capture(page, url) {
  page.errors.length = 0;
  await page.goto(url + "#table");
  assert.deepEqual(page.errors, []);
  return page.eval(`(() => {
    const panel = window.FeatureMapPanel;
    const initial = panel.exportBaseline();
    const bindings = Object.fromEntries(Object.entries(window.FEATURE_BIND.bindings)
      .map(([id, entries]) => [id, entries.map(entry => [entry.canvas, entry.board, entry.step, entry.key])]));
    const search = initial.features[0]?.name.split(" ")[0] || "absent";
    panel.state.q = search;
    const searched = panel.exportBaseline().filtered;
    return { initial, bindings, search, searched };
  })()`);
}

async function checkNavigation(page) {
  const views = [
    "features",
    "roadmap",
    "flows",
    "decisions",
    "boards",
    "reference",
  ];
  for (const [index, view] of views.entries()) {
    await page.key(String(index + 1));
    const active = await page.eval(`(async () => {
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      return FeatureMapPanel.state.view;
    })()`);
    assert.equal(active, view);
  }
  await page.key("/");
  assert.equal(await page.eval("document.activeElement.id"), "q");
  assert.deepEqual(
    await page.eval(
      `["init","open","sequence","register","preview","isOpen"].map(key => typeof window.FeatureBind[key])`,
    ),
    Array(6).fill("function"),
  );
  assert.deepEqual(page.errors, []);
}

test(
  "development fixture goldens reproduce independently from 0.11.0",
  { skip: !chrome, timeout: 90000 },
  async () => {
    const page = await launch(chrome);
    const historical = {};
    const current = {};
    try {
      for (const scenario of developmentScenarios) {
        const fixture = developmentFixture(scenario);
        let server;
        try {
          const cfg = loadConfig(fixture.configFile);
          const dist = path.join(path.dirname(fixture.configFile), "dist");
          build(cfg, { out: dist, dry: true });
          await prepareOriginalPanel(cfg, dist);
          server = await serve(dist);
          historical[scenario] = await capture(
            page,
            server.url + "/original-v011/index.html",
          );
          if (scenario === "sample") await checkNavigation(page);
          current[scenario] = await capture(page, server.url + "/index.html");
          if (scenario === "sample") await checkNavigation(page);
        } finally {
          if (server) await server.close();
          fixture.dispose();
        }
      }
    } finally {
      await page.close();
    }
    if (process.env.FEATURE_MAP_UPDATE_HISTORICAL_GOLDENS === "1") {
      fs.writeFileSync(golden, JSON.stringify(historical, null, 2) + "\n");
    }
    const expected = JSON.parse(fs.readFileSync(golden, "utf8"));
    for (const scenario of developmentScenarios) {
      assert.deepEqual(
        historical[scenario],
        expected[scenario],
        `0.11.0 golden for ${scenario}`,
      );
      assert.deepEqual(
        current[scenario],
        expected[scenario],
        `current parity for ${scenario}`,
      );
    }
  },
);
