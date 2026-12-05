import { orderByPositions } from "../../lists/list-order";
import type { WorkspaceReplay } from "../workspace-history";

export interface WorkspaceListMembershipCommand {
  type: "list.addMembers" | "list.removeMembers";
  list: {
    id: string;
    kind: string;
    ids: readonly string[];
  };
  featureIds: readonly string[];
}

export interface WorkspaceListMembershipContext {
  queueIds: readonly string[];
  navigationIds: readonly string[];
  /** Undefined identifies a missing feature. Null identifies a feature outside the queue. */
  featureRank: (id: string) => number | null | undefined;
}

/** Prepare list membership writes without mutating list records or feature ranks. */
export function planWorkspaceListMembership(
  command: WorkspaceListMembershipCommand,
  context: WorkspaceListMembershipContext,
): WorkspaceReplay[] {
  if (!command.list || !Array.isArray(command.list.ids)) {
    throw new TypeError("Workspace list must include its current members");
  }
  if (!Array.isArray(command.featureIds)) {
    throw new TypeError("Workspace feature IDs must be an array");
  }
  if (
    command.type !== "list.addMembers" &&
    command.type !== "list.removeMembers"
  ) {
    throw new Error("Unsupported workspace list command");
  }

  const selected = [...new Set(command.featureIds)];
  const ranks = new Map<string, number | null>();
  selected.forEach((id) => {
    const rank = context.featureRank(id);
    if (!id || rank === undefined) {
      throw new Error(`Unknown workspace feature: ${id}`);
    }
    ranks.set(id, rank);
  });

  if (command.list.kind === "mine") {
    const ids =
      command.type === "list.addMembers"
        ? [...new Set([...command.list.ids, ...selected])]
        : command.list.ids.filter((id) => !ranks.has(id));
    return [{ kind: "list", id: command.list.id, patch: { ids } }];
  }
  if (command.list.kind !== "queue") return [];

  if (command.type === "list.removeMembers") {
    return selected
      .filter((id) => ranks.get(id) !== null)
      .map((id) => ({ kind: "feat", id, patch: { rank: null } }));
  }

  const pending = orderByPositions(
    selected.filter((id) => ranks.get(id) === null),
    [...context.queueIds],
    [...context.navigationIds],
  );
  if (!pending.length) return [];
  const lastId = context.queueIds[context.queueIds.length - 1];
  const lastRank = lastId ? context.featureRank(lastId) : 0;
  if (lastRank == null) {
    throw new Error(`Missing rank for last queue feature: ${lastId}`);
  }
  return pending.map((id, index) => ({
    kind: "feat",
    id,
    patch: { rank: lastRank + index + 1 },
  }));
}
