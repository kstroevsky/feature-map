import type { Variant, VariantChoice } from "../features/feature-state";
import type { WorkspaceReplay } from "./workspace-history";

export type WorkspaceVariantCommand =
  | {
      type: "variant.choose";
      featureId: string;
      variantName: string;
    }
  | {
      type: "variant.toggleRejection";
      featureId: string;
      variantName: string;
    }
  | {
      type: "variant.clear";
      featureId: string;
    }
  | {
      type: "variant.setWhy";
      featureId: string;
      why: string;
    };

export interface WorkspaceVariantFeatureReference {
  kind: string;
  variants: readonly Variant[];
  choice: VariantChoice;
}

/** Prepare variant-decision writes without mutating workspace state or persistence. */
export function planWorkspaceVariantCommand(
  command: WorkspaceVariantCommand,
  lookup: (id: string) => WorkspaceVariantFeatureReference | undefined,
): WorkspaceReplay[] {
  if (typeof command.featureId !== "string" || !command.featureId) {
    throw new TypeError("Workspace feature ID must be a nonempty string");
  }

  const feature = lookup(command.featureId);
  if (!feature || feature.kind !== "feature") {
    throw new Error(`Unknown workspace feature: ${command.featureId}`);
  }
  if (!Array.isArray(feature.variants)) {
    throw new TypeError("Workspace variants must be an array");
  }
  if (
    !feature.choice ||
    typeof feature.choice.chosen !== "string" ||
    !Array.isArray(feature.choice.rejected)
  ) {
    throw new TypeError("Workspace variant choice is invalid");
  }

  let patch: Record<string, unknown>;
  switch (command.type) {
    case "variant.choose":
    case "variant.toggleRejection": {
      if (typeof command.variantName !== "string" || !command.variantName) {
        throw new TypeError("Workspace variant name must be a nonempty string");
      }
      if (
        !feature.variants.some(
          (variant) => variant.name === command.variantName,
        )
      ) {
        throw new Error(`Unknown workspace variant: ${command.variantName}`);
      }

      if (command.type === "variant.choose") {
        patch = {
          chosen: command.variantName,
          rejected: feature.choice.rejected.filter(
            (name) => name !== command.variantName,
          ),
        };
      } else {
        const rejected = feature.choice.rejected.includes(command.variantName);
        patch = {
          chosen:
            feature.choice.chosen === command.variantName
              ? ""
              : feature.choice.chosen,
          rejected: rejected
            ? feature.choice.rejected.filter(
                (name) => name !== command.variantName,
              )
            : [...feature.choice.rejected, command.variantName],
        };
      }
      break;
    }
    case "variant.clear":
      patch = { chosen: "", rejected: [] };
      break;
    case "variant.setWhy":
      if (typeof command.why !== "string") {
        throw new TypeError("Workspace variant rationale must be a string");
      }
      patch = { why: command.why };
      break;
    default:
      throw new Error("Unsupported workspace variant command");
  }

  return [{ kind: "vari", id: command.featureId, patch }];
}
