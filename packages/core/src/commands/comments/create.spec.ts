import { describe, expect, it } from "vitest";
import {
  planWorkspaceCommentCreate,
  type WorkspaceCommentCreateCommand,
} from "./create";

const command: WorkspaceCommentCreateCommand = {
  type: "comment.add",
  kind: "question",
  text: "A".repeat(4001),
  entries: [
    { id: "idea1", featureId: "export", createdAt: "2026-12-05T12:00:00.000Z" },
    {
      id: "idea2",
      featureId: "settings",
      createdAt: "2026-12-05T12:00:01.000Z",
    },
  ],
};
const isFeature = (id: string) => ["export", "settings"].includes(id);

describe("workspace comment creation command", () => {
  it("creates one idea per selection with supplied identity, time and bounded text", () => {
    const changes = planWorkspaceCommentCreate(command, isFeature);
    expect(changes).toEqual([
      {
        kind: "idea",
        id: "idea1",
        patch: {
          f: "export",
          kind: "question",
          text: "A".repeat(4000),
          done: false,
          created: "2026-12-05T12:00:00.000Z",
        },
      },
      {
        kind: "idea",
        id: "idea2",
        patch: {
          f: "settings",
          kind: "question",
          text: "A".repeat(4000),
          done: false,
          created: "2026-12-05T12:00:01.000Z",
        },
      },
    ]);
    expect(command.text).toHaveLength(4001);
    expect(command.entries).toHaveLength(2);
  });

  it("rejects duplicate IDs, missing features and malformed metadata before callers write", () => {
    expect(() =>
      planWorkspaceCommentCreate(
        { ...command, entries: [command.entries[0]!, command.entries[0]!] },
        isFeature,
      ),
    ).toThrow("duplicate workspace comment ID");
    expect(() =>
      planWorkspaceCommentCreate(
        {
          ...command,
          entries: [{ ...command.entries[0]!, featureId: "missing" }],
        },
        isFeature,
      ),
    ).toThrow("Unknown workspace feature");
    expect(() =>
      planWorkspaceCommentCreate(
        { ...command, entries: [{ ...command.entries[0]!, createdAt: "" }] },
        isFeature,
      ),
    ).toThrow("Workspace comment timestamp");
    expect(() =>
      planWorkspaceCommentCreate(
        {
          ...command,
          type: "unknown",
        } as unknown as WorkspaceCommentCreateCommand,
        isFeature,
      ),
    ).toThrow("Unsupported workspace comment command");
  });
});
