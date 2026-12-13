import {
  planWorkspaceFeatureCommand,
  type WorkspaceFeatureCommand,
  type WorkspaceFeatureReference,
} from "../../../../packages/core/src/commands/workspace-feature-commands";
import {
  planWorkspaceIdeaCommand,
  type WorkspaceIdeaCommand,
} from "../../../../packages/core/src/commands/workspace-idea-commands";
import {
  planWorkspaceVariantCommand,
  type WorkspaceVariantCommand,
  type WorkspaceVariantFeatureReference,
} from "../../../../packages/core/src/commands/workspace-variant-commands";
import type { WorkspaceReplay } from "../../../../packages/core/src/commands/workspace-history";

export interface WorkspaceCommandControllerOptions {
  history: {
    applyCommand(label: string, changes: readonly WorkspaceReplay[]): void;
  };
  getFeature(id: string): WorkspaceFeatureReference | undefined;
  getVariantFeature(id: string): WorkspaceVariantFeatureReference | undefined;
  isFeature(id: string): boolean;
  getIdea(id: string): Record<string, unknown> | null | undefined;
}

export interface WorkspaceCommandController {
  applyFeatureCommand(label: string, command: WorkspaceFeatureCommand): void;
  applyVariantCommand(label: string, command: WorkspaceVariantCommand): void;
  applyIdeaCommand(label: string, command: WorkspaceIdeaCommand): void;
}

/** Plan typed product commands and send their writes through workspace history. */
export function createWorkspaceCommandController(
  options: WorkspaceCommandControllerOptions,
): WorkspaceCommandController {
  return {
    applyFeatureCommand(label, command) {
      options.history.applyCommand(
        label,
        planWorkspaceFeatureCommand(command, options.getFeature),
      );
    },
    applyVariantCommand(label, command) {
      options.history.applyCommand(
        label,
        planWorkspaceVariantCommand(command, options.getVariantFeature),
      );
    },
    applyIdeaCommand(label, command) {
      options.history.applyCommand(
        label,
        planWorkspaceIdeaCommand(command, {
          isFeature: options.isFeature,
          getIdea: options.getIdea,
        }),
      );
    },
  };
}
