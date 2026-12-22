import type { PlaybackBinding, ResolvedFlowStep } from "./flow-resolution";

export type FlowPlaybackRecord<T extends PlaybackBinding> = T & {
  step: number;
  prefix: string;
};

/** Project resolved flow references into the ordered records used by the design player. */
export function buildFlowPlaybackRecords<T extends PlaybackBinding>(
  steps: readonly Pick<ResolvedFlowStep<T>, "n" | "title" | "refs">[],
  variantOf: (featureId: string) => string | null | undefined,
): FlowPlaybackRecord<T>[] {
  const records: FlowPlaybackRecord<T>[] = [];
  let sequence = 0;

  for (const flowStep of steps) {
    for (const reference of flowStep.refs) {
      const variant = variantOf(reference.id);
      const matching = reference.recs.filter(
        (record) => !variant || !record.variant || record.variant === variant,
      );
      if (!matching.length) continue;

      sequence += 1;
      const prefix = "Step " + flowStep.n + " · " + flowStep.title;
      for (const record of matching) {
        records.push({ ...record, step: sequence, prefix });
      }
    }
  }

  return records;
}
