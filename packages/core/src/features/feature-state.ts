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
