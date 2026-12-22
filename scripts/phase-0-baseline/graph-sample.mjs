import assert from "node:assert/strict";
import { measurePan } from "./graph-pan.mjs";

export async function graphSample(page, entry, run, options = {}, settled) {
  const { expectedFeatureCount, expectedGraph } = options;
  page.errors.length = 0;
  const url = `${entry}?g6=local&sample=${run}#workspace`;
  await page.goto(url);
  // The historical and current pages share an origin, so their localStorage
  // would otherwise leak layer preferences between alternating samples.
  await page.eval("localStorage.clear()");
  await page.goto(`${entry}?g6=local&sample=${run}&clean=1#workspace`);
  const ready = await page.eval(`(async () => {
    const startedAt = performance.now();
    const navigation = performance.getEntriesByType("navigation")[0];
    const navigationStart = navigation?.startTime ?? 0;
    const navigationElapsedMs = () => +(performance.now() - navigationStart).toFixed(1);
    const deadline = startedAt + ${expectedGraph ? 20000 : 12000};
    while (performance.now() < deadline) {
      if (window.FeatureMapPanel?.ws.drawn && !window.FeatureMapPanel.ws.busy) {
        return { ready: true, elapsedMs: navigationElapsedMs() };
      }
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    return { ready: false, elapsedMs: navigationElapsedMs() };
  })()`);
  assert.ok(
    ready.ready,
    expectedGraph
      ? `edge-rich graph did not initialize within 20 seconds at ${expectedFeatureCount} features`
      : "Workspace graph did not initialize within 12 seconds",
  );

  await settled();

  const initialGraph = await page.eval(`(() => {
    const graph = FeatureMapPanel.ws.graph;
    if (!graph) return null;
    const nodes = graph.getNodeData();
    const edges = graph.getEdgeData();
    const edgeLayerCounts = {};
    edges.forEach(edge => {
      const layer = edge.data?.layer;
      if (layer) edgeLayerCounts[layer] = (edgeLayerCounts[layer] || 0) + 1;
    });
    return {
      nodeCount: nodes.length,
      featureNodeCount: nodes.filter(node => String(node.id).startsWith("f:")).length,
      edgeCount: edges.length,
      edgeLayerCounts
    };
  })()`);
  assert.ok(
    initialGraph,
    "the Workspace graph should be available after initialization",
  );
  assert.equal(
    initialGraph.featureNodeCount,
    expectedFeatureCount,
    "the graph should contain every fixture feature",
  );
  if (expectedGraph) {
    assert.equal(
      initialGraph.edgeLayerCounts.flow || 0,
      expectedGraph.flowEdges,
      "the initial graph should contain the generated Flow edges",
    );
    assert.equal(
      initialGraph.edgeLayerCounts.decision || 0,
      0,
      "Decision edges should start hidden",
    );
  }

  const measureLayerSwitch = (key, expectedCount, timeoutMs = 3000) =>
    page.eval(`(async () => {
    const key = ${JSON.stringify(key)};
    const expectedCount = ${expectedCount};
    const timeoutMs = ${timeoutMs};
    const layer = document.querySelector('.g-layers button[data-fkey="wr:' + key + '"]');
    if (!layer) return null;
    const before = FeatureMapPanel.wsView.layers[key];
    const beforePressed = layer.getAttribute("aria-pressed");
    const graph = FeatureMapPanel.ws.graph;
    const edgeCounts = () => {
      const edges = graph.getEdgeData();
      const byLayer = {};
      edges.forEach(edge => {
        const layerName = edge.data?.layer;
        if (layerName) byLayer[layerName] = (byLayer[layerName] || 0) + 1;
      });
      return { total: edges.length, byLayer };
    };
    const beforeEdges = edgeCounts();
    const start = performance.now();
    layer.click();
    const target = !before;
    const deadline = start + timeoutMs;
    let after = before;
    let afterEdges = beforeEdges;
    while (performance.now() < deadline) {
      after = FeatureMapPanel.wsView.layers[key];
      afterEdges = edgeCounts();
      if (after === target && !FeatureMapPanel.ws.busy && (afterEdges.byLayer[key] || 0) === expectedCount) break;
      await new Promise(resolve => requestAnimationFrame(resolve));
    }
    after = FeatureMapPanel.wsView.layers[key];
    const afterLayer = document.querySelector('.g-layers button[data-fkey="wr:' + key + '"]');
    afterEdges = edgeCounts();
    const completed = after === target && !FeatureMapPanel.ws.busy && (afterEdges.byLayer[key] || 0) === expectedCount;
    return {
      elapsedMs: completed ? +(performance.now() - start).toFixed(1) : null,
      completed,
      before,
      after,
      beforePressed,
      afterPressed: afterLayer?.getAttribute("aria-pressed") ?? null,
      beforeEdges,
      afterEdges,
    };
  })()`);

  const assertLayerSwitch = (
    measurement,
    key,
    before,
    after,
    beforeCount,
    afterCount,
  ) => {
    assert.ok(measurement, `the ${key} layer control should be available`);
    assert.equal(
      measurement.completed,
      true,
      `${key} layer graph update should finish within the timeout`,
    );
    assert.equal(
      measurement.before,
      before,
      `${key} should start in the expected state`,
    );
    assert.equal(
      measurement.after,
      after,
      `${key} should reach the expected state`,
    );
    assert.equal(measurement.beforePressed, String(before));
    assert.equal(measurement.afterPressed, String(after));
    assert.equal(measurement.beforeEdges.byLayer[key] || 0, beforeCount);
    assert.equal(measurement.afterEdges.byLayer[key] || 0, afterCount);
    assert.ok(
      Number.isFinite(measurement.elapsedMs),
      `${key} layer switch should have a duration`,
    );
  };

  const flowEdgeCount = initialGraph.edgeLayerCounts.flow || 0;
  const switchTimeoutMs = expectedGraph ? 20000 : 3000;
  const flowDisable = await measureLayerSwitch("flow", 0, switchTimeoutMs);
  assertLayerSwitch(flowDisable, "flow", true, false, flowEdgeCount, 0);
  const pan = await measurePan(page);
  assert.ok(
    pan.frameCount > 1 && Number.isFinite(pan.panFramesPerSecond),
    "pan should record animation frames",
  );
  assert.equal(
    pan.cameraMoved,
    true,
    "the pan gesture should move the graph camera",
  );

  const flowEnable = await measureLayerSwitch(
    "flow",
    flowEdgeCount,
    switchTimeoutMs,
  );
  assertLayerSwitch(flowEnable, "flow", false, true, 0, flowEdgeCount);

  let decisionLayerSwitches = [];
  let edgeRichPan = null;
  if (expectedGraph) {
    const decisionEnable = await measureLayerSwitch(
      "decision",
      expectedGraph.decisionEdges,
      switchTimeoutMs,
    );
    assertLayerSwitch(
      decisionEnable,
      "decision",
      false,
      true,
      0,
      expectedGraph.decisionEdges,
    );
    assert.equal(
      decisionEnable.afterEdges.byLayer.flow || 0,
      expectedGraph.flowEdges,
      "enabling Decision should preserve the Flow edges",
    );
    await settled();
    const densePan = await measurePan(page);
    assert.ok(
      densePan.frameCount > 1 && Number.isFinite(densePan.panFramesPerSecond),
      "edge-rich pan should record animation frames",
    );
    assert.equal(
      densePan.cameraMoved,
      true,
      "the edge-rich pan gesture should move the graph camera",
    );
    edgeRichPan = {
      ...densePan,
      activeEdgeCount: decisionEnable.afterEdges.total,
      flowEdgeCount: expectedGraph.flowEdges,
      decisionEdgeCount: expectedGraph.decisionEdges,
    };

    const decisionDisable = await measureLayerSwitch(
      "decision",
      0,
      switchTimeoutMs,
    );
    assertLayerSwitch(
      decisionDisable,
      "decision",
      true,
      false,
      expectedGraph.decisionEdges,
      0,
    );
    assert.equal(
      decisionDisable.afterEdges.byLayer.flow || 0,
      expectedGraph.flowEdges,
      "disabling Decision should preserve the Flow edges",
    );
    decisionLayerSwitches = [decisionEnable, decisionDisable];
  }

  return {
    initialized: true,
    workspaceReadyMs: ready.elapsedMs,
    graph: initialGraph,
    layerSwitchMs: flowDisable.elapsedMs,
    layerSwitchEnableMs: flowEnable.elapsedMs,
    flowLayerSwitches: [flowDisable, flowEnable],
    decisionLayerSwitches,
    edgeRichPan,
    ...pan,
    errors: [...page.errors],
  };
}
