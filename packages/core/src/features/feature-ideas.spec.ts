import { describe, expect, it } from "vitest";
import { projectFeatureIdeas } from "./feature-ideas";

describe("feature ideas projection", () => {
  it("filters by feature and sorts by created time with the legacy at fallback", () => {
    const records = {
      newest: {
        f: "feature-a",
        kind: "risk",
        created: "2026-03-03T00:00:00.000Z",
        at: "2026-01-01T00:00:00.000Z",
        text: "Newest",
      },
      legacy: {
        f: "feature-a",
        kind: "idea",
        at: "2026-01-02T00:00:00.000Z",
        text: "Legacy timestamp",
      },
      middle: {
        f: "feature-a",
        kind: "question",
        created: "2026-02-01T00:00:00.000Z",
        text: "Middle",
      },
      otherFeature: {
        f: "feature-b",
        created: "2026-01-01T00:00:00.000Z",
      },
      missingFeature: { kind: "idea", created: "2026-01-01T00:00:00.000Z" },
      empty: null,
    };
    const snapshot = JSON.stringify(records);

    expect(projectFeatureIdeas(records, "feature-a")).toEqual([
      {
        id: "legacy",
        f: "feature-a",
        kind: "idea",
        at: "2026-01-02T00:00:00.000Z",
        text: "Legacy timestamp",
      },
      {
        id: "middle",
        f: "feature-a",
        kind: "question",
        created: "2026-02-01T00:00:00.000Z",
        text: "Middle",
      },
      {
        id: "newest",
        f: "feature-a",
        kind: "risk",
        created: "2026-03-03T00:00:00.000Z",
        at: "2026-01-01T00:00:00.000Z",
        text: "Newest",
      },
    ]);
    expect(JSON.stringify(records)).toBe(snapshot);
  });

  it("preserves source order for notes with equal timestamps", () => {
    const records = {
      first: { f: "feature-a", at: "2026-01-01T00:00:00.000Z" },
      second: { f: "feature-a", created: "2026-01-01T00:00:00.000Z" },
      third: { f: "feature-a", at: "2026-01-01T00:00:00.000Z" },
    };

    expect(
      projectFeatureIdeas(records, "feature-a").map((idea) => idea.id),
    ).toEqual(["first", "second", "third"]);
  });

  it("supports prototype-like record IDs", () => {
    const records = JSON.parse(
      '{"__proto__":{"f":"feature-a","at":"2026-01-02"},"constructor":{"f":"feature-a","at":"2026-01-01"}}',
    ) as Record<string, { f: string; at: string }>;

    expect(
      projectFeatureIdeas(records, "feature-a").map((idea) => idea.id),
    ).toEqual(["constructor", "__proto__"]);
  });
});
