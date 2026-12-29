import { describe, expect, it } from "vitest";
import { buildFeatureRows } from "./feature-rows";

describe("buildFeatureRows", () => {
  it("normalizes project rows and combines source and binding board references", () => {
    const suggestion = {
      id: "s1",
      kind: "improve",
      features: ["export"],
    };
    const decision = { id: "d1", features: ["export"] };
    const conflict = { id: "c1", features: ["export"] };
    const rows = buildFeatureRows({
      rows: [
        {
          id: "export",
          area: "Sharing",
          name: "Export",
          phaseFrom: "app",
          status: "drawn",
          note: "Opens a sheet",
          src: "B1 · Spec",
          quality: false,
        },
      ],
      slug: (name) => name.toLowerCase(),
      resolveSources: () => [{ board: "board-a", code: "B1" }, { doc: "Spec" }],
      boards: [
        { id: "board-a", canvas: "canvas-a" },
        { id: "board-b", canvas: "canvas-a" },
        { id: "board-c", canvas: "canvas-b" },
      ],
      bindingsByFeature: {
        export: {
          bound: 2,
          steps: 1,
          bindings: [{ canvas: "canvas-a" }, { canvas: "canvas-b" }],
        },
      },
      suggestions: [
        suggestion,
        { id: "s2", kind: "add", features: ["export"] },
        { id: "s3", kind: "improve", features: ["other"] },
      ],
      decisions: [decision, { id: "d2", features: ["other"] }],
      conflicts: [conflict, { id: "c2", features: ["other"] }],
    });

    expect(rows).toEqual([
      {
        kind: "feature",
        i: 0,
        id: "export",
        area: "Sharing",
        name: "Export",
        desc: "",
        phase: "-",
        inf: true,
        phaseFrom: "app",
        proto: "drawn",
        pnote: "Opens a sheet",
        src: "B1 · Spec",
        status: "drawn",
        srcs: [{ board: "board-a", code: "B1" }, { doc: "Spec" }],
        boardIds: ["board-a", "board-b", "board-c"],
        bound: 2,
        steps: 1,
        quality: false,
        retired: "",
        design: "walk",
        statusFrom: "the feature list",
        gap: false,
        sugg: [suggestion],
        decs: [decision],
        confs: [conflict],
      },
    ]);
  });

  it("preserves design classification precedence", () => {
    const rows = buildFeatureRows({
      rows: [
        { id: "walk", area: "A", name: "Walk" },
        { id: "outlined", area: "A", name: "Outlined" },
        {
          id: "quality",
          area: "A",
          name: "Quality",
          quality: true,
          retired: "removed from the checklist",
        },
        { id: "unbound", area: "A", name: "Unbound" },
      ],
      slug: (name) => name.toLowerCase(),
      resolveSources: () => [],
      boards: [],
      bindingsByFeature: {
        walk: { bound: 1, steps: 1 },
        outlined: { bound: 1, steps: 0 },
        quality: { bound: 0, steps: 0 },
      },
      suggestions: [],
      decisions: [],
      conflicts: [],
    });

    expect(rows.map((row) => row.design)).toEqual([
      "walk",
      "outlined",
      "quality",
      "unbound",
    ]);
    expect(rows[2]?.retired).toBe("removed from the checklist");
  });

  it("does not add binding boards when a feature has no bound elements", () => {
    const rows = buildFeatureRows({
      rows: [{ id: "f1", area: "A", name: "Feature" }],
      slug: (name) => name.toLowerCase(),
      resolveSources: () => [],
      boards: [{ id: "board-a", canvas: "canvas-a" }],
      bindingsByFeature: {
        f1: { bound: 0, steps: 0, bindings: [{ canvas: "canvas-a" }] },
      },
      suggestions: [],
      decisions: [],
      conflicts: [],
    });

    expect(rows[0]?.boardIds).toEqual([]);
  });

  it("uses the fallback id and preserves source-only board order", () => {
    const rows = buildFeatureRows({
      rows: [{ area: "A", name: "Feature Name", desc: "Description" }],
      slug: (name) => name.toLowerCase().replaceAll(" ", "-"),
      resolveSources: () => [
        { board: "board-b" },
        { board: "" },
        { raw: "unresolved" },
        { board: "board-a" },
        { board: "board-b" },
      ],
      boards: [],
      bindingsByFeature: {},
      suggestions: [],
      decisions: [],
      conflicts: [],
    });

    expect(rows[0]).toMatchObject({
      id: "feature-name",
      desc: "Description",
      phase: "-",
      inf: false,
      proto: "none",
      pnote: "",
      src: "",
      status: "none",
      boardIds: ["board-b", "board-a"],
      bound: 0,
      steps: 0,
      quality: false,
      retired: "",
      design: "unbound",
    });
  });

  it("puts a feature on every board its drawings stand on", () => {
    const rows = buildFeatureRows({
      rows: [{ id: "one", area: "A", name: "One" }],
      slug: (name) => name,
      resolveSources: () => [],
      boards: [{ id: "built" }],
      boardsOf: (canvas, file) =>
        canvas === "design" && file === "Share" ? ["built"] : [],
      bindingsByFeature: {
        one: {
          bound: 1,
          steps: 0,
          bindings: [{ canvas: "design", board: "Share" }],
        },
      },
      suggestions: [],
      decisions: [],
      conflicts: [],
    });

    expect(rows[0]?.boardIds).toEqual(["built"]);
  });

  it("preserves duplicate feature rows and their original indexes", () => {
    const rows = buildFeatureRows({
      rows: [
        { id: "shared", area: "A", name: "First name" },
        { id: "shared", area: "B", name: "Second name" },
      ],
      slug: (name) => name.toLowerCase(),
      resolveSources: () => [],
      boards: [],
      bindingsByFeature: {
        shared: { bound: 2, steps: 1 },
      },
      suggestions: [],
      decisions: [],
      conflicts: [],
    });

    expect(
      rows.map(({ i, id, area, name, bound, steps }) => ({
        i,
        id,
        area,
        name,
        bound,
        steps,
      })),
    ).toEqual([
      {
        i: 0,
        id: "shared",
        area: "A",
        name: "First name",
        bound: 2,
        steps: 1,
      },
      {
        i: 1,
        id: "shared",
        area: "B",
        name: "Second name",
        bound: 2,
        steps: 1,
      },
    ]);
  });

  it("handles prototype-like feature ids without inheriting binding facts", () => {
    const bindingsByFeature = Object.create(null) as Record<
      string,
      { bound: number; steps: number; bindings?: readonly { canvas: string }[] }
    >;
    bindingsByFeature["__proto__"] = {
      bound: 1,
      steps: 1,
      bindings: [{ canvas: "canvas-a" }],
    };
    const rows = buildFeatureRows({
      rows: [
        { id: "__proto__", area: "A", name: "Prototype feature" },
        { id: "constructor", area: "A", name: "Constructor feature" },
        { id: "toString", area: "A", name: "String feature" },
      ],
      slug: (name) => name.toLowerCase(),
      resolveSources: () => [],
      boards: [{ id: "board-a", canvas: "canvas-a" }],
      bindingsByFeature,
      suggestions: [],
      decisions: [],
      conflicts: [],
    });

    expect(
      rows.map(({ id, bound, steps, design, boardIds }) => ({
        id,
        bound,
        steps,
        design,
        boardIds,
      })),
    ).toEqual([
      {
        id: "__proto__",
        bound: 1,
        steps: 1,
        design: "walk",
        boardIds: ["board-a"],
      },
      {
        id: "constructor",
        bound: 0,
        steps: 0,
        design: "unbound",
        boardIds: [],
      },
      {
        id: "toString",
        bound: 0,
        steps: 0,
        design: "unbound",
        boardIds: [],
      },
    ]);
  });
});
