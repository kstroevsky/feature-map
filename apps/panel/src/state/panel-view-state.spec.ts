import { describe, expect, it } from "vitest";
import {
  bindPanelViewState,
  type PanelViewStateFields,
} from "./panel-view-state";

const initial: PanelViewStateFields = {
  fold: { flow: 1, area: 1 },
  collapsed: { "area:Share": 1 },
  flowsOff: { archived: 1 },
  layers: { flows: true, decisions: false, screens: false, links: true },
  ovColor: "design",
  ovNames: false,
  qOpen: true,
};

describe("panel view state", () => {
  it("toggles facet sections and feature groups with immutable maps", () => {
    const legacyState = { ...initial };
    const previousFold = legacyState.fold;
    const previousCollapsed = legacyState.collapsed;
    const viewState = bindPanelViewState(legacyState);

    viewState.toggleFacetSection("flow");
    viewState.toggleFacetSection("ready");
    viewState.toggleFeatureGroup("area:Share");
    viewState.toggleFeatureGroup("phase:mvp");

    expect(viewState.getState()).toMatchObject({
      fold: { area: 1, ready: 1 },
      collapsed: { "phase:mvp": 1 },
    });
    expect(previousFold).toEqual({ flow: 1, area: 1 });
    expect(previousCollapsed).toEqual({ "area:Share": 1 });
    expect(legacyState.fold).toEqual({ area: 1, ready: 1 });
    expect(legacyState.collapsed).toEqual({ "phase:mvp": 1 });
  });

  it("updates individual and bulk flow visibility without mutating prior maps", () => {
    const legacyState = { ...initial };
    const previousFlowsOff = legacyState.flowsOff;
    const viewState = bindPanelViewState(legacyState);

    viewState.setFlowEnabled("archived", true);
    viewState.setFlowEnabled("onboarding", false);

    expect(viewState.getState().flowsOff).toEqual({ onboarding: 1 });
    expect(previousFlowsOff).toEqual({ archived: 1 });

    viewState.setAllFlowsEnabled(["onboarding", "sharing"], false);
    expect(legacyState.flowsOff).toEqual({ onboarding: 1, sharing: 1 });

    viewState.setAllFlowsEnabled(["onboarding", "sharing"], true);
    expect(viewState.getState().flowsOff).toEqual({});
    expect(legacyState.flowsOff).toEqual({});
  });

  it("updates graph layers and overview preferences immutably", () => {
    const legacyState = { ...initial };
    const previousLayers = legacyState.layers;
    const viewState = bindPanelViewState(legacyState);

    viewState.toggleLayer("decisions");
    viewState.setLayerEnabled("flows", false);
    viewState.setOverviewColor("ready");
    viewState.setOverviewNames(true);
    viewState.toggleQueue();

    expect(viewState.getState()).toMatchObject({
      layers: { flows: false, decisions: true, screens: false, links: true },
      ovColor: "ready",
      ovNames: true,
      qOpen: false,
    });
    expect(previousLayers).toEqual({
      flows: true,
      decisions: false,
      screens: false,
      links: true,
    });
    expect(legacyState).toMatchObject({
      layers: { flows: false, decisions: true, screens: false, links: true },
      ovColor: "ready",
      ovNames: true,
      qOpen: false,
    });
  });

  it("keeps legacy replacements and store updates bidirectionally synchronized", () => {
    const legacyState = { ...initial, other: "preserved" };
    const viewState = bindPanelViewState(legacyState);

    legacyState.fold = { area: 1 };
    legacyState.layers = { flows: false };
    viewState.setState({ collapsed: { "status:drawn": 1 } });
    viewState.setState({ flowsOff: { onboarding: 1 } });
    viewState.setState({ ovColor: "priority", ovNames: true, qOpen: false });

    expect(viewState.getState()).toMatchObject({
      fold: { area: 1 },
      collapsed: { "status:drawn": 1 },
      flowsOff: { onboarding: 1 },
      layers: { flows: false },
      ovColor: "priority",
      ovNames: true,
      qOpen: false,
    });
    expect(legacyState).toMatchObject({
      fold: { area: 1 },
      collapsed: { "status:drawn": 1 },
      flowsOff: { onboarding: 1 },
      layers: { flows: false },
      ovColor: "priority",
      ovNames: true,
      qOpen: false,
      other: "preserved",
    });
  });
});
