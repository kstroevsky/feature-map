export interface WorkspaceChange {
  kind: string;
  id: string;
  before: Record<string, unknown>;
  after: Record<string, unknown>;
}

export interface WorkspaceCommand {
  label: string;
  rec: readonly WorkspaceChange[];
}

export interface WorkspaceHistory {
  undo: readonly WorkspaceCommand[];
  redo: readonly WorkspaceCommand[];
}

export interface WorkspaceReplay {
  kind: string;
  id: string;
  patch: Record<string, unknown>;
}

export interface WorkspaceHistoryStep {
  command: WorkspaceCommand;
  history: WorkspaceHistory;
  changes: WorkspaceReplay[];
}

/** Record only the fields changed by a write. Missing prior values replay as null. */
export function captureWorkspaceChange(
  kind: string,
  id: string,
  patch: Record<string, unknown>,
  previous: Record<string, unknown> | null | undefined,
): WorkspaceChange {
  const before: Record<string, unknown> = {};
  for (const key of Object.keys(patch)) {
    before[key] = previous?.[key] === undefined ? null : previous[key];
  }
  return { kind, id, before, after: { ...patch } };
}

/** Record a completed workspace command, retaining at most 200 undo steps. */
export function appendWorkspaceCommand(
  history: WorkspaceHistory,
  label: string,
  records: readonly WorkspaceChange[],
): WorkspaceHistory {
  if (!records.length) return history;
  return {
    undo: [...history.undo, { label, rec: records.slice() }].slice(-200),
    redo: [],
  };
}

/** Select the patches and stack transition for undo or redo, without performing writes. */
export function stepWorkspaceHistory(
  history: WorkspaceHistory,
  direction: "undo" | "redo",
): WorkspaceHistoryStep | null {
  const source = history[direction];
  const command = source[source.length - 1];
  if (!command) return null;

  const replay =
    direction === "undo" ? [...command.rec].reverse() : command.rec;
  const changes = replay.map(({ kind, id, before, after }) => ({
    kind,
    id,
    patch: direction === "undo" ? before : after,
  }));

  return {
    command,
    changes,
    history:
      direction === "undo"
        ? {
            undo: history.undo.slice(0, -1),
            redo: [...history.redo, command],
          }
        : {
            undo: [...history.undo, command],
            redo: history.redo.slice(0, -1),
          },
  };
}
