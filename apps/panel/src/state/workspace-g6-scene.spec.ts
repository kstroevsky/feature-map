import { describe, expect, it, vi } from "vitest";
import { projectWorkspacePlacement } from "../../../../packages/core/src/graph/workspace/placement";
import {
  applyWorkspaceG6Placement,
  createWorkspaceG6Scene,
} from "./workspace-g6-scene";

const feature = (id: string, area: string, overrides = {}) => ({
  id,
  name: `Feature ${id}`,
  status: "approved",
  setBy: false,
  calls: 2,
  quality: true,
  isNew: false,
  degree: 3,
  listPosition: 0,
  highlighted: true,
  flowSteps: [1],
  ...overrides,
  area,
});

describe("Workspace G6 scene mapping", () => {
  it("maps ordered area and feature projections into G6 nodes and layout groups", () => {
    const first = feature("search", "Core", {
      status: "decision",
      calls: 4,
      listPosition: 2,
      flowSteps: [1, 3],
    });
    const second = feature("share", "Core", { isNew: true });
    const scene = createWorkspaceG6Scene({
      projection: {
        highlighting: true,
        areas: [
          {
            area: "Core",
            features: [first, second],
            count: 2,
            statusCounts: { approved: 1, decision: 1 },
            approvedCount: 1,
            highlightedCount: 2,
            selectedCount: 1,
          },
        ],
      },
      relationships: [],
      areaEdges: [],
      getRelationshipLabel: () => "",
    });

    expect(scene.nodes).toEqual([
      {
        id: "a:Core",
        data: {
          kind: "glyph",
          area: "Core",
          n: 2,
          mix: { approved: 1, decision: 1 },
          ok: 1,
          lit: 2,
          on: true,
          size: 80,
          sel: 1,
        },
      },
      {
        id: "f:search",
        data: {
          kind: "feat",
          fid: "search",
          st: "decision",
          by: false,
          name: "Feature search",
          deg: 3,
          calls: 4,
          q: true,
          pos: 2,
          lit: true,
          nw: false,
          flowSteps: [1, 3],
        },
      },
      {
        id: "f:share",
        data: expect.objectContaining({ fid: "share", nw: true }),
      },
    ]);
    expect(scene.areas).toHaveLength(1);
    expect(scene.areas[0]?.feats).toHaveLength(2);
    expect(scene.areas[0]?.feats[0]).toBe(scene.nodes[1]);
    expect(scene.layoutAreas).toEqual([
      {
        area: "Core",
        features: [
          { id: "f:search", featureId: "search", status: "decision" },
          { id: "f:share", featureId: "share", status: "approved" },
        ],
      },
    ]);
    expect(scene.placementNodes).toEqual([
      { id: "a:Core", area: "Core", kind: "glyph" },
    ]);
    expect(scene.combos).toEqual([]);
  });

  it("maps relationship and aggregated area edges while preserving direction and labels", () => {
    const relationship = {
      layer: "flow",
      a: "search",
      b: "share",
      dir: true,
      why: [{ flow: "onboarding" }],
    };
    const getRelationshipLabel = vi.fn(() => "Step 1");
    const scene = createWorkspaceG6Scene({
      projection: { highlighting: false, areas: [] },
      relationships: [relationship],
      areaEdges: [
        {
          sourceArea: "Research",
          targetArea: "Core",
          layer: "needs",
          count: 3,
          weight: 0.75,
          directed: true,
          label: "3 needs",
        },
      ],
      getRelationshipLabel,
    });

    expect(getRelationshipLabel).toHaveBeenCalledWith(relationship);
    expect(scene.edges).toEqual([
      {
        id: "e:flow:search>share",
        source: "f:search",
        target: "f:share",
        data: {
          kind: "rel",
          layer: "flow",
          dir: true,
          why: relationship.why,
          label: "Step 1",
        },
      },
      {
        id: "ae:needs:Core>Research",
        source: "a:Research",
        target: "a:Core",
        data: {
          kind: "area",
          layer: "needs",
          n: 3,
          w: 0.75,
          dir: true,
          label: "3 needs",
        },
      },
    ]);
  });

  it("projects the production scene into glyph placement and territory overlay data", () => {
    const scene = createWorkspaceG6Scene({
      projection: {
        highlighting: false,
        areas: [
          {
            area: "Core",
            features: [feature("search", "Core"), feature("share", "Core")],
            count: 2,
            statusCounts: { approved: 2 },
            approvedCount: 2,
            highlightedCount: 2,
            selectedCount: 0,
          },
        ],
      },
      relationships: [],
      areaEdges: [],
      getRelationshipLabel: () => "",
    });
    expect(scene.placementNodes).toEqual([
      { id: "a:Core", area: "Core", kind: "glyph" },
    ]);
    expect(scene.nodes.some((node) => node.data.kind === "terr")).toBe(false);

    const placement = projectWorkspacePlacement({
      layout: {
        positions: {
          "f:search": [40, 50],
          "f:share": [160, 50],
        },
        boxes: [{ area: "Core", x: 100, y: 200, width: 240, height: 180 }],
      },
      areas: scene.layoutAreas.map((area) => ({
        area: area.area,
        features: area.features.map((feature) => ({
          status: feature.status,
        })),
      })),
      manualPositions: { "f:search": [40, 50] },
      nodes: scene.placementNodes,
    });
    const boxes = applyWorkspaceG6Placement(scene, placement);

    expect(scene.nodes[0]?.data.size).toBe(112);
    expect(scene.nodes[0]?.style).toEqual({ x: 100, y: 206 });
    expect(scene.nodes[1]?.style).toEqual({ x: 40, y: 50 });
    expect(scene.nodes[2]?.style).toEqual({ x: 160, y: 50 });
    expect(boxes).toHaveLength(1);
    expect(boxes[0]).toMatchObject({
      a: "Core",
      x1: -20,
      y1: 110,
      x2: 220,
      y2: 290,
      n: 2,
      ok: 2,
    });
    expect(boxes[0]?.features).toEqual(scene.areas[0]?.feats);
  });
});
