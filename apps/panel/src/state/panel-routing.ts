export interface PanelRoutingOptions {
  views: readonly string[];
  modes: Readonly<Record<string, string>>;
  flows: readonly string[];
}

export type PanelRoute =
  | { type: "design" }
  | { type: "feature"; featureId: string }
  | { type: "flow"; flowId: string }
  | { type: "view"; view: string; mode?: string };

/** Resolve the existing hash contract without touching browser or panel state. */
export function resolvePanelRoute(
  hash: string,
  options: PanelRoutingOptions,
): PanelRoute {
  const target = hash.replace(/^#/, "");

  if (target.startsWith("design-")) return { type: "design" };
  if (target.startsWith("f-")) {
    return { type: "feature", featureId: target.slice(2) };
  }
  if (options.flows.includes(target)) {
    return { type: "flow", flowId: target };
  }
  if (target === "product" || target === "about") {
    return { type: "view", view: "reference" };
  }

  const mode = options.modes[target];
  if (mode) return { type: "view", view: "features", mode };

  return {
    type: "view",
    view: options.views.includes(target) ? target : "features",
  };
}
