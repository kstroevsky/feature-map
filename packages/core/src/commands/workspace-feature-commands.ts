import type { WorkspaceReplay } from "./workspace-history";

export type WorkspaceFeatureCommand =
  | {
      type: "feature.setCondition";
      featureIds: readonly string[];
      condition: string;
      approvedAt?: string | null;
    }
  | {
      type: "feature.setPriority";
      featureIds: readonly string[];
      priority: string;
    }
  | {
      type: "feature.moveToPhase";
      featureIds: readonly string[];
      phaseId: string;
    }
  | {
      type: "feature.moveInQueue";
      ranks: Readonly<Record<string, number | null>>;
    }
  | {
      type: "feature.setNote";
      featureIds: readonly string[];
      note: string;
    }
  | {
      type: "feature.setConfirmation";
      featureIds: readonly string[];
      confirmed: boolean;
      confirmedBy: string | null;
      confirmedAt: string | null;
    }
  | {
      type: "feature.appendNote";
      featureIds: readonly string[];
      text: string;
    }
  | {
      type: "relationship.set";
      featureIds: readonly string[];
      targetId: string;
      relationshipKind: string;
    }
  | {
      type: "relationship.removePair";
      featureIds: readonly [string, string];
    };

export interface WorkspaceFeatureReference {
  kind: string;
  phase?: string;
  note?: string;
  links?: readonly { to: string; kind: string }[];
}

/** Prepare feature writes without reading mutable decision records or touching persistence. */
export function planWorkspaceFeatureCommand(
  command: WorkspaceFeatureCommand,
  lookup: (id: string) => WorkspaceFeatureReference | undefined,
): WorkspaceReplay[] {
  if (command.type === "feature.moveInQueue") {
    if (
      !command.ranks ||
      typeof command.ranks !== "object" ||
      Array.isArray(command.ranks)
    ) {
      throw new TypeError("Workspace queue ranks must be an object");
    }
    return Object.entries(command.ranks).map(([id, rank]) => {
      if (!id || lookup(id)?.kind !== "feature") {
        throw new Error(`Unknown workspace feature: ${id}`);
      }
      if (
        rank !== null &&
        (typeof rank !== "number" || !Number.isFinite(rank))
      ) {
        throw new TypeError(
          `Workspace queue rank must be finite or null: ${id}`,
        );
      }
      return { kind: "feat", id, patch: { rank } };
    });
  }

  if (!Array.isArray(command.featureIds)) {
    throw new TypeError("Workspace feature IDs must be an array");
  }

  if (command.type === "relationship.removePair") {
    if (command.featureIds.length !== 2) {
      throw new TypeError(
        "Workspace relationship pair must contain two feature IDs",
      );
    }
    const [firstId, secondId] = command.featureIds;
    const first = lookup(firstId);
    const second = lookup(secondId);
    if (!firstId || first?.kind !== "feature") {
      throw new Error(`Unknown workspace feature: ${firstId}`);
    }
    if (!secondId || second?.kind !== "feature") {
      throw new Error(`Unknown workspace feature: ${secondId}`);
    }

    const changes: WorkspaceReplay[] = [];
    const firstLinks = first.links || [];
    if (firstLinks.some((link) => link.to === secondId)) {
      changes.push({
        kind: "feat",
        id: firstId,
        patch: { links: firstLinks.filter((link) => link.to !== secondId) },
      });
    }
    if (secondId !== firstId) {
      const secondLinks = second.links || [];
      if (secondLinks.some((link) => link.to === firstId)) {
        changes.push({
          kind: "feat",
          id: secondId,
          patch: { links: secondLinks.filter((link) => link.to !== firstId) },
        });
      }
    }
    return changes;
  }

  let patchFor: (feature: WorkspaceFeatureReference) => Record<string, unknown>;
  switch (command.type) {
    case "feature.setCondition":
      if (typeof command.condition !== "string") {
        throw new TypeError("Workspace condition must be a string");
      }
      if (
        command.approvedAt !== undefined &&
        command.approvedAt !== null &&
        typeof command.approvedAt !== "string"
      ) {
        throw new TypeError("Workspace approval time must be a string or null");
      }
      patchFor = () =>
        command.approvedAt !== undefined
          ? { cond: command.condition, approvedAt: command.approvedAt }
          : { cond: command.condition };
      break;
    case "feature.setPriority":
      if (typeof command.priority !== "string") {
        throw new TypeError("Workspace priority must be a string");
      }
      patchFor = () => ({ priority: command.priority });
      break;
    case "feature.moveToPhase":
      if (typeof command.phaseId !== "string") {
        throw new TypeError("Workspace phase must be a string");
      }
      patchFor = (feature) => ({
        phase: command.phaseId === feature.phase ? "" : command.phaseId,
      });
      break;
    case "feature.setNote":
      if (typeof command.note !== "string") {
        throw new TypeError("Workspace note must be a string");
      }
      patchFor = () => ({ note: command.note });
      break;
    case "feature.setConfirmation":
      if (typeof command.confirmed !== "boolean") {
        throw new TypeError("Workspace confirmation must be a boolean");
      }
      if (
        command.confirmedBy !== null &&
        typeof command.confirmedBy !== "string"
      ) {
        throw new TypeError("Workspace confirmer must be a string or null");
      }
      if (
        command.confirmedAt !== null &&
        typeof command.confirmedAt !== "string"
      ) {
        throw new TypeError(
          "Workspace confirmation time must be a string or null",
        );
      }
      patchFor = () => ({
        confirmed: command.confirmed,
        confirmedBy: command.confirmedBy,
        confirmedAt: command.confirmedAt,
      });
      break;
    case "feature.appendNote":
      if (typeof command.text !== "string") {
        throw new TypeError("Workspace note must be a string");
      }
      patchFor = (feature) => ({
        note: feature.note ? `${feature.note}\n${command.text}` : command.text,
      });
      break;
    case "relationship.set":
      if (
        typeof command.targetId !== "string" ||
        lookup(command.targetId)?.kind !== "feature"
      ) {
        throw new Error(`Unknown workspace feature: ${command.targetId}`);
      }
      if (command.featureIds.includes(command.targetId)) {
        throw new Error(
          "Workspace relationships cannot target the source feature",
        );
      }
      if (typeof command.relationshipKind !== "string") {
        throw new TypeError("Workspace relationship kind must be a string");
      }
      patchFor = (feature) => ({
        links: (feature.links || [])
          .filter((link) => link.to !== command.targetId)
          .concat([{ to: command.targetId, kind: command.relationshipKind }]),
      });
      break;
    default:
      throw new Error("Unsupported workspace feature command");
  }

  const changes: WorkspaceReplay[] = [];
  for (const id of new Set(command.featureIds)) {
    const feature = lookup(id);
    if (!id || feature?.kind !== "feature") {
      throw new Error(`Unknown workspace feature: ${id}`);
    }
    changes.push({ kind: "feat", id, patch: patchFor(feature) });
  }
  return changes;
}
