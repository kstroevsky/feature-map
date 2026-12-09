import { describe, expect, it } from "vitest";
import {
  automaticCondition,
  blockersOf,
  checkBucket,
  conditionOf,
  readyBucket,
  readyKeys,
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
