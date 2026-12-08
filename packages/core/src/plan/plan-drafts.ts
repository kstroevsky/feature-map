/**
 * Claude's drafts in `plan/` may leave out `features`: the schemas for
 * suggestions, decisions, conflicts and flow steps make it optional. Readers
 * expect a list, so a draft without one gets an empty list here, once, where
 * the plan is loaded.
 */
export type WithFeatureList<T> = Omit<T, "features"> & { features: string[] };

export function withFeatureLists<T extends { features?: unknown }>(
  items: readonly T[] | null | undefined,
): Array<WithFeatureList<T>> {
  return (items || []).map((item) => ({
    ...item,
    features: featureList(item.features),
  }));
}

/** The same for every step of every user flow. */
export function withStepFeatureLists<
  T extends { steps?: ReadonlyArray<{ features?: unknown }> | null },
>(
  flows: readonly T[] | null | undefined,
): Array<
  Omit<T, "steps"> & {
    steps: Array<WithFeatureList<NonNullable<T["steps"]>[number]>>;
  }
> {
  return (flows || []).map((flow) => ({
    ...flow,
    steps: withFeatureLists(flow.steps || []),
  }));
}

function featureList(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((id): id is string => typeof id === "string")
    : [];
}
