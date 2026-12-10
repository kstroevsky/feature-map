import type { FlowStepState } from "./flow-resolution";

export type FlowReviewStatus = "proposed" | "agreed" | "changes";

export interface FlowStepStateCounts {
  play: number;
  drawn: number;
  none: number;
}

/** Resolve missing or unsupported review values to the default flow status. */
export function resolveFlowReviewStatus(status: unknown): FlowReviewStatus {
  if (status === "agreed" || status === "changes") return status;
  return "proposed";
}

/** Count the resolved design state of each flow step. */
export function countFlowStepStates(
  steps: readonly { state: FlowStepState }[],
): FlowStepStateCounts {
  const counts: FlowStepStateCounts = { play: 0, drawn: 0, none: 0 };

  for (const step of steps) counts[step.state] += 1;

  return counts;
}
