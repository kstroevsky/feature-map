import { describe, expect, it } from "vitest";
import { buildFlowPlaybackRecords } from "./flow-playback";
import type { PlaybackBinding, ResolvedFlowStep } from "./flow-resolution";

interface Binding extends PlaybackBinding {
  label: string;
}

type PlaybackStep = Pick<ResolvedFlowStep<Binding>, "n" | "title" | "refs">;

describe("core flow playback projection", () => {
  it("filters by selected variants and numbers populated reference groups in order", () => {
    const steps: PlaybackStep[] = [
      {
        n: 2,
        title: "Choose",
        refs: [
          {
            id: "feature-a",
            recs: [
              { step: 7, order: 0, variant: "primary", label: "primary" },
              { step: 7, order: 1, label: "shared" },
              { step: 7, order: 2, variant: "alternate", label: "alternate" },
            ],
          },
          {
            id: "feature-b",
            recs: [{ order: 0, variant: "other", label: "unselected" }],
          },
          {
            id: "feature-c",
            recs: [{ order: 0, variant: "other", label: "filtered out" }],
          },
        ],
      },
      {
        n: 5,
        title: "Confirm",
        refs: [
          {
            id: "feature-a",
            recs: [{ step: 9, variant: "primary", label: "last" }],
          },
          { id: "feature-empty", recs: [] },
        ],
      },
    ];

    const result = buildFlowPlaybackRecords(
      steps,
      (id) =>
        ({
          "feature-a": "primary",
          "feature-c": "missing",
        })[id] || "",
    );

    expect(result).toEqual([
      {
        step: 1,
        order: 0,
        variant: "primary",
        label: "primary",
        prefix: "Step 2 · Choose",
      },
      {
        step: 1,
        order: 1,
        label: "shared",
        prefix: "Step 2 · Choose",
      },
      {
        step: 2,
        order: 0,
        variant: "other",
        label: "unselected",
        prefix: "Step 2 · Choose",
      },
      {
        step: 3,
        variant: "primary",
        label: "last",
        prefix: "Step 5 · Confirm",
      },
    ]);
  });

  it("includes every binding when no variant is selected", () => {
    const steps: PlaybackStep[] = [
      {
        n: 1,
        title: "Start",
        refs: [
          {
            id: "feature-a",
            recs: [
              { variant: "first", label: "first" },
              { variant: "second", label: "second" },
            ],
          },
        ],
      },
    ];

    expect(buildFlowPlaybackRecords(steps, () => "")).toEqual([
      {
        variant: "first",
        label: "first",
        step: 1,
        prefix: "Step 1 · Start",
      },
      {
        variant: "second",
        label: "second",
        step: 1,
        prefix: "Step 1 · Start",
      },
    ]);
  });

  it("returns new records without mutating the resolved bindings", () => {
    const binding: Binding = {
      step: 8,
      order: 0,
      variant: "primary",
      label: "original",
    };
    const steps: PlaybackStep[] = [
      { n: 3, title: "Review", refs: [{ id: "feature-a", recs: [binding] }] },
    ];

    const [record] = buildFlowPlaybackRecords(steps, () => "primary");

    expect(record).toEqual({
      step: 1,
      order: 0,
      variant: "primary",
      label: "original",
      prefix: "Step 3 · Review",
    });
    expect(record).not.toBe(binding);
    expect(binding.step).toBe(8);
  });

  it("handles empty flows and reference groups without numbering gaps", () => {
    expect(buildFlowPlaybackRecords([], () => "")).toEqual([]);
    expect(
      buildFlowPlaybackRecords(
        [
          {
            n: 1,
            title: "Start",
            refs: [
              { id: "empty", recs: [] },
              {
                id: "available",
                recs: [{ variant: "only", label: "available" }],
              },
            ],
          },
        ],
        () => "only",
      ),
    ).toEqual([
      {
        variant: "only",
        label: "available",
        step: 1,
        prefix: "Step 1 · Start",
      },
    ]);
  });
});
