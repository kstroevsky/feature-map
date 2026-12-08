// Reproduce a bounded Workspace rendering trace against the pinned G6 5.1.1 bundle.
// Usage: node scripts/phase-0-baseline/g6-internals-profile.mjs [100|500] [output.json] [decision-group-size] [panel.html]
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { developmentFixture } from "../../packages/fixtures/development.mjs";
import { findChrome, launch, serve } from "../../tool/cdp.mjs";
import { build } from "../../tool/lib/build.mjs";
import { loadConfig } from "../../tool/lib/project.mjs";
import { writeEdgeRichRelationships } from "./edge-rich-fixtures.mjs";

const root = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
const size = Number(process.argv[2] || 500);
assert.ok([100, 500].includes(size), "Fixture size must be 100 or 500");
const decisionGroupSize = Number(process.argv[4] || 10);
assert.ok([10, 25, 50, 100].includes(decisionGroupSize));
assert.ok(size === 100 || decisionGroupSize === 10);
const target = path.resolve(
  process.argv[3] || `/tmp/feature-map-g6-internals-${size}.json`,
);
const panel = path.resolve(
  process.argv[5] || path.join(root, "tool/panel/panel.html"),
);
assert.ok(fs.statSync(panel).isFile(), `Panel does not exist: ${panel}`);
const g6Path = path.join(root, "tool/test/.cache/g6-5.1.1.min.js");
const temp = fs.mkdtempSync(
  path.join(os.tmpdir(), "feature-map-g6-internals-"),
);
const fixture = developmentFixture("large");
let server;
let page;

try {
  const cfg = loadConfig(fixture.configFile);
  const featureFile = path.resolve(cfg.__dir, cfg.features.file);
  const originals = JSON.parse(fs.readFileSync(featureFile, "utf8"));
  fs.writeFileSync(
    featureFile,
    JSON.stringify(
      Array.from({ length: size }, (_, i) => ({
        ...originals[i % originals.length],
        id: `scale-${i + 1}`,
        name: `${originals[i % originals.length].name} ${i + 1}`,
      })),
    ),
  );
  const expected = writeEdgeRichRelationships(cfg, size, {
    decisionGroupSize,
    coverAllFeatures: decisionGroupSize === 10,
  });
  build({ ...cfg, page: panel }, { out: temp, dry: true });
  const g6 = fs.readFileSync(g6Path);
  const sri = "sha384-" + createHash("sha384").update(g6).digest("base64");
  assert.ok(
    fs.readFileSync(path.join(temp, "index.html"), "utf8").includes(sri),
  );
  fs.writeFileSync(path.join(temp, "g6.min.js"), g6);

  server = await serve(temp);
  page = await launch(findChrome());
  await page.viewport(1440, 900);
  const url = `${server.url}/index.html?g6=local#workspace`;
  // This fresh Chrome profile and unique server origin have no saved layers.
  // Wait for Workspace readiness instead of the full page load event.
  await page.send("Page.navigate", { url });
  const result = await page.eval(`(async () => {
    const deadline = performance.now() + 20000;
    while (!window.FeatureMapPanel?.ws.drawn || window.FeatureMapPanel.ws.busy) {
      if (performance.now() > deadline) throw new Error('Workspace initialization timeout');
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    const graph = FeatureMapPanel.ws.graph;
    const controller = graph.context.element;
    const model = graph.context.model;
    if (!controller || !model) throw new Error('G6 5.1.1 internals unavailable');
    const count = data => Object.fromEntries(['nodes', 'edges', 'combos'].map(key => [key, data?.[key]?.size ?? 0]));
    const changes = values => values.reduce((acc, change) => {
      acc[change.type] = (acc[change.type] || 0) + 1;
      return acc;
    }, {});
    let active = null;
    const wrap = (object, method, callback) => {
      const original = object[method];
      if (typeof original !== 'function') throw new Error('Missing G6 method: ' + method);
      object[method] = function (...args) { return callback(original, this, args); };
    };
    wrap(controller, 'computeChangesAndDrawData', (original, receiver, args) => {
      const raw = model.getChanges();
      const result = original.apply(receiver, args);
      if (active && result) {
        active.draws.push({
          raw: changes(raw),
          transformed: Object.fromEntries(['add', 'update', 'remove'].map(operation => [operation, count(result.drawData[operation])])),
        });
      }
      return result;
    });
    wrap(controller, 'computeStyle', (original, receiver, args) => {
      const start = performance.now();
      try { return original.apply(receiver, args); }
      finally {
        if (active) {
          active.styleComputes++;
          active.styleMs += performance.now() - start;
        }
      }
    });
    wrap(controller, 'computeElementDefaultStyle', (original, receiver, args) => {
      if (active) active.callbacks[args[0]] = (active.callbacks[args[0]] || 0) + 1;
      return original.apply(receiver, args);
    });
    for (const [method, kind] of [['createElement', 'created'], ['updateElement', 'updated'], ['destroyElement', 'destroyed']]) {
      wrap(controller, method, (original, receiver, args) => {
        if (active) active[kind][args[0]] = (active[kind][args[0]] || 0) + 1;
        return original.apply(receiver, args);
      });
    }
    for (const method of ['setData', 'draw']) {
      wrap(graph, method, (original, receiver, args) => {
        if (active && method === 'setData') {
          const beforeNodes = new Map(graph.getNodeData().map(node => [node.id, node]));
          const beforeEdges = new Map(graph.getEdgeData().map(edge => [edge.id, edge]));
          const differences = (left, right) => Object.keys({ ...left, ...right }).filter(key => left?.[key] !== right?.[key]);
          const inspect = (nodes, before) => nodes.map(node => {
            const previous = before.get(node.id);
            return previous && { id: node.id, data: differences(previous.data, node.data),
              style: differences(previous.style, node.style) };
          }).filter(result => result && (result.data.length || result.style.length)).slice(0, 5);
          active.diffSamples = {
            nodes: inspect(args[0].nodes, beforeNodes), edges: inspect(args[0].edges, beforeEdges),
          };
        }
        const start = performance.now();
        const result = original.apply(receiver, args);
        const record = () => { if (active) active.timings[method].push(performance.now() - start); };
        if (result?.then) return result.then(value => { record(); return value; }, error => { record(); throw error; });
        record();
        return result;
      });
    }

    const record = async (label, action, expectedEdges) => {
      active = { label, draws: [], callbacks: {}, created: {}, updated: {}, destroyed: {},
        styleComputes: 0, styleMs: 0, timings: { setData: [], draw: [] } };
      const identity = controller.getElement('f:scale-1');
      const start = performance.now();
      action();
      const timeout = start + 18000;
      while (performance.now() < timeout) {
        const edges = graph.getEdgeData().length;
        if (!FeatureMapPanel.ws.busy && edges === expectedEdges) break;
        await new Promise(resolve => requestAnimationFrame(resolve));
      }
      const elapsedMs = performance.now() - start;
      const completed = !FeatureMapPanel.ws.busy && graph.getEdgeData().length === expectedEdges;
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const output = { ...active, elapsedMs, completed, edges: graph.getEdgeData().length,
        identityRetained: controller.getElement('f:scale-1') === identity };
      active = null;
      if (!completed) throw new Error('Graph switch did not finish: ' + label);
      return output;
    };
    const toggle = key => {
      const button = document.querySelector('.g-layers button[data-fkey="wr:' + key + '"]');
      if (!button) throw new Error('Missing layer: ' + key);
      button.click();
    };
    const before = { nodes: graph.getNodeData().length, edges: graph.getEdgeData().length,
      flow: graph.getEdgeData().filter(edge => edge.data?.layer === 'flow').length,
      decision: graph.getEdgeData().filter(edge => edge.data?.layer === 'decision').length };
    const results = [
      await record('decision-enable', () => toggle('decision'), before.edges + ${expected.decisionEdges}),
      await record('decision-disable', () => toggle('decision'), before.edges),
      await record('flow-disable', () => toggle('flow'), before.edges - ${expected.flowEdges}),
      await record('flow-enable', () => toggle('flow'), before.edges),
    ];
    return { before, after: { nodes: graph.getNodeData().length, edges: graph.getEdgeData().length }, results };
  })()`);
  assert.equal(result.before.nodes >= size, true);
  assert.equal(result.before.decision, 0);
  assert.equal(result.before.flow, expected.flowEdges);
  assert.equal(result.after.edges, result.before.edges);
  assert.ok(result.results.every((entry) => entry.completed));
  const data = {
    date: "2026-12-07",
    fixture: { size, ...expected },
    panelSha256: createHash("sha256")
      .update(fs.readFileSync(panel))
      .digest("hex"),
    g6Sha384: sri,
    browser: await page.send("Browser.getVersion"),
    ...result,
    pageErrors: [...page.errors],
  };
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, JSON.stringify(data, null, 2) + "\n");
  console.log(target);
  for (const result of data.results) {
    console.log(
      JSON.stringify({
        label: result.label,
        elapsedMs: +result.elapsedMs.toFixed(1),
        raw: result.draws.map((draw) => draw.raw),
        transformed: result.draws.map((draw) => draw.transformed),
        callbacks: result.callbacks,
        created: result.created,
        updated: result.updated,
        destroyed: result.destroyed,
        styleMs: +result.styleMs.toFixed(1),
      }),
    );
  }
} finally {
  await page?.close();
  await server?.close();
  fixture.dispose();
  fs.rmSync(temp, { recursive: true, force: true });
}
