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

async function replayKeyboard(page, url) {
  // Both panels use the same origin. Start each replay with independent UI preferences.
  await page.send("Storage.clearDataForOrigin", {
    origin: new URL(url).origin,
    storageTypes: "local_storage",
  });
  await page.goto(url + "#table");

  const observations = {};
  const read = () =>
    page.eval(`(() => {
      const panel = window.FeatureMapPanel;
      const s = panel.state;
      return {
        view: s.view,
        mode: s.mode,
        selected: s.sel,
        index: s.nav.indexOf(s.sel),
        drawer: s.drawer,
        nav: s.nav.slice(),
        focus: document.activeElement?.id || document.activeElement?.getAttribute("data-fkey") || document.activeElement?.tagName,
        help: !document.getElementById("keysPop").hidden,
        copyMenu: document.getElementById("copyMenu").open,
        search: document.getElementById("q").value,
        query: s.q,
        graphMenu: s.gpop,
        graphQueueOpen: s.qOpen,
        graphSelection: s.gsel.slice(),
        graphLayers: { ...s.layers },
        workspace: {
          selection: panel.ws.sel.slice(),
          menu: panel.ws.menu,
          layout: panel.wsView.layout,
          layers: { ...panel.wsView.layers },
          lines: !!panel.wsView.lines,
          areaLinks: !!panel.wsView.areaLinks,
        },
      };
    })()`);
  const record = async (name) => (observations[name] = await read());
  const switchMode = async (hash, mode) => {
    await page.eval(`(() => {
      const q = document.getElementById("q");
      q.value = "";
      q.dispatchEvent(new Event("input", { bubbles: true }));
      location.hash = ${JSON.stringify(hash)};
    })()`);
    const active = await page.eval(`(async () => {
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      return FeatureMapPanel.state.mode;
    })()`);
    assert.equal(active, mode);
  };

  const initial = await record("table-initial");
  assert.equal(initial.view, "features");
  assert.equal(initial.mode, "table");
  assert.ok(initial.nav.length >= 2);
  const lastIndex = initial.nav.length - 1;
  const drawerStartIndex = lastIndex - 1;
  const drawerNextIndex = lastIndex;
  const drawerNext = initial.nav[drawerNextIndex];

  await page.key("?");
  assert.equal((await record("help-open")).help, true);
  await page.key("Escape");
  assert.equal((await record("help-closed")).help, false);

  await page.eval('document.getElementById("copyMenu").open = true');
  await page.key("Escape");
  assert.equal((await record("copy-menu-closed")).copyMenu, false);

  await page.key("j");
  assert.equal((await record("select-first")).index, 0);
  await page.key("k");
  assert.equal((await record("selection-lower-bound")).index, 0);
  for (let index = 0; index < lastIndex; index++) await page.key("j");
  assert.equal((await record("select-last")).index, lastIndex);
  await page.key("j");
  assert.equal((await record("selection-upper-bound")).index, lastIndex);
  await page.key("k");
  assert.equal((await record("select-previous")).index, lastIndex - 1);

  // The documented drawer shortcuts run from the page, outside focused buttons.
  await page.eval("document.activeElement?.blur()");
  await page.key("o");
  assert.equal(
    (await record("open-with-o")).drawer,
    initial.nav[drawerStartIndex],
  );
  await page.key("j");
  assert.equal((await record("next-while-drawer-open")).drawer, drawerNext);
  await page.key("Escape");
  assert.equal((await record("close-drawer")).drawer, "");
  await page.eval("document.activeElement?.blur()");
  await page.key("Enter");
  assert.equal((await record("open-with-enter")).drawer, drawerNext);
  await page.key("Escape");
  assert.equal((await record("close-enter-drawer")).drawer, "");

  await page.key("j", { mods: ["meta"] });
  assert.equal((await record("meta-j-ignored")).index, drawerNextIndex);
  await page.key("k", { mods: ["alt"] });
  assert.equal((await record("alt-k-ignored")).index, drawerNextIndex);

  await page.key("/");
  assert.equal((await record("search-focused")).focus, "q");
  await page.key("2");
  const typing = await record("typing-suppresses-navigation");
  assert.equal(typing.view, "features");
  assert.equal(typing.mode, "table");
  assert.equal(typing.focus, "q");
  assert.equal(typing.search, "2");
  await page.key("Escape");
  const cleared = await record("escape-clears-search");
  assert.equal(cleared.search, "");
  assert.equal(cleared.focus, "q");
  await page.key("Escape");
  assert.notEqual((await record("escape-blurs-search")).focus, "q");

  const searchTarget = await page.eval(
    "FeatureMapPanel.exportBaseline().features.at(-1)",
  );
  await page.key("/");
  await page.eval(`(() => {
    const q = document.getElementById("q");
    q.value = ${JSON.stringify(searchTarget.name)};
    q.dispatchEvent(new Event("input", { bubbles: true }));
  })()`);
  const matching = await record("search-results");
  assert.equal(matching.query, searchTarget.name.toLowerCase());
  assert.deepEqual(
    matching.nav,
    [searchTarget.id],
    "full-name search isolates the matching feature",
  );
  await page.key("Enter");
  assert.equal((await record("enter-search-result")).drawer, matching.nav[0]);
  await page.key("Escape");
  assert.equal((await record("close-search-result")).drawer, "");

  await switchMode("graph", "graph");
  const graph = await record("graph-initial");
  assert.equal(graph.mode, "graph");
  await page.key("q");
  assert.notEqual(
    (await record("graph-queue-toggle")).graphQueueOpen,
    graph.graphQueueOpen,
  );
  await page.key("f");
  assert.notEqual(
    (await record("graph-flows")).graphLayers.flows,
    graph.graphLayers.flows,
  );
  await page.key("d");
  assert.notEqual(
    (await record("graph-decisions")).graphLayers.decisions,
    graph.graphLayers.decisions,
  );
  for (const [key, layer] of [
    ["w", "screens"],
    ["y", "links"],
  ]) {
    await page.key(key);
    assert.notEqual(
      (await record(`graph-${layer}`)).graphLayers[layer],
      graph.graphLayers[layer],
    );
  }
  await page.key(".");
  assert.equal((await record("graph-filters-open")).graphMenu, "filters");
  await page.key("Escape");
  if ((await record("graph-filters-first-escape")).graphMenu) {
    // The first Escape blurs a focused filter input.
    await page.key("Escape");
  }
  assert.equal((await record("graph-filters-closed")).graphMenu, "");
  await page.key("a", { mods: ["meta"] });
  assert.equal(
    (await record("graph-select-all")).graphSelection.length,
    initial.nav.length,
  );
  await page.key("m");
  assert.equal((await record("graph-status-menu")).graphMenu, "mark");
  await page.key("Escape");
  assert.equal((await record("graph-status-menu-closed")).graphMenu, "");
  await page.key("t");
  await record("graph-to-top-readonly");
  await page.key("Escape");
  assert.equal(
    (await record("graph-clear-selection")).graphSelection.length,
    0,
  );
  await page.eval(`(() => {
    const node = document.querySelector("#gView .g-n");
    if (!node) throw new Error("Graph node missing for modifier selection");
    for (const type of ["pointerdown", "pointerup"]) {
      node.dispatchEvent(new PointerEvent(type, {
        bubbles: true, pointerId: 1, button: 0, shiftKey: true
      }));
    }
  })()`);
  assert.equal(
    (await record("graph-single-selection")).graphSelection.length,
    1,
  );
  await page.key("ArrowUp", { mods: ["alt"] });
  await record("graph-alt-up-readonly");
  await page.key("ArrowDown", { mods: ["alt"] });
  await record("graph-alt-down-readonly");

  await switchMode("workspace", "ws");
  await page.eval(`(async () => {
    const deadline = Date.now() + 10000;
    while (Date.now() < deadline) {
      const ws = FeatureMapPanel.ws;
      if (ws.graph && ws.drawn && !ws.busy && !ws.again && ws.level) return true;
      await new Promise(resolve => setTimeout(resolve, 25));
    }
    throw new Error("Workspace graph did not finish initial rendering");
  })()`);
  const workspace = await record("workspace-initial");
  assert.equal(workspace.mode, "ws");
  await page.key("f");
  assert.equal(
    (await record("workspace-force-layout")).workspace.layout,
    "force",
  );
  await page.key("h");
  assert.equal(
    (await record("workspace-hierarchy-layout")).workspace.layout,
    "hierarchy",
  );
  await page.key("1");
  assert.equal(
    (await record("workspace-flow-layer")).workspace.layers.flow,
    !workspace.workspace.layers.flow,
  );
  await page.key("2");
  assert.equal(
    (await record("workspace-decision-layer")).workspace.layers.decision,
    !workspace.workspace.layers.decision,
  );
  for (const [key, layer] of [
    ["3", "screen"],
    ["4", "needs"],
    ["5", "related"],
  ]) {
    await page.key(key);
    assert.equal(
      (await record(`workspace-${layer}-layer`)).workspace.layers[layer],
      !workspace.workspace.layers[layer],
    );
  }
  await page.key("6");
  assert.notEqual(
    (await record("workspace-all-lines")).workspace.lines,
    workspace.workspace.lines,
  );
  await page.key("7");
  assert.notEqual(
    (await record("workspace-area-links")).workspace.areaLinks,
    workspace.workspace.areaLinks,
  );
  await page.key(".");
  assert.equal(
    (await record("workspace-filters-open")).workspace.menu,
    "filters",
  );
  await page.key("Escape");
  if ((await record("workspace-filters-first-escape")).workspace.menu) {
    await page.key("Escape");
  }
  assert.equal((await record("workspace-filters-closed")).workspace.menu, "");
  await page.key("a", { mods: ["meta"] });
  assert.equal(
    (await record("workspace-select-all")).workspace.selection.length,
    initial.nav.length,
  );
  await page.key("m");
  assert.equal(
    (await record("workspace-status-menu")).workspace.menu,
    "status",
  );
  await page.key("Escape");
  assert.equal(
    (await record("workspace-status-menu-closed")).workspace.menu,
    "",
  );
  await page.key("t");
  await record("workspace-to-top-readonly");
  await page.key("Escape");
  assert.equal(
    (await record("workspace-clear-selection")).workspace.selection.length,
    0,
  );
  assert.deepEqual(page.errors, []);
  return observations;
}

async function replayWritableQueue(page, url) {
  await page.send("Storage.clearDataForOrigin", {
    origin: new URL(url).origin,
    storageTypes: "local_storage",
  });
  await page.goto(url + "#graph");
  const ids = await page.eval(
    "FeatureMapPanel.exportBaseline().features.map(feature => feature.id)",
  );
  assert.equal(ids.length, 3);

  await page.eval(`(() => {
    const ids = ${JSON.stringify(ids)};
    const docs = {
      pmFeatures: Object.fromEntries(ids.map((id, i) => [id, {
        rank: i === 2 ? null : (i + 1) * 10,
        cond: i === 2 ? "decision" : "approved"
      }])),
      pmLists: {
        "manual-parity": { title: "Manual parity list", ids: ids.slice(0, 2) },
        "manual-secondary": { title: "Overlapping manual list", ids: ids.slice(1) },
        "manual-empty": { title: "Empty manual list", ids: [] },
        "smart:approved": { order: [ids[1], ids[0]] }
      }
    };
    window.__parityWrites = [];
    window.__parityDocs = docs;
    const snapshot = name => ({
      docs: Object.entries(docs[name] || {}).map(([id, value]) => ({ id, exists: true, data: () => value })),
      metadata: { fromCache: false, hasPendingWrites: false }
    });
    const db = { collection(name) { return {
      get: async () => snapshot(name),
      onSnapshot(callback) { setTimeout(() => callback(snapshot(name)), 0); return () => {}; },
      doc(id) { return {
        async get() { const value = (docs[name] || {})[id]; return { exists: !!value, data: () => value }; },
        async set(value) {
          window.__parityWrites.push({ name, id, rank: value.rank });
          (docs[name] ||= {})[id] = value;
        },
        async delete() { delete (docs[name] || {})[id]; }
      }; }
    }; } };
    const user = {
      id: async () => "keyboard-parity",
      can: async () => true,
      isOwner: async () => true,
      canEdit: async () => true
    };
    return FeatureMapPanel.connectWith(db, user);
  })()`);
  await page.eval(`(async () => {
    const deadline = Date.now() + 10000;
    while (Date.now() < deadline) {
      const pm = FeatureMapPanel.pm;
      if (pm.canWrite
          && pm.list["manual-parity"]?.ids.length === 2
          && pm.list["manual-secondary"]?.ids.length === 2
          && pm.list["manual-empty"]?.ids.length === 0
          && pm.list["smart:approved"]?.order.length === 2
          && ${JSON.stringify(ids)}.every((id, i) => pm.feat[id]?.rank === (i === 2 ? null : (i + 1) * 10))) return;
      await new Promise(resolve => setTimeout(resolve, 20));
    }
    throw new Error("Writable queue fixture did not load");
  })()`);

  const observations = {};
  const checkpoint = async (label, expectedOrder, minWrites) => {
    const state = await page.eval(`(async () => {
      const deadline = Date.now() + 10000;
      while (Date.now() < deadline) {
        if (window.__parityWrites.filter(w => w.name === "pmFeatures").length >= ${minWrites}
            && FeatureMapPanel.pm.pending === 0) break;
        await new Promise(resolve => setTimeout(resolve, 20));
      }
      const docs = window.__parityDocs.pmFeatures;
      return {
        order: Object.keys(docs).filter(id => docs[id].rank != null).sort((a, b) => docs[a].rank - docs[b].rank),
        ranks: Object.fromEntries(Object.entries(docs).map(([id, value]) => [id, value.rank])),
        writes: window.__parityWrites.filter(w => w.name === "pmFeatures").length
      };
    })()`);
    assert.ok(state.writes >= minWrites, `${label} persisted its write`);
    assert.deepEqual(
      state.order,
      expectedOrder,
      `${label} persisted queue order`,
    );
    observations[label] = state;
  };

  await page.eval(`(() => {
    const node = document.querySelector('#gView .g-n[data-id="${ids[1]}"]');
    if (!node) throw new Error("Graph queue target missing");
    for (const type of ["pointerdown", "pointerup"]) {
      node.dispatchEvent(new PointerEvent(type, {
        bubbles: true, pointerId: 1, button: 0, shiftKey: true
      }));
    }
  })()`);
  assert.deepEqual(await page.eval("FeatureMapPanel.state.gsel"), [ids[1]]);
  await page.key("t");
  await checkpoint("graph-to-top", [ids[1], ids[0]], 1);
  await page.key("ArrowDown", { mods: ["alt"] });
  await checkpoint("graph-alt-down", [ids[0], ids[1]], 2);
  await page.key("ArrowUp", { mods: ["alt"] });
  await checkpoint("graph-alt-up", [ids[1], ids[0]], 3);

  await page.eval('location.hash = "workspace"');
  await page.eval(`(async () => {
    const deadline = Date.now() + 10000;
    while (Date.now() < deadline) {
      const ws = FeatureMapPanel.ws;
      if (FeatureMapPanel.state.mode === "ws" && ws.graph && ws.drawn && !ws.busy && !ws.again) return;
      await new Promise(resolve => setTimeout(resolve, 25));
    }
    throw new Error("Writable Workspace did not finish drawing");
  })()`);
  await page.eval(`FeatureMapPanel.ws.sel = [${JSON.stringify(ids[2])}]`);
  await page.key("ArrowUp", { mods: ["alt"] });
  await checkpoint("workspace-queue-add-at-top", [ids[2], ids[1], ids[0]], 4);
  await page.key("ArrowDown", { mods: ["alt"] });
  await checkpoint("workspace-queue-move-down", [ids[1], ids[2], ids[0]], 7);
  await page.key("t");
  await checkpoint("workspace-to-top", [ids[2], ids[1], ids[0]], 8);

  const checkpointList = async (
    label,
    listId,
    field,
    expectedOrder,
    expectedWrites,
  ) => {
    const state = await page.eval(`(async () => {
      const id = ${JSON.stringify(listId)};
      const field = ${JSON.stringify(field)};
      const deadline = Date.now() + 10000;
      while (Date.now() < deadline) {
        if (window.__parityWrites.filter(w => w.name === "pmLists" && w.id === id).length >= ${expectedWrites}
            && FeatureMapPanel.pm.pending === 0) break;
        await new Promise(resolve => setTimeout(resolve, 20));
      }
      const document = window.__parityDocs.pmLists[id];
      return {
        order: document[field].slice(),
        writes: window.__parityWrites.filter(w => w.name === "pmLists" && w.id === id).length
      };
    })()`);
    assert.equal(
      state.writes,
      expectedWrites,
      `${label} persisted the expected number of writes`,
    );
    assert.deepEqual(
      state.order,
      expectedOrder,
      `${label} persisted list order`,
    );
    observations[label] = state;
  };
  await page.eval(`(() => {
    FeatureMapPanel.ws.list = "manual-parity";
    FeatureMapPanel.ws.sel = [${JSON.stringify(ids[2])}];
  })()`);
  await page.key("ArrowUp", { mods: ["alt"] });
  await checkpointList(
    "manual-list-add-at-top",
    "manual-parity",
    "ids",
    [ids[2], ids[0], ids[1]],
    1,
  );
  await page.key("ArrowDown", { mods: ["alt"] });
  await checkpointList(
    "manual-list-move-down",
    "manual-parity",
    "ids",
    [ids[0], ids[2], ids[1]],
    2,
  );

  await page.eval(`FeatureMapPanel.ws.sel = [${JSON.stringify(ids[0])}]`);
  await page.key("ArrowUp", { mods: ["alt"] });
  await checkpointList(
    "manual-list-top-boundary",
    "manual-parity",
    "ids",
    [ids[0], ids[2], ids[1]],
    2,
  );
  await page.eval(`FeatureMapPanel.ws.sel = [${JSON.stringify(ids[1])}]`);
  await page.key("ArrowDown", { mods: ["alt"] });
  await checkpointList(
    "manual-list-bottom-boundary",
    "manual-parity",
    "ids",
    [ids[0], ids[2], ids[1]],
    2,
  );

  await page.eval(`(() => {
    FeatureMapPanel.ws.list = "manual-empty";
    FeatureMapPanel.ws.sel = [${JSON.stringify(ids[0])}];
  })()`);
  await page.key("ArrowDown", { mods: ["alt"] });
  await checkpointList(
    "empty-manual-list-add-at-end",
    "manual-empty",
    "ids",
    [ids[0]],
    1,
  );

  await page.eval(`(() => {
    FeatureMapPanel.ws.list = "smart:approved";
    FeatureMapPanel.ws.sel = [${JSON.stringify(ids[0])}];
  })()`);
  await page.key("ArrowUp", { mods: ["alt"] });
  await checkpointList(
    "smart-list-reorder",
    "smart:approved",
    "order",
    [ids[0], ids[1]],
    1,
  );
  await page.eval(`FeatureMapPanel.ws.sel = [${JSON.stringify(ids[2])}]`);
  await page.key("ArrowUp", { mods: ["alt"] });
  await checkpointList(
    "smart-list-rejects-nonmember",
    "smart:approved",
    "order",
    [ids[0], ids[1]],
    1,
  );

  observations["saved-list-snapshot"] = await page.eval(`(() => ({
    manual: window.__parityDocs.pmLists["manual-parity"].ids.slice(),
    secondary: window.__parityDocs.pmLists["manual-secondary"].ids.slice(),
    empty: window.__parityDocs.pmLists["manual-empty"].ids.slice(),
    smart: window.__parityDocs.pmLists["smart:approved"].order.slice()
  }))()`);
  assert.deepEqual(page.errors, []);
  return observations;
}

async function replayDesignPreview(page, url) {
  await page.goto(url + "#table");
  const bound = await page.eval(`(() => {
    const panel = FeatureMapPanel;
    const feature = panel.exportBaseline().features.find(f =>
      (window.FEATURE_BIND.bindings[f.id] || []).length > 0);
    if (!feature) throw new Error("No bound feature in design preview fixture");
    panel.state.sel = feature.id;
    return feature.id;
  })()`);
  await page.key("s");
  const state = await page.eval(`(async () => {
    const deadline = Date.now() + 8000;
    while (!FeatureBind.state()?.ready && Date.now() < deadline) {
      await new Promise(resolve => setTimeout(resolve, 20));
    }
    return {
      open: FeatureBind.isOpen(),
      selected: FeatureMapPanel.state.sel,
      viewer: FeatureBind.state()
    };
  })()`);
  assert.equal(state.open, true, "s opens the bound design preview");
  assert.equal(state.selected, bound);
  assert.equal(
    state.viewer?.ready,
    true,
    "the design preview finishes loading its board",
  );
  await page.key("Escape");
  assert.equal(await page.eval("FeatureBind.isOpen()"), false);
  assert.deepEqual(page.errors, []);
  return state;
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

test(
  "historical and current panels replay keyboard interactions identically",
  { skip: !chrome, timeout: 90000 },
  async () => {
    const page = await launch(chrome);
    try {
      for (const scenario of [
        "sample",
        "localized",
        "multi-platform",
        "mature",
      ]) {
        const fixture = developmentFixture(scenario);
        let server;
        try {
          const cfg = loadConfig(fixture.configFile);
          const dist = path.join(path.dirname(fixture.configFile), "dist");
          build(cfg, { out: dist, dry: true });
          await prepareOriginalPanel(cfg, dist);
          server = await serve(dist);
          const historical = await replayKeyboard(
            page,
            server.url + "/original-v011/index.html",
          );
          const current = await replayKeyboard(
            page,
            server.url + "/index.html",
          );
          for (const [step, expected] of Object.entries(historical)) {
            // 0.11.0 drops the focus when it redraws an open drawer; the heading keeps it now.
            const focus =
              expected.drawer && expected.focus === "BODY"
                ? "H2"
                : expected.focus;
            assert.deepEqual(
              current[step],
              { ...expected, focus },
              `${scenario} keyboard parity at ${step}`,
            );
          }
        } finally {
          if (server) await server.close();
          fixture.dispose();
        }
      }
    } finally {
      await page.close();
    }
  },
);

test(
  "historical and current panels persist identical keyboard queue and list reorders",
  { skip: !chrome, timeout: 90000 },
  async () => {
    const fixture = developmentFixture("sample");
    const page = await launch(chrome);
    let server;
    try {
      const cfg = loadConfig(fixture.configFile);
      const dist = path.join(path.dirname(fixture.configFile), "dist");
      build(cfg, { out: dist, dry: true });
      await prepareOriginalPanel(cfg, dist);
      server = await serve(dist);
      const historical = await replayWritableQueue(
        page,
        server.url + "/original-v011/index.html",
      );
      const current = await replayWritableQueue(
        page,
        server.url + "/index.html",
      );
      assert.deepEqual(current, historical);
    } finally {
      if (server) await server.close();
      await page.close();
      fixture.dispose();
    }
  },
);

test(
  "historical and current panels open the same keyboard design preview",
  { skip: !chrome, timeout: 90000 },
  async () => {
    const fixture = developmentFixture("conflicting-designs");
    const page = await launch(chrome);
    let server;
    try {
      const cfg = loadConfig(fixture.configFile);
      const dist = path.join(path.dirname(fixture.configFile), "dist");
      build(cfg, { out: dist, dry: true });
      await prepareOriginalPanel(cfg, dist);
      server = await serve(dist);
      const historical = await replayDesignPreview(
        page,
        server.url + "/original-v011/index.html",
      );
      const current = await replayDesignPreview(
        page,
        server.url + "/index.html",
      );
      assert.deepEqual(current, historical);
    } finally {
      if (server) await server.close();
      await page.close();
      fixture.dispose();
    }
  },
);
