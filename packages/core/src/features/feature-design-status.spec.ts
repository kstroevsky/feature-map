import { describe, expect, it } from "vitest";
import { resolveFeatureDesignStatus } from "./feature-design-status";

const statusOrder = { live: 0, clickable: 1, drawn: 2, none: 3 };

const baseInput = {
  listedStatus: "drawn",
  clickableNote: false,
  deriveFromBindings: true,
  bindingFacts: { steps: 0, bound: 1, liveBound: false },
  statusOrder,
  gapFromNotes: false,
  hasNote: false,
};

describe("resolveFeatureDesignStatus", () => {
  it("promotes a drawn status when its note matches the clickable pattern", () => {
    expect(
      resolveFeatureDesignStatus({
        ...baseInput,
        clickableNote: true,
        deriveFromBindings: false,
      }),
    ).toEqual({ status: "clickable", provenance: null, gap: false });
  });

  it("does not apply a clickable note to statuses other than drawn", () => {
    expect(
      resolveFeatureDesignStatus({
        ...baseInput,
        listedStatus: "none",
        clickableNote: true,
        deriveFromBindings: false,
      }).status,
    ).toBe("none");
  });

  it("derives live when a walkthrough has a live binding", () => {
    expect(
      resolveFeatureDesignStatus({
        ...baseInput,
        bindingFacts: { steps: 2, bound: 2, liveBound: true },
      }),
    ).toEqual({
      status: "live",
      provenance: { kind: "derived", status: "live" },
      gap: false,
    });
  });

  it("keeps the stronger listed status when bindings show a weaker status", () => {
    expect(
      resolveFeatureDesignStatus({
        ...baseInput,
        listedStatus: "live",
        bindingFacts: { steps: 2, bound: 2, liveBound: false },
      }),
    ).toEqual({ status: "live", provenance: null, gap: false });
  });

  it("records agreement when the list and bindings resolve to the same status", () => {
    expect(
      resolveFeatureDesignStatus({
        ...baseInput,
        listedStatus: "clickable",
        bindingFacts: { steps: 2, bound: 0, liveBound: false },
      }),
    ).toEqual({
      status: "clickable",
      provenance: { kind: "agreed", status: "clickable" },
      gap: false,
    });
  });

  it("respects list-only mode while still applying the clickable note rule", () => {
    expect(
      resolveFeatureDesignStatus({
        ...baseInput,
        deriveFromBindings: false,
        clickableNote: true,
        bindingFacts: { steps: 2, bound: 2, liveBound: true },
      }),
    ).toEqual({ status: "clickable", provenance: null, gap: false });
  });

  it("does not derive a status when binding data is unavailable", () => {
    expect(
      resolveFeatureDesignStatus({
        ...baseInput,
        deriveFromBindings: false,
        bindingFacts: { steps: 2, bound: 2, liveBound: true },
      }),
    ).toEqual({ status: "drawn", provenance: null, gap: false });
  });

  it("calculates live-with-gaps from the final status and note presence", () => {
    expect(
      resolveFeatureDesignStatus({
        ...baseInput,
        bindingFacts: { steps: 2, bound: 2, liveBound: true },
        gapFromNotes: true,
        hasNote: true,
      }),
    ).toEqual({
      status: "live",
      provenance: { kind: "derived", status: "live" },
      gap: true,
    });
  });

  it("requires both the project setting and a note for live-with-gaps", () => {
    const liveBindingFacts = { steps: 2, bound: 2, liveBound: true };

    expect(
      resolveFeatureDesignStatus({
        ...baseInput,
        bindingFacts: liveBindingFacts,
        gapFromNotes: true,
        hasNote: false,
      }).gap,
    ).toBe(false);
    expect(
      resolveFeatureDesignStatus({
        ...baseInput,
        bindingFacts: liveBindingFacts,
        gapFromNotes: false,
        hasNote: true,
      }).gap,
    ).toBe(false);
  });
});
