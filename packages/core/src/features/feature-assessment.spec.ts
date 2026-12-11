import { describe, expect, it } from "vitest";
import {
  allPlatformsWork,
  automaticCondition,
  blockersOf,
  checkBucket,
  conditionOf,
  countOpenAssessmentItems,
  countPendingAssessmentSuggestions,
  hasPlatformFailure,
  isAssessmentExcluded,
  isDesignDone,
  readyBucket,
  readyKeys,
  summarizePendingAssessmentWork,
  summarizeReadiness,
  workspaceStatus,
  type AssessmentFacts,
  type AssessableRow,
  type ReadinessFacts,
} from "./feature-assessment";

const feature: AssessableRow = { kind: "feature", status: "outlined" };
const ready: ReadinessFacts = {
  excluded: false,
  phase: "now",
  openCount: 0,
  needsVariant: false,
  pendingSuggestions: 0,
  priority: "must",
  hasPlatforms: false,
  fullyChecked: true,
};

describe("assessment exclusion", () => {
  it("preserves existing exclusions and excludes features removed from the app", () => {
    expect(isAssessmentExcluded(true, "ui")).toBe(true);
    expect(isAssessmentExcluded(false, "removed")).toBe(true);
  });

  it("keeps other application states eligible for assessment", () => {
    for (const state of [
      "ui",
      "code",
      "partial",
      "mention",
      "missing",
      "none",
      "",
      null,
      undefined,
    ]) {
      expect(isAssessmentExcluded(false, state)).toBe(false);
    }
  });
});

describe("assessment item counts", () => {
  it("counts open decisions and conflicts with the existing default status", () => {
    expect(
      countOpenAssessmentItems(
        [
          { id: "open" },
          { id: "open" },
          { id: "empty" },
          { id: "closed" },
          { id: "missing" },
        ],
        {
          open: { status: "open" },
          empty: { status: "" },
          closed: { status: "resolved" },
        },
      ),
    ).toBe(4);
  });

  it("counts suggestions without a recorded status as pending", () => {
    expect(
      countPendingAssessmentSuggestions(
        [{ id: "missing" }, { id: "empty" }, { id: "triaged" }],
        {
          empty: { status: "" },
          triaged: { status: "accepted" },
        },
      ),
    ).toBe(2);
  });

  it("returns zero for empty item lists", () => {
    expect(countOpenAssessmentItems([], {})).toBe(0);
    expect(countPendingAssessmentSuggestions([], {})).toBe(0);
  });
});

describe("design completion", () => {
  it("counts review and approved conditions as completed design work", () => {
    expect(isDesignDone("review")).toBe(true);
    expect(isDesignDone("approved")).toBe(true);

    for (const condition of [
      "out",
      "decision",
      "develop",
      "experimental",
      "",
    ]) {
      expect(isDesignDone(condition)).toBe(false);
    }
  });
});

describe("pending assessment work summary", () => {
  it("aggregates suggestions, questions, conflicts, and unresolved variants", () => {
    expect(
      summarizePendingAssessmentWork({
        suggestions: [{ id: "missing" }, { id: "empty" }, { id: "accepted" }],
        suggestionRecords: {
          empty: { status: "" },
          accepted: { status: "accepted" },
        },
        decisions: [{ id: "open-question" }, { id: "decided-question" }],
        conflicts: [{ id: "open-conflict" }, { id: "resolved-conflict" }],
        reviewRecords: {
          "decided-question": { status: "decided" },
          "resolved-conflict": { status: "resolved" },
        },
        variantFeatures: [
          {
            kind: "feature",
            variants: [{ name: "A" }, { name: "B" }],
            choice: { chosen: "", rejected: [] },
          },
          {
            kind: "feature",
            variants: [{ name: "A" }, { name: "B" }],
            choice: { chosen: "A", rejected: [] },
          },
          {
            kind: "feature",
            variants: [{ name: "A" }, { name: "B" }],
            choice: { chosen: "", rejected: ["B"] },
          },
          {
            kind: "area",
            variants: [{ name: "A" }, { name: "B" }],
            choice: { chosen: "", rejected: [] },
          },
          {
            kind: "feature",
            variants: [{ name: "A" }],
            choice: { chosen: "", rejected: [] },
          },
        ],
      }),
    ).toEqual({
      suggestions: 2,
      decisions: 1,
      conflicts: 1,
      variants: 1,
      all: 5,
    });
  });

  it("returns zero counts when no review work exists", () => {
    expect(
      summarizePendingAssessmentWork({
        suggestions: [],
        suggestionRecords: {},
        decisions: [],
        conflicts: [],
        reviewRecords: {},
        variantFeatures: [],
      }),
    ).toEqual({
      suggestions: 0,
      decisions: 0,
      conflicts: 0,
      variants: 0,
      all: 0,
    });
  });
});

describe("platform verification", () => {
  const platforms = [{ k: "web" }, { k: "ios" }, { k: "android" }];

  it("requires a successful result for every configured platform", () => {
    expect(
      allPlatformsWork(platforms, {
        web: { v: "works" },
        ios: { v: "works" },
        android: { v: "works" },
      }),
    ).toBe(true);
    expect(
      allPlatformsWork(platforms, {
        web: { v: "works" },
        ios: { v: "works" },
      }),
    ).toBe(false);
    expect(
      allPlatformsWork(platforms, {
        web: { v: "works" },
        ios: { v: "fails" },
        android: { v: "works" },
      }),
    ).toBe(false);
    expect(allPlatformsWork([], {})).toBe(true);
  });

  it("flags recorded non-working results while leaving missing checks unverified", () => {
    expect(
      hasPlatformFailure(platforms, {
        web: { v: "works" },
        ios: { v: "fails" },
      }),
    ).toBe(true);
    expect(hasPlatformFailure(platforms, { web: { v: "works" } })).toBe(false);
    expect(hasPlatformFailure([{ k: "web" }], { web: {} })).toBe(true);
    expect(hasPlatformFailure([{ k: "web" }], { web: null })).toBe(false);
    expect(hasPlatformFailure([], { web: { v: "fails" } })).toBe(false);
  });
});

describe("core condition and readiness selectors", () => {
  it("preserves condition precedence and only accepts a known PM override", () => {
    const facts: AssessmentFacts = { ...ready };
    const allowed = { approved: {}, review: {}, decision: {}, out: {} };
    expect(automaticCondition(feature, facts)).toBe("review");
    expect(automaticCondition(feature, { ...facts, phase: "-" })).toBe(
      "experimental",
    );
    expect(
      automaticCondition(
        { ...feature, status: "none" },
        { ...facts, phase: "-" },
      ),
    ).toBe("develop");
    expect(
      automaticCondition(feature, { ...facts, openCount: 1, phase: "-" }),
    ).toBe("decision");
    expect(automaticCondition(feature, { ...facts, needsVariant: true })).toBe(
      "decision",
    );
    expect(
      automaticCondition(feature, { ...facts, pendingSuggestions: 1 }),
    ).toBe("decision");
    expect(
      automaticCondition(feature, { ...facts, excluded: true, openCount: 2 }),
    ).toBe("out");
    expect(conditionOf(feature, facts, "approved", allowed)).toBe("approved");
    expect(conditionOf(feature, facts, "unknown", allowed)).toBe("review");
    expect(conditionOf(feature, facts, "", allowed)).toBe("review");
    for (const inheritedKey of ["constructor", "toString", "__proto__"]) {
      expect(conditionOf(feature, facts, inheritedKey, allowed)).toBe("review");
    }
  });

  it("reports blockers in the original order, including optional platform checks", () => {
    expect(blockersOf(feature, ready)).toEqual([]);
    expect(readyKeys(blockersOf(feature, ready))).toEqual(["ready"]);
    const blockers = blockersOf(
      { ...feature, status: "none" },
      {
        ...ready,
        phase: "-",
        priority: "",
        needsVariant: true,
        hasPlatforms: true,
        fullyChecked: false,
        openCount: 1,
        pendingSuggestions: 1,
      },
    );
    expect(blockers).toEqual([
      "unplaced",
      "noprio",
      "undesigned",
      "variant",
      "unverified",
      "open",
      "untriaged",
    ]);
    expect(readyKeys(blockers)).toEqual(blockers);
    expect(
      blockersOf({ ...feature, quality: true, status: "none" }, ready),
    ).toEqual([]);
    expect(blockersOf({ ...feature, kind: "area" }, ready)).toBeNull();
    expect(blockersOf(feature, { ...ready, excluded: true })).toBeNull();
    expect(readyKeys(null)).toEqual([]);
  });

  it("summarizes only eligible rows and counts each blocker once per feature", () => {
    const summary = summarizeReadiness([
      [],
      ["noprio", "open"],
      ["noprio", "noprio"],
      null,
      ["constructor", "__proto__"],
    ]);

    expect(summary.total).toBe(4);
    expect(summary.ready).toBe(1);
    expect(Object.entries(summary.blockerCounts).sort()).toEqual([
      ["__proto__", 1],
      ["constructor", 1],
      ["noprio", 2],
      ["open", 1],
    ]);
    const empty = summarizeReadiness([]);
    expect(empty.total).toBe(0);
    expect(empty.ready).toBe(0);
    expect(Object.keys(empty.blockerCounts)).toEqual([]);
  });

  it("aggregates the blockers produced for eligible features", () => {
    const blocked = blockersOf(
      { ...feature, status: "none" },
      {
        ...ready,
        phase: "-",
        priority: "",
        needsVariant: true,
        hasPlatforms: true,
        fullyChecked: false,
        openCount: 1,
        pendingSuggestions: 1,
      },
    );
    const summary = summarizeReadiness([
      blockersOf(feature, ready),
      blocked,
      blockersOf(feature, { ...ready, excluded: true }),
      blockersOf({ ...feature, kind: "area" }, ready),
    ]);

    expect(summary.total).toBe(2);
    expect(summary.ready).toBe(1);
    expect(Object.entries(summary.blockerCounts).sort()).toEqual([
      ["noprio", 1],
      ["open", 1],
      ["undesigned", 1],
      ["unplaced", 1],
      ["untriaged", 1],
      ["unverified", 1],
      ["variant", 1],
    ]);
  });

  it("keeps overview buckets based on blocker precedence and platform outcomes", () => {
    expect(readyBucket(null)).toBe("out");
    expect(readyBucket([])).toBe("ready");
    expect(readyBucket(["unplaced", "open", "undesigned"])).toBe("design");
    expect(readyBucket(["unplaced", "variant"])).toBe("call");
    expect(readyBucket(["unplaced", "noprio"])).toBe("plan");
    expect(readyBucket(["unverified"])).toBe("verify");

    expect(checkBucket([{ v: "fails" }, { v: "differs" }])).toBe("fails");
    expect(checkBucket([{ v: "works" }, { v: "differs" }])).toBe("differs");
    expect(checkBucket([{ v: "works" }, { v: "works" }])).toBe("works");
    expect(checkBucket([{ v: "works" }, null])).toBe("partly");
    expect(checkBucket([null, undefined])).toBe("unchecked");
  });

  it("preserves workspace precedence, including explicit PM status and design drift", () => {
    const facts = { ...ready, drifted: false };
    expect(workspaceStatus(feature, facts, "")).toBe("approved");
    expect(workspaceStatus(feature, { ...facts, phase: "-" }, "")).toBe(
      "experimental",
    );
    expect(
      workspaceStatus(feature, { ...facts, drifted: true, phase: "-" }, ""),
    ).toBe("refine");
    expect(workspaceStatus({ ...feature, status: "none" }, facts, "")).toBe(
      "refine",
    );
    expect(workspaceStatus(feature, { ...facts, openCount: 1 }, "")).toBe(
      "decision",
    );
    expect(workspaceStatus(feature, { ...facts, needsVariant: true }, "")).toBe(
      "decision",
    );
    expect(
      workspaceStatus(feature, { ...facts, pendingSuggestions: 1 }, ""),
    ).toBe("decision");
    expect(
      workspaceStatus(feature, { ...facts, excluded: true, openCount: 1 }, ""),
    ).toBe("out");
    expect(
      workspaceStatus(feature, { ...facts, excluded: true }, "review"),
    ).toBe("approved");
    expect(
      workspaceStatus(feature, { ...facts, excluded: true }, "develop"),
    ).toBe("refine");
    expect(workspaceStatus(feature, facts, "experimental")).toBe(
      "experimental",
    );
    expect(workspaceStatus(feature, facts, "invalid")).toBe("approved");
  });

  it("does not call a feature the app already has an experiment, even without a phase", () => {
    const facts: AssessmentFacts = { ...ready, phase: "-", inApp: true };
    expect(automaticCondition(feature, facts)).toBe("review");
    expect(workspaceStatus(feature, { ...facts, drifted: false }, "")).toBe(
      "approved",
    );
    // Precedence above it is unchanged: undesigned, open questions and the PM's own call still win.
    expect(automaticCondition({ ...feature, status: "none" }, facts)).toBe(
      "develop",
    );
    expect(automaticCondition(feature, { ...facts, openCount: 1 })).toBe(
      "decision",
    );
    expect(
      workspaceStatus(feature, { ...facts, drifted: false }, "experimental"),
    ).toBe("experimental");
    // Not found in the app: no phase still reads as an experiment.
    expect(automaticCondition(feature, { ...facts, inApp: false })).toBe(
      "experimental",
    );
  });
});
