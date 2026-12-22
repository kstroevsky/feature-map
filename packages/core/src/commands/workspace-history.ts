export interface WorkspaceChange {
  kind: string;
  id: string;
  before: Record<string, unknown>;
  after: Record<string, unknown>;
  beforeExists?: boolean;
  afterExists?: boolean;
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
  remove?: boolean;
}

export interface WorkspaceHistoryStep {
  command: WorkspaceCommand;
  history: WorkspaceHistory;
  changes: WorkspaceReplay[];
}

/**
 * Record only the fields changed by a write. Missing prior values replay as null.
 * An approval saved before `approvedAt` existed counts from its record's date, which undo would
 * overwrite, so a condition change on one keeps that date as its `approvedAt`.
 */
export function captureWorkspaceChange(
  kind: string,
  id: string,
  patch: Record<string, unknown>,
  previous: Record<string, unknown> | null | undefined,
  remove = false,
): WorkspaceChange {
  if (remove) {
    const before = { ...(previous || {}) };
    delete before.by;
    delete before.at;
    delete before.operationId;
    return {
      kind,
      id,
      before,
      after: {},
      beforeExists: !!previous,
      afterExists: false,
    };
  }

  const before: Record<string, unknown> = {};
  for (const key of Object.keys(patch)) {
    before[key] = previous?.[key] === undefined ? null : previous[key];
  }
  if (
    kind === "feat" &&
    "cond" in patch &&
    previous?.cond === "approved" &&
    previous.approvedAt === undefined &&
    previous.at
  ) {
    before.approvedAt = previous.at;
  }
  return {
    kind,
    id,
    before,
    after: { ...patch },
    beforeExists: !!previous,
    afterExists: true,
  };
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
  const changes = replay.map(
    ({ kind, id, before, after, beforeExists, afterExists }) => {
      const exists =
        direction === "undo" ? beforeExists !== false : afterExists !== false;
      return {
        kind,
        id,
        patch: exists ? (direction === "undo" ? before : after) : {},
        ...(exists ? {} : { remove: true }),
      };
    },
  );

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
