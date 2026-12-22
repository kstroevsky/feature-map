import { describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import { generateCore } from "./build-core.mjs";
import { generateHost } from "./build-host.mjs";
import { generatePanel } from "./build-panel.mjs";
import { generateQueries } from "./build-queries.mjs";
import { generateState } from "./build-state.mjs";
import { compactTemplate, generateTemplate } from "./build-template.mjs";
import { generateViewer } from "./build-viewer.mjs";
import { generateIslands } from "./build-islands.mjs";

const source = path.resolve("apps/panel/legacy/panel.html");
const compiled = path.resolve("tool/panel/panel.html");

describe("generated Artifact template", () => {
  it("reproduces the committed template byte for byte", async () => {
    await expect(generateTemplate({ check: true })).resolves.toEqual({
      changed: false,
    });
    expect(fs.readFileSync(compiled, "utf8")).toBe(
      compactTemplate(fs.readFileSync(source, "utf8")),
    );
  });

  it("minifies only the stylesheet and keeps the design-scan comments", () => {
    const editable = fs.readFileSync(source, "utf8");
    const published = fs.readFileSync(compiled, "utf8");
    const outside = (html) => html.replace(/<style>[\s\S]*?<\/style>/, "");
    expect(outside(published)).toBe(outside(editable));
    expect(published.length).toBeLessThan(editable.length);
    for (const note of editable.match(
      /\/\*\s*impeccable-disable[\s\S]*?\*\//g,
    )) {
      expect(published).toContain(note);
    }
    expect(compactTemplate(published)).toBe(published);
  });

  it("generates a minified viewer that keeps the FeatureBind API", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "feature-map-viewer-"));
    try {
      const output = {
        js: path.join(root, "fm-viewer.js"),
        readableJs: path.join(root, "viewer.js"),
        css: path.join(root, "fm-viewer.css"),
      };
      await generateViewer({ output });
      const script = fs.readFileSync(output.js, "utf8");
      const readable = fs.readFileSync(output.readableJs, "utf8");
      expect(script.length).toBeLessThan(readable.length);
      expect(fs.readFileSync(output.css, "utf8").length).toBeLessThan(
        fs.readFileSync(path.resolve("tool/viewer.css"), "utf8").length,
      );
      for (const bundle of [script, readable]) {
        const context = { window: {}, document: {} };
        vm.runInNewContext(bundle, context);
        for (const name of [
          "init",
          "open",
          "register",
          "configure",
          "variants",
          "close",
          "isOpen",
          "withRuntime",
          "preview",
          "state",
          "sequence",
          "count",
          "steps",
          "boardsFor",
          "slug",
        ]) {
          expect(context.window.FeatureBind[name]).toBeTypeOf("function");
        }
        expect(bundle).not.toMatch(/\bclaude\b/);
        // Inlined single-file exports must never trigger HTML5 script data double-escaped state.
        expect(bundle).not.toContain("<!--");
        expect(bundle).not.toMatch(/<script/i);
        const hardened = context.window.FeatureBind.withRuntime(
          "<html><head><title>Board</title></head><body><button>Go</button></body></html>",
          "",
        );
        expect(hardened).toContain(
          "<meta http-equiv=\"Content-Security-Policy\" content=\"object-src 'none'; base-uri 'none'; form-action 'none';\">",
        );
      }
      const editable = fs.readFileSync(source, "utf8");
      expect(editable).toContain("<!-- @inline ./fm-viewer.js -->");
      expect(editable).toContain("<!-- @inline ./fm-viewer.css -->");
      await expect(generateViewer({ check: true, output })).resolves.toEqual({
        changed: false,
      });
      fs.appendFileSync(output.css, "/* modified */\n");
      await expect(generateViewer({ check: true, output })).rejects.toThrow(
        /generated viewer css differs/,
      );

      // Reproducibility must hold regardless of process.cwd(), relative custom entries must work, and fake FeatureBind entries must fail.
      const prevCwd = process.cwd();
      const nestedDir = path.join(root, "nested");
      fs.mkdirSync(nestedDir, { recursive: true });
      fs.writeFileSync(
        path.join(nestedDir, "valid.js"),
        "window.FeatureBind = { open() { return true; } };\n",
      );
      try {
        process.chdir(root);
        await expect(generateViewer({ check: true })).resolves.toEqual({
          changed: false,
        });
        await expect(
          generateViewer({
            input: {
              js: path.join("nested", "valid.js"),
              css: path.resolve(prevCwd, "tool/viewer.css"),
            },
            output: {
              js: path.join(root, "nested.min.js"),
              readableJs: path.join(root, "nested.readable.js"),
              css: path.join(root, "nested.min.css"),
            },
          }),
        ).resolves.toEqual({ changed: true });
      } finally {
        process.chdir(prevCwd);
      }

      const bogus = path.join(root, "bogus.js");
      fs.writeFileSync(bogus, 'window.Other = "FeatureBind";\n');
      await expect(
        generateViewer({
          input: { js: bogus, css: path.resolve("tool/viewer.css") },
          output: {
            js: path.join(root, "bogus.min.js"),
            css: path.join(root, "bogus.min.css"),
          },
        }),
      ).rejects.toThrow(/viewer must expose window\.FeatureBind/);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("embeds a generated classic script with the same core selectors", async () => {
    const root = fs.mkdtempSync(
      path.join(os.tmpdir(), "feature-map-core-test-"),
    );
    try {
      const output = path.join(root, "fm-core.js");
      await generateCore({ output });
      const context = { window: {} };
      vm.runInNewContext(fs.readFileSync(output, "utf8"), context);
      const row = { id: "f1", kind: "feature", phase: "later" };
      expect(context.window.FMCore.effectivePhase(row, { phase: "now" })).toBe(
        "now",
      );
      expect(
        context.window.FMCore.resolveFlowPhase(
          ["a", "b"],
          [{ k: "later" }, { k: "now" }, { k: "-" }],
          { later: 0, now: 1, "-": 999 },
          (id) => (id === "a" ? "later" : "now"),
        ),
      ).toEqual({ phase: "now", by: ["b"], unphased: [] });
      expect(context.window.FMCore.hasMoved(row, { phase: "later" })).toBe(
        false,
      );
      expect(context.window.FMCore.priority(row, { priority: "high" })).toBe(
        "high",
      );
      expect(
        context.window.FMCore.isExcluded(
          row,
          { priority: "wont" },
          { wont: { exclude: true } },
        ),
      ).toBe(true);
      expect(
        context.window.FMCore.computeWorkspaceLayout({
          mode: "force",
          areas: [{ area: "Core", features: [{ id: "f1" }] }],
          labelWidth: 84,
        }).positions,
      ).toHaveProperty("f1");
      const activity = context.window.FMCore.projectActivityFeed({
        ideas: { idea: { at: "2026-01-01", f: "f1", text: "Saved" } },
        features: {},
        suggestions: {},
        decisions: {},
        variants: {},
        flows: {},
        featureSources: { f1: { name: "Feature", phase: "now" } },
        suggestionSources: [],
        decisionSources: [],
        flowSources: {},
        ideaKinds: { idea: { t: "Idea" } },
        priorities: {},
        phases: {},
        suggestionStatuses: {},
        flowStatuses: [],
        variantTitle: (_featureId, name) => name,
      });
      expect(activity).toHaveLength(1);
      expect(activity[0].action).toEqual({ type: "idea", featureId: "f1" });
      expect(activity[0].s).toBe("Idea · Saved");
      expect(Object.prototype.hasOwnProperty.call(activity[0], "by")).toBe(
        true,
      );
      expect(activity[0].by).toBeUndefined();
      // Keep FMCore focused on browser selectors without re-bundling fm-state.js-owned command planners.
      for (const stateOwned of [
        "appendWorkspaceCommand",
        "captureWorkspaceChange",
        "stepWorkspaceHistory",
        "planWorkspaceFeatureCommand",
        "planWorkspaceVariantCommand",
        "planWorkspaceIdeaCommand",
        "planWorkspaceListCreate",
        "workspaceReplayConflict",
        "createDocumentOperation",
        "rebaseDocumentOperations",
        "reconcileDocumentWriteFailures",
        "supersedeDocumentWriteFailures",
      ]) {
        expect(context.window.FMCore[stateOwned]).toBeUndefined();
      }
      expect(fs.readFileSync(source, "utf8")).toContain(
        "<!-- @inline ./fm-core.js -->",
      );
      fs.appendFileSync(output, "// modified\n");
      await expect(generateCore({ check: true, output })).rejects.toThrow(
        /generated core differs/,
      );
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("bundles imported modules with no runtime module loader", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "feature-map-imports-"));
    try {
      const input = path.join(root, "index.ts");
      const output = path.join(root, "fm-core.js");
      fs.writeFileSync(
        path.join(root, "helper.ts"),
        "export const answer = () => 42;\n",
      );
      fs.writeFileSync(input, 'export { answer } from "./helper";\n');
      await generateCore({ input, output });
      const script = fs.readFileSync(output, "utf8");
      const context = { window: {} };
      vm.runInNewContext(script, context);
      expect(context.window.FMCore.answer()).toBe(42);
      expect(script).not.toMatch(/\bimport\s*\(/);
      await expect(
        generateCore({ check: true, input, output }),
      ).resolves.toEqual({ changed: false });
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("embeds a classic, isolated Claude host adapter", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "feature-map-host-"));
    try {
      const output = path.join(root, "fm-host.js");
      await generateHost({ output });
      const context = { window: {} };
      vm.runInNewContext(fs.readFileSync(output, "utf8"), context);
      expect(context.window.FMHost.detect()).toBeNull();
      const injected = context.window.FMHost.fromServices({
        db: { collection: () => ({}) },
      });
      expect((await injected.database()).collection).toBeTypeOf("function");
      expect(context.window.claude).toBeUndefined();
      expect(fs.readFileSync(source, "utf8")).toContain(
        "<!-- @inline ./fm-host.js -->",
      );
      await expect(generateHost({ check: true, output })).resolves.toEqual({
        changed: false,
      });
      fs.appendFileSync(output, "// modified\n");
      await expect(generateHost({ check: true, output })).rejects.toThrow(
        /generated host differs/,
      );
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("bundles a fresh vanilla Zustand selection store for each Artifact panel", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "feature-map-state-"));
    try {
      const output = path.join(root, "fm-state.js");
      await generateState({ output });
      const context = { window: {} };
      vm.runInNewContext(fs.readFileSync(output, "utf8"), context);
      const first = context.window.FMState.createWorkspaceSelection();
      const second = context.window.FMState.createWorkspaceSelection();
      first.getState().setSelectedIds(["export"]);
      expect([...first.getState().selectedIds]).toEqual(["export"]);
      expect([...second.getState().selectedIds]).toEqual([]);
      expect(Object.isFrozen(first.getState().selectedIds)).toBe(true);
      const viewer = context.window.FMState.createWorkspaceViewer({
        layout: "force",
        layers: { flow: true },
        rail: true,
        flow: undefined,
      });
      viewer.getState().toggleLayer("flow");
      expect(viewer.getState().layers.flow).toBe(false);
      const history = context.window.FMState.createWorkspaceHistory();
      history
        .getState()
        .replaceHistory({ undo: [{ label: "Approve", rec: [] }], redo: [] });
      expect(history.getState().undo).toHaveLength(1);
      expect(context.window.FMState.reconcileDocumentWriteFailures).toBeTypeOf(
        "function",
      );
      expect(fs.readFileSync(source, "utf8")).toContain(
        "<!-- @inline ./fm-state.js -->",
      );
      await expect(generateState({ check: true, output })).resolves.toEqual({
        changed: false,
      });
      fs.appendFileSync(output, "// modified\n");
      await expect(generateState({ check: true, output })).rejects.toThrow(
        /generated state differs/,
      );
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("generates a minified classic script for the modular TypeScript panel shell and retires legacy panel.js", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "feature-map-panel-"));
    try {
      const output = path.join(root, "fm-panel.js");
      await generatePanel({ output });
      const script = fs.readFileSync(output, "utf8");

      expect(fs.existsSync(path.resolve("apps/panel/legacy/panel.js"))).toBe(
        false,
      );
      expect(script).toContain("FeatureMapPanel=");
      expect(script).not.toMatch(/\bimport\s*\(/);
      expect(() => new vm.Script(script)).not.toThrow();
      expect(fs.readFileSync(source, "utf8")).toContain(
        "<!-- @inline ./fm-panel.js -->",
      );
      await expect(generatePanel({ check: true, output })).resolves.toEqual({
        changed: false,
      });
      fs.appendFileSync(output, "// modified\n");
      await expect(generatePanel({ check: true, output })).rejects.toThrow(
        /generated panel script differs/,
      );
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("publishes the production island IIFE as a checked classic script", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "feature-map-islands-"));
    try {
      const input = path.join(root, "feature-map-islands.js");
      const output = path.join(root, "fm-islands.js");
      const bundle =
        "var FeatureMapIslands = { mountFeatureWorkspace: function () {} };";
      fs.writeFileSync(input, bundle);

      expect(generateIslands({ input, output })).toEqual({ changed: true });
      expect(fs.readFileSync(output, "utf8")).toBe(bundle);
      expect(() =>
        generateIslands({ input, output, check: true }),
      ).not.toThrow();
      fs.appendFileSync(output, "// modified\n");
      expect(() => generateIslands({ input, output, check: true })).toThrow(
        /differs from the Vite artifact/,
      );
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("calls React's element functions by a short name in our own components", () => {
    const islands = fs.readFileSync("tool/panel/fm-islands.js", "utf8");
    expect(islands).not.toMatch(/\(0,\s*[\w$]+\.(?:jsxs?|use[A-Z]\w*)\)\(/);
  });

  it("generates a zero-dependency ESM query registry for the CLI", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "feature-map-queries-"));
    try {
      const output = path.join(root, "fm-queries.mjs");
      generateQueries({ output });
      expect(() => generateQueries({ check: true, output })).not.toThrow();

      const mod = await import(`${output}?t=${Date.now()}`);
      const tools = mod.listQueryTools();
      expect(tools.map((tool) => tool.name)).toEqual([
        "get_project_context",
        "get_feature",
        "search_features",
        "get_relationships",
        "get_user_flows",
        "get_decisions",
        "get_design_evidence",
      ]);

      const context = mod.executeProductQuery(
        {
          project: {
            name: "Demo",
            rules: [],
            phases: [{ key: "1", title: "P1" }],
          },
          features: [],
          canvases: [],
          bindingsByFeature: {},
          flows: [],
          decisions: [],
          conflicts: [],
          suggestions: [],
          linksByFeature: {},
        },
        "get_project_context",
      );
      expect(context.project.name).toBe("Demo");
      expect(context.totals.features).toBe(0);

      fs.appendFileSync(output, "\n// modified\n");
      expect(() => generateQueries({ check: true, output })).toThrow(
        /generated query registry differs/,
      );
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("refuses missing markers without replacing an earlier valid page", async () => {
    const root = fs.mkdtempSync(
      path.join(os.tmpdir(), "feature-map-template-test-"),
    );
    try {
      const input = path.join(root, "source.html");
      const output = path.join(root, "dist/index.html");
      fs.writeFileSync(input, fs.readFileSync(source, "utf8"));
      await generateTemplate({ input, output });
      const original = fs.readFileSync(output, "utf8");
      fs.writeFileSync(input, original.replace("<!-- @project -->", ""));
      await expect(generateTemplate({ input, output })).rejects.toThrow(
        /requires exactly one/,
      );
      expect(fs.readFileSync(output, "utf8")).toBe(original);
      fs.writeFileSync(
        input,
        original + "\n<!-- extra marker of page change -->",
      );
      await expect(
        generateTemplate({ input, output, check: true }),
      ).rejects.toThrow(/differs/);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("keeps translate.js as a pure FeatureMapI18n.tr engine without MutationObserver DOM walking (C7)", () => {
    const script = fs.readFileSync(
      path.resolve("tool/panel/i18n/translate.js"),
      "utf8",
    );
    expect(script).not.toContain("MutationObserver");
    expect(script).not.toContain("createTreeWalker");
    const dict = JSON.parse(
      fs.readFileSync(path.resolve("tool/panel/i18n/ru.json"), "utf8"),
    );
    const context = {
      window: { FEATURE_MAP_I18N: dict },
      document: { documentElement: { lang: "en" } },
    };
    vm.runInNewContext(script, context);
    expect(context.document.documentElement.lang).toBe("ru");
    expect(context.window.FeatureMapI18n.tr("Features")).toBe("Функции");
    expect(context.window.FeatureMapI18n.tr("5 features")).toBe("5 функций");
  });
});
