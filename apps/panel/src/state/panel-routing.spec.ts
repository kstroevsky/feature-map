import { describe, expect, it } from "vitest";
import { resolvePanelRoute, type PanelRoutingOptions } from "./panel-routing";

const options: PanelRoutingOptions = {
  views: ["features", "roadmap", "flows", "decisions", "boards", "reference"],
  modes: {
    workspace: "ws",
    graph: "graph",
    overview: "map",
    table: "table",
  },
  flows: ["onboarding", "invite-team"],
};

describe("panel route resolution", () => {
  it("defaults empty and unknown hashes to Features", () => {
    expect(resolvePanelRoute("", options)).toEqual({
      type: "view",
      view: "features",
    });
    expect(resolvePanelRoute("future-view", options)).toEqual({
      type: "view",
      view: "features",
    });
  });

  it("resolves the existing top-level views", () => {
    expect(resolvePanelRoute("roadmap", options)).toEqual({
      type: "view",
      view: "roadmap",
    });
    expect(resolvePanelRoute("decisions", options)).toEqual({
      type: "view",
      view: "decisions",
    });
  });

  it("preserves the product and about reference aliases", () => {
    expect(resolvePanelRoute("product", options)).toEqual({
      type: "view",
      view: "reference",
    });
    expect(resolvePanelRoute("about", options)).toEqual({
      type: "view",
      view: "reference",
    });
  });

  it("resolves feature presentation modes to Features with their mode", () => {
    expect(resolvePanelRoute("workspace", options)).toEqual({
      type: "view",
      view: "features",
      mode: "ws",
    });
    expect(resolvePanelRoute("overview", options)).toEqual({
      type: "view",
      view: "features",
      mode: "map",
    });
  });

  it("preserves feature and flow deep links", () => {
    expect(resolvePanelRoute("f-export", options)).toEqual({
      type: "feature",
      featureId: "export",
    });
    expect(resolvePanelRoute("invite-team", options)).toEqual({
      type: "flow",
      flowId: "invite-team",
    });
  });

  it("leaves design-preview hashes to the design viewer", () => {
    expect(resolvePanelRoute("design-flow-onboarding", options)).toEqual({
      type: "design",
    });
  });
});
