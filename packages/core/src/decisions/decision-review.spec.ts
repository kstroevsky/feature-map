import { describe, expect, it } from "vitest";
import {
  isDecisionReviewOpen,
  resolveDecisionReviewState,
} from "./decision-review";

describe("decision review state", () => {
  it("recognizes missing and empty records as open", () => {
    for (const status of [undefined, null, "", false, 0, "open"]) {
      expect(isDecisionReviewOpen(status)).toBe(true);
    }

    for (const status of ["decided", "resolved", "custom-status"]) {
      expect(isDecisionReviewOpen(status)).toBe(false);
    }
  });

  it("defaults missing, empty and open statuses to open", () => {
    for (const kind of ["question", "conflict"] as const) {
      for (const status of [undefined, null, "", false, 0, "open"]) {
        expect(resolveDecisionReviewState(kind, status)).toEqual({
          kind,
          status: "open",
        });
      }
    }
  });

  it("resolves non-open questions as decided", () => {
    expect(resolveDecisionReviewState("question", "decided")).toEqual({
      kind: "question",
      status: "decided",
    });
    expect(resolveDecisionReviewState("question", "custom-status")).toEqual({
      kind: "question",
      status: "decided",
    });
  });

  it("resolves non-open conflicts as resolved", () => {
    expect(resolveDecisionReviewState("conflict", "resolved")).toEqual({
      kind: "conflict",
      status: "resolved",
    });
    expect(resolveDecisionReviewState("conflict", "custom-status")).toEqual({
      kind: "conflict",
      status: "resolved",
    });
  });
});
