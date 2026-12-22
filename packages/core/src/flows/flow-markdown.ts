import type { PlaybackBinding, ResolvedFlowStep } from "./flow-resolution";

export interface FlowMarkdownSource {
  id: string;
  title: string;
  persona: string;
  goal: string;
  steps: readonly Pick<
    ResolvedFlowStep<PlaybackBinding>,
    | "n"
    | "title"
    | "screen"
    | "screenName"
    | "does"
    | "features"
    | "state"
    | "gap"
  >[];
}

export interface FlowMarkdownOptions {
  phaseLabel: string;
  reviewLabel: string;
  note?: string;
  featureName: (id: string) => string;
  stateNames: Readonly<Record<"play" | "drawn" | "none", string>>;
  pageUrl: string;
}

/** Join the parts that are present; a plan may leave some out. */
export const dotted = (...parts: string[]): string =>
  parts.filter(Boolean).join(" · ");

/** Format the existing flow copy action from resolved, read-only flow data. */
export function formatFlowMarkdown(
  flow: FlowMarkdownSource,
  options: FlowMarkdownOptions,
): string {
  const output = [
    "## " + flow.title,
    "",
    dotted(flow.persona, options.phaseLabel, options.reviewLabel),
    "",
    flow.goal,
    "",
  ];
  for (const step of flow.steps) {
    const place = dotted(step.screen, step.screenName);
    output.push(
      step.n +
        ". **" +
        step.title +
        "**" +
        (place && " (" + place + ")") +
        ". " +
        (step.does && step.does + " ") +
        "Features: " +
        step.features.map(options.featureName).join(", ") +
        ". Design: " +
        options.stateNames[step.state].toLowerCase() +
        (step.gap ? " (" + step.gap + ")" : "") +
        ".",
    );
  }
  if (options.note)
    output.push("", "Note: " + options.note.replace(/\s+/g, " "));
  output.push("", options.pageUrl + "#" + flow.id);
  return output.join("\n");
}
