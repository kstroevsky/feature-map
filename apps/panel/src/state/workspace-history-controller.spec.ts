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

  const controller = createWorkspaceHistoryController({
    history,
    canAct: () => allowed,
    isWorkspaceActive: () => workspaceActive,
    getDocument: (kind, id) => documents[`${kind}/${id}`],
    write(change) {
      writes.push(change);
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
  it("records the previous document values for one workspace command", () => {
    const harness = createHarness();

    harness.controller.runCommand("Set priority", () => {
      harness.controller.recordChange("feat", "export", {
        priority: "must",
      });
      harness.documents["feat/export"] = { priority: "must" };
    });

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
    expect(harness.renders).toEqual([1]);
  });

  it("runs actions without recording when the workspace is inactive", () => {
    const harness = createHarness();
    harness.setWorkspaceActive(false);
    const action = vi.fn(() => {
      harness.controller.recordChange("feat", "export", {
        priority: "must",
      });
    });

    harness.controller.runCommand("Set priority", action);

    expect(action).toHaveBeenCalledOnce();
    expect(harness.history.getState().undo).toEqual([]);
    expect(harness.renders).toEqual([]);
  });

  it("does not run a command without write permission", () => {
    const harness = createHarness();
    harness.setAllowed(false);
    const action = vi.fn();

    harness.controller.runCommand("Set priority", action);

    expect(action).not.toHaveBeenCalled();
    expect(harness.history.getState().undo).toEqual([]);
  });

  it("undoes and redoes through the existing history and write paths", () => {
    const harness = createHarness();
    harness.controller.runCommand("Set priority", () => {
      harness.controller.recordChange("feat", "export", {
        priority: "must",
      });
      harness.documents["feat/export"] = { priority: "must" };
    });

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
    harness.controller.runCommand("Set priority", () => {
      harness.controller.recordChange("feat", "export", {
        priority: "must",
      });
      harness.documents["feat/export"] = { priority: "must" };
    });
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
