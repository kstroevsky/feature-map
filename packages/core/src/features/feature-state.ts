/** Pure feature metadata selectors shared by the legacy page and future views. */
export interface FeatureRow {
  id: string;
  kind: string;
  phase: string;
  retired?: boolean;
}

export interface FeatureOverride {
  phase?: string;
  priority?: string;
}

export interface AppFeatureRecord {
  s?: string | null | undefined;
}

/** Preserve the distinction between an unavailable app check and a missing feature. */
export function resolveAppFeatureState(
  record: AppFeatureRecord | null | undefined,
  hasAppData: boolean,
): string | null | undefined {
  return record ? record.s : hasAppData ? "none" : "";
}

/** The app check considers visible, coded, and partially implemented features present. */
export function isAppFeaturePresent(state: string | null | undefined): boolean {
  return state === "ui" || state === "code" || state === "partial";
}

export type FeatureFlag =
  | "new"
  | "draft"
  | "fails"
  | "retired"
  | "issues"
  | "different"
  | "inferred"
  | "gap"
  | "note"
  | "moved"
  | "drift"
  | "outdated"
  | "variants";

export interface FeatureFlagFacts {
  isNew: boolean;
  isDraft: boolean;
  hasPlatformFailure: boolean;
  isRetired: boolean;
  hasOpenIssues: boolean;
  isDifferent: boolean;
  isInferred: boolean;
  hasGap: boolean;
  hasNote: boolean;
  isMoved: boolean;
  hasDrift: boolean;
  hasOutdatedApproval?: boolean;
  hasMultipleVariants: boolean;
}

export interface FeatureIssue {
  state?: string | null;
}

/** Count imported issue records whose state is exactly `open`. */
export function countOpenFeatureIssues(
  issues: readonly FeatureIssue[] | null | undefined,
): number {
  return (issues || []).filter((issue) => issue.state === "open").length;
}

/** Project the existing feature flag facts in their established display order. */
export function projectFeatureFlags(facts: FeatureFlagFacts): FeatureFlag[] {
  const flags: FeatureFlag[] = [];

  if (facts.isNew) flags.push("new");
  if (facts.isDraft) flags.push("draft");
  if (facts.hasPlatformFailure) flags.push("fails");
  if (facts.isRetired) flags.push("retired");
  if (facts.hasOpenIssues) flags.push("issues");
  if (facts.isDifferent) flags.push("different");
  if (facts.isInferred) flags.push("inferred");
  if (facts.hasGap) flags.push("gap");
  if (facts.hasNote) flags.push("note");
  if (facts.isMoved) flags.push("moved");
  if (facts.hasDrift) flags.push("drift");
  if (facts.hasOutdatedApproval) flags.push("outdated");
  if (facts.hasMultipleVariants) flags.push("variants");

  return flags;
}

export interface PriorityDefinition {
  exclude?: boolean;
}

export interface BindingDesignFacts {
  steps: number;
  bound: number;
  liveBound: boolean;
}

export function effectivePhase(
  row: FeatureRow,
  override: FeatureOverride,
): string {
  return row.kind === "feature" ? override.phase || row.phase : row.phase;
}

export function hasMoved(row: FeatureRow, override: FeatureOverride): boolean {
  return (
    row.kind === "feature" && !!override.phase && override.phase !== row.phase
  );
}

export function priority(row: FeatureRow, override: FeatureOverride): string {
  return row.kind === "feature" ? override.priority || "" : "";
}

export function isExcluded(
  row: FeatureRow,
  override: FeatureOverride,
  priorities: Record<string, PriorityDefinition>,
): boolean {
  const definition = priorities[priority(row, override)];
  return !!(definition && definition.exclude) || !!row.retired;
}

export function bindingDesignStatus(
  facts: BindingDesignFacts,
  statusOrder: Readonly<Record<string, number>>,
): string {
  if (
    facts.steps &&
    facts.liveBound &&
    Object.prototype.hasOwnProperty.call(statusOrder, "live")
  ) {
    return "live";
  }
  if (
    facts.steps &&
    Object.prototype.hasOwnProperty.call(statusOrder, "clickable")
  ) {
    return "clickable";
  }
  if (
    facts.bound &&
    Object.prototype.hasOwnProperty.call(statusOrder, "drawn")
  ) {
    return "drawn";
  }
  return "";
}

export function strongerDesignStatus(
  listedStatus: string,
  derivedStatus: string,
  statusOrder: Readonly<Record<string, number>>,
): string {
  if (
    !derivedStatus ||
    !Object.prototype.hasOwnProperty.call(statusOrder, derivedStatus)
  ) {
    return listedStatus;
  }
  if (!Object.prototype.hasOwnProperty.call(statusOrder, listedStatus)) {
    return derivedStatus;
  }
  return statusOrder[listedStatus]! <= statusOrder[derivedStatus]!
    ? listedStatus
    : derivedStatus;
}

export interface Variant {
  name: string;
}

export interface TitledVariant extends Variant {
  title: string;
}

/** Resolve a display title by variant name, preserving source order and fallback behavior. */
export function variantTitle(
  variants: readonly TitledVariant[],
  name: string,
): string {
  const variant = variants.find((candidate) => candidate.name === name);
  return variant ? variant.title : name;
}

export interface VariantChoice {
  chosen: string;
  rejected: string[];
  why?: string;
}

export interface VariantChoiceSource {
  chosen?: string | null;
  rejected?: readonly string[] | null;
  why?: string | null;
}

export interface ResolvedVariantChoice extends VariantChoice {
  why: string;
  file: boolean;
}

/** Resolve workspace fields independently so partial records retain binding defaults. */
export function resolveVariantChoice(
  workspaceChoice: VariantChoiceSource | null | undefined,
  bindingChoice: VariantChoiceSource | null | undefined,
): ResolvedVariantChoice {
  const hasWorkspaceDecision =
    typeof workspaceChoice?.chosen === "string" ||
    Array.isArray(workspaceChoice?.rejected);
  const chosen =
    typeof workspaceChoice?.chosen === "string"
      ? workspaceChoice.chosen
      : bindingChoice?.chosen;
  const rejected = Array.isArray(workspaceChoice?.rejected)
    ? workspaceChoice.rejected
    : bindingChoice?.rejected;
  const why =
    typeof workspaceChoice?.why === "string"
      ? workspaceChoice.why
      : bindingChoice?.why;

  return {
    chosen: typeof chosen === "string" ? chosen : "",
    rejected: Array.isArray(rejected) ? [...rejected] : [],
    why: typeof why === "string" ? why : "",
    file: !!bindingChoice && !hasWorkspaceDecision,
  };
}

export function variantState(choice: VariantChoice, name: string): string {
  if (choice.chosen === name) return "chosen";
  return choice.rejected.includes(name) ||
    (choice.chosen && choice.chosen !== name)
    ? "rejected"
    : "";
}

export function openVariants<T extends Variant>(
  variants: T[],
  choice: VariantChoice,
): T[] {
  return variants.filter(
    (variant) => variantState(choice, variant.name) !== "rejected",
  );
}

export function needsVariant(
  kind: string,
  variants: Variant[],
  choice: VariantChoice,
): boolean {
  return (
    kind === "feature" &&
    variants.length > 1 &&
    !choice.chosen &&
    openVariants(variants, choice).length > 1
  );
}

export function playVariant(
  variants: Variant[],
  choice: VariantChoice,
): string {
  if (!variants.length) return "";
  return (
    choice.chosen || (openVariants(variants, choice)[0] || variants[0]!).name
  );
}
