import { describe, expect, it } from "vitest";
import { resolveFlowPhase } from "./flow-phase";

const phases = [{ k: "phase-z" }, { k: "phase-a" }, { k: "-" }];
const phaseOrder = { "phase-z": 0, "phase-a": 1, "-": 999 };

describe("core flow phase resolution", () => {
  it("uses configured order and keeps tied effective phases in feature order", () => {
    const basePhases: Record<string, string> = {
      first: "phase-z",
      second: "phase-z",
      base: "phase-z",
      explicit: "phase-z",
      unknown: "phase-z",
    };
    const overrides: Record<string, string> = {
      first: "phase-a",
      second: "phase-a",
      explicit: "-",
      unknown: "future",
    };

    expect(
      resolveFlowPhase(
        ["second", "base", "first", "unknown", "explicit"],
        phases,
        phaseOrder,
        (id) => overrides[id] || basePhases[id]!,
      ),
    ).toEqual({
      phase: "phase-a",
      by: ["second", "first"],
      unphased: ["unknown", "explicit"],
    });
  });

  it("returns the unphased marker for empty or entirely unphased flows", () => {
    expect(resolveFlowPhase([], phases, phaseOrder, () => "-")).toEqual({
      phase: "-",
      by: [],
      unphased: [],
    });
    expect(
      resolveFlowPhase(["explicit", "unknown"], phases, phaseOrder, (id) =>
        id === "explicit" ? "-" : "future",
      ),
    ).toEqual({
      phase: "-",
      by: [],
      unphased: ["explicit", "unknown"],
    });
  });
});
