import { describe, expect, it } from "vitest";
import {
  planWorkspaceFeatureCommand,
  type WorkspaceFeatureCommand,
} from "./workspace-feature-commands";

const features = {
  export: { kind: "feature", phase: "MVP" },
  settings: { kind: "feature", phase: "Later" },
  area: { kind: "area" },
};
const lookup = (id: string) => features[id as keyof typeof features];

describe("workspace feature commands", () => {
  it("plans a bulk status change in selection order without duplicate writes", () => {
    const featureIds = ["settings", "export", "settings"];
    expect(
      planWorkspaceFeatureCommand(
        { type: "feature.setCondition", featureIds, condition: "approved" },
        lookup,
      ),
    ).toEqual([
      { kind: "feat", id: "settings", patch: { cond: "approved" } },
      { kind: "feat", id: "export", patch: { cond: "approved" } },
    ]);
    expect(featureIds).toEqual(["settings", "export", "settings"]);
  });

  it("preserves clearing conditions and priorities", () => {
    expect(
      planWorkspaceFeatureCommand(
        { type: "feature.setCondition", featureIds: ["export"], condition: "" },
        lookup,
      ),
    ).toEqual([{ kind: "feat", id: "export", patch: { cond: "" } }]);
    expect(
      planWorkspaceFeatureCommand(
        {
          type: "feature.setCondition",
          featureIds: ["export"],
          condition: "approved",
          approvedAt: "2026-03-10T00:00:00.000Z",
        },
        lookup,
      ),
    ).toEqual([
      {
        kind: "feat",
        id: "export",
        patch: { cond: "approved", approvedAt: "2026-03-10T00:00:00.000Z" },
      },
    ]);
    expect(
      planWorkspaceFeatureCommand(
        {
          type: "feature.setCondition",
          featureIds: ["export"],
          condition: "approved",
          approvedAt: null,
        },
        lookup,
      ),
    ).toEqual([
      {
        kind: "feat",
        id: "export",
        patch: { cond: "approved", approvedAt: null },
      },
    ]);
    expect(() =>
      planWorkspaceFeatureCommand(
        {
          type: "feature.setCondition",
          featureIds: ["export"],
          condition: "approved",
          approvedAt: 123 as unknown as string,
        },
        lookup,
      ),
    ).toThrow("Workspace approval time must be a string or null");
    expect(
      planWorkspaceFeatureCommand(
        { type: "feature.setPriority", featureIds: ["export"], priority: "" },
        lookup,
      ),
    ).toEqual([{ kind: "feat", id: "export", patch: { priority: "" } }]);
  });

  it("resets a feature to its original phase and overrides other phases", () => {
    expect(
      planWorkspaceFeatureCommand(
        {
          type: "feature.moveToPhase",
          featureIds: ["export", "settings"],
          phaseId: "MVP",
        },
        lookup,
      ),
    ).toEqual([
      { kind: "feat", id: "export", patch: { phase: "" } },
      { kind: "feat", id: "settings", patch: { phase: "MVP" } },
    ]);
  });

  it("plans queue rank changes for multiple features and permits removal from the queue", () => {
    expect(
      planWorkspaceFeatureCommand(
        {
          type: "feature.moveInQueue",
          ranks: { settings: 1.5, export: null },
        },
        lookup,
      ),
    ).toEqual([
      { kind: "feat", id: "settings", patch: { rank: 1.5 } },
      { kind: "feat", id: "export", patch: { rank: null } },
    ]);
    expect(() =>
      planWorkspaceFeatureCommand(
        { type: "feature.moveInQueue", ranks: { area: 1 } },
        lookup,
      ),
    ).toThrow("Unknown workspace feature: area");
    expect(() =>
      planWorkspaceFeatureCommand(
        { type: "feature.moveInQueue", ranks: { export: Number.NaN } },
        lookup,
      ),
    ).toThrow("Workspace queue rank must be finite or null: export");
  });

  it("preserves prototype-like feature IDs in queue rank commands", () => {
    const ranks = Object.create(null) as Record<string, number | null>;
    ranks["__proto__"] = 2;

    expect(
      planWorkspaceFeatureCommand(
        { type: "feature.moveInQueue", ranks },
        (id) => (id === "__proto__" ? { kind: "feature" } : undefined),
      ),
    ).toEqual([{ kind: "feat", id: "__proto__", patch: { rank: 2 } }]);
  });

  it("sets a note and confirmation fields without changing the source record", () => {
    expect(
      planWorkspaceFeatureCommand(
        { type: "feature.setNote", featureIds: ["export"], note: "Updated" },
        lookup,
      ),
    ).toEqual([{ kind: "feat", id: "export", patch: { note: "Updated" } }]);
    expect(
      planWorkspaceFeatureCommand(
        {
          type: "feature.setConfirmation",
          featureIds: ["export"],
          confirmed: true,
          confirmedBy: "user-1",
          confirmedAt: "2026-12-10T12:00:00.000Z",
        },
        lookup,
      ),
    ).toEqual([
      {
        kind: "feat",
        id: "export",
        patch: {
          confirmed: true,
          confirmedBy: "user-1",
          confirmedAt: "2026-12-10T12:00:00.000Z",
        },
      },
    ]);
  });

  it("appends notes from the current decision snapshot exactly once per selected feature", () => {
    const records = {
      export: { kind: "feature", note: "First observation" },
      settings: { kind: "feature" },
    };
    const get = (id: string) => records[id as keyof typeof records];
    const changes = planWorkspaceFeatureCommand(
      {
        type: "feature.appendNote",
        featureIds: ["export", "settings", "export"],
        text: "Follow-up",
      },
      get,
    );
    expect(changes).toEqual([
      {
        kind: "feat",
        id: "export",
        patch: { note: "First observation\nFollow-up" },
      },
      { kind: "feat", id: "settings", patch: { note: "Follow-up" } },
    ]);
    expect(records.export.note).toBe("First observation");
  });

  it("replaces a relationship to the same target while retaining unrelated links", () => {
    const links = [
      { to: "settings", kind: "related" },
      { to: "other", kind: "needs" },
      { to: "settings", kind: "needs" },
    ];
    const get = (id: string) =>
      id === "export" ? { kind: "feature", links } : lookup(id);
    expect(
      planWorkspaceFeatureCommand(
        {
          type: "relationship.set",
          featureIds: ["export"],
          targetId: "settings",
          relationshipKind: "needs",
        },
        get,
      ),
    ).toEqual([
      {
        kind: "feat",
        id: "export",
        patch: {
          links: [
            { to: "other", kind: "needs" },
            { to: "settings", kind: "needs" },
          ],
        },
      },
    ]);
    expect(links).toHaveLength(3);
  });

  it("rejects self-referential relationships", () => {
    expect(() =>
      planWorkspaceFeatureCommand(
        {
          type: "relationship.set",
          featureIds: ["export"],
          targetId: "export",
          relationshipKind: "needs",
        },
        lookup,
      ),
    ).toThrow("Workspace relationships cannot target the source feature");
  });

  it("removes both directions of a relationship pair and preserves unrelated links", () => {
    const records = {
      export: {
        kind: "feature",
        links: [
          { to: "settings", kind: "needs" },
          { to: "other", kind: "related" },
        ],
      },
      settings: {
        kind: "feature",
        links: [
          { to: "export", kind: "related" },
          { to: "deep-setting", kind: "needs" },
        ],
      },
    };
    const get = (id: string) => records[id as keyof typeof records];

    expect(
      planWorkspaceFeatureCommand(
        { type: "relationship.removePair", featureIds: ["export", "settings"] },
        get,
      ),
    ).toEqual([
      {
        kind: "feat",
        id: "export",
        patch: { links: [{ to: "other", kind: "related" }] },
      },
      {
        kind: "feat",
        id: "settings",
        patch: { links: [{ to: "deep-setting", kind: "needs" }] },
      },
    ]);
    expect(records.export.links).toHaveLength(2);
    expect(records.settings.links).toHaveLength(2);
  });

  it("removes only existing directions and plans no writes for an absent pair", () => {
    const records = {
      export: { kind: "feature", links: [{ to: "settings", kind: "needs" }] },
      settings: {
        kind: "feature",
        links: [] as { to: string; kind: string }[],
      },
    };
    const get = (id: string) => records[id as keyof typeof records];
    const command: WorkspaceFeatureCommand = {
      type: "relationship.removePair",
      featureIds: ["export", "settings"],
    };

    expect(planWorkspaceFeatureCommand(command, get)).toEqual([
      { kind: "feat", id: "export", patch: { links: [] } },
    ]);
    records.export.links = [];
    expect(planWorkspaceFeatureCommand(command, get)).toEqual([]);
  });

  it("validates both endpoints before planning relationship removal", () => {
    expect(() =>
      planWorkspaceFeatureCommand(
        { type: "relationship.removePair", featureIds: ["missing", "export"] },
        lookup,
      ),
    ).toThrow("Unknown workspace feature: missing");
    expect(() =>
      planWorkspaceFeatureCommand(
        { type: "relationship.removePair", featureIds: ["export", "area"] },
        lookup,
      ),
    ).toThrow("Unknown workspace feature: area");
  });

  it("rejects unknown and non-feature targets", () => {
    const command: WorkspaceFeatureCommand = {
      type: "feature.setPriority",
      featureIds: ["export", "missing"],
      priority: "must",
    };
    expect(() => planWorkspaceFeatureCommand(command, lookup)).toThrow(
      "Unknown workspace feature: missing",
    );
    expect(() =>
      planWorkspaceFeatureCommand({ ...command, featureIds: ["area"] }, lookup),
    ).toThrow("Unknown workspace feature: area");
    expect(
      planWorkspaceFeatureCommand({ ...command, featureIds: [] }, lookup),
    ).toEqual([]);
  });

  it("rejects malformed command payloads before planning patches", () => {
    const invalid = {
      type: "feature.setCondition",
      featureIds: ["export"],
      condition: undefined,
    } as unknown as WorkspaceFeatureCommand;
    expect(() => planWorkspaceFeatureCommand(invalid, lookup)).toThrow(
      "Workspace condition must be a string",
    );
    expect(() =>
      planWorkspaceFeatureCommand(
        {
          type: "feature.unknown",
          featureIds: [],
        } as unknown as WorkspaceFeatureCommand,
        lookup,
      ),
    ).toThrow("Unsupported workspace feature command");
    expect(() =>
      planWorkspaceFeatureCommand(
        {
          type: "feature.appendNote",
          featureIds: ["export"],
          text: null,
        } as unknown as WorkspaceFeatureCommand,
        lookup,
      ),
    ).toThrow("Workspace note must be a string");
    expect(() =>
      planWorkspaceFeatureCommand(
        {
          type: "relationship.set",
          featureIds: ["export"],
          targetId: "missing",
          relationshipKind: "needs",
        },
        lookup,
      ),
    ).toThrow("Unknown workspace feature: missing");
    expect(() =>
      planWorkspaceFeatureCommand(
        {
          type: "relationship.set",
          featureIds: ["export"],
          targetId: "settings",
          relationshipKind: undefined,
        } as unknown as WorkspaceFeatureCommand,
        lookup,
      ),
    ).toThrow("Workspace relationship kind must be a string");
    expect(() =>
      planWorkspaceFeatureCommand(
        {
          type: "relationship.removePair",
          featureIds: ["export"],
        } as unknown as WorkspaceFeatureCommand,
        lookup,
      ),
    ).toThrow("Workspace relationship pair must contain two feature IDs");
  });
});
