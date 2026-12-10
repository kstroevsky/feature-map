import { describe, expect, it } from "vitest";
import { projectWorkspaceGraphNodes } from "./graph-nodes";

const feature = (
  id: string,
  area: string,
  status = "approved",
): {
  id: string;
  name: string;
  area: string;
  status: string;
  setBy: boolean;
  calls: number;
  quality: boolean;
  isNew: boolean;
} => ({
  id,
  name: `Feature ${id}`,
  area,
  status,
  setBy: false,
  calls: 0,
  quality: true,
  isNew: false,
});

describe("workspace graph node projection", () => {
  it("preserves configured area and feature order while aggregating node facts", () => {
    const projection = projectWorkspaceGraphNodes({
      areas: ["Nav", "Core", "Share"],
      features: [
        feature("core-a", "Core"),
        feature("nav-a", "Nav"),
        feature("core-b", "Core", "decision"),
        feature("unknown", "Other"),
      ],
      relationships: [
        { a: "core-a", b: "core-b" },
        { a: "core-a", b: "nav-a" },
        { a: "core-a", b: "core-b" },
      ],
      activeFlowSteps: null,
      listActive: false,
      listIds: [],
      hasFilters: false,
      matchingFeatureIds: [],
      selectedFeatureAreas: [],
    });

    expect(projection).toEqual({
      highlighting: false,
      areas: [
        {
          area: "Nav",
          features: [
            {
              ...feature("nav-a", "Nav"),
              degree: 1,
              listPosition: 0,
              highlighted: true,
              flowSteps: [],
            },
          ],
          count: 1,
          statusCounts: { approved: 1 },
          approvedCount: 1,
          highlightedCount: 1,
          selectedCount: 0,
        },
        {
          area: "Core",
          features: [
            {
              ...feature("core-a", "Core"),
              degree: 2,
              listPosition: 0,
              highlighted: true,
              flowSteps: [],
            },
            {
              ...feature("core-b", "Core", "decision"),
              degree: 1,
              listPosition: 0,
              highlighted: true,
              flowSteps: [],
            },
          ],
          count: 2,
          statusCounts: { approved: 1, decision: 1 },
          approvedCount: 1,
          highlightedCount: 2,
          selectedCount: 0,
        },
      ],
    });
  });

  it("intersects filter, list, and active-flow highlighting and preserves step order", () => {
    const projection = projectWorkspaceGraphNodes({
      areas: ["Core", "Nav"],
      features: [
        feature("a", "Core"),
        feature("b", "Core", "decision"),
        feature("c", "Nav"),
      ],
      relationships: [],
      activeFlowSteps: [
        { n: 2, features: ["a", "b"] },
        { n: 4, features: ["b", "c"] },
      ],
      listActive: true,
      listIds: ["b", "c", "b"],
      hasFilters: true,
      matchingFeatureIds: ["a", "b"],
      selectedFeatureAreas: ["Core", "Core", "Nav"],
    });

    expect(projection.highlighting).toBe(true);
    expect(projection.areas).toEqual([
      {
        area: "Core",
        features: [
          {
            ...feature("a", "Core"),
            degree: 0,
            listPosition: 0,
            highlighted: false,
            flowSteps: [2],
          },
          {
            ...feature("b", "Core", "decision"),
            degree: 0,
            listPosition: 3,
            highlighted: true,
            flowSteps: [2, 4],
          },
        ],
        count: 2,
        statusCounts: { approved: 1, decision: 1 },
        approvedCount: 1,
        highlightedCount: 1,
        selectedCount: 2,
      },
      {
        area: "Nav",
        features: [
          {
            ...feature("c", "Nav"),
            degree: 0,
            listPosition: 2,
            highlighted: false,
            flowSteps: [4],
          },
        ],
        count: 1,
        statusCounts: { approved: 1 },
        approvedCount: 1,
        highlightedCount: 0,
        selectedCount: 1,
      },
    ]);
  });

  it("keeps empty active constraints visible and handles prototype-like IDs", () => {
    const projection = projectWorkspaceGraphNodes({
      areas: ["__proto__"],
      features: [
        feature("__proto__", "__proto__", "__proto__"),
        feature("constructor", "__proto__"),
        feature("toString", "__proto__"),
      ],
      relationships: [{ a: "__proto__", b: "constructor" }],
      activeFlowSteps: [],
      listActive: true,
      listIds: [],
      hasFilters: false,
      matchingFeatureIds: [],
      selectedFeatureAreas: ["__proto__"],
    });

    expect(projection).toEqual({
      highlighting: true,
      areas: [
        {
          area: "__proto__",
          features: [
            {
              ...feature("__proto__", "__proto__", "__proto__"),
              degree: 1,
              listPosition: 0,
              highlighted: false,
              flowSteps: [],
            },
            {
              ...feature("constructor", "__proto__"),
              degree: 1,
              listPosition: 0,
              highlighted: false,
              flowSteps: [],
            },
            {
              ...feature("toString", "__proto__"),
              degree: 0,
              listPosition: 0,
              highlighted: false,
              flowSteps: [],
            },
          ],
          count: 3,
          statusCounts: Object.fromEntries([
            ["__proto__", 1],
            ["approved", 2],
          ]),
          approvedCount: 2,
          highlightedCount: 0,
          selectedCount: 1,
        },
      ],
    });
  });

  it("does not mutate source features, relationships, lists, or flow steps", () => {
    const input = {
      areas: ["Core"],
      features: [feature("a", "Core")],
      relationships: [{ a: "a", b: "b" }],
      activeFlowSteps: [{ n: 1, features: ["a"] }],
      listActive: true,
      listIds: ["a"],
      hasFilters: true,
      matchingFeatureIds: ["a"],
      selectedFeatureAreas: ["Core"],
    };
    const original = structuredClone(input);

    projectWorkspaceGraphNodes(input);

    expect(input).toEqual(original);
  });
});
