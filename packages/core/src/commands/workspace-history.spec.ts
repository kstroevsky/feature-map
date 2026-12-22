import { describe, expect, it } from "vitest";
import { isApprovalOutdated } from "../features/feature-assessment";
import {
  appendWorkspaceCommand,
  captureWorkspaceChange,
  stepWorkspaceHistory,
  type WorkspaceChange,
  type WorkspaceHistory,
} from "./workspace-history";

const change = (
  id: string,
  before: unknown,
  after: unknown,
): WorkspaceChange => ({
  kind: "feat",
  id,
  before: { cond: before },
  after: { cond: after },
});

describe("workspace command history", () => {
  it("captures the original fields of a patch and restores missing values as null", () => {
    const patch = { cond: "approved", rank: 2, note: "new" };
    const previous = { cond: "review", rank: null, unmodified: "retain" };
    const captured = captureWorkspaceChange("feat", "id", patch, previous);
    expect(captured).toEqual({
      kind: "feat",
      id: "id",
      before: { cond: "review", rank: null, note: null },
      after: { cond: "approved", rank: 2, note: "new" },
      beforeExists: true,
      afterExists: true,
    });
    patch.note = "edited after capture";
    expect(captured.after.note).toBe("new");
    expect(
      captureWorkspaceChange("list", "missing", { ids: ["a"] }, undefined)
        .before,
    ).toEqual({ ids: null });
  });

  it("undo gives an approval saved without its own date the date it was made", () => {
    const madeAt = "2026-03-10T00:00:00.000Z";
    const saved = { cond: "approved", by: "pm-1", at: madeAt };
    const undoneAt = "2026-03-20T00:00:00.000Z";
    const outdatedAfterUndo = (
      patch: Record<string, unknown>,
      latestDesignChangeAt: string,
    ) => {
      const { undo } = appendWorkspaceCommand({ undo: [], redo: [] }, "Set", [
        captureWorkspaceChange("feat", "id", patch, saved),
      ]);
      const step = stepWorkspaceHistory({ undo, redo: [] }, "undo")!;
      const record: Record<string, unknown> = {
        ...saved,
        ...patch,
        ...step.changes[0]!.patch,
        at: undoneAt,
      };
      expect(record.cond).toBe("approved");
      return isApprovalOutdated({
        savedCondition: record.cond as string,
        approvedAt: record.approvedAt as string | null | undefined,
        recordAt: record.at as string,
        latestDesignChangeAt,
      });
    };

    for (const patch of [
      { cond: "approved", approvedAt: "2026-03-19T00:00:00.000Z" },
      { cond: "refine" },
    ]) {
      expect(outdatedAfterUndo(patch, "2026-03-05T00:00:00.000Z")).toBe(false);
      expect(outdatedAfterUndo(patch, "2026-03-15T00:00:00.000Z")).toBe(true);
    }

    // Only a condition change on such an approval needs the date.
    expect(
      captureWorkspaceChange("feat", "id", { note: "new" }, saved).before,
    ).toEqual({ note: null });
    expect(
      captureWorkspaceChange(
        "feat",
        "id",
        { cond: "approved", approvedAt: undoneAt },
        { cond: "refine", at: madeAt },
      ).before,
    ).toEqual({ cond: "refine", approvedAt: null });
  });

  it("undoes a created document by removing it and redoes it by recreating it", () => {
    const created = captureWorkspaceChange(
      "list",
      "new-list",
      { title: "Research", ids: ["a"] },
      undefined,
    );
    const history = appendWorkspaceCommand(
      { undo: [], redo: [] },
      "Create list",
      [created],
    );

    expect(created).toMatchObject({ beforeExists: false, afterExists: true });
    expect(stepWorkspaceHistory(history, "undo")?.changes).toEqual([
      { kind: "list", id: "new-list", patch: {}, remove: true },
    ]);
    const undone = stepWorkspaceHistory(history, "undo")!;
    expect(stepWorkspaceHistory(undone.history, "redo")?.changes).toEqual([
      {
        kind: "list",
        id: "new-list",
        patch: { title: "Research", ids: ["a"] },
      },
    ]);
  });

  it("restores a deleted document without reusing its old audit metadata", () => {
    const deleted = captureWorkspaceChange(
      "idea",
      "idea-1",
      { deleted: true },
      {
        f: "feature-1",
        text: "Try this",
        by: "old-user",
        at: "2026-01-01T00:00:00.000Z",
        operationId: "old-operation",
      },
      true,
    );
    const history = appendWorkspaceCommand(
      { undo: [], redo: [] },
      "Delete idea",
      [deleted],
    );

    expect(deleted).toEqual({
      kind: "idea",
      id: "idea-1",
      before: { f: "feature-1", text: "Try this" },
      after: {},
      beforeExists: true,
      afterExists: false,
    });
    expect(stepWorkspaceHistory(history, "undo")?.changes).toEqual([
      {
        kind: "idea",
        id: "idea-1",
        patch: { f: "feature-1", text: "Try this" },
      },
    ]);
    const undone = stepWorkspaceHistory(history, "undo")!;
    expect(stepWorkspaceHistory(undone.history, "redo")?.changes).toEqual([
      { kind: "idea", id: "idea-1", patch: {}, remove: true },
    ]);
  });

  it("keeps soft deletion as a field update and preserves legacy history semantics", () => {
    const softDeleted = captureWorkspaceChange(
      "list",
      "list-1",
      { deleted: true },
      { title: "Research", deleted: false },
    );
    const softDeleteHistory = appendWorkspaceCommand(
      { undo: [], redo: [] },
      "Delete list",
      [softDeleted],
    );

    expect(softDeleted).toMatchObject({
      beforeExists: true,
      afterExists: true,
      before: { deleted: false },
      after: { deleted: true },
    });
    expect(stepWorkspaceHistory(softDeleteHistory, "undo")?.changes).toEqual([
      { kind: "list", id: "list-1", patch: { deleted: false } },
    ]);

    const legacy: WorkspaceChange = {
      kind: "feat",
      id: "legacy",
      before: { cond: null },
      after: { cond: "approved" },
    };
    const legacyHistory = appendWorkspaceCommand(
      { undo: [], redo: [] },
      "Legacy change",
      [legacy],
    );
    const undone = stepWorkspaceHistory(legacyHistory, "undo")!;

    expect(undone.changes).toEqual([
      { kind: "feat", id: "legacy", patch: { cond: null } },
    ]);
    expect(stepWorkspaceHistory(undone.history, "redo")?.changes).toEqual([
      { kind: "feat", id: "legacy", patch: { cond: "approved" } },
    ]);
  });

  it("keeps redo when nothing was changed, and clears it after a new recorded change", () => {
    const empty: WorkspaceHistory = { undo: [], redo: [] };
    const first = appendWorkspaceCommand(empty, "Approve", [
      change("a", null, "approved"),
    ]);
    const undone = stepWorkspaceHistory(first, "undo")!;

    expect(appendWorkspaceCommand(undone.history, "No changes", [])).toBe(
      undone.history,
    );
    expect(undone.history.redo).toHaveLength(1);

    const next = appendWorkspaceCommand(undone.history, "Review", [
      change("a", null, "review"),
    ]);
    expect(next.undo.map((command) => command.label)).toEqual(["Review"]);
    expect(next.redo).toEqual([]);
    expect(empty).toEqual({ undo: [], redo: [] });
    expect(first.undo).toHaveLength(1);
    expect(undone.history.redo).toHaveLength(1);
  });

  it("undoes multiple writes in reverse order and redoes them in original order", () => {
    const records = [
      change("a", null, "review"),
      change("a", "review", "approved"),
      change("b", null, "approved"),
    ];
    const recorded = appendWorkspaceCommand(
      { undo: [], redo: [] },
      "Bulk status",
      records,
    );
    const undone = stepWorkspaceHistory(recorded, "undo")!;
    expect(undone.command.label).toBe("Bulk status");
    expect(undone.changes).toEqual([
      { kind: "feat", id: "b", patch: { cond: null } },
      { kind: "feat", id: "a", patch: { cond: "review" } },
      { kind: "feat", id: "a", patch: { cond: null } },
    ]);
    expect(undone.history.undo).toEqual([]);

    const redone = stepWorkspaceHistory(undone.history, "redo")!;
    expect(redone.changes).toEqual([
      { kind: "feat", id: "a", patch: { cond: "review" } },
      { kind: "feat", id: "a", patch: { cond: "approved" } },
      { kind: "feat", id: "b", patch: { cond: "approved" } },
    ]);
    expect(redone.history).toEqual(recorded);
    expect(records).toHaveLength(3);
  });

  it("limits undo to 200 commands and does not change unavailable history", () => {
    let history: WorkspaceHistory = { undo: [], redo: [] };
    for (let index = 0; index < 205; index++) {
      history = appendWorkspaceCommand(history, `Command ${index}`, [
        change(`${index}`, null, index),
      ]);
    }
    expect(history.undo).toHaveLength(200);
    expect(history.undo[0]?.label).toBe("Command 5");
    expect(history.undo.at(-1)?.label).toBe("Command 204");
    expect(stepWorkspaceHistory({ undo: [], redo: [] }, "undo")).toBeNull();
    expect(stepWorkspaceHistory({ undo: [], redo: [] }, "redo")).toBeNull();
  });
});
