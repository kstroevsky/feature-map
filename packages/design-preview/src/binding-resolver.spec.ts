import { describe, expect, it } from "vitest";
import {
  boardRank,
  boardsFor,
  choiceOf,
  countBindings,
  countSteps,
  defaultVariant,
  itemsFor,
  recsFor,
  shortTitle,
  variantState,
  variantTitle,
  variantsOf,
} from "./binding-resolver";
import { slug } from "./dom";
import type { FeatureBindData } from "./types";

const DATA: FeatureBindData = {
  canvases: [
    {
      id: "app",
      title: "App",
      src: "boards/app.json",
      boards: [
        { file: "Home.dc.html", title: "A1 · Home", w: 1200, h: 800 },
        { file: "Export.dc.html", title: "A2 · Export", w: 1200, h: 800 },
      ],
    },
    {
      id: "alt",
      title: "Alt",
      src: "boards/alt.json",
      boards: [
        { file: "Compact.dc.html", title: "B1 · Compact", w: 900, h: 700 },
      ],
    },
  ],
  features: {
    export: { name: "Export (CSV)", area: "Sharing", phase: "1" },
  },
  variants: {
    export: {
      variants: [
        { name: "full", title: "Full modal" },
        { name: "compact", title: "Compact sheet" },
      ],
      chosen: { rejected: ["full"] },
    },
  },
  bindings: {
    export: [
      {
        canvas: "alt",
        board: "Compact.dc.html",
        order: 3,
        label: "Sheet trigger",
        step: 2,
        variant: "compact",
      },
      {
        canvas: "app",
        board: "Export.dc.html",
        order: 1,
        label: "Export button",
        step: 1,
        note: "Opens export",
      },
      {
        canvas: "app",
        board: "Export.dc.html",
        order: 2,
        label: "Export icon",
        step: 1,
        prefix: "Flow A",
      },
      {
        canvas: "app",
        board: "Home.dc.html",
        order: 5,
        label: "Badge",
        step: null,
        variant: "full",
      },
    ],
  },
};

describe("design-preview binding resolver", () => {
  it("normalizes feature slugs identically to the CLI and legacy viewer", () => {
    expect(slug("Mark a moment (⚑, M)")).toBe("mark-a-moment");
    expect(slug("  Export / Share  ")).toBe("export-share");
  });

  it("counts bindings, distinct walkthrough steps, board titles, and ranks", () => {
    expect(countBindings(DATA, "export")).toBe(4);
    expect(countBindings(DATA, "missing")).toBe(0);
    expect(countSteps(DATA, "export")).toBe(2);
    expect(shortTitle(DATA, "app", "Export.dc.html")).toBe("A2 · Export");
    expect(shortTitle(DATA, "app", "Unknown.html")).toBe("Unknown.html");
    expect(boardRank(DATA, "app", "Home.dc.html")).toBe(0);
    expect(boardRank(DATA, "app", "Export.dc.html")).toBe(1);
    expect(boardRank(DATA, "alt", "Compact.dc.html")).toBe(1000);
  });

  it("resolves variant states and default variants from data or host override hooks", () => {
    expect(variantsOf(DATA, "export")).toHaveLength(2);
    expect(variantTitle(DATA, "export", "compact")).toBe("Compact sheet");
    expect(variantTitle(DATA, "export", "unknown")).toBe("unknown");
    expect(variantState(DATA, {}, "export", "full")).toBe("rejected");
    expect(variantState(DATA, {}, "export", "compact")).toBe("");
    expect(defaultVariant(DATA, {}, "export")).toBe("compact");

    const hostOpts = {
      variantOf: () => ({ chosen: "full", rejected: [] }),
    };
    expect(choiceOf(DATA, hostOpts, "export")).toEqual({
      chosen: "full",
      rejected: [],
    });
    expect(variantState(DATA, hostOpts, "export", "full")).toBe("chosen");
    expect(variantState(DATA, hostOpts, "export", "compact")).toBe("rejected");
    expect(defaultVariant(DATA, hostOpts, "export")).toBe("full");
  });

  it("filters shared plus variant records, sorts boards by rank, and groups step items", () => {
    const compactRecs = recsFor(DATA, "export", "compact");
    expect(compactRecs.map((r) => r.order)).toEqual([3, 1, 2]);

    expect(boardsFor(DATA, "export", "compact")).toEqual([
      { canvas: "app", board: "Export.dc.html" },
      { canvas: "alt", board: "Compact.dc.html" },
    ]);

    const allItems = itemsFor(DATA, "export", "");
    expect(allItems).toHaveLength(3);
    expect(allItems[0]).toMatchObject({
      i: 0,
      step: 1,
      canvas: "app",
      board: "Export.dc.html",
      label: "Export button",
      note: "Opens export",
    });
    expect(allItems[0]?.recs).toHaveLength(2);
    expect(allItems[1]).toMatchObject({
      i: 1,
      step: 2,
      canvas: "alt",
      board: "Compact.dc.html",
      variant: "compact",
    });
    expect(allItems[2]).toMatchObject({
      i: 2,
      step: null,
      canvas: "app",
      board: "Home.dc.html",
      variant: "full",
    });
  });
});
