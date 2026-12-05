import { describe, expect, it } from "vitest";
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
    });
    patch.note = "edited after capture";
    expect(captured.after.note).toBe("new");
    expect(
      captureWorkspaceChange("list", "missing", { ids: ["a"] }, undefined)
        .before,
    ).toEqual({ ids: null });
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
