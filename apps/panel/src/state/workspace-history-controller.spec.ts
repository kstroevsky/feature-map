import { describe, expect, it, vi } from "vitest";
import type { WorkspaceReplay } from "../../../../packages/core/src/commands/workspace-history";
import { createWorkspaceHistory } from "./workspace-history";
import { createWorkspaceHistoryController } from "./workspace-history-controller";

function createHarness() {
  const history = createWorkspaceHistory();
  const documents: Record<string, Record<string, unknown> | undefined> = {
    "feat/export": { priority: "could" },
  };
  const writes: WorkspaceReplay[] = [];
  const conflicts: Array<{
    direction: "undo" | "redo";
    label: string;
    fields: string[];
  }> = [];
  const notifications: string[] = [];
  const renders: number[] = [];
  let allowed = true;
  let workspaceActive = true;
  let recordChange: (
    kind: string,
    id: string,
    patch: Record<string, unknown>,
    remove?: boolean,
  ) => void = () => {};

  const controller = createWorkspaceHistoryController({
    history,
    canAct: () => allowed,
    isWorkspaceActive: () => workspaceActive,
    getDocument: (kind, id) => documents[`${kind}/${id}`],
    write(change) {
      writes.push(change);
      recordChange(change.kind, change.id, change.patch, !!change.remove);
      const key = `${change.kind}/${change.id}`;
      if (change.remove) delete documents[key];
      else documents[key] = { ...(documents[key] ?? {}), ...change.patch };
    },
    onConflict(conflict, direction, label) {
      conflicts.push({ direction, label, fields: conflict.fields });
    },
    notify(direction, label) {
      notifications.push(`${direction}:${label}`);
    },
    render() {
      renders.push(renders.length + 1);
    },
  });
  recordChange = controller.recordChange;

  return {
    history,
    documents,
    writes,
    conflicts,
    notifications,
    renders,
    controller,
    setAllowed(value: boolean) {
      allowed = value;
    },
    setWorkspaceActive(value: boolean) {
      workspaceActive = value;
    },
  };
}

describe("workspace history controller", () => {
  it("applies planned changes and records their previous values as one command", () => {
    const harness = createHarness();
    const afterApply = vi.fn();

    harness.controller.applyCommand(
      "Set priority",
      [{ kind: "feat", id: "export", patch: { priority: "must" } }],
      afterApply,
    );

    expect(harness.documents["feat/export"]).toEqual({ priority: "must" });
    expect(harness.history.getState().undo).toEqual([
      {
        label: "Set priority",
        rec: [
          {
            kind: "feat",
            id: "export",
            before: { priority: "could" },
            after: { priority: "must" },
            beforeExists: true,
            afterExists: true,
          },
        ],
      },
    ]);
    expect(harness.writes).toEqual([
      { kind: "feat", id: "export", patch: { priority: "must" } },
    ]);
    expect(afterApply).toHaveBeenCalledOnce();
    expect(harness.renders).toEqual([1]);
  });

  it("replays multiple changes to the same document in reverse order", () => {
    const harness = createHarness();

    harness.controller.applyCommand("Set priority twice", [
      { kind: "feat", id: "export", patch: { priority: "must" } },
      { kind: "feat", id: "export", patch: { priority: "should" } },
    ]);

    expect(harness.documents["feat/export"]).toEqual({ priority: "should" });
    expect(harness.history.getState().undo[0]?.rec).toEqual([
      {
        kind: "feat",
        id: "export",
        before: { priority: "could" },
        after: { priority: "must" },
        beforeExists: true,
        afterExists: true,
      },
      {
        kind: "feat",
        id: "export",
        before: { priority: "must" },
        after: { priority: "should" },
        beforeExists: true,
        afterExists: true,
      },
    ]);

    harness.controller.undo();
    expect(harness.documents["feat/export"]).toEqual({ priority: "could" });

    harness.controller.redo();
    expect(harness.documents["feat/export"]).toEqual({ priority: "should" });
    expect(harness.writes.map(({ patch }) => patch)).toEqual([
      { priority: "must" },
      { priority: "should" },
      { priority: "must" },
      { priority: "could" },
      { priority: "must" },
      { priority: "should" },
    ]);
  });

  it("records document deletion and restores it through undo and redo", () => {
    const harness = createHarness();

    harness.controller.applyCommand("Delete feature", [
      { kind: "feat", id: "export", patch: {}, remove: true },
    ]);

    expect(harness.documents["feat/export"]).toBeUndefined();
    expect(harness.history.getState().undo[0]?.rec).toEqual([
      {
        kind: "feat",
        id: "export",
        before: { priority: "could" },
        after: {},
        beforeExists: true,
        afterExists: false,
      },
    ]);

    harness.controller.undo();
    expect(harness.documents["feat/export"]).toEqual({ priority: "could" });

    harness.controller.redo();
    expect(harness.documents["feat/export"]).toBeUndefined();
    expect(harness.writes).toEqual([
      { kind: "feat", id: "export", patch: {}, remove: true },
      { kind: "feat", id: "export", patch: { priority: "could" } },
      { kind: "feat", id: "export", patch: {}, remove: true },
    ]);
  });

  it("applies changes without recording when the workspace is inactive", () => {
    const harness = createHarness();
    harness.setWorkspaceActive(false);
    const afterApply = vi.fn();

    harness.controller.applyCommand(
      "Set priority",
      [{ kind: "feat", id: "export", patch: { priority: "must" } }],
      afterApply,
    );

    expect(harness.documents["feat/export"]).toEqual({ priority: "must" });
    expect(harness.writes).toHaveLength(1);
    expect(afterApply).toHaveBeenCalledOnce();
    expect(harness.history.getState().undo).toEqual([]);
    expect(harness.renders).toEqual([]);
  });

  it("can record review commands while the workspace view is inactive", () => {
    const harness = createHarness();
    harness.setWorkspaceActive(false);

    harness.controller.applyCommand(
      "Accept suggestion",
      [{ kind: "sugg", id: "suggestion-1", patch: { status: "accepted" } }],
      undefined,
      { recordWhenInactive: true },
    );

    expect(harness.documents["sugg/suggestion-1"]).toEqual({
      status: "accepted",
    });
    expect(harness.history.getState().undo).toHaveLength(1);
    expect(harness.history.getState().undo[0]?.label).toBe("Accept suggestion");
    expect(harness.renders).toEqual([]);

    harness.controller.undo();
    expect(harness.documents["sugg/suggestion-1"]).toBeUndefined();
    harness.controller.redo();
    expect(harness.documents["sugg/suggestion-1"]).toEqual({
      status: "accepted",
    });
  });

  it("does not apply a command without write permission", () => {
    const harness = createHarness();
    harness.setAllowed(false);
    const afterApply = vi.fn();

    harness.controller.applyCommand(
      "Set priority",
      [{ kind: "feat", id: "export", patch: { priority: "must" } }],
      afterApply,
    );

    expect(harness.writes).toEqual([]);
    expect(afterApply).not.toHaveBeenCalled();
    expect(harness.history.getState().undo).toEqual([]);
  });

  it("undoes and redoes through the existing history and write paths", () => {
    const harness = createHarness();
    harness.controller.applyCommand("Set priority", [
      { kind: "feat", id: "export", patch: { priority: "must" } },
    ]);
    harness.writes.length = 0;

    harness.controller.undo();

    expect(harness.documents["feat/export"]).toEqual({ priority: "could" });
    expect(harness.history.getState().undo).toEqual([]);
    expect(harness.history.getState().redo).toHaveLength(1);
    expect(harness.writes).toEqual([
      { kind: "feat", id: "export", patch: { priority: "could" } },
    ]);

    harness.controller.redo();

    expect(harness.documents["feat/export"]).toEqual({ priority: "must" });
    expect(harness.history.getState().undo).toHaveLength(1);
    expect(harness.history.getState().redo).toEqual([]);
    expect(harness.writes[1]).toEqual({
      kind: "feat",
      id: "export",
      patch: { priority: "must" },
    });
    expect(harness.notifications).toEqual([
      "undo:Set priority",
      "redo:Set priority",
    ]);
    expect(harness.renders).toEqual([1, 2, 3]);
  });

  it("refuses to replay over a newer remote decision", () => {
    const harness = createHarness();
    harness.controller.applyCommand("Set priority", [
      { kind: "feat", id: "export", patch: { priority: "must" } },
    ]);
    harness.writes.length = 0;
    harness.documents["feat/export"] = { priority: "should" };

    harness.controller.undo();

    expect(harness.conflicts).toEqual([
      { direction: "undo", label: "Set priority", fields: ["priority"] },
    ]);
    expect(harness.writes).toEqual([]);
    expect(harness.history.getState().undo).toHaveLength(1);
    expect(harness.history.getState().redo).toEqual([]);
    expect(harness.notifications).toEqual([]);
    expect(harness.renders).toEqual([1]);
  });
});
