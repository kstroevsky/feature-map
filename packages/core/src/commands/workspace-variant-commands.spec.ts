import { describe, expect, it } from "vitest";
import {
  planWorkspaceVariantCommand,
  type WorkspaceVariantCommand,
  type WorkspaceVariantFeatureReference,
} from "./workspace-variant-commands";

const feature: WorkspaceVariantFeatureReference = {
  kind: "feature",
  variants: [{ name: "copy" }, { name: "sheet" }],
  choice: { chosen: "", rejected: ["copy"], why: "Keep the rationale" },
};

const lookup = (id: string) => (id === "share-link" ? feature : undefined);

describe("workspace variant commands", () => {
  it("chooses a variant and removes its rejection without mutating the choice", () => {
    const changes = planWorkspaceVariantCommand(
      {
        type: "variant.choose",
        featureId: "share-link",
        variantName: "copy",
      },
      lookup,
    );

    expect(changes).toEqual([
      {
        kind: "vari",
        id: "share-link",
        patch: { chosen: "copy", rejected: [] },
      },
    ]);
    expect(feature.choice).toEqual({
      chosen: "",
      rejected: ["copy"],
      why: "Keep the rationale",
    });
  });

  it("toggles rejection and clears the choice when rejecting the chosen variant", () => {
    const chosenFeature = {
      ...feature,
      choice: { chosen: "copy", rejected: ["sheet"] },
    };
    const chosenLookup = (id: string) =>
      id === "share-link" ? chosenFeature : undefined;

    expect(
      planWorkspaceVariantCommand(
        {
          type: "variant.toggleRejection",
          featureId: "share-link",
          variantName: "copy",
        },
        chosenLookup,
      ),
    ).toEqual([
      {
        kind: "vari",
        id: "share-link",
        patch: { chosen: "", rejected: ["sheet", "copy"] },
      },
    ]);
    expect(
      planWorkspaceVariantCommand(
        {
          type: "variant.toggleRejection",
          featureId: "share-link",
          variantName: "sheet",
        },
        chosenLookup,
      )[0]?.patch,
    ).toEqual({ chosen: "copy", rejected: [] });
  });

  it("clears the decision while keeping rationale updates independent", () => {
    expect(
      planWorkspaceVariantCommand(
        { type: "variant.clear", featureId: "share-link" },
        lookup,
      )[0]?.patch,
    ).toEqual({ chosen: "", rejected: [] });
    expect(
      planWorkspaceVariantCommand(
        {
          type: "variant.setWhy",
          featureId: "share-link",
          why: "The copy flow is clearer",
        },
        lookup,
      )[0]?.patch,
    ).toEqual({ why: "The copy flow is clearer" });
  });

  it("validates feature IDs, feature kinds, variant names and rationale", () => {
    expect(() =>
      planWorkspaceVariantCommand(
        { type: "variant.clear", featureId: "missing" },
        lookup,
      ),
    ).toThrow("Unknown workspace feature: missing");
    expect(() =>
      planWorkspaceVariantCommand(
        { type: "variant.clear", featureId: "area" },
        () => ({ ...feature, kind: "area" }),
      ),
    ).toThrow("Unknown workspace feature: area");
    expect(() =>
      planWorkspaceVariantCommand(
        {
          type: "variant.choose",
          featureId: "share-link",
          variantName: "missing",
        },
        lookup,
      ),
    ).toThrow("Unknown workspace variant: missing");
    expect(() =>
      planWorkspaceVariantCommand(
        {
          type: "variant.setWhy",
          featureId: "share-link",
          why: null,
        } as unknown as WorkspaceVariantCommand,
        lookup,
      ),
    ).toThrow("Workspace variant rationale must be a string");
    expect(() =>
      planWorkspaceVariantCommand(
        { type: "variant.clear", featureId: "" },
        lookup,
      ),
    ).toThrow("Workspace feature ID must be a nonempty string");
  });
});
