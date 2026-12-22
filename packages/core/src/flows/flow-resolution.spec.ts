import { describe, expect, it } from "vitest";
import { flowsOf, resolveFlows, type RawFlow } from "./flow-resolution";

const flow: RawFlow = {
  id: "checkout",
  title: "Checkout",
  persona: "Customer",
  goal: "Pay",
  steps: [
    {
      title: "Choose",
      does: "Select",
      screen: "shop",
      features: ["a", "a", "removed"],
      play: ["a:1", "a@4", "unknown:1", "a@0", "NOT-VALID:1"],
    },
    {
      title: "Confirm",
      does: "Confirm",
      screen: "cart",
      features: ["b", "a"],
      play: ["b:2"],
    },
    {
      title: "Done",
      does: "Finish",
      screen: "missing",
      features: ["b"],
      gap: "Not designed",
    },
  ],
};
const bindings: Record<
  string,
  Array<{ step?: number | null; order?: number; variant?: string }>
> = {
  a: [
    { step: 1, order: 0, variant: "first" },
    { step: 1, order: 1, variant: "second" },
    { step: null, order: 4, variant: "alternate" },
    { order: 0, variant: "default" },
  ],
  b: [{ step: 2, order: 2 }],
};
const screens = {
  shop: { board: "main", label: "Shop" },
  cart: { board: "draft", label: "Cart" },
};
const featureExists = (id: string) => id === "a" || id === "b";
const boardExists = (board: string) => board === "main";

describe("core flow resolution", () => {
  it("reads details a plan leaves out as empty text", () => {
    const [resolved] = resolveFlows(
      [{ id: "bare", title: "Bare", steps: [{ title: "Step", features: [] }] }],
      screens,
      featureExists,
      bindings,
      boardExists,
    );
    expect(resolved).toMatchObject({ persona: "", goal: "" });
    expect(resolved!.steps[0]).toMatchObject({
      does: "",
      screen: "",
      screenName: "",
      board: "",
      state: "none",
    });
  });

  it("resolves play references exactly, keeping groups of alternative binding records", () => {
    const [resolved] = resolveFlows(
      [flow],
      screens,
      featureExists,
      bindings,
      boardExists,
    );
    expect(resolved!.id).toBe("checkout");
    expect(resolved!.related).toEqual([]);
    expect(resolved!.parts).toBe(4);
    expect(resolved!.featureIds).toEqual(["a", "b"]);
    expect(resolved!.steps[0]).toEqual({
      n: 1,
      title: "Choose",
      does: "Select",
      screen: "shop",
      screenName: "Shop",
      board: "main",
      features: ["a", "a"],
      refs: [
        { id: "a", recs: bindings.a!.slice(0, 2) },
        { id: "a", recs: [bindings.a![2]] },
        { id: "a", recs: [bindings.a![3]] },
      ],
      state: "play",
      gap: "",
    });
    expect(resolved!.steps[1]!.state).toBe("play");
    expect(resolved!.steps[2]!.state).toBe("none");
    expect(resolved!.steps[2]!.gap).toBe("Not designed");
  });

  it("falls back to available boards without bindings and preserves missing screens", () => {
    const [resolved] = resolveFlows(
      [flow],
      screens,
      featureExists,
      null,
      boardExists,
    );
    expect(resolved!.parts).toBe(0);
    expect(resolved!.steps.map((step) => step.state)).toEqual([
      "drawn",
      "none",
      "none",
    ]);
    expect(resolved!.steps[2]!.screenName).toBe("missing");
    expect(resolved!.featureIds).toEqual(["a", "b"]);
    expect(flowsOf([resolved!], "a")).toEqual([resolved!]);
    expect(flowsOf([resolved!], "removed")).toEqual([]);
    expect(
      resolveFlows([], screens, featureExists, bindings, boardExists),
    ).toEqual([]);
    expect(flow.steps[0]!.play).toEqual([
      "a:1",
      "a@4",
      "unknown:1",
      "a@0",
      "NOT-VALID:1",
    ]);
  });

  it("keeps related IDs and empty-step flows unchanged", () => {
    const source: RawFlow = { ...flow, related: ["d-1"], steps: [] };
    const [resolved] = resolveFlows(
      [source],
      screens,
      featureExists,
      bindings,
      boardExists,
    );
    expect(resolved!.related).toEqual(["d-1"]);
    expect(resolved!.parts).toBe(0);
    expect(resolved!.steps).toEqual([]);
    expect(resolved!.featureIds).toEqual([]);
  });
});
