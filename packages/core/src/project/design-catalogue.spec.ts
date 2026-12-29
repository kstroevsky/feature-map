import { describe, expect, it } from "vitest";
import {
  bindingStatusSource,
  buildDesignCatalogue,
  hasLiveBinding,
  type DesignCanvas,
  type DesignScreenSource,
  type ProjectDesignBoard,
} from "./design-catalogue";

const slug = (value: string) =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

describe("buildDesignCatalogue", () => {
  it("matches explicit canvas boards and file-based project boards in order", () => {
    const projectBoards: ProjectDesignBoard[] = [
      {
        id: "application",
        title: "Application",
        canvas: "design-1",
        files: ["application.fig"],
        tier: "primary",
      },
      { id: "legacy", title: "Legacy", files: ["legacy.fig"] },
    ];
    const canvases: DesignCanvas[] = [
      {
        id: "design-1",
        title: "Application design",
        kind: "figma",
        boards: [
          { file: "application.fig", title: "Application" },
          { file: "legacy.fig", title: "Legacy" },
        ],
      },
    ];

    const catalogue = buildDesignCatalogue({
      projectBoards,
      canvases,
      designScreens: [],
      slug,
    });

    expect(catalogue.boards).toHaveLength(2);
    expect(catalogue.boardById.application).toBe(projectBoards[0]);
    expect(catalogue.boardById.legacy).toBe(projectBoards[1]);
  });

  it("says on which boards a drawn file stands, for a board that names files and no canvas too", () => {
    const { boardsOf } = buildDesignCatalogue({
      projectBoards: [
        { id: "whole", title: "Whole canvas", canvas: "one" },
        { id: "built", title: "Built", files: ["Main", "Share", "Tempo"] },
        { id: "tried", title: "Tried", files: ["Main", "Loop", "Stage"] },
      ],
      canvases: [
        {
          id: "one",
          title: "One",
          kind: "dc",
          boards: ["Main", "Share", "Tempo"].map((file) => ({
            file,
            title: file,
          })),
        },
        {
          id: "two",
          title: "Two",
          kind: "dc",
          boards: ["Main", "Loop", "Stage"].map((file) => ({
            file,
            title: file,
          })),
        },
      ],
      designScreens: [],
      slug,
    });

    expect(boardsOf("one", "Share")).toEqual(["whole", "built"]);
    expect(boardsOf("two", "Loop")).toEqual(["tried", "auto-two"]);
    // Both canvases have a file of this name: it goes with the other files of the board.
    expect(boardsOf("one", "Main")).toEqual(["whole", "built"]);
    expect(boardsOf("two", "Main")).toEqual(["tried", "auto-two"]);
    expect(boardsOf("three", "Main")).toEqual([]);
  });

  it("preserves first-match precedence and explicit-canvas fallback without metadata", () => {
    const catalogue = buildDesignCatalogue({
      projectBoards: [
        { id: "file-first", title: "File first", files: ["screen.fig"] },
        {
          id: "canvas-second",
          title: "Canvas second",
          canvas: "canvas-1",
          files: ["screen.fig"],
        },
        {
          id: "orphan-canvas",
          title: "Orphan canvas",
          canvas: "missing-canvas",
          files: ["other.fig"],
        },
      ],
      canvases: [
        {
          id: "canvas-1",
          title: "Canvas one",
          kind: "figma",
          boards: [{ file: "screen.fig", title: "Screen" }],
        },
      ],
      designScreens: [
        { code: "ORDER", canvas: "canvas-1", board: "screen.fig" },
        {
          code: "MISSING",
          canvas: "missing-canvas",
          board: "unlisted.fig",
        },
      ],
      slug,
    });

    expect(catalogue.screens.ORDER).toEqual({
      board: "file-first",
      label: undefined,
    });
    expect(catalogue.screens.MISSING).toEqual({
      board: "orphan-canvas",
      label: undefined,
    });
    expect(catalogue.boards).toHaveLength(3);
  });

  it("creates missing boards and limits document canvases to their first board", () => {
    const canvases: DesignCanvas[] = [
      {
        id: "canvas-1",
        title: "Canvas one",
        kind: "figma",
        boards: [
          { file: "one.fig", title: "One" },
          { file: "two.fig", title: "Two" },
        ],
      },
      {
        id: "document-1",
        title: "Document",
        kind: "dc",
        boards: [
          { file: "document.html", title: "Document board" },
          { file: "ignored.html", title: "Ignored board" },
        ],
      },
    ];

    const catalogue = buildDesignCatalogue({
      projectBoards: [],
      canvases,
      designScreens: [],
      slug,
    });

    expect(catalogue.boards).toEqual([
      {
        id: "auto-canvas-1-one-fig",
        title: "One",
        files: ["one.fig"],
        tier: "",
        use: "",
        canvas: "canvas-1",
        auto: true,
        screens: [],
      },
      {
        id: "auto-canvas-1-two-fig",
        title: "Two",
        files: ["two.fig"],
        tier: "",
        use: "",
        canvas: "canvas-1",
        auto: true,
        screens: [],
      },
      {
        id: "auto-document-1",
        title: "Document",
        files: [],
        tier: "",
        use: "",
        canvas: "document-1",
        auto: true,
        screens: [],
      },
    ]);
  });

  it("maps design screens, lets project screens override them, and fills auto-board screens", () => {
    const canvases: DesignCanvas[] = [
      {
        id: "canvas-1",
        title: "Canvas one",
        kind: "figma",
        boards: [{ file: "one.fig", title: "One" }],
      },
    ];
    const designScreens: DesignScreenSource[] = [
      { code: "A1", canvas: "canvas-1", board: "one.fig", label: "Home" },
      { code: "A2", canvas: "canvas-1", board: "missing.fig", label: "Lost" },
    ];

    const catalogue = buildDesignCatalogue({
      projectBoards: [],
      canvases,
      designScreens,
      projectScreens: {
        A1: ["manual-board", "Manual home"],
        A3: ["other", "Other"],
      },
      slug,
    });

    expect(catalogue.screens).toEqual({
      A1: { board: "manual-board", label: "Manual home" },
      A3: { board: "other", label: "Other" },
    });
    expect(catalogue.boards[0]!.screens).toEqual([]);
  });

  it("assigns discovered screen codes to their generated board", () => {
    const catalogue = buildDesignCatalogue({
      projectBoards: [],
      canvases: [
        {
          id: "canvas-1",
          title: "Canvas one",
          kind: "figma",
          boards: [{ file: "one.fig", title: "One" }],
        },
      ],
      designScreens: [
        { code: "A1", canvas: "canvas-1", board: "one.fig", label: "Home" },
      ],
      slug,
    });

    expect(catalogue.boards[0]!.screens).toEqual(["A1"]);
    expect(catalogue.screens.A1).toEqual({
      board: "auto-canvas-1-one-fig",
      label: "Home",
    });
  });

  it("preserves source records and safely indexes prototype-like identifiers", () => {
    const projectBoards: ProjectDesignBoard[] = [
      { id: "__proto__", title: "Prototype" },
      { id: "constructor", title: "Constructor" },
      { id: "toString", title: "String" },
    ];
    const projectScreens = Object.fromEntries([
      ["__proto__", ["__proto__", "Prototype screen"]],
    ]) as Record<string, readonly [string, string]>;

    const catalogue = buildDesignCatalogue({
      projectBoards,
      canvases: [],
      designScreens: [],
      projectScreens,
      slug,
    });

    expect(catalogue.boards).toEqual(projectBoards);
    expect(catalogue.boards[0]).toBe(projectBoards[0]);
    expect(Object.getPrototypeOf(catalogue.boardById)).toBeNull();
    expect(catalogue.boardById["__proto__"]).toBe(projectBoards[0]);
    expect(catalogue.boardById.constructor).toBe(projectBoards[1]);
    expect(catalogue.boardById.toString).toBe(projectBoards[2]);
    expect(Object.getPrototypeOf(catalogue.screens)).toBeNull();
    expect(catalogue.screens["__proto__"]).toEqual({
      board: "__proto__",
      label: "Prototype screen",
    });
  });
});

describe("design binding provenance", () => {
  const canvases: DesignCanvas[] = [
    {
      id: "canvas-1",
      title: "Canvas one",
      kind: "figma",
      boards: [
        { file: "first.fig", title: "First board", live: false },
        { file: "live.fig", title: "Live board", live: true },
      ],
    },
  ];

  it("requires a walkthrough step on a live board", () => {
    expect(
      hasLiveBinding(
        [
          { canvas: "canvas-1", board: "live.fig" },
          { canvas: "canvas-1", board: "first.fig", step: 0 },
        ],
        canvases,
      ),
    ).toBe(false);
    expect(
      hasLiveBinding(
        [{ canvas: "canvas-1", board: "live.fig", step: 0 }],
        canvases,
      ),
    ).toBe(true);
  });

  it("selects a live walkthrough for live status and the first eligible binding otherwise", () => {
    const bindings = [
      { canvas: "canvas-1", board: "first.fig", step: 0 },
      { canvas: "canvas-1", board: "live.fig", step: 1 },
      { canvas: "canvas-1", board: "live.fig" },
    ];

    expect(bindingStatusSource(bindings, canvases, "live")).toBe("Live board");
    expect(bindingStatusSource(bindings, canvases, "clickable")).toBe(
      "First board",
    );
    expect(bindingStatusSource(bindings, canvases, "drawn")).toBe(
      "First board",
    );
  });

  it("falls back to the first binding or the generic design label", () => {
    expect(
      bindingStatusSource(
        [{ canvas: "missing", board: "fallback.fig" }],
        canvases,
        "live",
      ),
    ).toBe("fallback.fig");
    expect(bindingStatusSource([], canvases, "drawn")).toBe("the design");
  });
});
