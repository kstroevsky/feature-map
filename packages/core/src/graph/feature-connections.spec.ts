import { describe, expect, it } from "vitest";
import { featureConnections } from "./feature-connections";
import type { DecisionGroup, ScreenGroup } from "./relationships";

describe("feature connections", () => {
  it("projects every relationship layer in the legacy display order", () => {
    const decisionGroup: DecisionGroup = {
      id: "decision",
      kind: "q",
      ids: ["a", "b", "c"],
      t: "Decision question",
    };
    const screenGroup: ScreenGroup = {
      id: "canvas\\nboard",
      canvas: "canvas",
      board: "board",
      ids: ["a", "c"],
      t: "Board title",
    };

    expect(
      featureConnections({
        featureId: "a",
        flows: [
          {
            id: "flow-1",
            title: "First flow",
            steps: [
              { n: 1, features: ["b"] },
              { n: 2, features: ["a", "c", "c", "missing"] },
              { n: 3, features: ["d"] },
              { n: 4, features: ["a", "e"] },
            ],
          },
          {
            id: "flow-2",
            title: "Second flow",
            steps: [{ n: 1, features: ["a"] }],
          },
        ],
        decisionGroups: [decisionGroup],
        screenGroups: [screenGroup],
        features: [
          { id: "a", name: "Feature A" },
          { id: "b", name: "Feature B (row name)" },
          { id: "c", name: "Feature C" },
        ],
        linksByFeature: {
          a: {
            links: [
              { to: "b", kind: "needs" },
              { to: "missing", kind: "needs" },
              { to: "a", kind: "needs" },
              { to: "b", kind: "related" },
            ],
          },
          b: {
            links: [
              { to: "a", kind: "related" },
              { to: "a", kind: "needs" },
            ],
          },
          c: { links: [{ to: "a", kind: "related" }] },
        },
        isFeature: (id) => ["a", "b", "c", "d", "e"].includes(id),
      }),
    ).toEqual([
      {
        layer: "flows",
        flowId: "flow-1",
        title: "First flow",
        stepNumbers: [2, 4],
        totalSteps: 4,
        firstStepNumber: 2,
        relatedFeatureIds: ["b", "d"],
      },
      {
        layer: "flows",
        flowId: "flow-2",
        title: "Second flow",
        stepNumbers: [1],
        totalSteps: 1,
        firstStepNumber: 1,
        relatedFeatureIds: [],
      },
      {
        layer: "decisions",
        group: decisionGroup,
        relatedFeatureIds: ["b", "c"],
      },
      {
        layer: "screens",
        group: screenGroup,
        relatedFeatureIds: ["c"],
      },
      {
        layer: "links",
        direction: "outgoing",
        kind: "needs",
        otherFeatureId: "b",
      },
      {
        layer: "links",
        direction: "outgoing",
        kind: "needs",
        otherFeatureId: "a",
      },
      {
        layer: "links",
        direction: "outgoing",
        kind: "related",
        otherFeatureId: "b",
      },
      {
        layer: "links",
        direction: "incoming",
        kind: "needs",
        otherFeatureId: "a",
        otherFeatureName: "Feature A",
      },
      {
        layer: "links",
        direction: "incoming",
        kind: "related",
        otherFeatureId: "b",
        otherFeatureName: "Feature B (row name)",
      },
      {
        layer: "links",
        direction: "incoming",
        kind: "needs",
        otherFeatureId: "b",
        otherFeatureName: "Feature B (row name)",
      },
      {
        layer: "links",
        direction: "incoming",
        kind: "related",
        otherFeatureId: "c",
        otherFeatureName: "Feature C",
      },
    ]);
  });

  it("returns an empty list when the feature has no relationships", () => {
    expect(
      featureConnections({
        featureId: "missing",
        flows: [],
        decisionGroups: [],
        screenGroups: [],
        features: [],
        linksByFeature: {},
        isFeature: () => false,
      }),
    ).toEqual([]);
  });
});
