import { describe, expect, it, vi } from "vitest";
import type { WorkspaceReplay } from "../../../../packages/core/src/commands/workspace-history";
import type { WorkspaceFeatureReference } from "../../../../packages/core/src/commands/workspace-feature-commands";
import type { WorkspaceVariantFeatureReference } from "../../../../packages/core/src/commands/workspace-variant-commands";
import { planQueueRankChanges } from "../../../../packages/core/src/features/feature-queue";
import { createWorkspaceCommandController } from "./workspace-command-controller";

function createHarness() {
  const applyCommand =
    vi.fn<(label: string, changes: readonly WorkspaceReplay[]) => void>();
  const getFeature = vi.fn(
    (id: string): WorkspaceFeatureReference | undefined =>
      id === "export"
        ? {
            kind: "feature",
            phase: "build",
            note: "Existing note",
            links: [{ to: "import", kind: "needs" }],
          }
        : undefined,
  );
  const getVariantFeature = vi.fn(
    (id: string): WorkspaceVariantFeatureReference | undefined =>
      id === "export"
        ? {
            kind: "feature",
            variants: [{ name: "Native" }, { name: "Web" }],
            choice: { chosen: "", rejected: [] },
          }
        : undefined,
  );
  const isFeature = vi.fn((id: string) => id === "export");
  const getIdea = vi.fn((id: string) =>
    id === "idea-1" ? { f: "export", text: "Ship it" } : undefined,
  );
  const getQueueContext = vi.fn(() => ({
    queueIds: ["import", "export"],
    navigationIds: ["import", "export"],
    rankOf: (id: string) => {
      if (id === "import") return 10;
      if (id === "export") return 20;
      return null;
    },
  }));

  return {
    applyCommand,
    getFeature,
    getVariantFeature,
    isFeature,
    getIdea,
    getQueueContext,
    controller: createWorkspaceCommandController({
      history: { applyCommand },
      getFeature,
      getVariantFeature,
      isFeature,
      getIdea,
      getQueueContext,
      planQueueRankChanges,
    }),
  };
}

describe("workspace command controller", () => {
  it("plans feature commands against the current feature reference and records them", () => {
    const harness = createHarness();

    harness.controller.applyFeatureCommand("Set priority", {
      type: "feature.setPriority",
      featureIds: ["export"],
      priority: "must",
    });

    expect(harness.getFeature).toHaveBeenCalledWith("export");
    expect(harness.applyCommand).toHaveBeenCalledWith("Set priority", [
      { kind: "feat", id: "export", patch: { priority: "must" } },
    ]);
  });

  it("plans variant decisions against the current variants and choice", () => {
    const harness = createHarness();

    harness.controller.applyVariantCommand("Choose Native", {
      type: "variant.choose",
      featureId: "export",
      variantName: "Native",
    });

    expect(harness.getVariantFeature).toHaveBeenCalledWith("export");
    expect(harness.applyCommand).toHaveBeenCalledWith("Choose Native", [
      {
        kind: "vari",
        id: "export",
        patch: { chosen: "Native", rejected: [] },
      },
    ]);
  });

  it("plans idea commands with the host's feature and idea lookups", () => {
    const harness = createHarness();

    harness.controller.applyIdeaCommand("Add idea", {
      type: "idea.create",
      entries: [
        {
          id: "idea-2",
          featureId: "export",
          kind: "idea",
          text: "Ship it",
          createdAt: "2026-12-13T20:00:00.000Z",
        },
      ],
    });

    expect(harness.isFeature).toHaveBeenCalledWith("export");
    expect(harness.applyCommand).toHaveBeenCalledWith("Add idea", [
      {
        kind: "idea",
        id: "idea-2",
        patch: {
          f: "export",
          kind: "idea",
          text: "Ship it",
          done: false,
          created: "2026-12-13T20:00:00.000Z",
        },
      },
    ]);
  });

  it("plans queue commands from current queue context and records validated rank changes", () => {
    const harness = createHarness();

    const plan = harness.controller.planQueueCommand({
      type: "moveToTop",
      featureIds: ["export"],
    });

    expect(harness.getQueueContext).toHaveBeenCalledWith({
      type: "moveToTop",
      featureIds: ["export"],
    });
    expect(plan).toEqual({
      featureIds: ["export"],
      ranks: { export: 9 },
    });

    harness.controller.applyQueuePlan("Move export to the top", plan);

    expect(harness.getFeature).toHaveBeenCalledWith("export");
    expect(harness.applyCommand).toHaveBeenCalledWith(
      "Move export to the top",
      [{ kind: "feat", id: "export", patch: { rank: 9 } }],
    );
  });

  it("does not record a command when its planner rejects an unknown feature", () => {
    const harness = createHarness();

    expect(() =>
      harness.controller.applyFeatureCommand("Set priority", {
        type: "feature.setPriority",
        featureIds: ["missing"],
        priority: "must",
      }),
    ).toThrow("Unknown workspace feature: missing");
    expect(harness.applyCommand).not.toHaveBeenCalled();
  });

  it("does not record an idea command when its idea reference is missing", () => {
    const harness = createHarness();

    expect(() =>
      harness.controller.applyIdeaCommand("Delete idea", {
        type: "idea.delete",
        id: "missing",
      }),
    ).toThrow("Unknown workspace idea: missing");
    expect(harness.applyCommand).not.toHaveBeenCalled();
  });
});
