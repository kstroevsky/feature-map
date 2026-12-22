import { describe, expect, it } from "vitest";
import {
  bindPanelNavigation,
  type PanelNavigationFields,
} from "./panel-navigation";

const initial: PanelNavigationFields = {
  view: "features",
  mode: "ws",
  drawer: "",
  drTab: "",
  sel: "",
  q: "",
  source: "",
  sort: "",
  dir: 1,
  group: "area",
  rphase: "mvp",
  flow: "",
  flowStep: 0,
};

describe("panel navigation", () => {
  it("publishes navigation changes in order and avoids redundant notifications", () => {
    const legacyState = { ...initial };
    const navigation = bindPanelNavigation(legacyState);
    const observations: string[] = [];
    const unsubscribe = navigation.subscribe((state) => {
      observations.push(`${state.view}/${state.mode}/${state.q}`);
    });

    legacyState.view = "decisions";
    legacyState.view = "decisions";
    legacyState.q = "export";
    legacyState.mode = "table";
    unsubscribe();
    legacyState.drawer = "export";

    expect(observations).toEqual([
      "decisions/ws/",
      "decisions/ws/export",
      "decisions/table/export",
    ]);
    expect(navigation.getState().drawer).toBe("export");
    expect(navigation.getState().rphase).toBe("mvp");
  });

  it("isolates independent panels", () => {
    const first = bindPanelNavigation({ ...initial });
    const second = bindPanelNavigation({ ...initial });
    first.setState({
      dir: -1,
      sel: "export",
      drTab: "work",
      flow: "onboarding",
      flowStep: "onboarding-2",
    });
    expect(first.getState()).toMatchObject({
      dir: -1,
      sel: "export",
      drTab: "work",
      flow: "onboarding",
      flowStep: "onboarding-2",
    });
    expect(second.getState()).toMatchObject({
      dir: 1,
      sel: "",
      drTab: "",
      flow: "",
      flowStep: 0,
    });
  });

  it("keeps legacy state properties bidirectionally linked to the store", () => {
    const legacyState = { ...initial, other: "preserved" };
    const navigation = bindPanelNavigation(legacyState);

    legacyState.view = "decisions";
    navigation.setState({ q: "export" });

    expect(navigation.getState()).toMatchObject({
      view: "decisions",
      q: "export",
    });
    expect(legacyState).toMatchObject({
      view: "decisions",
      q: "export",
      other: "preserved",
    });
    expect(Object.keys(legacyState)).toContain("view");
  });

  it("owns drawer tabs and flow routing state through legacy accessors", () => {
    const legacyState = { ...initial };
    const navigation = bindPanelNavigation(legacyState);

    legacyState.drTab = "work";
    legacyState.flow = "onboarding";
    legacyState.flowStep = "onboarding-2";

    expect(navigation.getState()).toMatchObject({
      drTab: "work",
      flow: "onboarding",
      flowStep: "onboarding-2",
    });

    navigation.setState({
      drTab: "overview",
      flow: "sharing",
      flowStep: 0,
    });

    expect(legacyState).toMatchObject({
      drTab: "overview",
      flow: "sharing",
      flowStep: 0,
    });
  });
});
