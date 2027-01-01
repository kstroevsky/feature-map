import type { WorkspaceReplay } from "./workspace-history";
import { featureIdsFromReference } from "../features/feature-reference";

export type WorkspaceReviewCommand =
  | {
      type: "review.setSuggestionStatus";
      id: string;
      status: "" | "accepted" | "later" | "rejected";
    }
  | {
      type: "review.setQuestionStatus";
      id: string;
      status: "open" | "decided";
    }
  | {
      type: "review.setConflictStatus";
      id: string;
      status: "open" | "resolved";
    }
  | {
      type: "review.setDecisionText";
      id: string;
      text: string;
      /** Written with the text when the text settles the question, so one undo takes back both. */
      status?: "decided" | "resolved";
    }
  | {
      type: "review.setFlowStatus";
      id: string;
      status: "proposed" | "agreed" | "changes";
    }
  | {
      type: "review.setFlowNote";
      id: string;
      note: string;
    }
  | {
      type: "review.acceptDesignMatch";
      key: string;
      feature: string;
      proposalHash: string;
    };

export interface WorkspaceReviewCommandContext {
  isSuggestion: (id: string) => boolean;
  isDecision: (id: string) => boolean;
  isFlow: (id: string) => boolean;
  isFeature: (id: string) => boolean;
}

/** Prepare review writes while validating their source records and values. */
export function planWorkspaceReviewCommand(
  command: WorkspaceReviewCommand,
  context: WorkspaceReviewCommandContext,
): WorkspaceReplay[] {
  switch (command.type) {
    case "review.setSuggestionStatus":
      requireRecord("suggestion", command.id, context.isSuggestion);
      if (!["", "accepted", "later", "rejected"].includes(command.status)) {
        throw new Error(`Unsupported suggestion status: ${command.status}`);
      }
      return [
        {
          kind: "sugg",
          id: command.id,
          patch: { status: command.status },
        },
      ];

    case "review.setQuestionStatus":
      requireRecord("decision", command.id, context.isDecision);
      if (!["open", "decided"].includes(command.status)) {
        throw new Error(`Unsupported question status: ${command.status}`);
      }
      return [
        {
          kind: "dec",
          id: command.id,
          patch: { status: command.status },
        },
      ];

    case "review.setConflictStatus":
      requireRecord("decision", command.id, context.isDecision);
      if (!["open", "resolved"].includes(command.status)) {
        throw new Error(`Unsupported conflict status: ${command.status}`);
      }
      return [
        {
          kind: "dec",
          id: command.id,
          patch: { status: command.status },
        },
      ];

    case "review.setDecisionText":
      requireRecord("decision", command.id, context.isDecision);
      if (typeof command.text !== "string") {
        throw new TypeError("Decision text must be a string");
      }
      return [
        {
          kind: "dec",
          id: command.id,
          patch: {
            text: command.text,
            ...(command.status && { status: command.status }),
          },
        },
      ];

    case "review.setFlowStatus":
      requireRecord("flow", command.id, context.isFlow);
      if (!["proposed", "agreed", "changes"].includes(command.status)) {
        throw new Error(`Unsupported flow review status: ${command.status}`);
      }
      return [
        {
          kind: "flow",
          id: command.id,
          patch: {
            status: command.status === "proposed" ? "" : command.status,
          },
        },
      ];

    case "review.setFlowNote":
      requireRecord("flow", command.id, context.isFlow);
      if (typeof command.note !== "string") {
        throw new TypeError("Flow review note must be a string");
      }
      return [{ kind: "flow", id: command.id, patch: { note: command.note } }];

    case "review.acceptDesignMatch": {
      if (typeof command.key !== "string" || !command.key) {
        throw new TypeError("Design match key must be a nonempty string");
      }
      if (!/^[a-f0-9]{64}$/.test(command.proposalHash)) {
        throw new TypeError(
          "Design match proposal hash must be a SHA-256 digest",
        );
      }
      const featureIds = featureIdsFromReference(command.feature);
      if (!featureIds.length) {
        throw new TypeError(
          "Design match feature reference must contain at least one feature ID",
        );
      }
      featureIds.forEach((id) =>
        requireRecord("feature", id, context.isFeature),
      );
      return [
        {
          kind: "heal",
          id: command.key,
          patch: {
            accepted: true,
            feature: command.feature,
            proposalHash: command.proposalHash,
          },
        },
      ];
    }

    default:
      throw new Error("Unsupported workspace review command");
  }
}

function requireRecord(
  kind: string,
  id: string,
  exists: (id: string) => boolean,
): void {
  if (typeof id !== "string" || !id) {
    throw new TypeError(`Workspace ${kind} ID must be a nonempty string`);
  }
  if (!exists(id)) {
    throw new Error(`Unknown workspace ${kind}: ${id}`);
  }
}
