import { describe, expect, it } from "vitest";
import { projectBoardSummaries } from "./board-summary";

describe("projectBoardSummaries", () => {
  it("preserves source membership and per-canvas binding counts independently", () => {
    expect(
      projectBoardSummaries({
        boards: [
          {
            id: "a",
            title: "Account",
            canvas: "design",
            tier: "source",
            files: ["account.html"],
            use: "Account settings",
            screens: ["S1", "S2"],
            note: "First draft",
            url: "account",
          },
          { id: "b", title: "Mirror", canvas: "design", auto: true },
          { id: "c", title: "Legacy" },
        ],
        features: [
          { id: "one", boardIds: ["a"], steps: 2 },
          { id: "two", boardIds: ["a", "c"], steps: 0 },
          { id: "three", boardIds: ["b"], steps: 1 },
        ],
        bindings: {
          one: [{ canvas: "design" }, { canvas: "design" }],
          three: [{ canvas: "design" }],
        },
        links: { account: "https://example.test/account" },
        primaryTier: "source",
      }),
    ).toEqual([
      {
        id: "a",
        title: "Account",
        tier: "source",
        primaryTier: true,
        subtitle: "account.html",
        use: "Account settings",
        note: "First draft",
        screens: "S1 S2",
        featureCount: 2,
        boundCount: 2,
        walkthroughCount: 2,
        externalUrl: "https://example.test/account",
      },
      {
        id: "b",
        title: "Mirror",
        tier: "",
        primaryTier: false,
        subtitle: "Mirrored design",
        use: "",
        note: "",
        screens: "—",
        featureCount: 1,
        boundCount: 2,
        walkthroughCount: 2,
        externalUrl: "",
      },
      {
        id: "c",
        title: "Legacy",
        tier: "",
        primaryTier: false,
        subtitle: "",
        use: "",
        note: "",
        screens: "—",
        featureCount: 1,
        boundCount: 0,
        walkthroughCount: 0,
        externalUrl: "",
      },
    ]);
  });

  it("handles missing binding records and special feature ids", () => {
    expect(
      projectBoardSummaries({
        boards: [{ id: "a", title: "Board", canvas: "design" }],
        features: [{ id: "__proto__", boardIds: ["a"], steps: 0 }],
        bindings: {},
        links: {},
      })[0],
    ).toMatchObject({ featureCount: 1, boundCount: 0 });
  });

  it("only exposes absolute HTTP and HTTPS external links", () => {
    const rows = projectBoardSummaries({
      boards: [
        { id: "unsafe", title: "Unsafe", url: "unsafe" },
        { id: "relative", title: "Relative", url: "relative" },
        { id: "valid", title: "Valid", url: "valid" },
      ],
      features: [],
      bindings: {},
      links: {
        unsafe: "javascript:alert(1)",
        relative: "//example.test/design",
        valid: "https://example.test/design?view=full",
      },
    });

    expect(rows.map((row) => row.externalUrl)).toEqual([
      "",
      "",
      "https://example.test/design?view=full",
    ]);
  });
});
