import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { developmentFixture } from "../packages/fixtures/development.mjs";
import { findChrome, launch, serve } from "../tool/cdp.mjs";
import { build } from "../tool/lib/build.mjs";
import { loadConfig } from "../tool/lib/project.mjs";
import { prepareOriginalPanel } from "../tool/test/helpers/original-panel.mjs";

const [mode, input, output, subset] = process.argv.slice(2);
assert.ok(
  ["performance", "graph", "screenshots"].includes(mode) && input && output,
  "Usage: node scripts/phase-0-baseline.mjs <performance|graph> <scratch-config> <output> or screenshots <published-files-dir> <output>",
);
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
  return { ...metrics, errors: [...page.errors] };
}

async function graphSample(entry, run) {
  page.errors.length = 0;
  await page.goto(`${entry}?g6=local&sample=${run}#workspace`);
  const ready = await page.eval(`(async () => {
    const deadline = performance.now() + 12000;
    while (performance.now() < deadline) {
      if (window.FeatureMapPanel?.ws.drawn && !window.FeatureMapPanel.ws.busy) return true;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    return false;
  })()`);
  if (!ready) return { initialized: false, errors: [...page.errors] };

  const layerSwitchMs = await page.eval(`(async () => {
    const layer = document.querySelector(".g-layers button:not([disabled])");
    if (!layer) return null;
    const start = performance.now();
    layer.click();
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const deadline = start + 3000;
    while (FeatureMapPanel.ws.busy && performance.now() < deadline) {
      await new Promise(resolve => requestAnimationFrame(resolve));
    }
    return FeatureMapPanel.ws.busy ? null : +(performance.now() - start).toFixed(1);
  })()`);
  const canvas = await page.eval(`(() => {
    const canvas = [...document.querySelectorAll("canvas")].find(node => node.clientWidth > 200 && node.clientHeight > 160);
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    return { x: rect.x + rect.width * 0.6, y: rect.y + rect.height * 0.6 };
  })()`);
  if (!canvas)
    return {
      initialized: true,
      layerSwitchMs,
      panFramesPerSecond: null,
      errors: [...page.errors],
    };
  await page.eval(`(() => {
    window.phase0Frames = [];
    window.phase0PanActive = true;
    function frame(time) {
      window.phase0Frames.push(time);
      if (window.phase0PanActive) requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  })()`);
  await page.mouse("down", canvas.x, canvas.y);
  for (let point = 1; point <= 24; point++) {
    await page.mouse("move", canvas.x + point * 2, canvas.y + point);
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  await page.mouse("up", canvas.x + 48, canvas.y + 24);
  const pan = await page.eval(`(() => {
    window.phase0PanActive = false;
    const frames = window.phase0Frames;
    const frameCount = frames.length;
    const elapsedMs = frames[frameCount - 1] - frames[0];
    return { frameCount, elapsedMs, panFramesPerSecond: elapsedMs > 0 ? +(1000 * (frameCount - 1) / elapsedMs).toFixed(1) : null };
  })()`);
  return { initialized: true, layerSwitchMs, ...pan, errors: [...page.errors] };
}

async function compare(configFile, fixture, size) {
  const cfg = loadConfig(configFile);
  const dist = path.join(work, fixture);
  const current = build(cfg, { out: dist, dry: true });
  await prepareOriginalPanel(cfg, dist);
  if (mode === "graph") {
    const g6 = fs.readFileSync(g6Path);
    const digest = "sha384-" + createHash("sha384").update(g6).digest("base64");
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
    const runs = mode === "graph" && subset !== "psyght-only" ? 1 : 3;
    for (let run = 0; run < runs; run++) {
      const order = run % 2 ? ["current", "0.11.0"] : ["0.11.0", "current"];
      for (const label of order) {
        const prefix = label === "0.11.0" ? "original-v011/" : "";
        const entry = `${server.url}/${prefix}index.html`;
        subjects[label].samples.push(
          mode === "graph"
            ? await graphSample(entry, run)
            : await sample(entry, run),
        );
      }
    }
    return { fixture, features: size ?? current.features.length, subjects };
  } finally {
    await server.close();
  }
}

async function measurePerformance() {
  const results = [await compare(path.resolve(input), "psyght", null)];
  if (subset === "psyght-only") return results;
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

try {
  await page.viewport(1440, 900);
  const browser = await page.send("Browser.getVersion");
  const result =
    mode === "screenshots"
      ? await captureScreens()
      : await measurePerformance();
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
