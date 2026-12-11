import { isDecisionReviewOpen } from "../decisions/decision-review";
import {
  needsVariant,
  type Variant,
  type VariantChoice,
} from "./feature-state";

/** Inputs resolved by the host from its current project and saved decisions. */
export interface AssessmentFacts {
  excluded: boolean;
  phase: string;
  openCount: number;
  needsVariant: boolean;
  pendingSuggestions: number;
  /** The app check found the feature in the app: it exists, so having no phase does not make it an experiment. */
  inApp?: boolean;
}

/** Keep app-removed features out of assessment alongside existing exclusions. */
export function isAssessmentExcluded(
  alreadyExcluded: boolean,
  appState: string | null | undefined,
): boolean {
  return alreadyExcluded || appState === "removed";
}

export interface AssessmentItemReference {
  id: string;
}

export interface AssessmentStatusRecord {
  status?: string | null;
}

export interface PendingAssessmentVariantFeature {
  kind: string;
  variants: Variant[];
  choice: VariantChoice;
}

export interface PendingAssessmentWorkInput {
  suggestions: readonly AssessmentItemReference[];
  suggestionRecords: Readonly<
    Record<string, AssessmentStatusRecord | undefined>
  >;
  decisions: readonly AssessmentItemReference[];
  conflicts: readonly AssessmentItemReference[];
  reviewRecords: Readonly<Record<string, AssessmentStatusRecord | undefined>>;
  variantFeatures: readonly PendingAssessmentVariantFeature[];
}

export interface PendingAssessmentWorkSummary {
  suggestions: number;
  decisions: number;
  conflicts: number;
  variants: number;
  all: number;
}

export interface PlatformDefinition {
  k: string;
}

export interface PlatformCheckRecord {
  v?: unknown;
}

/** Require a successful check for every configured platform. */
export function allPlatformsWork(
  platforms: readonly PlatformDefinition[],
  checks: Readonly<Record<string, PlatformCheckRecord | null | undefined>>,
): boolean {
  return platforms.every((platform) => {
    const check = checks[platform.k];
    return !!check && check.v === "works";
  });
}

/** Treat a recorded result other than `works` as a platform failure. */
export function hasPlatformFailure(
  platforms: readonly PlatformDefinition[],
  checks: Readonly<Record<string, PlatformCheckRecord | null | undefined>>,
): boolean {
  return platforms.some((platform) => {
    const check = checks[platform.k];
    return !!check && check.v !== "works";
  });
}

export function countOpenAssessmentItems(
  items: readonly AssessmentItemReference[],
  records: Readonly<Record<string, AssessmentStatusRecord | undefined>>,
): number {
  return items.filter((item) => isDecisionReviewOpen(records[item.id]?.status))
    .length;
}

export function countPendingAssessmentSuggestions(
  suggestions: readonly AssessmentItemReference[],
  records: Readonly<Record<string, AssessmentStatusRecord | undefined>>,
): number {
  return suggestions.filter((item) => !records[item.id]?.status).length;
}

/** Treat review and approved conditions as completed design work. */
export function isDesignDone(condition: string): boolean {
  return condition === "approved" || condition === "review";
}

/** Count all outstanding review work using the same rules as each review surface. */
export function summarizePendingAssessmentWork(
  input: PendingAssessmentWorkInput,
): PendingAssessmentWorkSummary {
  const suggestions = countPendingAssessmentSuggestions(
    input.suggestions,
    input.suggestionRecords,
  );
  const decisions = countOpenAssessmentItems(
    input.decisions,
    input.reviewRecords,
  );
  const conflicts = countOpenAssessmentItems(
    input.conflicts,
    input.reviewRecords,
  );
  const variants = input.variantFeatures.filter((feature) =>
    needsVariant(feature.kind, feature.variants, feature.choice),
  ).length;

  return {
    suggestions,
    decisions,
    conflicts,
    variants,
    all: suggestions + decisions + conflicts + variants,
  };
}

export interface AssessableRow {
  kind: string;
  status: string;
  quality?: boolean;
}

export function automaticCondition(
  row: AssessableRow,
  facts: AssessmentFacts,
): string {
  if (facts.excluded) return "out";
  if (facts.openCount || facts.needsVariant || facts.pendingSuggestions)
    return "decision";
  if (row.status === "none" && !row.quality) return "develop";
  if (facts.phase === "-" && !facts.inApp) return "experimental";
  return "review";
}

export function conditionOf(
  row: AssessableRow,
  facts: AssessmentFacts,
  chosen: string | undefined,
  allowed: Record<string, unknown>,
): string {
  return chosen &&
    Object.prototype.hasOwnProperty.call(allowed, chosen) &&
    allowed[chosen]
    ? chosen
    : automaticCondition(row, facts);
}

/** Status shown in the graph workspace, including the PM's explicit decision. */
export function workspaceStatus(
  row: AssessableRow,
  facts: AssessmentFacts & { drifted: boolean },
  override: string | undefined,
): "approved" | "decision" | "refine" | "experimental" | "out" {
  if (override === "approved" || override === "review") return "approved";
  if (override === "decision") return "decision";
  if (override === "develop") return "refine";
  if (override === "experimental") return "experimental";
  if (facts.excluded) return "out";
  if (facts.openCount || facts.needsVariant || facts.pendingSuggestions)
    return "decision";
  if ((row.status === "none" && !row.quality) || facts.drifted) return "refine";
  if (facts.phase === "-" && !facts.inApp) return "experimental";
  return "approved";
}

export interface ReadinessFacts extends AssessmentFacts {
  priority: string;
  hasPlatforms: boolean;
  fullyChecked: boolean;
}

export interface ReadinessSummary {
  /** Rows that participate in readiness after excluded and non-feature rows are removed. */
  total: number;
  ready: number;
  blockerCounts: Readonly<Record<string, number>>;
}

export function blockersOf(
  row: AssessableRow,
  facts: ReadinessFacts,
): string[] | null {
  if (row.kind !== "feature" || facts.excluded) return null;
  const blockers: string[] = [];
  if (facts.phase === "-") blockers.push("unplaced");
  if (!facts.priority) blockers.push("noprio");
  if (row.status === "none" && !row.quality) blockers.push("undesigned");
  if (facts.needsVariant) blockers.push("variant");
  if (facts.hasPlatforms && !facts.fullyChecked) blockers.push("unverified");
  if (facts.openCount) blockers.push("open");
  if (facts.pendingSuggestions) blockers.push("untriaged");
  return blockers;
}

export function readyKeys(blockers: string[] | null): string[] {
  return blockers == null ? [] : blockers.length ? blockers : ["ready"];
}

/** Aggregate per-row blockers into the counts shown by the phase readiness strip. */
export function summarizeReadiness(
  rows: readonly (readonly string[] | null)[],
): ReadinessSummary {
  const blockerCounts = Object.create(null) as Record<string, number>;
  let total = 0;
  let ready = 0;

  for (const blockers of rows) {
    if (blockers === null) continue;
    total += 1;

    if (!blockers.length) {
      ready += 1;
      continue;
    }

    for (const blocker of new Set(blockers)) {
      blockerCounts[blocker] = (blockerCounts[blocker] || 0) + 1;
    }
  }

  return { total, ready, blockerCounts };
}

export function readyBucket(blockers: string[] | null): string {
  if (blockers == null) return "out";
  if (!blockers.length) return "ready";
  if (blockers.includes("undesigned")) return "design";
  if (["open", "variant", "untriaged"].some((key) => blockers.includes(key)))
    return "call";
  if (["unplaced", "noprio"].some((key) => blockers.includes(key)))
    return "plan";
  return "verify";
}

export function checkBucket(
  checks: Array<{ v: string } | null | undefined>,
): string {
  if (checks.some((check) => check && check.v === "fails")) return "fails";
  if (checks.some((check) => check && check.v === "differs")) return "differs";
  if (checks.every((check) => check && check.v === "works")) return "works";
  return checks.some(Boolean) ? "partly" : "unchecked";
}
