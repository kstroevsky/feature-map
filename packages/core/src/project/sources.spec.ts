import { describe, expect, it } from "vitest";
import { createFeatureSourceResolver } from "./sources";

const boards = [
  { id: "application", title: "Application", aliases: ["App"] },
  { id: "application-ii", title: "Application II" },
  { id: "prototype", title: "Prototype" },
];

describe("feature source resolution", () => {
  it("resolves screen codes and board-prefixed codes before other rules", () => {
    const resolve = createFeatureSourceResolver({
      boards,
      screens: {
        A1: { board: "application", label: "Home" },
        B2: { board: "application-ii", label: "Client file" },
      },
      sourceAliases: {
        A1: ["alias-board"],
        "Application B2": ["alias-board"],
      },
    });

    expect(
      resolve("A1 · Application B2 · Application X3 · Application X"),
    ).toEqual([
      { board: "application", code: "A1", label: "Home" },
      { board: "application", code: "B2", label: "Client file" },
      { board: "application", code: "X3", label: "" },
      { raw: "Application X" },
    ]);
  });

  it("expands configured aliases in their configured order", () => {
    const resolve = createFeatureSourceResolver({
      boards,
      sourceAliases: {
        "Blueprints I–III": ["blueprints", "blueprints-ii", "blueprints-iii"],
      },
    });

    expect(resolve("Blueprints I–III")).toEqual([
      { board: "blueprints" },
      { board: "blueprints-ii" },
      { board: "blueprints-iii" },
    ]);
  });

  it("checks configured aliases before source patterns", () => {
    const resolve = createFeatureSourceResolver({
      boards,
      sourceAliases: { "Meander 4a": ["manual-board"] },
      sourcePatterns: [
        {
          pattern: "^Meander\\b",
          board: "pattern-board",
          strip: "^Meander\\s*",
        },
      ],
    });

    expect(resolve("Meander 4a")).toEqual([{ board: "manual-board" }]);
  });

  it("uses the first matching pattern and preserves stripped source codes", () => {
    const resolve = createFeatureSourceResolver({
      boards,
      sourcePatterns: [
        {
          pattern: "^Meander\\b|^\\d[a-z]$",
          board: "meander",
          strip: "^Meander\\s*",
        },
        { pattern: "^\\d[a-z]$", board: "numeric-screen" },
      ],
    });

    expect(resolve("Meander 4a · 4b")).toEqual([
      { board: "meander", code: "4a" },
      { board: "meander", code: "4b" },
    ]);
  });

  it("returns a null code when a matching pattern has no strip expression", () => {
    const resolve = createFeatureSourceResolver({
      boards,
      sourcePatterns: [{ pattern: "^T\\d+$", board: "tables" }],
    });

    expect(resolve("T12")).toEqual([{ board: "tables", code: null }]);
  });

  it("resolves board titles and aliases after source patterns", () => {
    const resolve = createFeatureSourceResolver({
      boards,
      sourcePatterns: [{ pattern: "^Prototype$", board: "prototype-pattern" }],
    });

    expect(resolve("Application · App · Prototype")).toEqual([
      { board: "application" },
      { board: "application" },
      { board: "prototype-pattern", code: null },
    ]);
  });

  it("resolves known documents and leaves unknown tokens raw", () => {
    const resolve = createFeatureSourceResolver({
      boards,
      docs: {
        Architecture: { path: "architecture.md" },
        Empty: null,
      },
    });

    expect(resolve("Architecture · Empty · Unknown")).toEqual([
      { doc: "Architecture" },
      { raw: "Empty" },
      { raw: "Unknown" },
    ]);
  });

  it("splits middle-dot references and trims each token", () => {
    const resolve = createFeatureSourceResolver({
      boards,
      screens: { A1: { board: "application", label: "Home" } },
    });

    expect(resolve("  A1  ·  Unknown · ")).toEqual([
      { board: "application", code: "A1", label: "Home" },
      { raw: "Unknown" },
    ]);
    expect(resolve("")).toEqual([]);
  });

  it("rejects malformed configured regular expressions during setup", () => {
    expect(() =>
      createFeatureSourceResolver({
        boards,
        sourcePatterns: [{ pattern: "[", board: "invalid" }],
      }),
    ).toThrow(SyntaxError);
  });
});
