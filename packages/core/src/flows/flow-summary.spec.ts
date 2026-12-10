import { describe, expect, it } from "vitest";
import { countFlowStepStates, resolveFlowReviewStatus } from "./flow-summary";

describe("flow summary", () => {
  it("resolves missing and unsupported review statuses to proposed", () => {
    expect(resolveFlowReviewStatus(undefined)).toBe("proposed");
    expect(resolveFlowReviewStatus(null)).toBe("proposed");
    expect(resolveFlowReviewStatus("unknown")).toBe("proposed");
  });

  it("preserves supported review statuses", () => {
    expect(resolveFlowReviewStatus("proposed")).toBe("proposed");
    expect(resolveFlowReviewStatus("agreed")).toBe("agreed");
    expect(resolveFlowReviewStatus("changes")).toBe("changes");
  });

  it("counts every resolved step state without changing the input", () => {
    const steps = [
      { state: "play" as const },
      { state: "drawn" as const },
      { state: "play" as const },
      { state: "none" as const },
    ];
    const snapshot = steps.map((step) => step.state);

    expect(countFlowStepStates(steps)).toEqual({ play: 2, drawn: 1, none: 1 });
    expect(steps.map((step) => step.state)).toEqual(snapshot);
  });

  it("returns zero counts for an empty flow", () => {
    expect(countFlowStepStates([])).toEqual({ play: 0, drawn: 0, none: 0 });
  });
});
