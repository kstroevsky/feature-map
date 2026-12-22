export interface FeatureIdeaRecord {
  f?: string;
  created?: string | null;
  at?: string | null;
  [key: string]: unknown;
}

export interface FeatureIdea extends FeatureIdeaRecord {
  id: string;
}

/** Project the notes for one feature in their legacy chronological order. */
export function projectFeatureIdeas(
  records: Readonly<Record<string, FeatureIdeaRecord | null | undefined>>,
  featureId: string,
): FeatureIdea[] {
  return Object.keys(records)
    .map((id) => {
      const record = records[id];
      return record && record.f === featureId
        ? Object.assign({ id }, record)
        : null;
    })
    .filter((idea): idea is FeatureIdea => idea !== null)
    .sort((left, right) => {
      const leftTimestamp = left.created || left.at;
      const rightTimestamp = right.created || right.at;
      return leftTimestamp! < rightTimestamp!
        ? -1
        : leftTimestamp! > rightTimestamp!
          ? 1
          : 0;
    });
}
