import { bindLegacyFields } from "./legacy-fields";

export const featureFacetKeys = [
  "cond",
  "phase",
  "ready",
  "area",
  "status",
  "design",
  "app",
  "prio",
  "flags",
  "flow",
  "list",
] as const;

export type FeatureFacetKey = (typeof featureFacetKeys)[number];

export type FeatureFacetSelections = Record<FeatureFacetKey, string[]>;

export interface FeatureOnlyFilter {
  t: string;
  ids: string[];
}

export interface FeatureFilterFields {
  f: FeatureFacetSelections;
  only: FeatureOnlyFilter | null;
  ovPick: string | null;
  sugg: boolean;
  sugFilter: string;
}

const featureFilterFields = [
  "f",
  "only",
  "ovPick",
  "sugg",
  "sugFilter",
] as const;

function copyFacetSelections(
  facets: Partial<FeatureFacetSelections>,
): FeatureFacetSelections {
  return {
    cond: [...(facets.cond ?? [])],
    phase: [...(facets.phase ?? [])],
    ready: [...(facets.ready ?? [])],
    area: [...(facets.area ?? [])],
    status: [...(facets.status ?? [])],
    design: [...(facets.design ?? [])],
    app: [...(facets.app ?? [])],
    prio: [...(facets.prio ?? [])],
    flags: [...(facets.flags ?? [])],
    flow: [...(facets.flow ?? [])],
    list: [...(facets.list ?? [])],
  };
}

/** Keep the legacy filter fields compatible while the store owns their state. */
export function bindFeatureFilters<T extends FeatureFilterFields>(target: T) {
  const store = bindLegacyFields(target, featureFilterFields);

  return Object.assign(store, {
    setFacet(key: FeatureFacetKey, values: readonly string[]) {
      store.setState((state) => ({
        f: { ...state.f, [key]: [...values] },
      }));
    },
    setFacets(facets: Partial<FeatureFacetSelections>) {
      store.setState({ f: copyFacetSelections(facets) });
    },
    setOnlyFilter(only: FeatureOnlyFilter | null) {
      store.setState({
        only: only ? { t: only.t, ids: [...only.ids] } : null,
      });
    },
    clearOnlyFilter() {
      store.setState({ only: null });
    },
    setOverviewPick(ovPick: string | null) {
      store.setState({ ovPick });
    },
    clearFacets() {
      store.setState({ f: copyFacetSelections({}) });
    },
    setSuggestionsIncluded(sugg: boolean) {
      store.setState({ sugg });
    },
    setSuggestionFilter(sugFilter: string) {
      store.setState({ sugFilter });
    },
  });
}
