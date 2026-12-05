import { moveToPosition } from "../../lists/list-order";
import type { WorkspaceReplay } from "../workspace-history";

export interface WorkspaceListMoveCommand {
  type: "list.moveMembers";
  list: { id: string; kind: string; ids: readonly string[] };
  featureIds: readonly string[];
  position: number;
}

export interface WorkspaceListMoveContext {
  navigationIds: readonly string[];
  /** Undefined identifies a missing feature. Null identifies an unranked feature. */
  featureRank: (id: string) => number | null | undefined;
}

export interface WorkspaceListMovePlan {
  moved: number;
  changes: WorkspaceReplay[];
}

/** Prepare ordered-list writes for the existing workspace command and persistence paths. */
export function planWorkspaceListMove(
  command: WorkspaceListMoveCommand,
  context: WorkspaceListMoveContext,
): WorkspaceListMovePlan {
  if (command.type !== "list.moveMembers") {
    throw new Error("Unsupported workspace list command");
  }
  if (!command.list || !Array.isArray(command.list.ids)) {
    throw new TypeError("Workspace list must include its current members");
  }
  if (
    !Array.isArray(command.featureIds) ||
    !Array.isArray(context.navigationIds)
  ) {
    throw new TypeError("Workspace feature and navigation IDs must be arrays");
  }
  if (!Number.isFinite(command.position)) {
    throw new TypeError("Workspace list position must be finite");
  }

  const result = moveToPosition(
    {
      id: command.list.id,
      kind: command.list.kind,
      ids: [...command.list.ids],
    },
    [...command.featureIds],
    command.position,
    [...context.navigationIds],
  );
  if (!result.moved) return { moved: 0, changes: [] };

  if (command.list.kind !== "queue") {
    const key = command.list.kind === "mine" ? "ids" : "order";
    return {
      moved: result.moved,
      changes: [
        { kind: "list", id: command.list.id, patch: { [key]: result.ids } },
      ],
    };
  }

  // Resolve every rank before producing writes, so invalid targets cannot partially apply.
  const changes: WorkspaceReplay[] = [];
  result.ids.forEach((id, index) => {
    const currentRank = context.featureRank(id);
    if (currentRank === undefined) {
      throw new Error(`Unknown workspace feature: ${id}`);
    }
    if (currentRank !== index + 1) {
      changes.push({ kind: "feat", id, patch: { rank: index + 1 } });
    }
  });
  return { moved: result.moved, changes };
}
