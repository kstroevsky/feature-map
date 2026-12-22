import { describe, expect, it } from "vitest";
import { createWorkspaceG6Styles } from "./workspace-g6-styles";

function createStyles(level: "macro" | "micro" = "micro") {
  const tokens: Record<string, string> = {
    "--ink": "ink",
    "--ink-2": "ink-2",
    "--ink-3": "ink-3",
    "--ink-4": "ink-4",
    "--on-ink": "on-ink",
    "--s1": "surface-1",
    "--s2": "surface-2",
    "--s3": "surface-3",
    "--line": "line",
    "--line-strong": "line-strong",
    "--good": "good",
    "--warn": "warn",
    "--accent": "accent",
    "--accent-text": "accent-text",
  };
  return createWorkspaceG6Styles({
    getLevel: () => level,
    getToken: (name) => tokens[name] || "#888",
    translate: (value) => `translated:${value}`,
    labelWidth: 84,
    labelLines: 3,
  });
}

describe("Workspace G6 styles", () => {
  it("uses rectangular nodes for territories and quality features", () => {
    const styles = createStyles();
    expect(styles.nodeType({ data: { kind: "terr" } })).toBe("rect");
    expect(styles.nodeType({ data: { kind: "feat", q: true } })).toBe("rect");
    expect(styles.nodeType({ data: { kind: "glyph" } })).toBe("circle");
  });

  it("keeps territory and area glyph visibility aligned with semantic zoom", () => {
    const micro = createStyles("micro");
    const macro = createStyles("macro");
    expect(
      micro.nodeStyle({
        data: { kind: "terr", area: "Research", w: 400, h: 240, ok: 2, n: 4 },
      }),
    ).toMatchObject({
      zIndex: -10,
      size: [400, 240],
      fill: "surface-2",
      fillOpacity: 0.75,
      labelText: "Research   2/4",
    });
    expect(
      macro.nodeStyle({
        data: {
          kind: "glyph",
          area: "Research",
          n: 4,
          ok: 2,
          size: 80,
          mix: {},
        },
      }),
    ).toMatchObject({ visibility: "visible", labelText: "Research · 2/4" });
    expect(
      micro.nodeStyle({
        data: {
          kind: "glyph",
          area: "Research",
          n: 4,
          ok: 2,
          size: 80,
          mix: {},
        },
      }),
    ).toMatchObject({ visibility: "hidden" });
  });

  it("renders status, list, flow and new-feature markers", () => {
    const style = createStyles().nodeStyle({
      data: {
        kind: "feat",
        st: "decision",
        by: false,
        deg: 4,
        q: true,
        lit: true,
        name: "Approve onboarding",
        calls: 3,
        pos: 2,
        flowSteps: [1, 2, 3, 4],
        nw: true,
      },
    });
    expect(style).toMatchObject({
      visibility: "visible",
      fill: "warn",
      size: [20, 20],
      iconText: "3",
      labelText: "Approve onboarding",
      labelMaxWidth: 84,
      labelMaxLines: 3,
      badges: [
        { text: "#2", placement: "right-top" },
        { text: "1/2/3+", placement: "left-top" },
        { text: "new", placement: "bottom-left" },
      ],
    });
  });

  it("styles relationship edges by layer and aggregated area weight", () => {
    const styles = createStyles();
    expect(
      styles.edgeStyle({
        source: "f:a",
        target: "f:b",
        data: { kind: "rel", layer: "decision", dir: true, label: "Blocks" },
      }),
    ).toMatchObject({
      stroke: "warn",
      lineWidth: 1.6,
      lineDash: [5, 4],
      endArrow: true,
      curveOffset: -18,
      labelText: "Blocks",
    });
    expect(
      styles.edgeStyle({
        source: "a:one",
        target: "a:two",
        data: { kind: "area", layer: "flow", w: 4, dir: false, label: "" },
      }),
    ).toMatchObject({
      lineWidth: 9,
      opacity: 0.65,
      curveOffset: 41.6,
      increasedLineWidthForHitTesting: 28,
    });
  });

  it("provides the existing interaction state visuals", () => {
    expect(createStyles().nodeStateStyles()).toMatchObject({
      selected: { halo: true, haloStroke: "ink", haloLineWidth: 7 },
      peek: { halo: true, haloStroke: "accent", haloLineWidth: 12 },
      mate: { halo: true, haloStroke: "ink-4", haloLineDash: [2, 2] },
      dim: { opacity: 0.42 },
      ghost: { opacity: 0.1 },
      "hover-off": { cursor: "default" },
    });
  });
});
