export interface FlowRelatedDecision {
  id: string;
  question: string;
}

export interface FlowRelatedConflict {
  id: string;
  title: string;
  where: string;
}

export interface FlowRelatedSuggestion {
  id: string;
  title: string;
}

export type FlowRelatedItem =
  | { kind: "decision"; id: string; title: string; done: boolean }
  | {
      kind: "conflict";
      id: string;
      title: string;
      where: string;
      done: boolean;
    }
  | { kind: "suggestion"; id: string; title: string; done: boolean };

/** Resolve the existing flow-related IDs in their saved order and source precedence. */
export function projectFlowRelatedItems(
  relatedIds: readonly string[],
  decisions: readonly FlowRelatedDecision[],
  conflicts: readonly FlowRelatedConflict[],
  suggestions: readonly FlowRelatedSuggestion[],
  decisionIsDone: (id: string) => boolean,
  suggestionIsDone: (id: string) => boolean,
): FlowRelatedItem[] {
  const items: FlowRelatedItem[] = [];

  for (const id of relatedIds) {
    const decision = decisions.find((item) => item.id === id);
    if (decision) {
      items.push({
        kind: "decision",
        id,
        title: decision.question,
        done: decisionIsDone(id),
      });
      continue;
    }

    const conflict = conflicts.find((item) => item.id === id);
    if (conflict) {
      items.push({
        kind: "conflict",
        id,
        title: conflict.title,
        where: conflict.where,
        done: decisionIsDone(id),
      });
      continue;
    }

    const suggestion = suggestions.find((item) => item.id === id);
    if (suggestion) {
      items.push({
        kind: "suggestion",
        id,
        title: suggestion.title,
        done: suggestionIsDone(id),
      });
    }
  }

  return items;
}
