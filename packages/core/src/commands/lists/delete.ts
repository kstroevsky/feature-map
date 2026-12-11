import type { WorkspaceReplay } from "../workspace-history";

export interface WorkspaceListDeleteCommand {
  type: "list.delete";
  listId: string;
}

/** Prepare a soft deletion for an existing saved list. */
export function planWorkspaceListDelete(
  command: WorkspaceListDeleteCommand,
  lookup: (id: string) => Record<string, unknown> | null | undefined,
): WorkspaceReplay[] {
  if (command.type !== "list.delete") {
    throw new Error("Unsupported workspace list command");
  }
  if (typeof command.listId !== "string" || !command.listId) {
    throw new TypeError("Workspace list ID must be a nonempty string");
  }
  const list = lookup(command.listId);
  if (!list || list.deleted === true) {
    throw new Error(`Unknown workspace list: ${command.listId}`);
  }
  return [{ kind: "list", id: command.listId, patch: { deleted: true } }];
}
