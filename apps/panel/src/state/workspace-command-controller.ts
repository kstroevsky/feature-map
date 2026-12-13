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
import type {
  QueueRankCommand,
  QueueRankPlan,
  QueueRankPlanningContext,
} from "../../../../packages/core/src/features/feature-queue";
import type { WorkspaceReplay } from "../../../../packages/core/src/commands/workspace-history";

export interface WorkspaceCommandControllerOptions {
  history: {
    applyCommand(label: string, changes: readonly WorkspaceReplay[]): void;
  };
  getFeature(id: string): WorkspaceFeatureReference | undefined;
  getVariantFeature(id: string): WorkspaceVariantFeatureReference | undefined;
  isFeature(id: string): boolean;
  getIdea(id: string): Record<string, unknown> | null | undefined;
  getQueueContext(command: QueueRankCommand): QueueRankPlanningContext;
  planQueueRankChanges(
    command: QueueRankCommand,
    context: QueueRankPlanningContext,
  ): QueueRankPlan;
}

export interface WorkspaceCommandController {
  applyFeatureCommand(label: string, command: WorkspaceFeatureCommand): void;
  applyVariantCommand(label: string, command: WorkspaceVariantCommand): void;
  applyIdeaCommand(label: string, command: WorkspaceIdeaCommand): void;
  planQueueCommand(command: QueueRankCommand): QueueRankPlan;
  applyQueuePlan(label: string, plan: QueueRankPlan): void;
}

/** Plan typed product commands and send their writes through workspace history. */
export function createWorkspaceCommandController(
  options: WorkspaceCommandControllerOptions,
): WorkspaceCommandController {
  function applyFeatureCommand(
    label: string,
    command: WorkspaceFeatureCommand,
  ) {
    options.history.applyCommand(
      label,
      planWorkspaceFeatureCommand(command, options.getFeature),
    );
  }

  return {
    applyFeatureCommand,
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
    planQueueCommand(command) {
      return options.planQueueRankChanges(
        command,
        options.getQueueContext(command),
      );
    },
    applyQueuePlan(label, plan) {
      applyFeatureCommand(label, {
        type: "feature.moveInQueue",
        ranks: plan.ranks,
      });
    },
  };
}
