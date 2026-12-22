export type DecisionReviewState =
  | { kind: "question"; status: "open" | "decided" }
  | { kind: "conflict"; status: "open" | "resolved" };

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
