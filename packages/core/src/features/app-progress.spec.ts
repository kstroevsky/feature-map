import { describe, expect, it } from "vitest";
import { appProgressOf, isBuilt, summarizeAppProgress } from "./app-progress";

const of = (state: string | null | undefined, checked = false) =>
  appProgressOf({ state, checked });

describe("app progress", () => {
  it("keeps a match by words apart from what someone saw or read", () => {
    expect(of("ui")).toBe("built");
    expect(of("code", true)).toBe("built");
    expect(of("code")).toBe("found");
    expect(of("partial", true)).toBe("partial");
    expect(of("missing", true)).toBe("missing");
    expect(of("removed", true)).toBe("removed");
  });

  it("calls a feature nobody confirmed unknown, never missing", () => {
    for (const state of ["none", "mention", "", undefined, null])
      expect(of(state)).toBe("unknown");
  });

  it("sets a feature that only another branch has apart, however much of it is there", () => {
    for (const state of ["ui", "code", "partial"])
      for (const checked of [true, false]) {
        const facts = { state, checked };
        expect(appProgressOf({ ...facts, onBranch: true })).toBe("branch");
        expect(appProgressOf({ ...facts, onBranch: false })).toBe(
          appProgressOf(facts),
        );
      }
  });

  it("takes only fully built features out of what is left to build", () => {
    expect(["ui", "code"].every(isBuilt)).toBe(true);
    expect(
      ["partial", "mention", "missing", "removed", "none", "", null].some(
        isBuilt,
      ),
    ).toBe(false);
  });

  it("counts a phase without the features removed on purpose", () => {
    const summary = summarizeAppProgress([
      { state: "ui", checked: false },
      { state: "code", checked: true },
      { state: "code", checked: false },
      { state: "partial", checked: true },
      { state: "none", checked: false },
      { state: "removed", checked: true },
      { state: "code", checked: true, onBranch: true },
    ]);
    expect(summary.total).toBe(6);
    expect(summary.inApp).toBe(3);
    expect(summary.counts).toEqual({
      built: 2,
      found: 1,
      branch: 1,
      partial: 1,
      missing: 0,
      unknown: 1,
      removed: 1,
    });
  });
});
