/** Inputs resolved by the host from its current project and saved decisions. */
export interface AssessmentFacts {
  excluded: boolean;
  phase: string;
  openCount: number;
  needsVariant: boolean;
  pendingSuggestions: number;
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
  if (facts.phase === "-") return "experimental";
  return "review";
}

export function conditionOf(
  row: AssessableRow,
  facts: AssessmentFacts,
  chosen: string | undefined,
  allowed: Record<string, unknown>,
): string {
  return chosen && allowed[chosen] ? chosen : automaticCondition(row, facts);
}

export interface ReadinessFacts extends AssessmentFacts {
  priority: string;
  hasPlatforms: boolean;
  fullyChecked: boolean;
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
