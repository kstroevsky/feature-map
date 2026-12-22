import {
  planWorkspaceListCreate,
  type WorkspaceListCreateCommand,
} from "../../../../packages/core/src/commands/lists/create";
import {
  planWorkspaceListDelete,
  type WorkspaceListDeleteCommand,
} from "../../../../packages/core/src/commands/lists/delete";
import {
  planWorkspaceListMembership,
  type WorkspaceListMembershipCommand,
  type WorkspaceListMembershipContext,
} from "../../../../packages/core/src/commands/lists/membership";
import {
  planWorkspaceListMove,
  type WorkspaceListMoveCommand,
  type WorkspaceListMoveContext,
} from "../../../../packages/core/src/commands/lists/move";
import type { WorkspaceHistoryController } from "./workspace-history-controller";

export interface WorkspaceListCommandControllerOptions {
  history: Pick<WorkspaceHistoryController, "applyCommand">;
  getList(id: string): Record<string, unknown> | null | undefined;
  getMoveContext(): WorkspaceListMoveContext;
  getMembershipContext(): WorkspaceListMembershipContext;
}

export interface WorkspaceListCommandController {
  applyCreateCommand(label: string, command: WorkspaceListCreateCommand): void;
  applyDeleteCommand(
    label: string,
    command: WorkspaceListDeleteCommand,
    afterApply?: () => void,
  ): void;
  applyMoveCommand(
    label: string,
    command: WorkspaceListMoveCommand,
    afterApply?: (moved: number) => void,
  ): void;
  applyMembershipCommand(
    label: string,
    command: WorkspaceListMembershipCommand,
  ): void;
}

/** Plan saved-list commands and apply their writes through workspace history. */
export function createWorkspaceListCommandController(
  options: WorkspaceListCommandControllerOptions,
): WorkspaceListCommandController {
  return {
    applyCreateCommand(label, command) {
      options.history.applyCommand(label, planWorkspaceListCreate(command));
    },
    applyDeleteCommand(label, command, afterApply) {
      const changes = planWorkspaceListDelete(command, options.getList);
      if (afterApply) {
        options.history.applyCommand(label, changes, afterApply);
      } else {
        options.history.applyCommand(label, changes);
      }
    },
    applyMoveCommand(label, command, afterApply) {
      const plan = planWorkspaceListMove(command, options.getMoveContext());
      if (afterApply) {
        options.history.applyCommand(label, plan.changes, () => {
          afterApply(plan.moved);
        });
      } else {
        options.history.applyCommand(label, plan.changes);
      }
    },
    applyMembershipCommand(label, command) {
      options.history.applyCommand(
        label,
        planWorkspaceListMembership(command, options.getMembershipContext()),
      );
    },
  };
}
