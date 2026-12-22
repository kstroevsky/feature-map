import { describe, expect, it, vi } from "vitest";
import { projectFlowRelatedItems } from "./flow-related";

describe("flow related-item projection", () => {
  it("preserves saved order, source precedence, and duplicate references", () => {
    const decisionIsDone = vi.fn((id: string) => id === "decision");
    const suggestionIsDone = vi.fn((id: string) => id === "suggestion");

    expect(
      projectFlowRelatedItems(
        ["suggestion", "conflict", "decision", "decision", "missing"],
        [{ id: "decision", question: "Should this ship?" }],
        [
          { id: "conflict", title: "Board disagreement", where: "Checkout" },
          { id: "decision", title: "Conflicting decision", where: "Other" },
        ],
        [{ id: "suggestion", title: "Add confirmation" }],
        decisionIsDone,
        suggestionIsDone,
      ),
    ).toEqual([
      {
        kind: "suggestion",
        id: "suggestion",
        title: "Add confirmation",
        done: true,
      },
      {
        kind: "conflict",
        id: "conflict",
        title: "Board disagreement",
        where: "Checkout",
        done: false,
      },
      {
        kind: "decision",
        id: "decision",
        title: "Should this ship?",
        done: true,
      },
      {
        kind: "decision",
        id: "decision",
        title: "Should this ship?",
        done: true,
      },
    ]);

    expect(decisionIsDone).toHaveBeenCalledTimes(3);
    expect(suggestionIsDone).toHaveBeenCalledTimes(1);
  });

  it("returns an empty result when there are no related records", () => {
    expect(
      projectFlowRelatedItems(
        ["missing"],
        [],
        [],
        [],
        () => false,
        () => false,
      ),
    ).toEqual([]);
  });
});
