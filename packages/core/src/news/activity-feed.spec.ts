import { describe, expect, it } from "vitest";
import { projectActivityFeed, type ActivityFeedOptions } from "./activity-feed";

const options: ActivityFeedOptions = {
  ideas: {
    idea: {
      at: "2026-01-02T00:00:00.000Z",
      by: "user-idea",
      f: "feature-a",
      kind: "risk",
      text: "A saved idea",
    },
    missingFeature: {
      at: "2026-01-11T00:00:00.000Z",
      f: "missing",
      text: "Not shown",
    },
    missingTime: { f: "feature-a", text: "Not shown" },
    empty: null,
  },
  features: {
    "feature-a": {
      at: "2026-01-03T00:00:00.000Z",
      by: "user-feature",
      priority: "high",
      phase: "later",
      note: "Updated note",
    },
    "feature-b": { at: "2026-01-01T00:00:00.000Z", by: "user-cleared" },
  },
  suggestions: {
    suggestion: {
      at: "2026-01-04T00:00:00.000Z",
      by: "user-suggestion",
      status: "accepted",
    },
    unknownStatus: {
      at: "2026-01-04T12:00:00.000Z",
      status: "unknown",
    },
    missingSource: { at: "2026-01-12T00:00:00.000Z" },
  },
  decisions: {
    question: {
      at: "2026-01-05T00:00:00.000Z",
      by: "user-question",
      status: "decided",
      text: "Decision note",
    },
    conflict: { at: "2026-01-06T00:00:00.000Z", status: "open" },
    missingSource: { at: "2026-01-13T00:00:00.000Z" },
  },
  variants: {
    "feature-a": {
      at: "2026-01-07T00:00:00.000Z",
      by: "user-chosen-variant",
      chosen: "variant-a",
      why: "Fits the workflow",
    },
    "feature-b": {
      at: "2026-01-08T00:00:00.000Z",
      rejected: ["variant-b", "variant-c"],
    },
    missingFeature: { at: "2026-01-14T00:00:00.000Z" },
  },
  flows: {
    flow: {
      at: "2026-01-09T00:00:00.000Z",
      by: "user-flow",
      status: "agreed",
      note: "Reviewed",
    },
    unknownStatus: {
      at: "2026-01-10T00:00:00.000Z",
      status: "unknown",
    },
    missingSource: { at: "2026-01-15T00:00:00.000Z" },
  },
  featureSources: {
    "feature-a": { name: "Feature A", phase: "now" },
    "feature-b": { name: "Feature B", phase: "now" },
  },
  suggestionSources: [
    { id: "suggestion", title: "Add a feature" },
    { id: "unknownStatus", title: "Unknown status" },
  ],
  decisionSources: [
    { id: "question", question: "Open question" },
    { id: "conflict", title: "Design conflict" },
  ],
  flowSources: {
    flow: { title: "Checkout flow" },
    unknownStatus: { title: "Unknown flow" },
  },
  ideaKinds: { idea: { t: "Idea" }, risk: { t: "Risk" } },
  priorities: { high: { t: "High" } },
  phases: { later: { t: "Later" } },
  suggestionStatuses: {
    accepted: "accepted",
    later: "later",
    rejected: "rejected",
  },
  flowStatuses: [
    { k: "proposed", t: "Proposed" },
    { k: "agreed", t: "Agreed" },
    { k: "changes", t: "Needs changes" },
  ],
  variantTitle: (_featureId, name) =>
    ({
      "variant-a": "Variant A",
      "variant-b": "Variant B",
      "variant-c": "Variant C",
    })[name] || name,
};

describe("activity feed projection", () => {
  it("projects saved record types, preserves display copy, and sorts newest first", () => {
    const snapshot = JSON.stringify({
      ideas: options.ideas,
      features: options.features,
      suggestions: options.suggestions,
      decisions: options.decisions,
      variants: options.variants,
      flows: options.flows,
    });

    expect(projectActivityFeed(options)).toStrictEqual([
      {
        at: "2026-01-10T00:00:00.000Z",
        by: undefined,
        t: "Unknown flow",
        s: "Flow · proposed",
        action: { type: "flow", id: "unknownStatus" },
      },
      {
        at: "2026-01-09T00:00:00.000Z",
        by: "user-flow",
        t: "Checkout flow",
        s: "Flow · agreed · note",
        action: { type: "flow", id: "flow" },
      },
      {
        at: "2026-01-08T00:00:00.000Z",
        by: undefined,
        fid: "feature-b",
        t: "Feature B",
        s: "Ways drawn · rejected Variant B, Variant C",
        action: { type: "variant", featureId: "feature-b" },
      },
      {
        at: "2026-01-07T00:00:00.000Z",
        by: "user-chosen-variant",
        fid: "feature-a",
        t: "Feature A",
        s: "Ways drawn · chose Variant A · why",
        action: { type: "variant", featureId: "feature-a" },
      },
      {
        at: "2026-01-06T00:00:00.000Z",
        by: undefined,
        t: "Design conflict",
        s: "Conflict · open",
        action: { type: "decision", id: "conflict" },
      },
      {
        at: "2026-01-05T00:00:00.000Z",
        by: "user-question",
        t: "Open question",
        s: "Question · decided · note",
        action: { type: "decision", id: "question" },
      },
      {
        at: "2026-01-04T12:00:00.000Z",
        by: undefined,
        t: "Unknown status",
        s: "Suggestion · back to waiting",
        action: { type: "suggestion", id: "unknownStatus" },
      },
      {
        at: "2026-01-04T00:00:00.000Z",
        by: "user-suggestion",
        t: "Add a feature",
        s: "Suggestion · accepted",
        action: { type: "suggestion", id: "suggestion" },
      },
      {
        at: "2026-01-03T00:00:00.000Z",
        by: "user-feature",
        fid: "feature-a",
        t: "Feature A",
        s: "Feature · High · moved to Later · note",
        action: { type: "feature", featureId: "feature-a" },
      },
      {
        at: "2026-01-02T00:00:00.000Z",
        by: "user-idea",
        fid: "feature-a",
        t: "Feature A",
        s: "Risk · A saved idea",
        action: { type: "idea", featureId: "feature-a" },
      },
      {
        at: "2026-01-01T00:00:00.000Z",
        by: "user-cleared",
        fid: "feature-b",
        t: "Feature B",
        s: "Feature · cleared",
        action: { type: "feature", featureId: "feature-b" },
      },
    ]);
    expect(
      JSON.stringify({
        ideas: options.ideas,
        features: options.features,
        suggestions: options.suggestions,
        decisions: options.decisions,
        variants: options.variants,
        flows: options.flows,
      }),
    ).toBe(snapshot);
  });

  it("preserves source-category order for equal timestamps", () => {
    const tied: ActivityFeedOptions = {
      ...options,
      ideas: { idea: { at: "same", f: "feature-a" } },
      features: { "feature-a": { at: "same" } },
      suggestions: { suggestion: { at: "same" } },
      decisions: { question: { at: "same" } },
      variants: { "feature-a": { at: "same" } },
      flows: { flow: { at: "same" } },
    };

    expect(projectActivityFeed(tied).map((entry) => entry.action.type)).toEqual(
      ["idea", "feature", "suggestion", "decision", "variant", "flow"],
    );
  });

  it("ignores undefined records in sparse saved collections", () => {
    const sparse: ActivityFeedOptions = {
      ...options,
      ideas: { ...options.ideas, undefined: undefined },
      features: { ...options.features, undefined: undefined },
      suggestions: { ...options.suggestions, undefined: undefined },
      decisions: { ...options.decisions, undefined: undefined },
      variants: { ...options.variants, undefined: undefined },
      flows: { ...options.flows, undefined: undefined },
    };

    expect(projectActivityFeed(sparse)).toEqual(projectActivityFeed(options));
  });

  it("includes agent task records when tasks are supplied without affecting callers that omit tasks", () => {
    const withTasks = projectActivityFeed({
      ...options,
      tasks: {
        "task-1": {
          id: "task-1",
          featureIds: ["feature-a"],
          instruction: "Audit export edge cases",
          status: "completed",
          result: { summary: "Proposed watermark guard" },
          updatedAt: "2026-01-11T00:00:00.000Z",
          by: "claude-code",
        },
        "task-sparse-source": {
          id: "task-sparse",
          featureIds: ["sparse-missing", "feature-b"],
          instruction: "Check second feature when first is undefined",
          status: "running",
          updatedAt: "2026-01-10T12:00:00.000Z",
        },
        "task-missing-feature": {
          id: "task-2",
          featureIds: ["unknown"],
          instruction: "Ignored",
          status: "running",
          updatedAt: "2026-01-12T00:00:00.000Z",
        },
        "task-missing-time": {
          id: "task-3",
          featureIds: ["feature-a"],
          instruction: "Ignored",
          status: "pending",
        },
        empty: undefined,
      },
      featureSources: {
        ...options.featureSources,
        "sparse-missing": undefined,
      },
    });

    expect(withTasks[0]).toStrictEqual({
      at: "2026-01-11T00:00:00.000Z",
      by: "claude-code",
      fid: "feature-a",
      t: "Feature A",
      s: "Agent task · completed · Proposed watermark guard",
      action: { type: "task", featureId: "feature-a", taskId: "task-1" },
    });
    expect(withTasks[1]).toStrictEqual({
      at: "2026-01-10T12:00:00.000Z",
      by: undefined,
      fid: "feature-b",
      t: "Feature B",
      s: "Agent task · running · Check second feature when first is undefined",
      action: { type: "task", featureId: "feature-b", taskId: "task-sparse" },
    });
    expect(withTasks.slice(2)).toStrictEqual(projectActivityFeed(options));
  });
});
