import {
  isDecisionReviewOpen,
  settledStatus,
} from "../decisions/decision-review";
import type { StandingKey } from "../project/design-standing";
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
  /** Where the canvas's marks say its drawing stands (`designStanding`), when every board that draws it is marked. */
  standing?: StandingKey | null;
}

/** A drawing still under discussion, or refused, settles nothing. What the app already has needs no drawing to exist. */
function drawingIs(facts: AssessmentFacts, standing: StandingKey): boolean {
  return !facts.inApp && facts.standing === standing;
}

/** Someone still has to answer something before the feature can be built. */
function needsCall(facts: AssessmentFacts): boolean {
  return !!(
    facts.openCount ||
    facts.needsVariant ||
    facts.pendingSuggestions ||
    drawingIs(facts, "discuss")
  );
}

/** Nothing on the design shows how it should be: it is drawn nowhere, or only where it was refused. */
function lacksDesign(row: AssessableRow, facts: AssessmentFacts): boolean {
  return (row.status === "none" && !row.quality) || drawingIs(facts, "refused");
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
  /** What its source already states about it, when the product manager has said nothing. */
  outcome?: string | null | undefined;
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
  return items.filter((item) =>
    isDecisionReviewOpen(settledStatus(records[item.id]?.status, item.outcome)),
  ).length;
}

export function countPendingAssessmentSuggestions(
  suggestions: readonly AssessmentItemReference[],
  records: Readonly<Record<string, AssessmentStatusRecord | undefined>>,
): number {
  return suggestions.filter(
    (item) => !settledStatus(records[item.id]?.status, item.outcome),
  ).length;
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
  if (needsCall(facts)) return "decision";
  if (lacksDesign(row, facts)) return "develop";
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
  if (needsCall(facts)) return "decision";
  if (lacksDesign(row, facts) || facts.drifted) return "refine";
  if (facts.phase === "-" && !facts.inApp) return "experimental";
  return "approved";
}

export interface ReadinessFacts extends AssessmentFacts {
  priority: string;
  hasPlatforms: boolean;
  fullyChecked: boolean;
  /** The app already has all of it: nothing is left to get ready. */
  built?: boolean;
  /** What has it is another branch of the code, not the main line. */
  onBranch?: boolean;
  /** Only its words were found in the code: nobody has seen the feature or read that code. */
  unconfirmed?: boolean;
}

/** The one key a built feature carries in place of blockers, so no count or filter takes it for work left to do. */
export const BUILT_KEY = "built";
/** The same for one that only another branch has. */
export const BRANCH_KEY = "branch";
/** The same for one found by its words alone: whether it is built is still to be confirmed. */
export const FOUND_KEY = "found";

/** Any of the three: not a blocker. */
export const isBuiltKey = (key: string): boolean =>
  key === BUILT_KEY || key === BRANCH_KEY || key === FOUND_KEY;

export interface ReadinessSummary {
  /** Rows that participate in readiness after excluded, built and non-feature rows are removed. */
  total: number;
  ready: number;
  blockerCounts: Readonly<Record<string, number>>;
}

export function blockersOf(
  row: AssessableRow,
  facts: ReadinessFacts,
): string[] | null {
  if (row.kind !== "feature" || facts.excluded) return null;
  if (facts.built) {
    if (facts.onBranch) return [BRANCH_KEY];
    return [facts.unconfirmed ? FOUND_KEY : BUILT_KEY];
  }
  const blockers: string[] = [];
  if (facts.phase === "-") blockers.push("unplaced");
  if (!facts.priority) blockers.push("noprio");
  if (lacksDesign(row, facts)) blockers.push("undesigned");
  if (facts.needsVariant) blockers.push("variant");
  if (facts.hasPlatforms && !facts.fullyChecked) blockers.push("unverified");
  if (facts.openCount || drawingIs(facts, "discuss")) blockers.push("open");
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
    if (blockers === null || blockers.some(isBuiltKey)) continue;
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
  const built = blockers.find(isBuiltKey);
  if (built) return built;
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

export interface DesignChangeLogEntry {
  at?: string | null;
  changed?: readonly string[] | null;
  bound?: readonly string[] | null;
  unbound?: readonly string[] | null;
}

export interface ApprovalOutdatedInput {
  /** Explicit PM override (`pmFeatures[id].cond`). Automatic conditions are never outdated approvals. */
  savedCondition?: string | null | undefined;
  /** Additive approval timestamp (`pmFeatures[id].approvedAt`). Explicit `null` does not fall back to `recordAt`. */
  approvedAt?: string | null | undefined;
  /**
   * Legacy 0.11.0 document timestamp (`pmFeatures[id].at`), used only when `approvedAt === undefined`.
   * Note: 0.11.0 records updated by unrelated edits before re-approval share `at`.
   */
  recordAt?: string | null | undefined;
  /**
   * Latest design change timestamp for this feature from the retained build change log
   * (`changed` / `bound` / `unbound`; bounded by `NEWS_KEEP` entries in `changelog.json`).
   */
  latestDesignChangeAt?: string | null | undefined;
  /** Whether active binding drift (`broken` or `shifted` problems) currently affects this feature. */
  hasDrift?: boolean | undefined;
  /** Latest design change sync timestamp (`sync.syncedAt`, not no-op `checkedAt`), if known. */
  syncedAt?: string | null | undefined;
}

function parseTimestamp(value: string | null | undefined): number | null {
  if (typeof value !== "string" || !value.trim()) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

/** Return the newest ISO timestamp where this feature's design changed, became bound, or became unbound. */
export function latestFeatureDesignChangeAt(
  featureId: string,
  newsLog: readonly DesignChangeLogEntry[] | null | undefined,
): string | null {
  if (!featureId || !Array.isArray(newsLog)) return null;
  let latestMs = -Infinity;
  let latestAt: string | null = null;
  for (const entry of newsLog) {
    if (!entry) continue;
    const touched =
      entry.changed?.includes(featureId) ||
      entry.bound?.includes(featureId) ||
      entry.unbound?.includes(featureId);
    if (!touched) continue;
    const ms = parseTimestamp(entry.at);
    if (ms !== null && ms > latestMs) {
      latestMs = ms;
      latestAt = entry.at!;
    }
  }
  return latestAt;
}

/** Detect when an explicit PM approval is outdated because the design changed after approval (plan §5.2). */
export function isApprovalOutdated(input: ApprovalOutdatedInput): boolean {
  if (input.savedCondition !== "approved") return false;
  const explicitMs = parseTimestamp(input.approvedAt);
  const baselineMs =
    input.approvedAt === null
      ? null
      : (explicitMs ?? parseTimestamp(input.recordAt));
  const changeMs = parseTimestamp(input.latestDesignChangeAt);
  if (changeMs !== null && (baselineMs === null || changeMs > baselineMs)) {
    return true;
  }
  if (input.hasDrift) {
    const syncMs = parseTimestamp(input.syncedAt);
    if (syncMs !== null) return baselineMs === null || syncMs > baselineMs;
    return explicitMs === null;
  }
  return false;
}
