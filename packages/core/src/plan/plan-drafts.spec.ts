import { describe, expect, it } from "vitest";
import { withFeatureLists, withStepFeatureLists } from "./plan-drafts";

describe("withFeatureLists", () => {
  it("gives a draft without features an empty list and keeps the rest", () => {
    const drafts = [
      { id: "s1", kind: "improve", title: "No features" },
      { id: "s2", kind: "improve", title: "Some", features: ["a", "b"] },
    ];
    expect(withFeatureLists(drafts)).toEqual([
      { id: "s1", kind: "improve", title: "No features", features: [] },
      { id: "s2", kind: "improve", title: "Some", features: ["a", "b"] },
    ]);
  });

  it("does not change the drafts it was given", () => {
    const draft: { id: string; features?: string[] } = { id: "d1" };
    const listed = { id: "d2", features: ["a"] };
    const [first, second] = withFeatureLists([draft, listed]);
    expect(draft).toEqual({ id: "d1" });
    second!.features.push("b");
    expect(listed.features).toEqual(["a"]);
    expect(first!.features).toEqual([]);
  });

  it("accepts a missing plan file and drops ids that are not strings", () => {
    expect(withFeatureLists(undefined)).toEqual([]);
    expect(withFeatureLists(null)).toEqual([]);
    expect(
      withFeatureLists([{ id: "c1", features: ["a", 3, null, "b"] }]),
    ).toEqual([{ id: "c1", features: ["a", "b"] }]);
    expect(withFeatureLists([{ id: "c2", features: "a" }])).toEqual([
      { id: "c2", features: [] },
    ]);
  });
});

describe("withStepFeatureLists", () => {
  it("gives every flow step a list and a flow without steps an empty one", () => {
    const flows = [
      {
        id: "f1",
        title: "Flow",
        steps: [{ title: "No features" }, { title: "Some", features: ["a"] }],
      },
      { id: "f2", title: "No steps" },
    ];
    expect(withStepFeatureLists(flows)).toEqual([
      {
        id: "f1",
        title: "Flow",
        steps: [
          { title: "No features", features: [] },
          { title: "Some", features: ["a"] },
        ],
      },
      { id: "f2", title: "No steps", steps: [] },
    ]);
  });
});
