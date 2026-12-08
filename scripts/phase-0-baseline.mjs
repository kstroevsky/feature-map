import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { findChrome, launch, serve } from "../tool/cdp.mjs";
import { graphSample } from "./phase-0-baseline/graph-sample.mjs";
import { measurePerformance } from "./phase-0-baseline/graph-runner.mjs";

const [mode, input, output, subset, currentPanelInput] = process.argv.slice(2);
assert.ok(
  ["performance", "graph", "screenshots"].includes(mode) && input && output,
  "Usage: node scripts/phase-0-baseline.mjs <performance|graph> <config> <output> [psyght-only|edge-rich] [current-panel] or screenshots <published-files-dir> <output>",
);
const currentPanelPath = currentPanelInput
  ? path.resolve(currentPanelInput)
  : null;
if (currentPanelPath) {
  assert.ok(
    fs.statSync(currentPanelPath).isFile(),
    `current panel does not exist: ${currentPanelPath}`,
  );
}
const target = path.resolve(output);
fs.mkdirSync(target, { recursive: true });
const work = fs.mkdtempSync(path.join(os.tmpdir(), "feature-map-phase-0-"));
const routes = [
  "workspace",
  "graph",
  "overview",
  "table",
  "roadmap",
  "flows",
  "decisions",
  "boards",
  "reference",
];
const g6Path = new URL("../tool/test/.cache/g6-5.1.1.min.js", import.meta.url);
const page = await launch(findChrome());
let currentPanelEvidence;
const panelEvidence = { currentPanel: null };

async function settled() {
  await page.eval(`(async () => {
    await document.fonts.ready;
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  })()`);
}

async function captureScreens() {
  const server = await serve(path.resolve(input));
  const shots = [];
  try {
    // The exported production page is rendered without access to the live host.
    await page.send("Network.enable");
    await page.send("Network.setBlockedURLs", {
      urls: ["*claude.ai/*", "*claudeusercontent.com/*"],
    });
    for (const theme of ["light", "dark"]) {
      await page.send("Emulation.setEmulatedMedia", {
        features: [{ name: "prefers-color-scheme", value: theme }],
      });
      for (const route of routes) {
        page.errors.length = 0;
        await page.goto(
          `${server.url}/index.html?capture=${theme}-${route}#${route}`,
        );
        await settled();
        const view = await page.eval(`({
          path: location.hash, color: getComputedStyle(document.documentElement).getPropertyValue("--paper").trim(),
          graph: !!document.querySelector("canvas"),
          heading: [...document.querySelectorAll("h1")].find(node => node.getClientRects().length)?.textContent,
        })`);
        const file = `psyght-published-${theme}-${route}.png`;
        await page.screenshot(path.join(target, file));
        shots.push({ file, theme, route, ...view, errors: [...page.errors] });
      }
    }
  } finally {
    await server.close();
  }
  return shots;
}

async function sample(entry, run) {
  page.errors.length = 0;
  await page.goto(`${entry}?sample=${run}#table`);
  await settled();
  const metrics = await page.eval(`(async () => {
    const paint = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const timed = async action => {
      const start = performance.now();
      action();
      await paint();
      return +(performance.now() - start).toFixed(1);
    };
    const search = document.getElementById("q");
    const open = document.querySelector("tr.fr button.fname, tr.fr .fname");
    const fcp = performance.getEntriesByName("first-contentful-paint")[0]?.startTime ?? null;
    const navigation = performance.getEntriesByType("navigation")[0];
    if (!search || !open) return { fcp, domContentLoadedMs: navigation.domContentLoadedEventEnd, initialized: false };
    const openInspectorMs = await timed(() => open.click());
    const inspectorOpened = !document.querySelector("#drawer").hidden;
    document.activeElement?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    const filterMs = await timed(() => {
      search.value = "report";
      search.dispatchEvent(new Event("input", { bubbles: true }));
    });
    return { initialized: true, fcp, domContentLoadedMs: navigation.domContentLoadedEventEnd, openInspectorMs, inspectorOpened, filterMs };
  })()`);
  assert.ok(
    metrics.initialized && metrics.inspectorOpened,
    "the table and feature inspector should be interactive",
  );
  return { ...metrics, errors: [...page.errors] };
}

try {
  await page.viewport(1440, 900);
  const browser = await page.send("Browser.getVersion");
  const result =
    mode === "screenshots"
      ? await captureScreens()
      : await measurePerformance({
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
        });
  currentPanelEvidence = panelEvidence.currentPanel;
  const exportedPageSha256 =
    mode === "screenshots"
      ? createHash("sha256")
          .update(fs.readFileSync(path.resolve(input, "index.html")))
          .digest("hex")
      : undefined;
  fs.writeFileSync(
    path.join(target, `${mode}.json`),
    JSON.stringify(
      {
        viewport: [1440, 900],
        browser: browser.product,
        mode,
        ...(currentPanelEvidence
          ? { config: path.resolve(input), currentPanel: currentPanelEvidence }
          : {}),
        exportedPageSha256,
        result,
      },
      null,
      2,
    ) + "\n",
  );
  console.log(`${mode}: recorded ${result.length} cases in ${target}`);
} finally {
  await page.close();
  fs.rmSync(work, { recursive: true, force: true });
}
