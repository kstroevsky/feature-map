import { describe, expect, it } from "vitest";
import { advanceSeenVisit, markSeenState, type SeenState } from "./seen-state";

const visitGapMs = 30 * 60 * 1000;

describe("seen visit state", () => {
  it("keeps the current news boundary during an active visit", () => {
    const current: SeenState = {
      base: "2026-12-01T10:00:00.000Z",
      entryBase: "2026-12-01T09:00:00.000Z",
      shown: "2026-12-02T10:00:00.000Z",
      active: Date.parse("2026-12-02T10:00:00.000Z"),
    };
    const now = current.active + visitGapMs;

    const result = advanceSeenVisit(
      current,
      "2026-12-03T10:00:00.000Z",
      now,
      visitGapMs,
    );

    expect(result.fresh).toBe(false);
    expect(result.seen).toEqual({
      ...current,
      shown: "2026-12-03T10:00:00.000Z",
      active: now,
    });
    expect(current.active).toBe(Date.parse("2026-12-02T10:00:00.000Z"));
  });

  it("starts a new visit from the previous active time and shown entry", () => {
    const current: SeenState = {
      base: "2026-12-01T10:00:00.000Z",
      entryBase: "2026-12-01T09:00:00.000Z",
      shown: "2026-12-02T10:00:00.000Z",
      active: Date.parse("2026-12-02T10:00:00.000Z"),
    };
    const now = current.active + visitGapMs + 1;

    const result = advanceSeenVisit(
      current,
      "2026-12-03T10:00:00.000Z",
      now,
      visitGapMs,
    );

    expect(result).toEqual({
      fresh: true,
      seen: {
        base: "2026-12-02T10:00:00.000Z",
        entryBase: "2026-12-02T10:00:00.000Z",
        shown: "2026-12-03T10:00:00.000Z",
        active: now,
      },
    });
  });

  it("falls back to the prior entry boundary when no entry has been shown", () => {
    const current: SeenState = {
      base: "2026-12-01T10:00:00.000Z",
      entryBase: "2026-12-01T09:00:00.000Z",
      active: Date.parse("2026-12-02T10:00:00.000Z"),
    };

    const result = advanceSeenVisit(
      current,
      "",
      current.active + visitGapMs + 1,
      visitGapMs,
    );

    expect(result.seen.entryBase).toBe(current.entryBase);
    expect(result.seen).not.toHaveProperty("shown");
  });

  it("marks the current newest entry as seen and preserves unrelated fields", () => {
    const current = {
      base: "2026-12-01T10:00:00.000Z",
      entryBase: "2026-12-01T09:00:00.000Z",
      shown: "2026-12-02T10:00:00.000Z",
      active: Date.parse("2026-12-02T10:00:00.000Z"),
      extension: "preserved",
    };
    const now = Date.parse("2026-12-03T10:00:00.000Z");

    expect(markSeenState(current, "2026-12-03T09:00:00.000Z", now)).toEqual({
      ...current,
      base: "2026-12-03T10:00:00.000Z",
      entryBase: "2026-12-03T09:00:00.000Z",
      shown: "2026-12-03T09:00:00.000Z",
      active: now,
    });
  });
});
