import type { WorkspaceReplay } from "./workspace-history";

export interface WorkspaceIdeaCreateEntry {
  id: string;
  featureId: string;
  kind: string;
  text: string;
  createdAt: string;
}

export type WorkspaceIdeaCommand =
  | {
      type: "idea.create";
      entries: readonly WorkspaceIdeaCreateEntry[];
    }
  | {
      type: "idea.setDone";
      id: string;
      done: boolean;
    }
  | {
      type: "idea.delete";
      id: string;
    };

export interface WorkspaceIdeaCommandContext {
  isFeature: (id: string) => boolean;
  getIdea: (id: string) => Record<string, unknown> | null | undefined;
}

/** Plan idea records while keeping identity and timestamps under host control. */
export function planWorkspaceIdeaCommand(
  command: WorkspaceIdeaCommand,
  context: WorkspaceIdeaCommandContext,
): WorkspaceReplay[] {
  switch (command.type) {
    case "idea.create": {
      if (!Array.isArray(command.entries)) {
        throw new TypeError("Workspace idea entries must be an array");
      }

      const seen = new Set<string>();
      return command.entries.map(({ id, featureId, kind, text, createdAt }) => {
        if (typeof id !== "string" || !id || seen.has(id)) {
          throw new Error(`Invalid or duplicate workspace idea ID: ${id}`);
        }
        if (
          typeof featureId !== "string" ||
          !featureId ||
          !context.isFeature(featureId)
        ) {
          throw new Error(`Unknown workspace feature: ${featureId}`);
        }
        if (typeof kind !== "string" || !kind) {
          throw new TypeError("Workspace idea kind must be a nonempty string");
        }
        if (typeof text !== "string") {
          throw new TypeError("Workspace idea text must be a string");
        }
        if (typeof createdAt !== "string" || !createdAt) {
          throw new TypeError(
            "Workspace idea timestamp must be a nonempty string",
          );
        }

        seen.add(id);
        return {
          kind: "idea",
          id,
          patch: {
            f: featureId,
            kind,
            text: text.slice(0, 4000),
            done: false,
            created: createdAt,
          },
        };
      });
    }
    case "idea.setDone": {
      if (typeof command.id !== "string" || !command.id) {
        throw new TypeError("Workspace idea ID must be a nonempty string");
      }
      if (typeof command.done !== "boolean") {
        throw new TypeError("Workspace idea completion must be a boolean");
      }
      if (!context.getIdea(command.id)) {
        throw new Error(`Unknown workspace idea: ${command.id}`);
      }
      return [{ kind: "idea", id: command.id, patch: { done: command.done } }];
    }
    case "idea.delete": {
      if (typeof command.id !== "string" || !command.id) {
        throw new TypeError("Workspace idea ID must be a nonempty string");
      }
      if (!context.getIdea(command.id)) {
        throw new Error(`Unknown workspace idea: ${command.id}`);
      }
      return [
        {
          kind: "idea",
          id: command.id,
          patch: { deleted: true },
          remove: true,
        },
      ];
    }
    default:
      throw new Error("Unsupported workspace idea command");
  }
}
