import { describe, expect, it } from "vitest";
import {
  effectivePhase,
  hasMoved,
  isExcluded,
  needsVariant,
  openVariants,
  playVariant,
  priority,
  variantState,
  type FeatureRow,
} from "./feature-state";

const feature: FeatureRow = { id: "f1", kind: "feature", phase: "later" };
const grouped: FeatureRow = { id: "a1", kind: "area", phase: "later" };
const priorities = { must: {}, wont: { exclude: true } };

describe("core feature selectors", () => {
  it("keeps the original phase until a nonempty feature override exists", () => {
    expect(effectivePhase(feature, {})).toBe("later");
    expect(effectivePhase(feature, { phase: "" })).toBe("later");
    expect(effectivePhase(feature, { phase: "now" })).toBe("now");
    expect(effectivePhase(grouped, { phase: "now" })).toBe("later");
  });

  it("reports movement only for a changed, nonempty feature phase", () => {
    expect(hasMoved(feature, {})).toBe(false);
    expect(hasMoved(feature, { phase: "later" })).toBe(false);
    expect(hasMoved(feature, { phase: "now" })).toBe(true);
    expect(hasMoved(grouped, { phase: "now" })).toBe(false);
  });

  it("uses configured priority keys only for features", () => {
    expect(priority(feature, { priority: "must" })).toBe("must");
    expect(priority(feature, {})).toBe("");
    expect(priority(grouped, { priority: "wont" })).toBe("");
    expect(isExcluded(feature, { priority: "wont" }, priorities)).toBe(true);
    expect(isExcluded(feature, { priority: "must" }, priorities)).toBe(false);
    expect(isExcluded(feature, { priority: "unknown" }, priorities)).toBe(
      false,
    );
    expect(isExcluded(grouped, { priority: "wont" }, priorities)).toBe(false);
    expect(
      isExcluded(
        { ...feature, retired: true },
        { priority: "must" },
        priorities,
      ),
    ).toBe(true);
  });

  it("preserves choice and rejection semantics for multiple variants", () => {
    const variants = [
      { name: "A", title: "First" },
      { name: "B", title: "Second" },
    ];
    const undecided = { chosen: "", rejected: [] as string[] };
    expect(variantState(undecided, "A")).toBe("");
    expect(needsVariant("feature", variants, undecided)).toBe(true);
    expect(needsVariant("area", variants, undecided)).toBe(false);
    expect(playVariant(variants, undecided)).toBe("A");

    const rejected = { chosen: "", rejected: ["A"] };
    expect(variantState(rejected, "A")).toBe("rejected");
    expect(openVariants(variants, rejected)).toEqual([variants[1]]);
    expect(needsVariant("feature", variants, rejected)).toBe(false);
    expect(playVariant(variants, rejected)).toBe("B");

    const chosen = { chosen: "B", rejected: [] as string[] };
    expect(variantState(chosen, "B")).toBe("chosen");
    expect(variantState(chosen, "A")).toBe("rejected");
    expect(playVariant(variants, chosen)).toBe("B");
    expect(playVariant([], chosen)).toBe("");
    expect(playVariant(variants, { chosen: "", rejected: ["A", "B"] })).toBe(
      "A",
    );
  });
});
