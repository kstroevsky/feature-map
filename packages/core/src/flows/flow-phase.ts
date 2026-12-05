export interface FlowPhaseDefinition {
  k: string;
}

export interface FlowPhaseResult {
  phase: string;
  by: string[];
  unphased: string[];
}

/**
 * Resolve the latest configured phase across a flow's effective feature phases.
 * `phaseOrder` maps each phase key to its index in `phases`.
 */
export function resolveFlowPhase(
  featureIds: readonly string[],
  phases: readonly FlowPhaseDefinition[],
  phaseOrder: Readonly<Record<string, number>>,
  effectivePhaseOf: (featureId: string) => string,
): FlowPhaseResult {
  let max = -1;
  let by: string[] = [];
  const unphased: string[] = [];

  featureIds.forEach((id) => {
    const phase = effectivePhaseOf(id);
    const order = phaseOrder[phase];
    if (phase === "-" || order == null) {
      unphased.push(id);
      return;
    }
    if (order > max) {
      max = order;
      by = [id];
    } else if (order === max) {
      by.push(id);
    }
  });

  return { phase: max >= 0 ? phases[max]!.k : "-", by, unphased };
}
