import { describe, expect, it } from "vitest";
import type { WorkspaceCommand } from "../../../../packages/core/src/commands/workspace-history";
import { createWorkspaceHistory } from "./workspace-history";

describe("workspace command history state", () => {
  it("publishes undo and redo together and ignores unchanged history", () => {
    const history = createWorkspaceHistory();
    const seen: Array<[number, number]> = [];
    history.subscribe((state) =>
      seen.push([state.undo.length, state.redo.length]),
    );
    const command: WorkspaceCommand = {
      label: "Approve",
      rec: [
        { kind: "feat", id: "export", before: {}, after: { cond: "approved" } },
      ],
    };

    history.getState().replaceHistory({ undo: [command], redo: [] });
    history.getState().replaceHistory(history.getState());
    history.getState().replaceHistory({ undo: [], redo: [command] });

    expect(seen).toEqual([
      [1, 0],
      [0, 1],
    ]);
    expect(history.getState().undo).toEqual([]);
    expect(history.getState().redo).toEqual([command]);
    expect(Object.isFrozen(history.getState().redo)).toBe(true);
  });

  it("isolates command history between panel instances", () => {
    const first = createWorkspaceHistory();
    const second = createWorkspaceHistory();
    first
      .getState()
      .replaceHistory({ undo: [{ label: "First", rec: [] }], redo: [] });
    expect(first.getState().undo).toHaveLength(1);
    expect(second.getState().undo).toEqual([]);
  });
});
