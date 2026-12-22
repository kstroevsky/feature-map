export interface NewsChange {
  at: string;
  changed?: string[];
  bound?: string[];
  unbound?: string[];
  added?: string[];
  moved?: Array<{ id: string; to: string }>;
  edited?: string[];
  removed?: Array<{ name: string }>;
  boards?: Array<{ canvas: string; board: string }>;
}

export interface SeenVisit {
  base: string;
  entryBase?: string;
}

export interface UserActivity {
  at: string;
  by?: string | null;
  fid?: string;
  s: string;
}

export interface NewsSummary<A extends UserActivity> {
  ids: Record<string, { at: string; what: string[] }>;
  order: string[];
  boards: Array<{ canvas: string; board: string }>;
  removed: string[];
  calls: A[];
  any: boolean;
}

/** Derive last-visit changes without reading time, storage, or the Artifact host. */
export function newsSince<A extends UserActivity>(
  changes: NewsChange[],
  seen: SeenVisit,
  isFeature: (id: string) => boolean,
  activity: A[],
  uid: string | null,
  names: Record<string, string>,
  phaseTitle: (phase: string) => string,
): NewsSummary<A> {
  const ids: NewsSummary<A>["ids"] = {};
  const boards: NewsSummary<A>["boards"] = [];
  const removed: string[] = [];
  const calls: A[] = [];

  function note(id: string, text: string, at: string): void {
    if (!isFeature(id)) return;
    const item = ids[id] || (ids[id] = { at, what: [] });
    if (!item.what.includes(text)) item.what.push(text);
    if (at > item.at) item.at = at;
  }

  changes.forEach((entry) => {
    if (!(entry.at > (seen.entryBase || ""))) return;
    (entry.changed || []).forEach((id) =>
      note(id, "changed on the design", entry.at),
    );
    (entry.bound || []).forEach((id) =>
      note(id, "now shown on the design", entry.at),
    );
    (entry.unbound || []).forEach((id) =>
      note(id, "no longer on the design", entry.at),
    );
    (entry.added || []).forEach((id) =>
      note(id, "added to the list", entry.at),
    );
    (entry.moved || []).forEach((move) =>
      note(move.id, "moved to " + phaseTitle(move.to), entry.at),
    );
    (entry.edited || []).forEach((id) =>
      note(id, "edited in the list", entry.at),
    );
    (entry.removed || []).forEach((item) => {
      if (!removed.includes(item.name)) removed.push(item.name);
    });
    (entry.boards || []).forEach((board) => {
      if (
        !boards.some(
          (other) =>
            other.canvas === board.canvas && other.board === board.board,
        )
      ) {
        boards.push(board);
      }
    });
  });

  activity.forEach((item) => {
    if (!(item.at > seen.base) || !item.by || item.by === uid) return;
    calls.push(item);
    if (item.fid) {
      note(
        item.fid,
        (names[item.by] || "someone else") +
          ": " +
          item.s.charAt(0).toLowerCase() +
          item.s.slice(1),
        item.at,
      );
    }
  });

  const order = Object.keys(ids).sort((a, b) =>
    ids[a]!.at < ids[b]!.at ? 1 : ids[a]!.at > ids[b]!.at ? -1 : 0,
  );
  return {
    ids,
    order,
    boards,
    removed,
    calls,
    any: order.length + boards.length + removed.length + calls.length > 0,
  };
}
