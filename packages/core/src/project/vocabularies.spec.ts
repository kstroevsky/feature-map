import { describe, expect, it } from "vitest";
import { resolveProjectVocabularies } from "./vocabularies";

describe("project vocabularies", () => {
  it("provides the legacy defaults and derives phase indexes", () => {
    const vocabularies = resolveProjectVocabularies({});

    expect(vocabularies.phases.map((phase) => phase.k)).toEqual([
      "1",
      "2",
      "3",
      "-",
    ]);
    expect(vocabularies.currentPhase).toBe("1");
    expect(vocabularies.phaseOrder).toEqual({
      "1": 0,
      "2": 1,
      "3": 2,
      "-": 999,
    });
    expect(vocabularies.words.gap).toBe("Live with gaps");
    expect(vocabularies.statuses.map((status) => status.k)).toEqual([
      "live",
      "clickable",
      "drawn",
      "none",
    ]);
    expect(vocabularies.priorities.map((priority) => priority.k)).toEqual([
      "must",
      "should",
      "could",
      "wont",
      "",
    ]);
    expect(vocabularies.priorityByKey.wont?.exclude).toBe(true);
    expect(vocabularies.readyText).toBe("ready to build");
    expect(vocabularies.designStatus).toBe("bindings");
  });

  it("preserves configured order and applies the legacy fallback rules", () => {
    const vocabularies = resolveProjectVocabularies({
      phases: [{ k: "alpha", t: "Alpha", short: "A" }],
      currentPhase: "missing",
      words: { gap: "Live with known gaps" },
      statuses: [{ k: "custom", t: "Custom", s: "Custom status" }],
      priorities: [
        { k: "", t: "Ignored" },
        { k: "p0", t: "Critical", exclude: true },
      ],
      platforms: [{ k: "ios", t: "iOS", match: "iphone" }],
      readyText: "ready to ship",
      tiers: ["approved", "draft"],
      designStatus: "list",
    });

    expect(vocabularies.phases).toEqual([
      { k: "alpha", t: "Alpha", short: "A" },
      { k: "-", t: "Not phased", s: "No phase yet" },
    ]);
    expect(vocabularies.currentPhase).toBe("alpha");
    expect(vocabularies.phaseByKey.alpha?.short).toBe("A");
    expect(vocabularies.phaseOrder["-"]).toBe(999);
    expect(vocabularies.words).toMatchObject({
      gap: "Live with known gaps",
      liveNote: "On the live board: ",
    });
    expect(vocabularies.statusByKey.custom?.s).toBe("Custom status");
    expect(vocabularies.statusOrder.custom).toBe(0);
    expect(vocabularies.priorities).toEqual([
      { k: "p0", t: "Critical", exclude: true },
      { k: "", t: "Not set" },
    ]);
    expect(vocabularies.priorityByKey.p0?.exclude).toBe(true);
    expect(vocabularies.platforms).toEqual([
      { k: "ios", t: "iOS", match: "iphone" },
    ]);
    expect(vocabularies.readyText).toBe("ready to ship");
    expect(vocabularies.tiers).toEqual(["approved", "draft"]);
    expect(vocabularies.designStatus).toBe("list");
  });

  it("uses the configured phase when valid and handles an all-unphased project", () => {
    expect(
      resolveProjectVocabularies({
        phases: [
          { k: "-", t: "Backlog" },
          { k: "release", t: "Release" },
        ],
        currentPhase: "release",
      }).currentPhase,
    ).toBe("release");

    expect(
      resolveProjectVocabularies({
        phases: [{ k: "-", t: "Backlog" }],
      }).currentPhase,
    ).toBe("-");
  });

  it("keeps explicit empty status and priority vocabularies", () => {
    const vocabularies = resolveProjectVocabularies({
      phases: [],
      statuses: [],
      priorities: [],
      platforms: [],
      tiers: [],
    });

    expect(vocabularies.phases.map((phase) => phase.k)).toEqual([
      "1",
      "2",
      "3",
      "-",
    ]);
    expect(vocabularies.statuses).toEqual([]);
    expect(vocabularies.priorities).toEqual([{ k: "", t: "Not set" }]);
    expect(vocabularies.platforms).toEqual([]);
    expect(vocabularies.tiers).toEqual([]);
  });

  it("copies project-owned arrays and objects before returning them", () => {
    const project = {
      phases: [{ k: "alpha", t: "Alpha" }],
      words: { gap: "Known gaps" },
      statuses: [{ k: "custom", t: "Custom" }],
      priorities: [{ k: "p0", t: "Critical" }],
      platforms: [{ k: "ios", t: "iOS" }],
      tiers: ["approved"],
    };
    const vocabularies = resolveProjectVocabularies(project);

    vocabularies.phases[0]!.t = "Changed";
    vocabularies.words.gap = "Changed";
    vocabularies.statuses[0]!.t = "Changed";
    vocabularies.priorities[0]!.t = "Changed";
    vocabularies.platforms[0]!.t = "Changed";
    vocabularies.tiers.push("draft");

    expect(project.phases[0]?.t).toBe("Alpha");
    expect(project.words.gap).toBe("Known gaps");
    expect(project.statuses[0]?.t).toBe("Custom");
    expect(project.priorities[0]?.t).toBe("Critical");
    expect(project.platforms[0]?.t).toBe("iOS");
    expect(project.tiers).toEqual(["approved"]);
  });

  it("treats prototype-like vocabulary keys as ordinary keys", () => {
    const vocabularies = resolveProjectVocabularies({
      phases: [
        { k: "__proto__", t: "Prototype" },
        { k: "constructor", t: "Constructor" },
      ],
      currentPhase: "constructor",
      statuses: [
        { k: "__proto__", t: "Prototype" },
        { k: "constructor", t: "Constructor" },
      ],
      priorities: [{ k: "constructor", t: "Constructor" }],
    });

    expect(vocabularies.currentPhase).toBe("constructor");
    expect(vocabularies.phaseByKey["__proto__"]?.t).toBe("Prototype");
    expect(vocabularies.phaseOrder["constructor"]).toBe(1);
    expect(vocabularies.statusByKey["__proto__"]?.t).toBe("Prototype");
    expect(vocabularies.statusOrder["constructor"]).toBe(1);
    expect(vocabularies.priorityByKey["constructor"]?.t).toBe("Constructor");
  });
});
