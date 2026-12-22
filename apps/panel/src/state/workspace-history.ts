import { createStore } from "zustand/vanilla";
import type { WorkspaceHistory } from "../../../../packages/core/src/commands/workspace-history";

export interface WorkspaceHistoryState extends WorkspaceHistory {
  replaceHistory(history: WorkspaceHistory): void;
}

export function createWorkspaceHistory() {
  return createStore<WorkspaceHistoryState>((set) => ({
    undo: Object.freeze([]),
    redo: Object.freeze([]),
    replaceHistory(history) {
      set((current) => {
        if (current.undo === history.undo && current.redo === history.redo) {
          return current;
        }
        return {
          undo: Object.freeze([...history.undo]),
          redo: Object.freeze([...history.redo]),
        };
      });
    },
  }));
}
