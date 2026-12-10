import {
  bindingDesignStatus,
  strongerDesignStatus,
  type BindingDesignFacts,
} from "./feature-state";

export interface FeatureDesignStatusInput {
  listedStatus: string;
  clickableNote: boolean;
  deriveFromBindings: boolean;
  bindingFacts: BindingDesignFacts;
  statusOrder: Readonly<Record<string, number>>;
  gapFromNotes: boolean;
  hasNote: boolean;
}

export interface FeatureDesignStatusProvenance {
  kind: "derived" | "agreed";
  status: string;
}

export interface FeatureDesignStatusResult {
  status: string;
  provenance: FeatureDesignStatusProvenance | null;
  gap: boolean;
}

/** Resolve the listed, note-derived and binding-derived design status for one feature. */
export function resolveFeatureDesignStatus(
  input: FeatureDesignStatusInput,
): FeatureDesignStatusResult {
  const listedStatus =
    input.listedStatus === "drawn" && input.clickableNote
      ? "clickable"
      : input.listedStatus;
  const derivedStatus = input.deriveFromBindings
    ? bindingDesignStatus(input.bindingFacts, input.statusOrder)
    : "";
  const status = input.deriveFromBindings
    ? strongerDesignStatus(listedStatus, derivedStatus, input.statusOrder)
    : listedStatus;
  const provenance: FeatureDesignStatusProvenance | null =
    derivedStatus && status === derivedStatus
      ? {
          kind: derivedStatus === listedStatus ? "agreed" : "derived",
          status: derivedStatus,
        }
      : null;

  return {
    status,
    provenance,
    gap: input.gapFromNotes && status === "live" && input.hasNote,
  };
}
