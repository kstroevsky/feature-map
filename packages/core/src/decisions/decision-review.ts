export type DecisionReviewState =
  | { kind: "question"; status: "open" | "decided" }
  | { kind: "conflict"; status: "open" | "resolved" };

/**
 * What is known about an item: the product manager's own record when there is one, even an empty one that reopens the
 * item, and otherwise the outcome its source already states (a design marked as agreed, a refused variant).
 */
export function settledStatus(
  saved: string | null | undefined,
  outcome: string | null | undefined,
): string {
  return saved ?? outcome ?? "";
}

/** Treat missing and empty records as open, matching the PM database default. */
export function isDecisionReviewOpen(status: unknown): boolean {
  return !status || status === "open";
}

/** Resolve the review state shared by product questions and design conflicts. */
export function resolveDecisionReviewState(
  kind: DecisionReviewState["kind"],
  status: unknown,
): DecisionReviewState {
  const isOpen = isDecisionReviewOpen(status);

  if (kind === "question") {
    return { kind, status: isOpen ? "open" : "decided" };
  }

  return { kind, status: isOpen ? "open" : "resolved" };
}
