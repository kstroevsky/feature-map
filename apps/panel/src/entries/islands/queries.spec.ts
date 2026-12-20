import { describe, expect, it } from "vitest";
import { DEFAULT_QUERY_CORE } from "../../../../../packages/core/src/queries/executors";
import {
  buildPanelQuerySnapshot,
  createPanelQueryTools,
  type PanelQuerySourceInput,
} from "./queries";

function makePanelSource(note = "Initial PM note"): PanelQuerySourceInput {
  return {
    project: { name: "Demo", summary: "Demo product" },
    rules: ["Keep designs read-only"],
    currentPhase: "1",
    phases: [{ k: "1", t: "Phase 1", s: "MVP" }],
    priorities: [{ k: "must", t: "Must" }],
    statuses: [{ k: "done", t: "Designed" }],
    features: [
      {
        id: "export",
        name: "Export",
        area: "Data",
        desc: "Export data",
        phase: "1",
        status: "done",
        bound: 1,
        steps: 1,
        boardIds: ["main:export.dc.html"],
      },
    ],
    canvases: [
      {
        id: "main",
        title: "Main",
        boards: [{ file: "export.dc.html", title: "Export board" }],
      },
    ],
    bindings: {
      export: [
        {
          canvas: "main",
          board: "export.dc.html",
          tag: "button",
          label: "Export",
          step: 1,
        },
      ],
    },
    flows: [
      {
        id: "flow-1",
        title: "Export flow",
        steps: [{ n: 1, title: "Click export", features: ["export"] }],
      },
    ],
    decisions: [{ id: "d1", question: "CSV or JSON?", features: ["export"] }],
    conflicts: [],
    suggestions: [
      {
        id: "s1",
        kind: "improve",
        title: "Add progress bar",
        features: ["export"],
        proposal: "Show progress while exporting",
      },
    ],
    pm: {
      feat: { export: { note, confirmed: true, links: [] } },
      dec: { d1: { status: "decided", text: "Support both" } },
      sugg: { s1: { status: "accepted" } },
      flow: { "flow-1": { status: "approved" } },
      task: {
        "task-1": {
          id: "task-1",
          featureIds: ["export"],
          instruction: "Implement CSV export",
          status: "accepted",
          assignee: "Claude",
        },
      },
    },
    core: DEFAULT_QUERY_CORE,
    helpers: {
      effectivePhase: () => "1",
      priority: () => "must",
      condition: () => "ready",
      blockers: () => [],
      ideas: () => [
        {
          id: "i1",
          kind: "idea",
          text: "Remember last format",
          by: "u1",
          created: "2026-12-20T00:00:00.000Z",
        },
      ],
      variants: () => [],
      variantChoice: () => ({}),
      boardTitle: () => "Export board",
    },
  };
}

describe("panel query tools adapter", () => {
  it("projects live panel state into the canonical read-only snapshot", () => {
    const snapshot = buildPanelQuerySnapshot(makePanelSource());
    expect(snapshot.project.name).toBe("Demo");
    expect(snapshot.features[0]).toMatchObject({
      id: "export",
      ready: true,
      pmNote: "Initial PM note",
      confirmed: true,
    });
    expect(snapshot.decisions[0]).toMatchObject({
      id: "d1",
      status: "decided",
      decision: "Support both",
    });
    expect(snapshot.suggestions[0]).toMatchObject({
      id: "s1",
      status: "accepted",
    });
    expect(snapshot.tasks).toHaveLength(1);
  });

  it("evaluates page tools against fresh panel state on every call", () => {
    let currentNote = "First note";
    const tools = createPanelQueryTools(() => makePanelSource(currentNote));
    expect(tools.map((tool) => tool.name)).toEqual([
      "get_project_context",
      "get_feature",
      "search_features",
      "get_relationships",
      "get_user_flows",
      "get_decisions",
      "get_design_evidence",
    ]);

    const getFeature = tools.find((tool) => tool.name === "get_feature")!;
    expect(getFeature.execute({ featureId: "export" })).toMatchObject({
      found: true,
      feature: { pmNote: "First note" },
    });

    currentNote = "Updated note";
    expect(getFeature.execute({ featureId: "export" })).toMatchObject({
      found: true,
      feature: { pmNote: "Updated note" },
    });
  });

  it("handles null blockers (excluded/suggested features), live conflict decisions, flow metadata, evidence, and prototype keys", () => {
    const source = makePanelSource();
    source.features = [
      ...source.features,
      {
        id: "wont-feature",
        kind: "feature",
        name: "Excluded feature",
        area: "Data",
        desc: "Excluded via Won't priority",
        phase: "1",
        status: "done",
      },
      {
        id: "constructor",
        kind: "add",
        name: "Suggested prototype-key feature",
        desc: "Suggested addition without area and with numeric phase",
        phase: 2,
        status: "none",
      },
    ];
    source.conflicts = [
      {
        id: "c1",
        title: "Two buttons",
        resolution: "Static recommendation",
        features: ["export"],
      },
    ];
    source.pm.dec = {
      ...source.pm.dec,
      c1: { status: "resolved", text: "PM chose toolbar button" },
    };
    source.flows = [
      {
        id: "flow-1",
        title: "Export flow",
        persona: "Analyst",
        goal: "Export CSV",
        steps: [
          {
            n: 1,
            title: "Click export",
            does: "Clicks toolbar Export",
            features: ["export"],
            screenName: "Report header",
          },
        ],
      },
    ];
    source.evidence = {
      export: {
        d: [["docs/spec.md", 12, "Export report spec"]],
        c: [
          ["src/export.ts", 42, false],
          ["src/export.spec.ts", 9, true],
        ],
        b: [["main", "export.dc.html"]],
      },
    };
    source.helpers.effectivePhase = (feature) => feature.phase;
    source.helpers.blockers = (feature) =>
      feature.id === "export" ? [] : null;

    const tools = createPanelQueryTools(() => source);
    const byName = Object.fromEntries(tools.map((tool) => [tool.name, tool]));

    expect(byName.get_project_context!.execute({})).toMatchObject({
      totals: { features: 2, readyFeatures: 1 },
    });
    expect(
      byName.get_feature!.execute({ featureId: "wont-feature" }),
    ).toMatchObject({
      found: true,
      feature: { ready: false, excluded: true, blockers: [] },
    });
    const addFeature = byName.get_feature!.execute({
      featureId: "constructor",
    });
    expect(addFeature).toMatchObject({
      found: true,
      feature: { kind: "add", ready: false, phase: "2", area: "" },
    });
    expect(
      (addFeature.feature as Record<string, unknown>).excluded,
    ).toBeUndefined();
    expect(
      byName.search_features!.execute({
        includeSuggestions: true,
        phase: "2",
      }),
    ).toMatchObject({ total: 1, features: [{ id: "constructor" }] });
    expect(
      byName.search_features!.execute({
        includeSuggestions: true,
        area: "Data",
      }),
    ).toMatchObject({ total: 2 });
    expect(
      byName.search_features!.execute({ includeSuggestions: true }),
    ).toMatchObject({ total: 3 });
    expect(byName.get_decisions!.execute({ kind: "conflict" })).toMatchObject({
      conflicts: [
        {
          id: "c1",
          resolution: "Static recommendation",
          decision: "PM chose toolbar button",
        },
      ],
    });
    expect(byName.get_user_flows!.execute({})).toMatchObject({
      flows: [
        {
          persona: "Analyst",
          goal: "Export CSV",
          steps: [
            { does: "Clicks toolbar Export", screenName: "Report header" },
          ],
        },
      ],
    });
    expect(
      byName.get_design_evidence!.execute({ featureId: "export" }),
    ).toMatchObject({
      docEvidence: [
        {
          source: "docs/spec.md:12",
          kind: "doc",
          excerpt: "Export report spec",
        },
        { source: "src/export.ts:42", kind: "code" },
        { source: "src/export.spec.ts:9", kind: "test" },
        { source: "main/export.dc.html", kind: "board", label: "Export board" },
      ],
    });
  });

  it("resolves core helpers lazily per call across explicit arg, source.core swaps, globalThis.FMCore, and missing core", () => {
    let calls = 0;
    let currentCore: typeof DEFAULT_QUERY_CORE | undefined;
    const tools = createPanelQueryTools(() => {
      calls += 1;
      const source = makePanelSource();
      delete source.core;
      if (currentCore) source.core = currentCore;
      return source;
    });
    // Must never invoke getSource() eagerly at registration time.
    expect(calls).toBe(0);

    const search = tools.find((tool) => tool.name === "search_features")!;
    // Missing core throws clearly on execution.
    expect(() => search.execute({})).toThrow(/FMCore helpers are required/);
    expect(calls).toBe(1);

    // Swapping source.core dynamically between calls uses the latest core.
    const hits: string[] = [];
    currentCore = {
      ...DEFAULT_QUERY_CORE,
      matchesRow: (...args) => {
        hits.push("v1");
        return DEFAULT_QUERY_CORE.matchesRow(...args);
      },
    };
    expect(search.execute({})).toMatchObject({ total: 1 });
    currentCore = {
      ...DEFAULT_QUERY_CORE,
      matchesRow: (...args) => {
        hits.push("v2");
        return DEFAULT_QUERY_CORE.matchesRow(...args);
      },
    };
    expect(search.execute({})).toMatchObject({ total: 1 });
    expect(hits).toEqual(["v1", "v2"]);

    // Explicit core argument and globalThis.FMCore fallback both work.
    currentCore = undefined;
    const explicit = createPanelQueryTools(() => {
      const source = makePanelSource();
      delete source.core;
      return source;
    }, DEFAULT_QUERY_CORE);
    expect(
      explicit.find((tool) => tool.name === "search_features")!.execute({}),
    ).toMatchObject({ total: 1 });

    const g = globalThis as { FMCore?: typeof DEFAULT_QUERY_CORE };
    const prev = g.FMCore;
    g.FMCore = DEFAULT_QUERY_CORE;
    try {
      expect(search.execute({})).toMatchObject({ total: 1 });
    } finally {
      if (prev === undefined) delete g.FMCore;
      else g.FMCore = prev;
    }
  });
});
