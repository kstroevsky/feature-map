/** What the app check says about a feature, as a product manager reads it: built or not, apart from its design. */
export type AppProgress =
  | "built"
  | "found"
  | "branch"
  | "partial"
  | "missing"
  | "unknown"
  | "removed";

export interface AppProgressFacts {
  /** The app check's state: ui, code, partial, mention, missing, removed or none. */
  state: string | null | undefined;
  /** Someone read the code and recorded what they found (`app --verdict`). */
  checked: boolean;
  /** The main line does not have it: all this is about another branch of the code. */
  onBranch?: boolean;
}

/**
 * Group the app check's states by how much is built. A match by words alone is `found`, not `built`; a feature the
 * check did not find is `unknown`, not `missing`: only someone who read the code can say that it is not there.
 * What only another branch has is `branch`, all of it or a part: the product does not have it yet.
 */
export function appProgressOf(facts: AppProgressFacts): AppProgress {
  if (facts.onBranch) return "branch";
  switch (facts.state) {
    case "ui":
      return "built";
    case "code":
      return facts.checked ? "built" : "found";
    case "partial":
    case "missing":
    case "removed":
      return facts.state;
    default:
      return "unknown";
  }
}

/**
 * The app has all of it, as far as is known: what is left to build does not include it. A match by words alone is in
 * here too; `appProgressOf` tells it apart as `found`.
 */
export function isBuilt(state: string | null | undefined): boolean {
  return state === "ui" || state === "code";
}

export interface AppProgressSummary {
  /** Features that count: everything but those removed from the app on purpose. */
  total: number;
  /** Built and found together, on the main line when several branches are read. */
  inApp: number;
  counts: Readonly<Record<AppProgress, number>>;
}

/** Count a phase's features by how much of them the app has. */
export function summarizeAppProgress(
  rows: readonly AppProgressFacts[],
): AppProgressSummary {
  const counts: Record<AppProgress, number> = {
    built: 0,
    found: 0,
    branch: 0,
    partial: 0,
    missing: 0,
    unknown: 0,
    removed: 0,
  };
  for (const facts of rows) counts[appProgressOf(facts)] += 1;
  return {
    total: rows.length - counts.removed,
    inApp: counts.built + counts.found,
    counts,
  };
}
