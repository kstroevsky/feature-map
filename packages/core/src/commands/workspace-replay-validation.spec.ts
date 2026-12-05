import { describe, expect, it } from "vitest";
import { workspaceReplayConflict } from "./workspace-replay-validation";
import type { WorkspaceCommand } from "./workspace-history";

const command: WorkspaceCommand = {
  label: "Approve and reorder",
  rec: [
    {
      kind: "feat",
      id: "a",
      before: { cond: null },
      after: { cond: "review" },
    },
    {
      kind: "feat",
      id: "a",
      before: { cond: "review" },
      after: { cond: "approved" },
    },
    {
      kind: "list",
      id: "top",
      before: { ids: ["a", "b"] },
      after: { ids: ["b", "a"] },
    },
  ],
};

describe("workspace command replay conflict validation", () => {
  it("accepts undo and redo for multiple writes on the same document", () => {
    const snapshot: {
      feat: { a: { cond: string | null; note: string } };
      list: { top: { ids: string[] } };
    } = {
      feat: { a: { cond: "approved", note: "unrelated edit" } },
      list: { top: { ids: ["b", "a"] } },
    };
    const read = (kind: string, id: string) =>
      (snapshot as Record<string, Record<string, Record<string, unknown>>>)[
        kind
      ]?.[id];

    expect(workspaceReplayConflict(command, "undo", read)).toBeNull();
    expect(snapshot.feat.a.cond).toBe("approved");
    expect(snapshot.list.top.ids).toEqual(["b", "a"]);

    snapshot.feat.a.cond = null;
    snapshot.list.top.ids = ["a", "b"];
    expect(workspaceReplayConflict(command, "redo", read)).toBeNull();
  });

  it("reports a changed field without disturbing history or unrelated fields", () => {
    const before = JSON.stringify(command);
    const read = (kind: string, id: string) =>
      kind === "feat" && id === "a"
        ? { cond: "decision", note: "kept" }
        : { ids: ["b", "a"] };
    expect(workspaceReplayConflict(command, "undo", read)).toEqual({
      kind: "feat",
      id: "a",
      fields: ["cond"],
    });
    expect(JSON.stringify(command)).toBe(before);
  });

  it("checks array content and object values independently of their references or key order", () => {
    const linkChange: WorkspaceCommand = {
      label: "Link",
      rec: [
        {
          kind: "feat",
          id: "a",
          before: { links: null },
          after: { links: [{ kind: "needs", to: "b" }] },
        },
      ],
    };
    expect(
      workspaceReplayConflict(linkChange, "undo", () => ({
        links: [{ to: "b", kind: "needs" }],
      })),
    ).toBeNull();
    expect(
      workspaceReplayConflict(linkChange, "undo", () => ({
        links: [{ to: "c", kind: "needs" }],
      })),
    ).toEqual({ kind: "feat", id: "a", fields: ["links"] });
  });

  it("treats a missing saved field as null but detects competing redo changes", () => {
    const read = () => ({ cond: "decision" });
    expect(workspaceReplayConflict(command, "redo", read)).toEqual({
      kind: "feat",
      id: "a",
      fields: ["cond"],
    });
    expect(
      workspaceReplayConflict(
        {
          label: "Note",
          rec: [
            {
              kind: "feat",
              id: "a",
              before: { note: null },
              after: { note: "added" },
            },
          ],
        },
        "redo",
        () => ({}),
      ),
    ).toBeNull();
  });
});
