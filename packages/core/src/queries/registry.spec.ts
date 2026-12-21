import { describe, expect, it } from "vitest";
import {
  QUERY_TOOL_DEFINITIONS,
  QUERY_TOOL_NAME_PATTERN,
  assertValidQueryToolName,
  createPageQueryTools,
  executeProductQuery,
  getQueryToolDefinition,
  listQueryTools,
  type ProductQuerySnapshot,
} from "./index";

function createSnapshot(): ProductQuerySnapshot {
  return {
    project: {
      name: "Acme Product",
      summary: "Control panel for Acme",
      rules: ["Designs are read-only", "Keep navigation simple"],
      currentPhase: "1",
      phases: [
        { key: "1", title: "Phase 1", summary: "MVP" },
        { key: "2", title: "Phase 2", summary: "Expansion" },
      ],
      priorities: [
        { key: "must", label: "Must" },
        { key: "should", label: "Should" },
      ],
      statuses: [
        { key: "done", label: "Designed" },
        { key: "none", label: "Not designed" },
      ],
    },
    features: [
      {
        id: "export-report",
        name: "Export report",
        area: "Reporting",
        description: "Export filtered feature data as CSV or JSON",
        phase: "1",
        sourcePhase: "1",
        priority: "must",
        designStatus: "done",
        designNote: "Primary toolbar button",
        condition: "ready",
        boundCount: 2,
        walkthroughSteps: 2,
        boardIds: ["main:export.dc.html"],
        ready: true,
        blockers: [],
        confirmed: true,
        pmNote: "Ship CSV first",
      },
      {
        id: "share-link",
        name: "Share link",
        area: "Collaboration",
        description: "Copy deep links to a report view",
        phase: "2",
        sourcePhase: "1",
        priority: "should",
        designStatus: "none",
        boundCount: 1,
        walkthroughSteps: 0,
        boardIds: ["main:export.dc.html"],
        ready: false,
        blockers: ["Not designed"],
      },
      {
        id: "suggested-audit",
        kind: "add",
        name: "Audit trail export",
        area: "Reporting",
        description: "Proposed audit CSV export",
        phase: "2",
        priority: "",
        designStatus: "none",
        boundCount: 0,
        walkthroughSteps: 0,
        boardIds: [],
        ready: false,
        blockers: ["No priority"],
      },
    ],
    canvases: [
      {
        id: "main",
        title: "Main canvas",
        boards: [
          { file: "export.dc.html", title: "Export dialog", tier: "primary" },
        ],
      },
    ],
    bindingsByFeature: {
      "export-report": [
        {
          canvas: "main",
          board: "export.dc.html",
          boardTitle: "Export dialog",
          tag: "button",
          label: "Export",
          step: 1,
          variant: "modal",
        },
        {
          canvas: "main",
          board: "export.dc.html",
          boardTitle: "Export dialog",
          tag: "button",
          label: "Download CSV",
          step: 2,
          variant: "modal",
        },
      ],
      "share-link": [
        {
          canvas: "main",
          board: "export.dc.html",
          boardTitle: "Export dialog",
          tag: "button",
          label: "Copy link",
        },
      ],
    },
    variantsByFeature: {
      "export-report": {
        variants: [
          {
            name: "modal",
            title: "Modal dialog",
            boards: ["export.dc.html"],
            state: "chosen",
          },
          {
            name: "drawer",
            title: "Inline drawer",
            boards: ["export-drawer.dc.html"],
            state: "rejected",
          },
        ],
        choice: {
          chosen: "modal",
          rejected: ["drawer"],
          why: "Keeps toolbar uncluttered",
        },
      },
    },
    appEvidenceByFeature: {
      "export-report": {
        status: "in",
        screens: ["ExportModal"],
        examples: ["src/export.ts:42"],
        checkedCount: 3,
      },
    },
    docEvidenceByFeature: {
      "export-report": [
        {
          source: "docs/spec.md",
          excerpt: "Users export CSV reports",
          board: "export.dc.html",
          label: "Export",
        },
      ],
    },
    flows: [
      {
        id: "flow-export",
        title: "Export a report",
        status: "approved",
        note: "Verified with PM",
        steps: [
          {
            n: 1,
            title: "Open export dialog",
            features: ["export-report"],
            state: "playable",
          },
          {
            n: 2,
            title: "Share result",
            features: ["share-link"],
            state: "drawn",
          },
        ],
      },
    ],
    decisions: [
      {
        id: "dec-format",
        question: "Which default export format?",
        features: ["export-report", "share-link"],
        status: "open",
      },
    ],
    conflicts: [
      {
        id: "conf-button",
        title: "Duplicate export button",
        resolution: "Keep header action",
        features: ["export-report"],
        status: "open",
      },
    ],
    suggestions: [
      {
        id: "sug-csv-meta",
        kind: "improve",
        title: "Include metadata header in CSV",
        features: ["export-report"],
        proposal: "Add generated timestamp row",
        status: "",
        taskId: "task-1",
        proposedBy: "codex",
      },
    ],
    linksByFeature: {
      "export-report": {
        links: [{ to: "share-link", kind: "related" }],
      },
    },
    ideasByFeature: {
      "export-report": [
        {
          id: "idea-1",
          featureId: "export-report",
          kind: "idea",
          text: "Remember last selected format",
          by: "pm-1",
        },
      ],
    },
    tasks: [
      {
        id: "task-1",
        featureIds: ["export-report"],
        instruction: "Add CSV export metadata proposal",
        status: "completed",
        assignee: "Claude",
        result: {
          summary: "Drafted metadata suggestion",
          proposalIds: ["sug-csv-meta"],
        },
        createdAt: "2026-12-20T10:00:00.000Z",
        updatedAt: "2026-12-20T10:05:00.000Z",
      },
    ],
  };
}

describe("unified product query registry", () => {
  it("registers all seven read-only tools with Claude-API-compliant names", () => {
    const tools = listQueryTools();
    expect(tools.map((tool) => tool.name)).toEqual([
      "get_project_context",
      "get_feature",
      "search_features",
      "get_relationships",
      "get_user_flows",
      "get_decisions",
      "get_design_evidence",
    ]);
    for (const tool of tools) {
      expect(tool.readOnly).toBe(true);
      expect(QUERY_TOOL_NAME_PATTERN.test(tool.name)).toBe(true);
      expect(`mcp__feature_map__${tool.name}`.length).toBeLessThanOrEqual(64);
      expect(tool.inputSchema.additionalProperties).toBe(false);
      expect(getQueryToolDefinition(tool.name)?.name).toBe(tool.name);
    }
    expect(QUERY_TOOL_DEFINITIONS).toHaveLength(7);
    expect(() => assertValidQueryToolName("feature_map.get_feature")).toThrow();
    expect(() =>
      assertValidQueryToolName("a".repeat(55), "feature_map"),
    ).toThrow();
    expect(() =>
      assertValidQueryToolName("get_feature", "feature map"),
    ).toThrow();
  });

  it("summarizes project context, phases, areas, and totals", () => {
    const result = executeProductQuery(createSnapshot(), "get_project_context");
    expect(result).toMatchObject({
      project: {
        name: "Acme Product",
        currentPhase: "1",
        phases: [
          { key: "1", title: "Phase 1", featureCount: 1, readyCount: 1 },
          { key: "2", title: "Phase 2", featureCount: 1, readyCount: 0 },
        ],
      },
      totals: {
        features: 2,
        boundFeatures: 2,
        walkthroughFeatures: 1,
        readyFeatures: 1,
        areas: 2,
        boards: 1,
        flows: 1,
        decisions: 1,
        openDecisions: 1,
        conflicts: 1,
        suggestions: 1,
        pendingSuggestions: 1,
        tasks: 1,
        activeTasks: 0,
      },
    });
  });

  it("returns complete feature context, agent tasks, and closest matches for unknown IDs", () => {
    const snapshot = createSnapshot();
    const found = executeProductQuery(snapshot, "get_feature", {
      featureId: "export-report",
    });
    expect(found).toMatchObject({
      ok: true,
      found: true,
      feature: {
        id: "export-report",
        name: "Export report",
        pmNote: "Ship CSV first",
      },
      tasks: [
        {
          id: "task-1",
          status: "completed",
          result: {
            summary: "Drafted metadata suggestion",
            proposalIds: ["sug-csv-meta"],
          },
        },
      ],
      ideas: [{ id: "idea-1", text: "Remember last selected format" }],
    });

    const byName = executeProductQuery(snapshot, "get_feature", {
      featureId: "Export Report",
    });
    expect(byName).toMatchObject({
      ok: true,
      found: true,
      feature: { id: "export-report" },
    });

    const missing = executeProductQuery(snapshot, "get_feature", {
      featureId: "export",
    });
    expect(missing).toMatchObject({
      ok: true,
      found: false,
      suggestions: ["export-report", "suggested-audit"],
    });

    const invalid = executeProductQuery(snapshot, "get_feature", {});
    expect(invalid).toEqual({
      ok: false,
      found: false,
      error: "featureId is required.",
    });
  });

  it("searches and filters features across text, notes, readiness, and suggestion visibility", () => {
    const snapshot = createSnapshot();
    expect(
      executeProductQuery(snapshot, "search_features", { query: "ship csv" }),
    ).toMatchObject({
      ok: true,
      total: 1,
      returned: 1,
      features: [{ id: "export-report" }],
    });

    expect(
      executeProductQuery(snapshot, "search_features", { ready: false }),
    ).toMatchObject({
      ok: true,
      total: 1,
      features: [{ id: "share-link" }],
    });

    expect(
      executeProductQuery(snapshot, "search_features", {
        area: "Reporting",
        includeSuggestions: true,
      }),
    ).toMatchObject({
      ok: true,
      total: 2,
      features: [{ id: "export-report" }, { id: "suggested-audit" }],
    });

    expect(
      executeProductQuery(snapshot, "search_features", {
        includeSuggestions: true,
        limit: 1,
      }),
    ).toMatchObject({
      ok: true,
      total: 3,
      returned: 1,
    });
  });

  it("projects feature relationships across flows, decisions, screens, and links", () => {
    const result = executeProductQuery(createSnapshot(), "get_relationships", {
      featureId: "export-report",
    });
    expect(result).toMatchObject({
      ok: true,
      found: true,
      feature: { id: "export-report" },
      relatedFeatures: [{ id: "share-link", name: "Share link" }],
    });
    const layers = (result.connections as Array<{ layer: string }>).map(
      (entry) => entry.layer,
    );
    expect(layers).toEqual(["flows", "decisions", "screens", "links"]);
  });

  it("filters user flows, decisions, and design evidence read-only", () => {
    const snapshot = createSnapshot();

    expect(
      executeProductQuery(snapshot, "get_user_flows", {
        featureId: "share-link",
      }),
    ).toMatchObject({
      ok: true,
      found: true,
      total: 1,
      flows: [{ id: "flow-export" }],
    });
    expect(
      executeProductQuery(snapshot, "get_user_flows", {
        flowId: "missing-flow",
      }),
    ).toMatchObject({
      ok: true,
      found: false,
      flows: [],
    });

    expect(
      executeProductQuery(snapshot, "get_decisions", {
        featureId: "export-report",
        kind: "suggestion",
      }),
    ).toMatchObject({
      ok: true,
      totals: { decisions: 0, conflicts: 0, suggestions: 1 },
      suggestions: [{ id: "sug-csv-meta", taskId: "task-1" }],
    });

    const evidence = executeProductQuery(snapshot, "get_design_evidence", {
      featureId: "export-report",
    });
    expect(evidence).toMatchObject({
      ok: true,
      found: true,
      boards: [
        { canvas: "main", board: "export.dc.html", title: "Export dialog" },
      ],
      walkthrough: [
        { step: 1, label: "Export" },
        { step: 2, label: "Download CSV" },
      ],
      variants: { choice: { chosen: "modal" } },
      appEvidence: { status: "in", screens: ["ExportModal"] },
      docEvidence: [{ source: "docs/spec.md" }],
    });

    // Mutating returned output never mutates the underlying snapshot.
    (evidence.boards as Array<{ title: string }>)[0]!.title = "Mutated";
    expect(snapshot.canvases[0]!.boards[0]!.title).toBe("Export dialog");
  });

  it("creates live page query tools and rejects malformed tool invocations cleanly", () => {
    let note = "Initial note";
    const tools = createPageQueryTools(() => {
      const snapshot = createSnapshot();
      snapshot.features[0]!.pmNote = note;
      return snapshot;
    });

    const getFeatureTool = tools.find((tool) => tool.name === "get_feature")!;
    expect(
      getFeatureTool.execute({ featureId: "export-report" }),
    ).toMatchObject({
      feature: { pmNote: "Initial note" },
    });

    note = "Updated live note";
    expect(
      getFeatureTool.handler({ featureId: "export-report" }),
    ).toMatchObject({
      feature: { pmNote: "Updated live note" },
    });

    expect(executeProductQuery(createSnapshot(), "unknown_tool")).toMatchObject(
      {
        ok: false,
      },
    );
    expect(
      executeProductQuery(createSnapshot(), "get_feature", "bad-input"),
    ).toMatchObject({
      ok: false,
    });
  });

  it("handles missing or invalid featureId across get_relationships and get_design_evidence", () => {
    const snapshot = createSnapshot();
    expect(executeProductQuery(snapshot, "get_relationships", {})).toEqual({
      ok: false,
      found: false,
      error: "featureId is required.",
    });
    expect(
      executeProductQuery(snapshot, "get_relationships", {
        featureId: "nonexistent",
      }),
    ).toMatchObject({ ok: true, found: false, suggestions: [] });
    expect(executeProductQuery(snapshot, "get_design_evidence", {})).toEqual({
      ok: false,
      found: false,
      error: "featureId is required.",
    });
    expect(
      executeProductQuery(snapshot, "get_design_evidence", {
        featureId: "share",
      }),
    ).toMatchObject({ ok: true, found: false, suggestions: ["share-link"] });
  });

  it("projects incoming links alongside outgoing links in get_relationships", () => {
    const result = executeProductQuery(createSnapshot(), "get_relationships", {
      featureId: "share-link",
    });
    expect(result).toMatchObject({ ok: true, found: true });
    expect(result.connections).toContainEqual({
      layer: "links",
      direction: "incoming",
      kind: "related",
      otherFeatureId: "export-report",
    });
  });

  it("clamps search limit bounds and filters by phase, priority, and design status", () => {
    const snapshot = createSnapshot();
    expect(
      executeProductQuery(snapshot, "search_features", {
        phase: "1",
        priority: "must",
        status: "done",
        limit: -10,
      }),
    ).toMatchObject({
      ok: true,
      total: 1,
      returned: 1,
      features: [{ id: "export-report" }],
    });
    expect(
      executeProductQuery(snapshot, "search_features", {
        status: "missing-status",
      }),
    ).toMatchObject({ ok: true, total: 0, returned: 0, features: [] });
  });

  it("filters get_decisions by status and kind without mutating snapshot records", () => {
    const snapshot = createSnapshot();
    const res = executeProductQuery(snapshot, "get_decisions", {
      kind: "decision",
      status: "open",
    });
    expect(res).toMatchObject({
      ok: true,
      totals: { decisions: 1, conflicts: 0, suggestions: 0 },
      decisions: [{ id: "dec-format" }],
    });
    (res.decisions as Array<{ features: string[] }>)[0]!.features.push(
      "mutated",
    );
    expect(snapshot.decisions[0]!.features).toEqual([
      "export-report",
      "share-link",
    ]);
  });

  it("handles an empty project snapshot deterministically across all tools", () => {
    const empty: ProductQuerySnapshot = {
      project: { name: "Empty", rules: [], phases: [] },
      features: [],
      canvases: [],
      bindingsByFeature: {},
      flows: [],
      decisions: [],
      conflicts: [],
      suggestions: [],
      linksByFeature: {},
    };
    expect(executeProductQuery(empty, "get_project_context")).toMatchObject({
      totals: { features: 0, boundFeatures: 0, readyFeatures: 0, tasks: 0 },
      areas: [],
    });
    expect(executeProductQuery(empty, "search_features", {})).toMatchObject({
      ok: true,
      total: 0,
      features: [],
    });
    expect(executeProductQuery(empty, "get_user_flows", {})).toMatchObject({
      ok: true,
      total: 0,
      flows: [],
    });
    expect(executeProductQuery(empty, "get_decisions", {})).toMatchObject({
      ok: true,
      totals: { decisions: 0, conflicts: 0, suggestions: 0 },
    });
  });

  it("rejects non-object arguments passed directly to page tool execute/handler", () => {
    const tools = createPageQueryTools(() => createSnapshot());
    const getFeature = tools.find((tool) => tool.name === "get_feature")!;
    expect(
      getFeature.execute(["not", "an", "object"] as unknown as Record<
        string,
        unknown
      >),
    ).toMatchObject({ ok: false });
  });

  it("deep-clones returned tool schemas so caller mutations cannot corrupt the shared registry", () => {
    const first = createPageQueryTools(() => createSnapshot());
    const listFirst = listQueryTools();
    const getFeature = first.find((tool) => tool.name === "get_feature")!;
    (
      getFeature.inputSchema as unknown as Record<string, unknown>
    ).additionalProperties = true;
    (getFeature.parameters as unknown as Record<string, unknown>).required = [];
    (
      listFirst[1]!.inputSchema as unknown as Record<string, unknown>
    ).additionalProperties = true;

    const second = createPageQueryTools(() => createSnapshot());
    const secondGetFeature = second.find(
      (tool) => tool.name === "get_feature",
    )!;
    expect(secondGetFeature.inputSchema.additionalProperties).toBe(false);
    expect(secondGetFeature.parameters.required).toEqual(["featureId"]);
    expect(listQueryTools()[1]!.inputSchema.additionalProperties).toBe(false);
  });

  it("keeps Object.prototype keys like constructor safe across all feature maps", () => {
    const snapshot = createSnapshot();
    snapshot.features = [
      ...snapshot.features,
      {
        id: "constructor",
        name: "Constructor feature",
        area: "Core",
        description: "Uses prototype key as ID",
        phase: "1",
        priority: "must",
        designStatus: "none",
        boundCount: 0,
        walkthroughSteps: 0,
        boardIds: [],
        ready: false,
        blockers: ["Not designed"],
      },
    ];
    expect(
      executeProductQuery(snapshot, "get_feature", {
        featureId: "constructor",
      }),
    ).toMatchObject({ ok: true, found: true, bindings: [], ideas: [] });
    expect(
      executeProductQuery(snapshot, "get_relationships", {
        featureId: "constructor",
      }),
    ).toMatchObject({ ok: true, found: true, connections: [] });
    expect(
      executeProductQuery(snapshot, "get_design_evidence", {
        featureId: "constructor",
      }),
    ).toMatchObject({ ok: true, found: true, bindings: [], docEvidence: [] });
  });

  it("distinguishes existing flow without feature from unknown flowId and preserves persona/goal/step details", () => {
    const snapshot = createSnapshot();
    snapshot.flows = [
      {
        id: "flow-export",
        title: "Export a report",
        persona: "Product manager",
        goal: "Download filtered report",
        steps: [
          {
            n: 1,
            title: "Open export dialog",
            does: "Clicks Export button",
            features: ["export-report"],
            state: "play",
            screen: "main-screen",
            screenName: "Main screen",
            gap: "",
          },
        ],
      },
    ];
    expect(
      executeProductQuery(snapshot, "get_user_flows", {
        flowId: "flow-export",
        featureId: "share-link",
      }),
    ).toEqual({ ok: true, found: true, total: 0, flows: [] });

    expect(
      executeProductQuery(snapshot, "get_user_flows", {
        flowId: "flow-export",
      }),
    ).toMatchObject({
      ok: true,
      found: true,
      flows: [
        {
          id: "flow-export",
          persona: "Product manager",
          goal: "Download filtered report",
          steps: [{ does: "Clicks Export button", screenName: "Main screen" }],
        },
      ],
    });
  });

  it("supports Unicode/Cyrillic fuzzy feature matching, empty decision status, and excluded features", () => {
    const snapshot = createSnapshot();
    snapshot.features = [
      ...snapshot.features,
      {
        id: "экспорт-отчета",
        name: "Экспорт отчёта",
        area: "Отчёты",
        description: "Выгрузка",
        phase: "1",
        priority: "wont",
        designStatus: "none",
        boundCount: 0,
        walkthroughSteps: 0,
        boardIds: [],
        ready: true,
        excluded: true,
        blockers: [],
      },
    ];
    snapshot.decisions = [
      ...snapshot.decisions,
      {
        id: "dec-empty-status",
        question: "Unset status question",
        features: ["export-report"],
        status: "",
      },
    ];
    expect(
      executeProductQuery(snapshot, "get_feature", { featureId: "отчёта" }),
    ).toMatchObject({
      ok: true,
      found: false,
      suggestions: ["экспорт-отчета"],
    });
    expect(executeProductQuery(snapshot, "get_project_context")).toMatchObject({
      totals: { openDecisions: 2, readyFeatures: 1 },
    });
    expect(
      executeProductQuery(snapshot, "get_feature", {
        featureId: "экспорт-отчета",
      }),
    ).toMatchObject({
      ok: true,
      found: true,
      feature: { ready: false, excluded: true },
    });
  });

  it("rejects malformed filter types, invalid enums, and unknown parameters without broadening queries", () => {
    const snapshot = createSnapshot();
    expect(
      executeProductQuery(snapshot, "get_user_flows", { flowId: 42 }),
    ).toMatchObject({ ok: false });
    expect(
      executeProductQuery(snapshot, "search_features", { ready: "false" }),
    ).toMatchObject({ ok: false });
    expect(
      executeProductQuery(snapshot, "search_features", { limit: "5" }),
    ).toMatchObject({ ok: false });
    expect(
      executeProductQuery(snapshot, "search_features", { limit: Number.NaN }),
    ).toMatchObject({ ok: false });
    expect(
      executeProductQuery(snapshot, "get_decisions", { kind: "bogus" }),
    ).toMatchObject({ ok: false });
    expect(
      executeProductQuery(snapshot, "get_project_context", { unexpected: 1 }),
    ).toMatchObject({ ok: false });

    const tools = createPageQueryTools(() => snapshot);
    const flowsTool = tools.find((t) => t.name === "get_user_flows")!;
    expect(
      flowsTool.execute({ flowId: 42 as unknown as string }),
    ).toMatchObject({ ok: false });
  });

  it("returns found:false for unknown featureId in get_user_flows and get_decisions even when dangling plan records exist", () => {
    const snapshot = createSnapshot();
    snapshot.decisions = [
      ...snapshot.decisions,
      {
        id: "dec-stale",
        question: "Old deleted feature question",
        features: ["deleted"],
        status: "open",
      },
    ];
    expect(
      executeProductQuery(snapshot, "get_user_flows", { featureId: "typo" }),
    ).toMatchObject({ ok: true, found: false, total: 0, flows: [] });
    expect(
      executeProductQuery(snapshot, "get_decisions", { featureId: "deleted" }),
    ).toMatchObject({
      ok: true,
      found: false,
      closestFeatures: [],
      totals: { decisions: 0, conflicts: 0, suggestions: 0 },
      decisions: [],
      conflicts: [],
      suggestions: [],
    });
    expect(
      executeProductQuery(snapshot, "get_decisions", {
        featureId: "export-repor",
      }),
    ).toMatchObject({
      ok: true,
      found: false,
      closestFeatures: expect.arrayContaining(["export-report"]),
      suggestions: [],
    });
  });

  it("rejects blank string filters, top-level null, and direct definition.execute invalid args", () => {
    const snapshot = createSnapshot();
    expect(
      executeProductQuery(snapshot, "get_user_flows", { flowId: " " }),
    ).toMatchObject({ ok: false });
    expect(
      executeProductQuery(snapshot, "get_decisions", { featureId: "   " }),
    ).toMatchObject({ ok: false });
    expect(
      executeProductQuery(snapshot, "search_features", { area: " " }),
    ).toMatchObject({ ok: false });
    expect(
      executeProductQuery(snapshot, "get_project_context", null),
    ).toMatchObject({ ok: false });
    expect(
      getQueryToolDefinition("get_user_flows")!.execute(snapshot, {
        flowId: 42,
      }),
    ).toMatchObject({ ok: false });
  });

  it("resolves and deduplicates catalogue boards across canvasless, multi-file, and mixed references without leaking extra fields", () => {
    const snapshot = createSnapshot();
    snapshot.canvases = [
      {
        id: "app",
        title: "App",
        boards: [
          { file: "Main.html", title: "Main Screen" },
          { file: "Other.html", title: "Other Screen" },
        ],
      },
    ];
    snapshot.boards = [
      {
        id: "canvasless-main",
        title: "Main (no canvas)",
        files: ["Main.html"],
      },
      {
        id: "multi-file",
        title: "Multi",
        canvas: "app",
        files: ["Main.html", "Other.html"],
      },
      {
        id: "src-main",
        title: "Src Main",
        canvas: "app",
        files: ["Main.html"],
      },
    ];
    const customExtras = { values: [1, 2] };
    snapshot.features = [
      {
        id: "f-canvasless",
        name: "Bound + canvasless ref",
        area: "Core",
        description: "Test",
        phase: "1",
        priority: "must",
        designStatus: "drawn",
        boundCount: 1,
        walkthroughSteps: 0,
        boardIds: ["canvasless-main"],
        sourceBoardIds: ["canvasless-main"],
        ready: true,
        blockers: [],
        ...({ privateExtras: customExtras } as Record<string, unknown>),
      },
      {
        id: "f-multi-bound",
        name: "Multi bound",
        area: "Core",
        description: "Test",
        phase: "1",
        priority: "must",
        designStatus: "drawn",
        boundCount: 1,
        walkthroughSteps: 0,
        boardIds: ["multi-file"],
        sourceBoardIds: ["multi-file"],
        ready: true,
        blockers: [],
      },
      {
        id: "f-multi-unbound",
        name: "Multi unbound",
        area: "Core",
        description: "Test",
        phase: "1",
        priority: "must",
        designStatus: "drawn",
        boundCount: 0,
        walkthroughSteps: 0,
        boardIds: ["multi-file"],
        sourceBoardIds: ["multi-file"],
        ready: true,
        blockers: [],
      },
      {
        id: "f-mixed-dup",
        name: "Mixed duplicate ref",
        area: "Core",
        description: "Test",
        phase: "1",
        priority: "must",
        designStatus: "drawn",
        boundCount: 0,
        walkthroughSteps: 0,
        boardIds: ["src-main", "app:Main.html"],
        sourceBoardIds: ["src-main", "app:Main.html"],
        ready: true,
        blockers: [],
      },
    ];
    snapshot.bindingsByFeature = {
      "f-canvasless": [{ canvas: "app", board: "Main.html", label: "Go" }],
      "f-multi-bound": [{ canvas: "app", board: "Main.html", label: "Go" }],
    };

    // 1. Canvasless catalogue entry matching uniquely bound Main.html deduplicates to 1 entry.
    const evCanvasless = executeProductQuery(snapshot, "get_design_evidence", {
      featureId: "f-canvasless",
    });
    expect(evCanvasless.boards).toEqual([
      { canvas: "app", board: "Main.html", title: "Main Screen" },
    ]);

    // 2. Multi-file catalogue board preserves uncovered Other.html when Main.html is bound, and preserves both when unbound.
    const evMultiBound = executeProductQuery(snapshot, "get_design_evidence", {
      featureId: "f-multi-bound",
    });
    expect(evMultiBound.boards).toEqual([
      { canvas: "app", board: "Main.html", title: "Main Screen" },
      { canvas: "app", board: "Other.html", title: "Other Screen" },
    ]);
    const evMultiUnbound = executeProductQuery(
      snapshot,
      "get_design_evidence",
      { featureId: "f-multi-unbound" },
    );
    expect(evMultiUnbound.boards).toEqual([
      { canvas: "app", board: "Main.html", title: "Main Screen" },
      { canvas: "app", board: "Other.html", title: "Other Screen" },
    ]);

    // 3. Mixed ["src-main", "app:Main.html"] deduplicates to 1 canonical entry.
    const evMixed = executeProductQuery(snapshot, "get_design_evidence", {
      featureId: "f-mixed-dup",
    });
    expect(evMixed.boards).toEqual([
      { canvas: "app", board: "Main.html", title: "Main Screen" },
    ]);

    // 4. Extra undeclared fields on feature records and project vocabularies are never leaked or aliased.
    const searchRes = executeProductQuery(snapshot, "search_features", {
      query: "canvasless",
    });
    expect(
      (searchRes.features as Array<Record<string, unknown>>)[0]!.privateExtras,
    ).toBeUndefined();

    snapshot.project.priorities = [
      {
        key: "must",
        label: "Must",
        ...({ privateMeta: { secret: true } } as Record<string, unknown>),
      },
    ];
    snapshot.project.statuses = [
      {
        key: "done",
        label: "Done",
        ...({ privateMeta: { secret: true } } as Record<string, unknown>),
      },
    ];
    const ctxRes = executeProductQuery(snapshot, "get_project_context", {});
    expect(
      (
        ctxRes.project as {
          priorities: Array<Record<string, unknown>>;
          statuses: Array<Record<string, unknown>>;
        }
      ).priorities[0]!.privateMeta,
    ).toBeUndefined();
    expect(
      (
        ctxRes.project as {
          priorities: Array<Record<string, unknown>>;
          statuses: Array<Record<string, unknown>>;
        }
      ).statuses[0]!.privateMeta,
    ).toBeUndefined();

    // 5. Catalogue IDs containing ":" or "/" resolve as catalogue entries first (keeping all files),
    // and canvas-only + file-specific source deduplication is independent of source order.
    snapshot.boards = [
      ...snapshot.boards,
      {
        id: "app:Main.html",
        title: "Colon Multi",
        canvas: "app",
        files: ["Main.html", "Other.html"],
      },
      { id: "overview", title: "App Overview", canvas: "app" },
    ];
    snapshot.features = [
      ...snapshot.features,
      {
        id: "f-colon-id",
        name: "Colon ID",
        area: "Core",
        description: "Test",
        phase: "1",
        priority: "must",
        designStatus: "drawn",
        boundCount: 0,
        walkthroughSteps: 0,
        boardIds: ["app:Main.html"],
        sourceBoardIds: ["app:Main.html"],
        ready: true,
        blockers: [],
      },
      {
        id: "f-order-ab",
        name: "Overview then Main",
        area: "Core",
        description: "Test",
        phase: "1",
        priority: "must",
        designStatus: "drawn",
        boundCount: 0,
        walkthroughSteps: 0,
        boardIds: ["overview", "src-main"],
        sourceBoardIds: ["overview", "src-main"],
        ready: true,
        blockers: [],
      },
      {
        id: "f-order-ba",
        name: "Main then Overview",
        area: "Core",
        description: "Test",
        phase: "1",
        priority: "must",
        designStatus: "drawn",
        boundCount: 0,
        walkthroughSteps: 0,
        boardIds: ["src-main", "overview"],
        sourceBoardIds: ["src-main", "overview"],
        ready: true,
        blockers: [],
      },
    ];
    expect(
      executeProductQuery(snapshot, "get_design_evidence", {
        featureId: "f-colon-id",
      }).boards,
    ).toEqual([
      { canvas: "app", board: "Main.html", title: "Main Screen" },
      { canvas: "app", board: "Other.html", title: "Other Screen" },
    ]);
    const evAB = executeProductQuery(snapshot, "get_design_evidence", {
      featureId: "f-order-ab",
    });
    const evBA = executeProductQuery(snapshot, "get_design_evidence", {
      featureId: "f-order-ba",
    });
    expect(evAB.boards).toEqual([
      { canvas: "app", board: "Main.html", title: "Main Screen" },
    ]);
    expect(evBA.boards).toEqual(evAB.boards);
  });

  it("includes source-referenced boards with zero bindings, preserves decision/conflict context, and matches panel triage totals", () => {
    const snapshot = createSnapshot();
    snapshot.boards = [
      {
        id: "export-board",
        title: "Export board",
        canvas: "main",
        files: ["export.dc.html"],
        tier: "main",
      },
      {
        id: "share-board",
        title: "Share sheet board",
        canvas: "main",
        files: ["share.dc.html"],
        tier: "support",
      },
    ];
    snapshot.features = [
      ...snapshot.features,
      {
        id: "source-only",
        name: "Source-only feature",
        area: "Sharing",
        description: "Drawn on share board before element binding",
        phase: "2",
        priority: "should",
        designStatus: "drawn",
        boundCount: 0,
        walkthroughSteps: 0,
        boardIds: ["share-board"],
        ready: false,
        blockers: [],
      },
    ];
    snapshot.decisions = [
      {
        id: "dec-1",
        question: "CSV or JSON?",
        assumption: "CSV",
        why: "Compatibility",
        features: ["export-report"],
        status: "waiting",
      },
    ];
    snapshot.conflicts = [
      {
        id: "conf-1",
        title: "Two buttons",
        quote: "Export now",
        where: "Header toolbar",
        resolution: "Keep one",
        dependsOnDecision: "dec-1",
        suggestionId: "sug-explicit-pending",
        features: ["export-report"],
        status: "open",
      },
    ];
    snapshot.suggestions = [
      {
        id: "sug-untriaged",
        kind: "improve",
        title: "Untriaged suggestion",
        features: ["export-report"],
        status: "",
      },
      {
        id: "sug-explicit-pending",
        kind: "improve",
        title: "Explicit status suggestion",
        features: ["export-report"],
        status: "pending",
      },
    ];

    // Source-only board appears in get_design_evidence; bound board is not duplicated.
    const sourceEv = executeProductQuery(snapshot, "get_design_evidence", {
      featureId: "source-only",
    });
    expect(sourceEv).toMatchObject({
      ok: true,
      found: true,
      boards: [
        {
          id: "share-board",
          canvas: "main",
          board: "share.dc.html",
          title: "Share sheet board",
        },
      ],
    });
    const boundEv = executeProductQuery(snapshot, "get_design_evidence", {
      featureId: "export-report",
    });
    expect((boundEv.boards as unknown[]).length).toBe(1);

    // Decision and conflict context fields round-trip cleanly.
    const decRes = executeProductQuery(snapshot, "get_decisions", {
      featureId: "export-report",
    });
    expect(decRes).toMatchObject({
      ok: true,
      found: true,
      decisions: [{ id: "dec-1", assumption: "CSV", why: "Compatibility" }],
      conflicts: [
        {
          id: "conf-1",
          quote: "Export now",
          where: "Header toolbar",
          dependsOnDecision: "dec-1",
          suggestionId: "sug-explicit-pending",
        },
      ],
    });

    // Waiting decision is NOT open and explicit "pending" suggestion is NOT untriaged.
    expect(executeProductQuery(snapshot, "get_project_context")).toMatchObject({
      totals: {
        decisions: 1,
        openDecisions: 0,
        suggestions: 2,
        pendingSuggestions: 1,
      },
    });
    expect(
      executeProductQuery(snapshot, "get_decisions", {
        kind: "suggestion",
        status: "untriaged",
      }),
    ).toMatchObject({
      suggestions: [{ id: "sug-untriaged" }],
    });
  });

  it("preserves distinct canvas-only catalogue entries sharing a canvas regardless of source order", () => {
    const makeSnapshot = (sourceBoardIds: string[]) => {
      const snapshot = createSnapshot();
      snapshot.canvases = [
        {
          id: "app",
          title: "App",
          boards: [{ file: "Main.html", title: "Main Screen" }],
        },
      ];
      snapshot.boards = [
        { id: "overview", title: "App Overview", canvas: "app", files: [] },
        { id: "second", title: "App Flows", canvas: "app", files: [] },
        {
          id: "main-file",
          title: "Main Screen",
          canvas: "app",
          files: ["Main.html"],
        },
      ];
      snapshot.features = [
        {
          ...snapshot.features[0]!,
          id: "canvas-only-feature",
          name: "Canvas-only feature",
          boardIds: sourceBoardIds,
          sourceBoardIds,
          boundCount: 0,
        },
      ];
      snapshot.bindingsByFeature = {};
      return snapshot;
    };

    const forward = executeProductQuery(
      makeSnapshot(["overview", "second", "overview"]),
      "get_design_evidence",
      { featureId: "canvas-only-feature" },
    );
    const reversed = executeProductQuery(
      makeSnapshot(["second", "overview"]),
      "get_design_evidence",
      { featureId: "canvas-only-feature" },
    );
    const forwardIds = (forward.boards as Array<{ id: string }>).map(
      (b) => b.id,
    );
    const reversedIds = (reversed.boards as Array<{ id: string }>).map(
      (b) => b.id,
    );
    expect(forwardIds).toEqual(["overview", "second"]);
    expect(reversedIds).toEqual(["second", "overview"]);

    // Once file-specific evidence covers canvas "app", both canvas-only entries are suppressed in any order.
    const withFile = executeProductQuery(
      makeSnapshot(["overview", "second", "main-file"]),
      "get_design_evidence",
      { featureId: "canvas-only-feature" },
    );
    expect(withFile.boards).toEqual([
      { canvas: "app", board: "Main.html", title: "Main Screen" },
    ]);
  });

  it("projects additive approvalOutdated flag in get_feature and search_features only when true", () => {
    const snapshot = createSnapshot();
    const clean = executeProductQuery(snapshot, "get_feature", {
      featureId: "export-report",
    });
    expect(clean.feature).not.toHaveProperty("approvalOutdated");

    snapshot.features = snapshot.features.map((item) =>
      item.id === "export-report"
        ? { ...item, condition: "approved", approvalOutdated: true }
        : item,
    );
    const outdated = executeProductQuery(snapshot, "get_feature", {
      featureId: "export-report",
    });
    expect(outdated.feature).toMatchObject({
      id: "export-report",
      condition: "approved",
      approvalOutdated: true,
    });
    const searched = executeProductQuery(snapshot, "search_features", {
      query: "export",
    });
    expect(searched.features).toEqual([
      expect.objectContaining({
        id: "export-report",
        condition: "approved",
        approvalOutdated: true,
      }),
    ]);
  });
});
