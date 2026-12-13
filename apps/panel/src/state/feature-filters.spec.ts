import { describe, expect, it } from "vitest";
import {
  bindFeatureFilters,
  type FeatureFacetSelections,
  type FeatureFilterFields,
} from "./feature-filters";

function emptyFacets(): FeatureFacetSelections {
  return {
    cond: [],
    phase: [],
    ready: [],
    area: [],
    status: [],
    design: [],
    app: [],
    prio: [],
    flags: [],
    flow: [],
    list: [],
  };
}

const initial: FeatureFilterFields = {
  f: emptyFacets(),
  only: null,
  sugg: false,
  sugFilter: "untriaged",
};

describe("feature filters", () => {
  it("publishes immutable facet and only updates through the legacy fields", () => {
    const legacyState = { ...initial, f: emptyFacets(), other: "preserved" };
    const filters = bindFeatureFilters(legacyState);
    const observations: string[] = [];
    const unsubscribe = filters.subscribe((state) => {
      observations.push(
        `${state.f.area.join(",")}/${state.only?.ids.join(",") ?? ""}`,
      );
    });

    filters.setFacet("area", ["Share"]);
    const onlyFilter = { t: "Selected on the overview", ids: ["export"] };
    legacyState.only = onlyFilter;
    legacyState.only = onlyFilter;
    filters.setState({ only: null });
    unsubscribe();
    legacyState.f = { ...legacyState.f, phase: ["mvp"] };

    expect(observations).toEqual(["Share/", "Share/export", "Share/"]);
    expect(filters.getState()).toMatchObject({
      f: { area: ["Share"], phase: ["mvp"] },
      only: null,
    });
    expect(legacyState).toMatchObject({
      f: { area: ["Share"], phase: ["mvp"] },
      only: null,
      other: "preserved",
    });
    expect(Object.keys(legacyState)).toContain("f");
    expect(Object.keys(legacyState)).toContain("only");
  });

  it("replaces facet selections and clears omitted values without mutating prior state", () => {
    const filters = bindFeatureFilters({ ...initial, f: emptyFacets() });
    const previous = filters.getState().f;

    filters.setFacets({ phase: ["mvp"], area: ["Share"] });

    expect(filters.getState().f).toMatchObject({
      phase: ["mvp"],
      area: ["Share"],
      cond: [],
      list: [],
    });
    expect(previous.area).toEqual([]);
    expect(previous.phase).toEqual([]);

    filters.clearFacets();

    expect(filters.getState().f).toEqual(emptyFacets());
  });

  it("isolates independent panel filter stores", () => {
    const first = bindFeatureFilters({ ...initial, f: emptyFacets() });
    const second = bindFeatureFilters({ ...initial, f: emptyFacets() });

    first.setFacet("area", ["Share"]);
    first.setState({
      only: { t: "Selected in the workspace", ids: ["export"] },
    });

    expect(first.getState()).toMatchObject({
      f: { area: ["Share"] },
      only: { ids: ["export"] },
    });
    expect(second.getState()).toMatchObject({ f: emptyFacets(), only: null });
  });

  it("synchronizes suggestion visibility and status through legacy fields", () => {
    const legacyState = { ...initial, f: emptyFacets() };
    const filters = bindFeatureFilters(legacyState);
    const updates: Array<[boolean, string]> = [];
    const unsubscribe = filters.subscribe((state) => {
      updates.push([state.sugg, state.sugFilter]);
    });

    legacyState.sugg = true;
    legacyState.sugFilter = "all";
    filters.setSuggestionsIncluded(false);
    filters.setSuggestionFilter("accepted");
    unsubscribe();

    expect(updates).toEqual([
      [true, "untriaged"],
      [true, "all"],
      [false, "all"],
      [false, "accepted"],
    ]);
    expect(legacyState).toMatchObject({ sugg: false, sugFilter: "accepted" });
  });
});
