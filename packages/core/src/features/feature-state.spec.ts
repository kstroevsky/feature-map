import { describe, expect, it } from "vitest";
import {
  bindingDesignStatus,
  countOpenFeatureIssues,
  effectivePhase,
  hasMoved,
  isAppFeaturePresent,
  isExcluded,
  needsVariant,
  openVariants,
  playVariant,
  priority,
  projectFeatureFlags,
  resolveAppFeatureState,
  resolveVariantChoice,
  strongerDesignStatus,
  variantState,
  variantTitle,
  type FeatureRow,
} from "./feature-state";

const feature: FeatureRow = { id: "f1", kind: "feature", phase: "later" };
const grouped: FeatureRow = { id: "a1", kind: "area", phase: "later" };
const priorities = { must: {}, wont: { exclude: true } };

describe("feature issue counts", () => {
  it("counts only records whose state is exactly open", () => {
    expect(
      countOpenFeatureIssues([
        { state: "open" },
        { state: "closed" },
        { state: "resolved" },
        { state: "OPEN" },
        { state: "" },
        { state: null },
        {},
      ]),
    ).toBe(1);
    expect(countOpenFeatureIssues([{ state: "open" }, { state: "open" }])).toBe(
      2,
    );
  });

  it("returns zero when issue records are absent or empty", () => {
    expect(countOpenFeatureIssues(undefined)).toBe(0);
    expect(countOpenFeatureIssues(null)).toBe(0);
    expect(countOpenFeatureIssues([])).toBe(0);
  });
});

describe("application feature state", () => {
  it("distinguishes an unavailable app check from a missing feature", () => {
    expect(resolveAppFeatureState(undefined, false)).toBe("");
    expect(resolveAppFeatureState(null, true)).toBe("none");
    expect(resolveAppFeatureState({ s: "ui" }, true)).toBe("ui");
    expect(resolveAppFeatureState({ s: undefined }, true)).toBeUndefined();
  });

  it("treats UI, code, and partial implementation as present", () => {
    for (const state of ["ui", "code", "partial"]) {
      expect(isAppFeaturePresent(state)).toBe(true);
    }

    for (const state of [
      "mention",
      "missing",
      "removed",
      "none",
      "",
      null,
      undefined,
    ]) {
      expect(isAppFeaturePresent(state)).toBe(false);
    }
  });
});

describe("feature flag projection", () => {
  it("preserves the established order when every flag applies", () => {
    expect(
      projectFeatureFlags({
        isNew: true,
        isDraft: true,
        hasPlatformFailure: true,
        isRetired: true,
        hasOpenIssues: true,
        isDifferent: true,
        isInferred: true,
        hasGap: true,
        hasNote: true,
        isMoved: true,
        hasDrift: true,
        hasOutdatedApproval: true,
        hasMultipleVariants: true,
      }),
    ).toEqual([
      "new",
      "draft",
      "fails",
      "retired",
      "issues",
      "different",
      "inferred",
      "gap",
      "note",
      "moved",
      "drift",
      "outdated",
      "variants",
    ]);
  });

  it("omits inactive flags without changing the order of the rest", () => {
    expect(
      projectFeatureFlags({
        isNew: false,
        isDraft: true,
        hasPlatformFailure: false,
        isRetired: false,
        hasOpenIssues: true,
        isDifferent: false,
        isInferred: true,
        hasGap: false,
        hasNote: false,
        isMoved: true,
        hasDrift: false,
        hasMultipleVariants: true,
      }),
    ).toEqual(["draft", "issues", "inferred", "moved", "variants"]);
  });

  it("returns no flags when no facts apply", () => {
    expect(
      projectFeatureFlags({
        isNew: false,
        isDraft: false,
        hasPlatformFailure: false,
        isRetired: false,
        hasOpenIssues: false,
        isDifferent: false,
        isInferred: false,
        hasGap: false,
        hasNote: false,
        isMoved: false,
        hasDrift: false,
        hasMultipleVariants: false,
      }),
    ).toEqual([]);
  });
});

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

  it("keeps the higher-ranked configured design status", () => {
    const order = { live: 0, clickable: 1, drawn: 2, none: 3 };

    expect(strongerDesignStatus("none", "live", order)).toBe("live");
    expect(strongerDesignStatus("live", "none", order)).toBe("live");
    expect(strongerDesignStatus("unknown", "clickable", order)).toBe(
      "clickable",
    );
    expect(strongerDesignStatus("live", "unknown", order)).toBe("live");
    expect(strongerDesignStatus("live", "", order)).toBe("live");
    expect(strongerDesignStatus("live", "constructor", order)).toBe("live");
    expect(strongerDesignStatus("constructor", "live", order)).toBe("live");
    expect(strongerDesignStatus("unknown", "also-unknown", order)).toBe(
      "unknown",
    );
  });

  it("derives binding design status using only configured status values", () => {
    const order = { live: 0, clickable: 1, drawn: 2, none: 3 };

    expect(
      bindingDesignStatus({ steps: 2, bound: 1, liveBound: true }, order),
    ).toBe("live");
    expect(
      bindingDesignStatus({ steps: 2, bound: 1, liveBound: false }, order),
    ).toBe("clickable");
    expect(
      bindingDesignStatus({ steps: 0, bound: 1, liveBound: false }, order),
    ).toBe("drawn");
    expect(
      bindingDesignStatus({ steps: 0, bound: 0, liveBound: false }, order),
    ).toBe("");
    expect(
      bindingDesignStatus(
        { steps: 2, bound: 1, liveBound: true },
        { clickable: 0, drawn: 1 },
      ),
    ).toBe("clickable");
    expect(
      bindingDesignStatus(
        { steps: 0, bound: 1, liveBound: false },
        { live: 0, clickable: 1 },
      ),
    ).toBe("");
  });

  it("respects custom status order and own prototype-like keys", () => {
    const order = Object.assign(Object.create(null) as Record<string, number>, {
      drawn: 0,
      clickable: 1,
      live: 2,
      none: 3,
    });
    order["__proto__"] = -1;

    expect(strongerDesignStatus("drawn", "clickable", order)).toBe("drawn");
    expect(strongerDesignStatus("clickable", "drawn", order)).toBe("drawn");
    expect(strongerDesignStatus("live", "__proto__", order)).toBe("__proto__");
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

  it("resolves variant titles with the legacy first-match and fallback rules", () => {
    const variants = [
      { name: "compact", title: "Compact layout" },
      { name: "duplicate", title: "First title" },
      { name: "duplicate", title: "Second title" },
      { name: "empty", title: "" },
    ];

    expect(variantTitle(variants, "compact")).toBe("Compact layout");
    expect(variantTitle(variants, "duplicate")).toBe("First title");
    expect(variantTitle(variants, "empty")).toBe("");
    expect(variantTitle(variants, "missing")).toBe("missing");
    expect(variantTitle([], "missing")).toBe("missing");
  });

  it("resolves partial workspace decisions over binding defaults", () => {
    const binding = {
      chosen: "copy",
      rejected: ["sheet"],
      why: "The copy flow is clearer",
    };

    expect(resolveVariantChoice(undefined, binding)).toEqual({
      chosen: "copy",
      rejected: ["sheet"],
      why: "The copy flow is clearer",
      file: true,
    });
    expect(
      resolveVariantChoice({ why: "Workspace rationale" }, binding),
    ).toEqual({
      chosen: "copy",
      rejected: ["sheet"],
      why: "Workspace rationale",
      file: true,
    });
    expect(
      resolveVariantChoice(
        { chosen: "drawer", rejected: [], why: "" },
        binding,
      ),
    ).toEqual({ chosen: "drawer", rejected: [], why: "", file: false });
  });

  it("treats null replay fields as missing and copies rejected variants", () => {
    const binding = {
      chosen: "copy",
      rejected: ["sheet"],
      why: "Binding note",
    };
    const resolved = resolveVariantChoice(
      { chosen: null, rejected: null, why: null },
      binding,
    );

    expect(resolved).toEqual({
      chosen: "copy",
      rejected: ["sheet"],
      why: "Binding note",
      file: true,
    });
    resolved.rejected.push("other");
    expect(binding.rejected).toEqual(["sheet"]);
  });
});
