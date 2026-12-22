import { orderByPositions } from "../lists/list-order";

export interface QueuedRow {
  id: string;
  i: number;
}

export interface RankOverride {
  rank?: unknown;
}

export type QueueRankCommand =
  | { type: "moveToTop"; featureIds: readonly string[] }
  | { type: "addToEnd"; featureIds: readonly string[] }
  | { type: "move"; featureId: string; direction: -1 | 1 }
  | { type: "placeBefore"; featureId: string; beforeId: string }
  | { type: "remove"; featureIds: readonly string[] };

export interface QueueRankPlanningContext {
  queueIds: readonly string[];
  navigationIds: readonly string[];
  rankOf: (id: string) => number | null;
}

export interface QueueRankPlan {
  featureIds: string[];
  ranks: Readonly<Record<string, number | null>>;
}

export function rankOf(override: RankOverride): number | null {
  const rank = override.rank;
  return typeof rank === "number" && Number.isFinite(rank) ? rank : null;
}

/** Calculate sparse queue-rank updates while leaving command execution to the caller. */
export function planQueueRankChanges(
  command: QueueRankCommand,
  context: QueueRankPlanningContext,
): QueueRankPlan {
  if (
    !context ||
    !Array.isArray(context.queueIds) ||
    !Array.isArray(context.navigationIds) ||
    typeof context.rankOf !== "function"
  ) {
    throw new TypeError(
      "Queue rank planning requires queue state and a rank lookup",
    );
  }

  const ranks = Object.create(null) as Record<string, number | null>;
  let featureIds: string[] = [];

  switch (command.type) {
    case "moveToTop": {
      if (!Array.isArray(command.featureIds)) {
        throw new TypeError("Queue feature IDs must be an array");
      }
      featureIds = orderByPositions(
        [...command.featureIds],
        [...context.queueIds],
        [...context.navigationIds],
      );
      const remaining = context.queueIds.filter(
        (id) => featureIds.indexOf(id) < 0,
      );
      const top = remaining.length ? context.rankOf(remaining[0])! : 0;
      featureIds.forEach((id, index) => {
        ranks[id] = top - (featureIds.length - index);
      });
      break;
    }
    case "addToEnd": {
      if (!Array.isArray(command.featureIds)) {
        throw new TypeError("Queue feature IDs must be an array");
      }
      featureIds = orderByPositions(
        command.featureIds.filter((id) => context.rankOf(id) == null),
        [...context.queueIds],
        [...context.navigationIds],
      );
      const last = context.queueIds.length
        ? context.rankOf(context.queueIds[context.queueIds.length - 1])!
        : 0;
      featureIds.forEach((id, index) => {
        ranks[id] = last + index + 1;
      });
      break;
    }
    case "move": {
      if (command.direction !== -1 && command.direction !== 1) {
        throw new RangeError("Queue movement direction must be -1 or 1");
      }
      let index = -1;
      context.queueIds.forEach((id, queueIndex) => {
        if (id === command.featureId) index = queueIndex;
      });
      const targetIndex = index + command.direction;
      if (
        index < 0 ||
        targetIndex < 0 ||
        targetIndex >= context.queueIds.length
      ) {
        break;
      }
      const firstRank = context.rankOf(context.queueIds[targetIndex])!;
      const nextId = context.queueIds[targetIndex + command.direction];
      const secondRank =
        nextId !== undefined
          ? context.rankOf(nextId)!
          : firstRank + command.direction;
      ranks[command.featureId] = (firstRank + secondRank) / 2;
      featureIds = [command.featureId];
      break;
    }
    case "placeBefore": {
      if (command.featureId === command.beforeId) break;
      const remaining = context.queueIds.filter(
        (id) => id !== command.featureId,
      );
      let index = remaining.length;
      remaining.forEach((id, queueIndex) => {
        if (id === command.beforeId) index = queueIndex;
      });
      const previous = index > 0 ? context.rankOf(remaining[index - 1])! : null;
      const next =
        index < remaining.length ? context.rankOf(remaining[index])! : null;
      let rank: number;
      if (previous === null && next === null) rank = 0;
      else if (previous === null) rank = next! - 1;
      else if (next === null) rank = previous + 1;
      else rank = (previous + next) / 2;
      ranks[command.featureId] = rank;
      featureIds = [command.featureId];
      break;
    }
    case "remove": {
      if (!Array.isArray(command.featureIds)) {
        throw new TypeError("Queue feature IDs must be an array");
      }
      command.featureIds.forEach((id) => {
        if (context.rankOf(id) != null) ranks[id] = null;
      });
      featureIds = Object.keys(ranks);
      break;
    }
  }

  return { featureIds, ranks };
}

export function queue<T extends QueuedRow>(
  features: T[],
  overrides: Record<string, RankOverride>,
): T[] {
  return features
    .filter((row) => rankOf(overrides[row.id] || {}) != null)
    .sort(
      (a, b) =>
        rankOf(overrides[a.id] || {})! - rankOf(overrides[b.id] || {})! ||
        a.i - b.i,
    );
}

export function queuePos(id: string, rows: QueuedRow[]): number {
  const index = rows.findIndex((row) => row.id === id);
  return index < 0 ? 0 : index + 1;
}
