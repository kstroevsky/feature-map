import {
  appendWorkspaceCommand,
  captureWorkspaceChange,
  stepWorkspaceHistory,
  type WorkspaceChange,
  type WorkspaceReplay,
} from "../../../../packages/core/src/commands/workspace-history";
import {
  workspaceReplayConflict,
  type WorkspaceReplayConflict,
} from "../../../../packages/core/src/commands/workspace-replay-validation";
import type { WorkspaceHistoryState } from "./workspace-history";

export type WorkspaceHistoryDirection = "undo" | "redo";

export interface WorkspaceHistoryStore {
  getState(): WorkspaceHistoryState;
}

export interface WorkspaceHistoryCommandOptions {
  recordWhenInactive?: boolean;
}

export interface WorkspaceHistoryControllerOptions {
  history: WorkspaceHistoryStore;
  canAct(): boolean;
  isWorkspaceActive(): boolean;
  getDocument(
    kind: string,
    id: string,
  ): Record<string, unknown> | null | undefined;
  write(change: WorkspaceReplay): void;
  onConflict(
    conflict: WorkspaceReplayConflict,
    direction: WorkspaceHistoryDirection,
    label: string,
  ): void;
  notify(direction: WorkspaceHistoryDirection, label: string): void;
  render(): void;
}

export interface WorkspaceHistoryController {
  recordChange(
    kind: string,
    id: string,
    patch: Record<string, unknown>,
    remove?: boolean,
  ): void;
  applyCommand(
    label: string,
    changes: readonly WorkspaceReplay[],
    afterApply?: () => void,
    commandOptions?: WorkspaceHistoryCommandOptions,
  ): void;
  replay(direction: WorkspaceHistoryDirection): void;
  undo(): void;
  redo(): void;
}

/** Coordinate legacy workspace writes with the shared command-history rules. */
export function createWorkspaceHistoryController(
  options: WorkspaceHistoryControllerOptions,
): WorkspaceHistoryController {
  let pendingChanges: WorkspaceChange[] | null = null;

  function recordChange(
    kind: string,
    id: string,
    patch: Record<string, unknown>,
    remove = false,
  ) {
    if (!pendingChanges) return;
    pendingChanges.push(
      captureWorkspaceChange(
        kind,
        id,
        patch,
        options.getDocument(kind, id),
        remove,
      ),
    );
  }

  function runCommand(
    label: string,
    action: () => void,
    recordWhenInactive = false,
  ) {
    if (!options.canAct()) return;
    const workspaceActive = options.isWorkspaceActive();
    if (!workspaceActive && !recordWhenInactive) {
      action();
      return;
    }

    pendingChanges = [];
    try {
      action();
    } finally {
      const changes = pendingChanges;
      pendingChanges = null;
      const current = options.history.getState();
      current.replaceHistory(
        appendWorkspaceCommand(current, label, changes ?? []),
      );
    }
    if (workspaceActive) options.render();
  }

  function applyCommand(
    label: string,
    changes: readonly WorkspaceReplay[],
    afterApply?: () => void,
    commandOptions?: WorkspaceHistoryCommandOptions,
  ) {
    runCommand(
      label,
      () => {
        changes.forEach((change) => options.write(change));
        afterApply?.();
      },
      commandOptions?.recordWhenInactive,
    );
  }

  function replay(direction: WorkspaceHistoryDirection) {
    const step = stepWorkspaceHistory(options.history.getState(), direction);
    if (!step || !options.canAct()) return;

    const conflict = workspaceReplayConflict(
      step.command,
      direction,
      options.getDocument,
    );
    if (conflict) {
      options.onConflict(conflict, direction, step.command.label);
      return;
    }

    options.history.getState().replaceHistory(step.history);
    step.changes.forEach((change) => options.write(change));
    options.notify(direction, step.command.label);
    options.render();
  }

  return {
    recordChange,
    applyCommand,
    replay,
    undo() {
      replay("undo");
    },
    redo() {
      replay("redo");
    },
  };
}
