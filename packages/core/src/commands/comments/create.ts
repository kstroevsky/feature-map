import type { WorkspaceReplay } from "../workspace-history";

export interface WorkspaceCommentCreateCommand {
  type: "comment.add";
  kind: string;
  text: string;
  entries: readonly { id: string; featureId: string; createdAt: string }[];
}

/** Prepare new idea records with explicit IDs and timestamps from the host. */
export function planWorkspaceCommentCreate(
  command: WorkspaceCommentCreateCommand,
  isFeature: (id: string) => boolean,
): WorkspaceReplay[] {
  if (command.type !== "comment.add") {
    throw new Error("Unsupported workspace comment command");
  }
  if (typeof command.kind !== "string" || typeof command.text !== "string") {
    throw new TypeError("Workspace comment kind and text must be strings");
  }
  if (!Array.isArray(command.entries)) {
    throw new TypeError("Workspace comment entries must be an array");
  }

  const seen = new Set<string>();
  return command.entries.map(({ id, featureId, createdAt }) => {
    if (!id || typeof id !== "string" || seen.has(id)) {
      throw new Error(`Invalid or duplicate workspace comment ID: ${id}`);
    }
    if (!featureId || !isFeature(featureId)) {
      throw new Error(`Unknown workspace feature: ${featureId}`);
    }
    if (typeof createdAt !== "string" || !createdAt) {
      throw new TypeError(
        "Workspace comment timestamp must be a nonempty string",
      );
    }
    seen.add(id);
    return {
      kind: "idea",
      id,
      patch: {
        f: featureId,
        kind: command.kind,
        text: command.text.slice(0, 4000),
        done: false,
        created: createdAt,
      },
    };
  });
}
