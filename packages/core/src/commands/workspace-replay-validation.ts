import type { WorkspaceCommand } from "./workspace-history";

export interface WorkspaceReplayConflict {
  kind: string;
  id: string;
  fields: string[];
}

const AUDIT_FIELDS = new Set(["by", "at", "operationId"]);

/** Compare saved command fields against today's optimistic decision state. */
export function workspaceReplayConflict(
  command: WorkspaceCommand,
  direction: "undo" | "redo",
  current: (
    kind: string,
    id: string,
  ) => Record<string, unknown> | null | undefined,
): WorkspaceReplayConflict | null {
  const simulated = new Map<
    string,
    { exists: boolean; value: Record<string, unknown> }
  >();
  const records =
    direction === "undo" ? [...command.rec].reverse() : command.rec;

  for (const record of records) {
    const key = JSON.stringify([record.kind, record.id]);
    let state = simulated.get(key);
    if (!state) {
      const saved = current(record.kind, record.id);
      state = { exists: !!saved, value: { ...(saved || {}) } };
      simulated.set(key, state);
    }

    const expected = direction === "undo" ? record.after : record.before;
    const next = direction === "undo" ? record.before : record.after;
    const expectedExists =
      direction === "undo"
        ? record.afterExists !== false
        : record.beforeExists !== false;
    const nextExists =
      direction === "undo"
        ? record.beforeExists !== false
        : record.afterExists !== false;
    if (state.exists !== expectedExists) {
      return { kind: record.kind, id: record.id, fields: ["$document"] };
    }
    const expectedFields = Object.keys(expected).filter(
      (field) => !AUDIT_FIELDS.has(field),
    );
    const fields = expectedFields.filter(
      (field) => !sameDecisionValue(state!.value[field], expected[field]),
    );
    if (
      expectedExists &&
      (record.beforeExists === false || record.afterExists === false)
    ) {
      fields.push(
        ...Object.keys(state.value).filter(
          (field) =>
            !AUDIT_FIELDS.has(field) &&
            !Object.prototype.hasOwnProperty.call(expected, field),
        ),
      );
    }
    if (fields.length) {
      return { kind: record.kind, id: record.id, fields };
    }
    state = nextExists
      ? {
          exists: true,
          value: state.exists ? { ...state.value, ...next } : { ...next },
        }
      : { exists: false, value: {} };
    simulated.set(key, state);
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
