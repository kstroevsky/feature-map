import type { WorkspaceReplay } from "../workspace-history";

export interface WorkspaceListCreateCommand {
  type: "list.create";
  id: string;
  title: string;
  featureIds: readonly string[];
}

/** Prepare a new manual list record using an ID supplied by the caller. */
export function planWorkspaceListCreate(
  command: WorkspaceListCreateCommand,
): WorkspaceReplay[] {
  if (command.type !== "list.create") {
    throw new Error("Unsupported workspace list command");
  }
  if (typeof command.id !== "string" || !command.id) {
    throw new TypeError("Workspace list ID must be a nonempty string");
  }
  if (typeof command.title !== "string") {
    throw new TypeError("Workspace list title must be a string");
  }
  if (!Array.isArray(command.featureIds)) {
    throw new TypeError("Workspace feature IDs must be an array");
  }
  return [
    {
      kind: "list",
      id: command.id,
      patch: { title: command.title, ids: [...command.featureIds] },
    },
  ];
}
