export type WorkspaceG6Level = "macro" | "micro";

export interface WorkspaceG6NodeDatum {
  data: Record<string, unknown>;
}

export interface WorkspaceG6EdgeDatum {
  data: Record<string, unknown>;
  source: string;
  target: string;
}

export interface WorkspaceG6StyleOptions {
  getLevel(): WorkspaceG6Level;
  getToken(name: string): string;
  translate(value: string): string;
  labelWidth: number;
  labelLines: number;
}

export interface WorkspaceG6Styles {
  nodeType(datum: WorkspaceG6NodeDatum): "rect" | "circle";
  nodeStyle(datum: WorkspaceG6NodeDatum): Record<string, unknown>;
  edgeStyle(datum: WorkspaceG6EdgeDatum): Record<string, unknown>;
  nodeStateStyles(): Record<string, unknown>;
}

const CURVE: Record<string, number> = {
  flow: 26,
  decision: -18,
  screen: 5,
  needs: 12,
  related: -12,
};

/** Keep G6-specific visual mapping outside the legacy Workspace host. */
export function createWorkspaceG6Styles(
  options: WorkspaceG6StyleOptions,
): WorkspaceG6Styles {
  const token = options.getToken;
  const translate = options.translate;

  function nodeType(datum: WorkspaceG6NodeDatum): "rect" | "circle" {
    return datum.data.kind === "terr" || datum.data.q ? "rect" : "circle";
  }

  function nodeStyle(datum: WorkspaceG6NodeDatum): Record<string, unknown> {
    const data = datum.data;
    const kind = String(data.kind || "");
    const ink = token("--ink");
    const surface = token("--s1");

    if (kind === "terr") {
      const micro = options.getLevel() === "micro";
      return {
        zIndex: -10,
        size: [data.w, data.h],
        radius: 22,
        fill: token("--s2"),
        fillOpacity: micro ? 0.75 : 0.4,
        stroke: token("--line"),
        lineWidth: 1,
        pointerEvents: "none",
        labelText: micro
          ? `${String(data.area)}   ${String(data.ok)}/${String(data.n)}`
          : "",
        labelPlacement: "top",
        labelOffsetY: 40,
        labelFontSize: 15,
        labelFontWeight: 600,
        labelFill: token("--ink-3"),
      };
    }

    if (kind === "glyph") {
      const mix = (data.mix || {}) as Record<string, number>;
      const decision = mix.decision || 0;
      const refine = mix.refine || 0;
      const size = Number(data.size || 0);
      const badges: Array<Record<string, unknown>> = [];

      if (decision) {
        badges.push({
          text: translate(`${decision} to decide`),
          placement: "top",
          fill: token("--on-ink"),
          backgroundFill: token("--warn"),
          fontSize: 24,
          fontWeight: 600,
          padding: [4, 12],
        });
      }
      if (refine) {
        badges.push({
          text: translate(`${refine} to refine`),
          placement: "bottom",
          offsetY: -Math.round(size * 0.2),
          fill: ink,
          backgroundFill: token("--s3"),
          fontSize: 20,
          padding: [3, 10],
        });
      }
      if (data.on) {
        const highlighted = Number(data.lit || 0);
        badges.push({
          text: translate(`${highlighted} match`),
          placement: "right-top",
          fill: token("--on-ink"),
          backgroundFill: highlighted ? token("--accent") : token("--ink-4"),
          fontSize: 22,
          padding: [3, 10],
        });
      }
      if (data.sel) {
        badges.push({
          text: translate(`${Number(data.sel)} selected`),
          placement: "left-top",
          fill: token("--on-ink"),
          backgroundFill: ink,
          fontSize: 22,
          padding: [3, 10],
        });
      }

      return {
        zIndex: 5,
        visibility: options.getLevel() === "micro" ? "hidden" : "visible",
        size,
        fill: "transparent",
        cursor: "pointer",
        opacity: data.on && !data.lit ? 0.35 : 1,
        labelText: `${String(data.area)} · ${String(data.ok)}/${String(data.n)}`,
        labelPlacement: "bottom",
        labelFontSize: Math.round(size * 0.13 + 12),
        labelFontWeight: 600,
        labelFill: ink,
        labelOffsetY: 8,
        badges,
      };
    }

    const status = String(data.st || "");
    const setBy = Boolean(data.by);
    const degree = Number(data.deg || 0);
    const size = Math.round(Math.min(32, 13 + 3.4 * Math.sqrt(degree)));
    const fill =
      status === "approved"
        ? setBy
          ? token("--good")
          : surface
        : status === "decision"
          ? token("--warn")
          : status === "experimental"
            ? token("--accent")
            : status === "out"
              ? token("--s3")
              : surface;
    const stroke =
      status === "approved"
        ? token("--good")
        : status === "refine"
          ? token("--ink-3")
          : status === "out"
            ? token("--line-strong")
            : surface;

    const style: Record<string, unknown> = {
      zIndex: 10,
      visibility: options.getLevel() === "micro" ? "visible" : "hidden",
      size: data.q ? [size, size] : size,
      radius: 4,
      fill,
      stroke,
      lineWidth: status === "approved" ? 2 : status === "refine" ? 1.6 : 1.5,
      lineDash: status === "refine" ? [3, 2] : 0,
      cursor: "pointer",
      opacity: data.lit ? 1 : 0.22,
      labelText: String(data.name || ""),
      labelFontSize: 11.5,
      labelFontWeight: 400,
      labelFill: token("--ink-2"),
      labelPlacement: "bottom",
      labelMaxWidth: options.labelWidth,
      labelWordWrap: true,
      labelMaxLines: options.labelLines,
      labelOffsetY: 2,
    };

    if (status === "decision" && Number(data.calls || 0) > 1) {
      style.iconText = String(data.calls);
      style.iconFontSize = Math.max(9, size * 0.5);
      style.iconFill = token("--on-ink");
      style.iconFontWeight = 600;
    }

    const badges: Array<Record<string, unknown>> = [];
    if (data.pos) {
      badges.push({
        text: `#${String(data.pos)}`,
        placement: "right-top",
        fill: token("--on-ink"),
        backgroundFill: ink,
        fontSize: 9,
      });
    }
    const flowSteps = (data.flowSteps || []) as number[];
    if (flowSteps.length) {
      badges.push({
        text:
          flowSteps.slice(0, 3).join("/") + (flowSteps.length > 3 ? "+" : ""),
        placement: "left-top",
        fill: token("--on-ink"),
        backgroundFill: token("--accent-text"),
        fontSize: 9,
      });
    }
    if (data.nw) {
      badges.push({
        text: "new",
        placement: flowSteps.length ? "bottom-left" : "left-top",
        fill: token("--on-ink"),
        backgroundFill: token("--ink-3"),
        fontSize: 8.5,
      });
    }
    if (badges.length) style.badges = badges;
    return style;
  }

  function edgeStyle(datum: WorkspaceG6EdgeDatum): Record<string, unknown> {
    const layer = String(datum.data.layer || "");
    const area = datum.data.kind === "area";
    const stroke = token(
      (
        { flow: "--ink-2", decision: "--warn", screen: "--ink-4" } as Record<
          string,
          string
        >
      )[layer] || "--ink",
    );
    const style: Record<string, unknown> = {
      lineWidth: area
        ? 1 + 4 * Math.sqrt(Number(datum.data.w || 0))
        : layer === "needs" || layer === "related"
          ? 2.2
          : 1.6,
      stroke,
      opacity: area ? 0.65 : 0.85,
      endArrow: Boolean(datum.data.dir),
      endArrowSize: area ? 9 : 7,
      curveOffset: area
        ? CURVE[layer]! * (datum.source < datum.target ? 1.6 : -1.6)
        : CURVE[layer]!,
      cursor: "pointer",
      visibility: "hidden",
      increasedLineWidthForHitTesting: area ? 28 : 12,
      labelText: String(datum.data.label || ""),
      labelFontSize: 12,
      labelFill: token("--ink-2"),
      labelBackground: true,
      labelBackgroundFill: token("--s1"),
      labelBackgroundRadius: 4,
      labelPadding: [1, 5],
      labelAutoRotate: false,
      labelOpacity: 0,
    };
    if (layer === "decision") style.lineDash = [5, 4];
    if (layer === "screen") style.lineDash = [2, 4];
    if (layer === "related") style.lineDash = [8, 3];
    return style;
  }

  function nodeStateStyles(): Record<string, unknown> {
    return {
      selected: {
        halo: true,
        haloStroke: token("--ink"),
        haloLineWidth: 7,
        haloStrokeOpacity: 0.3,
        labelFontWeight: 500,
      },
      peek: {
        halo: true,
        haloStroke: token("--accent"),
        haloLineWidth: 12,
        haloStrokeOpacity: 0.4,
        labelFontWeight: 600,
        labelFill: token("--ink"),
      },
      kfocus: {
        halo: true,
        haloStroke: token("--accent"),
        haloLineWidth: 4,
        haloStrokeOpacity: 0.9,
      },
      near: { labelFill: token("--ink") },
      mate: {
        halo: true,
        haloStroke: token("--ink-4"),
        haloLineWidth: 5,
        haloStrokeOpacity: 0.35,
        haloLineDash: [2, 2],
      },
      dim: { opacity: 0.42 },
      ghost: { opacity: 0.1 },
      "hover-off": { cursor: "default" },
    };
  }

  return { nodeType, nodeStyle, edgeStyle, nodeStateStyles };
}
