import type { WorkspaceCommand } from "./workspace-history";

export interface WorkspaceReplayConflict {
  kind: string;
  id: string;
  fields: string[];
}

/** Compare saved command fields against today's optimistic decision state. */
export function workspaceReplayConflict(
  command: WorkspaceCommand,
  direction: "undo" | "redo",
  current: (
    kind: string,
    id: string,
  ) => Record<string, unknown> | null | undefined,
): WorkspaceReplayConflict | null {
  const simulated = new Map<string, Record<string, unknown>>();
  const records =
    direction === "undo" ? [...command.rec].reverse() : command.rec;

  for (const record of records) {
    const key = JSON.stringify([record.kind, record.id]);
    let value = simulated.get(key);
    if (!value) {
      value = { ...current(record.kind, record.id) };
      simulated.set(key, value);
    }

    const expected = direction === "undo" ? record.after : record.before;
    const next = direction === "undo" ? record.before : record.after;
    const fields = Object.keys(expected).filter(
      (field) => !sameDecisionValue(value[field], expected[field]),
    );
    if (fields.length) {
      return { kind: record.kind, id: record.id, fields };
    }
    Object.assign(value, next);
  }
  return null;
}

function sameDecisionValue(left: unknown, right: unknown): boolean {
  if (left === right || (left == null && right == null)) return true;
  if (Array.isArray(left) || Array.isArray(right)) {
    return (
      Array.isArray(left) &&
      Array.isArray(right) &&
      left.length === right.length &&
      left.every((item, index) => sameDecisionValue(item, right[index]))
    );
  }
  if (left === null || right === null) return false;
  if (typeof left !== "object" || typeof right !== "object") return false;
  const a = left as Record<string, unknown>;
  const b = right as Record<string, unknown>;
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every(
      (key) =>
        Object.prototype.hasOwnProperty.call(b, key) &&
        sameDecisionValue(a[key], b[key]),
    )
  );
}
