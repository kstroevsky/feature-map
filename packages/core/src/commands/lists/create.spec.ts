import { describe, expect, it } from "vitest";
import {
  planWorkspaceListCreate,
  type WorkspaceListCreateCommand,
} from "./create";

describe("workspace list creation command", () => {
  it("creates one manual list write with the supplied ID and preserved selection order", () => {
    const featureIds = ["export", "settings", "export"];
    const changes = planWorkspaceListCreate({
      type: "list.create",
      id: "l123",
      title: "Team focus",
      featureIds,
    });
    expect(changes).toEqual([
      {
        kind: "list",
        id: "l123",
        patch: { title: "Team focus", ids: ["export", "settings", "export"] },
      },
    ]);
    expect(changes[0]?.patch.ids).not.toBe(featureIds);
    expect(featureIds).toEqual(["export", "settings", "export"]);
  });

  it("validates malformed commands before any record can be written", () => {
    const command: WorkspaceListCreateCommand = {
      type: "list.create",
      id: "l123",
      title: "A list",
      featureIds: ["export"],
    };
    expect(() => planWorkspaceListCreate({ ...command, id: "" })).toThrow(
      "Workspace list ID",
    );
    expect(() =>
      planWorkspaceListCreate({
        ...command,
        title: null,
      } as unknown as WorkspaceListCreateCommand),
    ).toThrow("Workspace list title");
    expect(() =>
      planWorkspaceListCreate({
        ...command,
        featureIds: null,
      } as unknown as WorkspaceListCreateCommand),
    ).toThrow("Workspace feature IDs");
    expect(() =>
      planWorkspaceListCreate({
        ...command,
        type: "list.delete",
      } as unknown as WorkspaceListCreateCommand),
    ).toThrow("Unsupported workspace list command");
  });
});
