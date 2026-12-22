import { describe, expect, it } from "vitest";
import {
  captureWorkspaceChange,
  type WorkspaceChange,
} from "./workspace-history";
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

  it("checks document existence when replaying create and delete operations", () => {
    const create: WorkspaceCommand = {
      label: "Create list",
      rec: [
        {
          kind: "list",
          id: "new-list",
          before: {},
          after: { title: "Research" },
          beforeExists: false,
          afterExists: true,
        },
      ],
    };
    expect(
      workspaceReplayConflict(create, "undo", () => ({ title: "Research" })),
    ).toBeNull();
    expect(workspaceReplayConflict(create, "undo", () => undefined)).toEqual({
      kind: "list",
      id: "new-list",
      fields: ["$document"],
    });
    expect(
      workspaceReplayConflict(create, "undo", () => ({
        title: "Research",
        concurrentField: "preserve me",
        by: "collaborator",
      })),
    ).toEqual({
      kind: "list",
      id: "new-list",
      fields: ["concurrentField"],
    });
    expect(workspaceReplayConflict(create, "redo", () => undefined)).toBeNull();

    const remove: WorkspaceCommand = {
      label: "Delete idea",
      rec: [
        {
          kind: "idea",
          id: "idea-1",
          before: { text: "Try this" },
          after: {},
          beforeExists: true,
          afterExists: false,
        },
      ],
    };
    expect(workspaceReplayConflict(remove, "undo", () => undefined)).toBeNull();
    expect(
      workspaceReplayConflict(remove, "redo", () => ({ text: "Try this" })),
    ).toBeNull();
    expect(workspaceReplayConflict(remove, "redo", () => undefined)).toEqual({
      kind: "idea",
      id: "idea-1",
      fields: ["$document"],
    });
  });

  it("validates captured create-update-remove sequences and fresh restoration metadata", () => {
    const created = captureWorkspaceChange(
      "idea",
      "idea-2",
      { text: "Draft" },
      undefined,
    );
    const updated = captureWorkspaceChange(
      "idea",
      "idea-2",
      { text: "Final" },
      {
        text: "Draft",
        by: "first-user",
        at: "2026-12-10T10:00:00.000Z",
        operationId: "create-operation",
      },
    );
    const removed = captureWorkspaceChange(
      "idea",
      "idea-2",
      { deleted: true },
      {
        text: "Final",
        by: "second-user",
        at: "2026-12-10T10:01:00.000Z",
        operationId: "update-operation",
      },
      true,
    );
    const command: WorkspaceCommand = {
      label: "Create, edit and delete idea",
      rec: [created, updated, removed],
    };

    expect(
      workspaceReplayConflict(command, "undo", () => undefined),
    ).toBeNull();
    expect(
      workspaceReplayConflict(command, "redo", () => undefined),
    ).toBeNull();
    expect(
      workspaceReplayConflict(command, "redo", () => ({ text: "Other" })),
    ).toEqual({ kind: "idea", id: "idea-2", fields: ["$document"] });

    const restoredWithFreshAuditMetadata = {
      text: "Final",
      by: "restoring-user",
      at: "2026-12-10T10:02:00.000Z",
      operationId: "restore-operation",
    };
    const deleteCommand: WorkspaceCommand = {
      label: "Delete idea",
      rec: [removed],
    };
    expect(
      workspaceReplayConflict(
        deleteCommand,
        "redo",
        () => restoredWithFreshAuditMetadata,
      ),
    ).toBeNull();
    expect(
      workspaceReplayConflict(deleteCommand, "redo", () => ({
        ...restoredWithFreshAuditMetadata,
        collaboratorField: "preserve me",
      })),
    ).toEqual({
      kind: "idea",
      id: "idea-2",
      fields: ["collaboratorField"],
    });
  });

  it("treats pre-existence-metadata history records as existing documents", () => {
    const legacy: WorkspaceCommand = {
      label: "Legacy feature update",
      rec: [
        {
          kind: "feat",
          id: "legacy",
          before: { cond: null },
          after: { cond: "approved" },
        } satisfies WorkspaceChange,
      ],
    };

    expect(
      workspaceReplayConflict(legacy, "undo", () => ({ cond: "approved" })),
    ).toBeNull();
    expect(
      workspaceReplayConflict(legacy, "redo", () => ({ cond: null })),
    ).toBeNull();
    expect(workspaceReplayConflict(legacy, "undo", () => undefined)).toEqual({
      kind: "feat",
      id: "legacy",
      fields: ["$document"],
    });
  });
});
