export interface RawFlowStep {
  title: string;
  does?: string;
  screen?: string;
  features: string[];
  play?: string[];
  gap?: string;
}

export interface RawFlow {
  id: string;
  title: string;
  persona?: string;
  goal?: string;
  related?: string[];
  steps: RawFlowStep[];
}

export interface ScreenReference {
  board: string;
  label: string;
}

export interface PlaybackBinding {
  step?: number | null;
  order?: number;
  variant?: string;
}

export type FlowStepState = "play" | "drawn" | "none";

export interface ResolvedFlowStep<T extends PlaybackBinding>
  extends RawFlowStep {
  n: number;
  does: string;
  screen: string;
  screenName: string;
  board: string;
  refs: Array<{ id: string; recs: T[] }>;
  state: FlowStepState;
  gap: string;
}

export interface ResolvedFlow<T extends PlaybackBinding>
  extends Omit<RawFlow, "steps" | "related"> {
  persona: string;
  goal: string;
  steps: Array<ResolvedFlowStep<T>>;
  related: string[];
  parts: number;
  featureIds: string[];
  playable?: boolean;
}

/** Resolve the existing plan's flow steps against read-only design bindings. */
export function resolveFlows<T extends PlaybackBinding>(
  flows: RawFlow[],
  screens: Record<string, ScreenReference>,
  featureExists: (id: string) => boolean,
  bindings: Record<string, T[]> | null,
  boardExists: (board: string) => boolean,
): Array<ResolvedFlow<T>> {
  return flows.map((flow) => {
    const steps = flow.steps.map((step, index): ResolvedFlowStep<T> => {
      const code = step.screen || "";
      const screen = screens[code];
      const board = screen ? screen.board : "";
      const refs = (step.play || [])
        .map((reference) => {
          const match = /^([a-z0-9-]+)(?::(\d+)|@(\d+))$/.exec(reference);
          if (!match || !bindings) return null;
          const records = (bindings[match[1]!] || []).filter((record) =>
            match[2]
              ? record.step === +match[2]
              : record.step == null && record.order === +match[3]!,
          );
          return records.length ? { id: match[1]!, recs: records } : null;
        })
        .filter(
          (reference): reference is { id: string; recs: T[] } =>
            reference !== null,
        );
      return {
        n: index + 1,
        title: step.title,
        does: step.does || "",
        screen: code,
        screenName: screen ? screen.label : code,
        board,
        features: step.features.filter(featureExists),
        refs,
        state: refs.length
          ? "play"
          : board && boardExists(board)
            ? "drawn"
            : "none",
        gap: step.gap || "",
      };
    });
    const allIds = steps.reduce<string[]>(
      (ids, step) => ids.concat(step.features),
      [],
    );
    return {
      id: flow.id,
      title: flow.title,
      persona: flow.persona || "",
      goal: flow.goal || "",
      related: flow.related || [],
      steps,
      parts: steps.reduce((count, step) => count + step.refs.length, 0),
      featureIds: allIds.filter((id, index) => allIds.indexOf(id) === index),
    };
  });
}

export function flowsOf<T extends PlaybackBinding>(
  flows: Array<ResolvedFlow<T>>,
  featureId: string,
): Array<ResolvedFlow<T>> {
  return flows.filter((flow) => flow.featureIds.includes(featureId));
}
