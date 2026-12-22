import { resolveDecisionReviewState } from "../decisions/decision-review";
import { resolveFlowReviewStatus } from "../flows/flow-summary";

export interface ActivityFeedRecord {
  at?: string;
  by?: string | null;
}

export interface ActivityFeedIdeaRecord extends ActivityFeedRecord {
  f: string;
  kind?: string;
  text?: unknown;
}

export interface ActivityFeedFeatureRecord extends ActivityFeedRecord {
  priority?: string;
  phase?: string;
  note?: string;
}

export interface ActivityFeedSuggestionRecord extends ActivityFeedRecord {
  status?: string;
}

export interface ActivityFeedDecisionRecord extends ActivityFeedRecord {
  status?: string;
  text?: string;
}

export interface ActivityFeedVariantRecord extends ActivityFeedRecord {
  chosen?: string;
  rejected?: readonly string[] | null;
  why?: string;
}

export interface ActivityFeedFlowRecord extends ActivityFeedRecord {
  status?: string;
  note?: string;
}

export interface ActivityFeedTaskRecord extends ActivityFeedRecord {
  id?: string;
  featureIds?: readonly string[];
  instruction?: string;
  status?: string;
  assignee?: string;
  result?: { summary?: string; details?: string };
  error?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface ActivityFeedFeatureSource {
  name: string;
  phase: string;
}

export interface ActivityFeedSuggestionSource {
  id: string;
  title: string;
}

export interface ActivityFeedDecisionSource {
  id: string;
  question?: string;
  title?: string;
}

export interface ActivityFeedFlowSource {
  title: string;
}

export interface ActivityFeedLabel {
  t: string;
}

export interface ActivityFeedOptions {
  ideas: Readonly<Record<string, ActivityFeedIdeaRecord | null | undefined>>;
  features: Readonly<Record<string, ActivityFeedFeatureRecord | undefined>>;
  suggestions: Readonly<
    Record<string, ActivityFeedSuggestionRecord | undefined>
  >;
  decisions: Readonly<Record<string, ActivityFeedDecisionRecord | undefined>>;
  variants: Readonly<Record<string, ActivityFeedVariantRecord | undefined>>;
  flows: Readonly<Record<string, ActivityFeedFlowRecord | undefined>>;
  tasks?: Readonly<Record<string, ActivityFeedTaskRecord | undefined>>;
  featureSources: Readonly<
    Record<string, ActivityFeedFeatureSource | undefined>
  >;
  suggestionSources: readonly ActivityFeedSuggestionSource[];
  decisionSources: readonly ActivityFeedDecisionSource[];
  flowSources: Readonly<Record<string, ActivityFeedFlowSource | undefined>>;
  ideaKinds: Readonly<Record<string, ActivityFeedLabel | undefined>>;
  priorities: Readonly<Record<string, ActivityFeedLabel | undefined>>;
  phases: Readonly<Record<string, ActivityFeedLabel | undefined>>;
  suggestionStatuses: Readonly<Record<string, string | undefined>>;
  flowStatuses: readonly { k: string; t: string }[];
  variantTitle: (featureId: string, name: string) => string;
}

export type ActivityFeedAction =
  | { type: "idea"; featureId: string }
  | { type: "feature"; featureId: string }
  | { type: "suggestion"; id: string }
  | { type: "decision"; id: string }
  | { type: "variant"; featureId: string }
  | { type: "flow"; id: string }
  | { type: "task"; featureId: string; taskId: string };

export interface ActivityFeedEntry {
  at: string;
  by?: string | null | undefined;
  fid?: string;
  t: string | undefined;
  s: string;
  action: ActivityFeedAction;
}

/** Project the saved PM records into the recent-activity feed's display data. */
export function projectActivityFeed(
  options: ActivityFeedOptions,
): ActivityFeedEntry[] {
  const entries: ActivityFeedEntry[] = [];

  Object.keys(options.ideas).forEach((id) => {
    const record = options.ideas[id];
    const feature = record && options.featureSources[record.f];
    if (!record || !record.at || !feature) return;

    const kind =
      options.ideaKinds[record.kind as string] || options.ideaKinds.idea!;
    entries.push({
      at: record.at,
      by: record.by,
      fid: record.f,
      t: feature.name,
      s: kind.t + " · " + String(record.text || "").slice(0, 70),
      action: { type: "idea", featureId: record.f },
    });
  });

  Object.keys(options.features).forEach((id) => {
    const record = options.features[id];
    const feature = options.featureSources[id];
    if (!record || !record.at || !feature) return;

    const details: string[] = [];
    if (record.priority) {
      const priority = options.priorities[record.priority];
      details.push(priority ? priority.t : record.priority);
    }
    if (record.phase && record.phase !== feature.phase) {
      const phase = options.phases[record.phase];
      details.push("moved to " + (phase ? phase.t : record.phase));
    }
    if (record.note) details.push("note");

    entries.push({
      at: record.at,
      by: record.by,
      fid: id,
      t: feature.name,
      s: "Feature · " + (details.join(" · ") || "cleared"),
      action: { type: "feature", featureId: id },
    });
  });

  Object.keys(options.suggestions).forEach((id) => {
    const record = options.suggestions[id];
    const source = options.suggestionSources.find((item) => item.id === id);
    if (!record || !record.at || !source) return;

    entries.push({
      at: record.at,
      by: record.by,
      t: source.title,
      s:
        "Suggestion · " +
        (options.suggestionStatuses[record.status as string] ||
          "back to waiting"),
      action: { type: "suggestion", id },
    });
  });

  Object.keys(options.decisions).forEach((id) => {
    const record = options.decisions[id];
    const source = options.decisionSources.find((item) => item.id === id);
    if (!record || !record.at || !source) return;

    const isQuestion = !!source.question;
    const review = resolveDecisionReviewState(
      isQuestion ? "question" : "conflict",
      record.status,
    );
    entries.push({
      at: record.at,
      by: record.by,
      t: source.question || source.title,
      s:
        (isQuestion ? "Question · " : "Conflict · ") +
        review.status +
        (record.text ? " · note" : ""),
      action: { type: "decision", id },
    });
  });

  Object.keys(options.variants).forEach((id) => {
    const record = options.variants[id];
    const feature = options.featureSources[id];
    if (!record || !record.at || !feature) return;

    const rejected = record.rejected || [];
    const choice = record.chosen
      ? "chose " + options.variantTitle(id, record.chosen)
      : rejected.length
        ? "rejected " +
          rejected.map((name) => options.variantTitle(id, name)).join(", ")
        : "no choice";
    entries.push({
      at: record.at,
      by: record.by,
      fid: id,
      t: feature.name,
      s: "Ways drawn · " + choice + (record.why ? " · why" : ""),
      action: { type: "variant", featureId: id },
    });
  });

  Object.keys(options.flows).forEach((id) => {
    const record = options.flows[id];
    const flow = options.flowSources[id];
    if (!record || !record.at || !flow) return;

    const status = options.flowStatuses.find(
      (item) => item.k === resolveFlowReviewStatus(record.status),
    );
    entries.push({
      at: record.at,
      by: record.by,
      t: flow.title,
      s:
        "Flow · " +
        (status ? status.t.toLowerCase() : "proposed") +
        (record.note ? " · note" : ""),
      action: { type: "flow", id },
    });
  });

  if (options.tasks) {
    Object.keys(options.tasks).forEach((id) => {
      const record = options.tasks![id];
      const at = record && (record.updatedAt || record.at || record.createdAt);
      const featureId = record?.featureIds?.find(
        (fid) =>
          Object.prototype.hasOwnProperty.call(options.featureSources, fid) &&
          options.featureSources[fid],
      );
      const feature = featureId && options.featureSources[featureId];
      if (!record || !at || !featureId || !feature) return;
      const detail = String(
        record.result?.summary || record.error || record.instruction || "",
      ).slice(0, 70);
      entries.push({
        at,
        by: record.by,
        fid: featureId,
        t: feature.name,
        s:
          "Agent task · " +
          (record.status || "pending") +
          (detail ? " · " + detail : ""),
        action: { type: "task", featureId, taskId: record.id || id },
      });
    });
  }

  return entries.sort((left, right) =>
    left.at < right.at ? 1 : left.at > right.at ? -1 : 0,
  );
}
