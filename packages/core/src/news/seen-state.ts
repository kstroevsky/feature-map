import type { SeenVisit } from "./news-since";

export interface SeenState extends SeenVisit {
  shown?: string;
  active: number;
}

export interface SeenVisitUpdate {
  seen: SeenState;
  fresh: boolean;
}

/** Advance a local visit while preserving the previous visit's news boundary. */
export function advanceSeenVisit(
  current: SeenState,
  newest: string,
  now: number,
  visitGapMs: number,
): SeenVisitUpdate {
  const fresh = now - current.active > visitGapMs;
  const seen = { ...current, active: now };

  if (fresh) {
    seen.base = new Date(current.active).toISOString();
    seen.entryBase = current.shown || current.entryBase || "";
  }
  if (newest > (current.shown || "")) seen.shown = newest;

  return { seen, fresh };
}

/** Mark the current project activity as seen at an explicit point in time. */
export function markSeenState(
  current: SeenState,
  newest: string,
  now: number,
): SeenState {
  return {
    ...current,
    base: new Date(now).toISOString(),
    entryBase: newest,
    shown: newest,
    active: now,
  };
}
