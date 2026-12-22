export interface FeatureContextRoadmap {
  phase: string;
  phaseTitle?: string;
  phaseSummary?: string;
  inferred: boolean;
  inferredFromApp: boolean;
  moved: boolean;
  movedFrom?: string;
}

export interface FeatureContextFeature {
  name: string;
  area: string;
  description: string;
  roadmap: FeatureContextRoadmap;
  priority: string;
  design: string;
  designNote?: string | null;
}

export interface FeatureContextApp {
  status: string;
  screens: readonly string[];
  examples: readonly string[];
  checkedCount?: string | number | null;
}

export interface FeatureContextVariant {
  title: string;
  boards: readonly string[];
  choice?: "chosen" | "not chosen";
}

export interface FeatureContextFlow {
  title: string;
  steps: readonly { number: number; title: string }[];
}

export interface FeatureContextDecision {
  question: string;
  status: string;
  decision?: string | null;
}

export interface FeatureContextConflict {
  title: string;
  resolution: string;
}

export interface FeatureContextSuggestion {
  status?: string | null;
  title: string;
  proposal: string;
}

export interface FeatureContextIdea {
  kindLabel: string;
  text: string;
}

export interface FeatureContextInput {
  productName: string;
  rules: readonly string[];
  feature: FeatureContextFeature;
  app?: FeatureContextApp | null;
  variants?: readonly FeatureContextVariant[];
  variantWhy?: string | null;
  /** Null omits the section. An empty array preserves an existing empty section. */
  boundDesignElements?: readonly string[] | null;
  flows: readonly FeatureContextFlow[];
  decisions: readonly FeatureContextDecision[];
  conflicts: readonly FeatureContextConflict[];
  suggestions: readonly FeatureContextSuggestion[];
  pmNote?: string | null;
  ideas: readonly FeatureContextIdea[];
}

/** Format the feature and its related project evidence for a Claude request. */
export function formatFeatureContext(input: FeatureContextInput): string {
  const { feature } = input;
  const roadmap = feature.roadmap;
  let roadmapText =
    roadmap.phase === "-"
      ? "not placed in a phase"
      : roadmap.phaseTitle + ", " + roadmap.phaseSummary;

  if (roadmap.inferred) {
    roadmapText += roadmap.inferredFromApp
      ? " (phase from the app check: the app already has it)"
      : " (phase inferred)";
  }
  if (roadmap.moved) {
    roadmapText += " (moved by the PM from " + roadmap.movedFrom + ")";
  }

  const lines = [
    "Product: " + input.productName,
    "Rules every feature follows:",
    ...input.rules.map((rule) => "- " + rule),
    "",
    "Feature: " + feature.name + " (area: " + feature.area + ")",
    "What it is: " + feature.description,
    "Roadmap: " + roadmapText,
    "Priority: " + feature.priority,
    "Design: " +
      feature.design +
      (feature.designNote ? " (" + feature.designNote + ")" : ""),
  ];

  if (input.app) {
    const app = input.app;
    lines.push(
      "In the app: " +
        app.status +
        (app.screens.length
          ? " (screens: " + app.screens.join(", ") + ")"
          : "") +
        (app.examples.length ? "; e.g. " + app.examples.join(", ") : "") +
        (app.checkedCount ? "; checked: " + app.checkedCount : ""),
    );
  }

  if (input.variants && input.variants.length > 1) {
    const variants = input.variants
      .map(
        (variant) =>
          variant.title +
          " (" +
          variant.boards.join(", ") +
          (variant.choice ? "; " + variant.choice : "") +
          ")",
      )
      .join("; ");
    lines.push(
      "Drawn more than one way: " +
        variants +
        "." +
        (input.variantWhy ? " Why: " + input.variantWhy : ""),
    );
  }

  if (input.boundDesignElements != null) {
    const elements = input.boundDesignElements
      .filter((label, index, labels) => labels.indexOf(label) === index)
      .slice(0, 12);
    lines.push("Bound design elements: " + elements.join("; "));
  }

  for (const flow of input.flows) {
    lines.push(
      'User flow "' +
        flow.title +
        '", steps ' +
        flow.steps.map((step) => step.number + " " + step.title).join(", "),
    );
  }

  for (const decision of input.decisions) {
    lines.push(
      "Open product question: " +
        decision.question +
        " (" +
        decision.status +
        (decision.decision ? "; decision: " + decision.decision : "") +
        ")",
    );
  }

  for (const conflict of input.conflicts) {
    lines.push(
      "Conflict between boards: " + conflict.title + ". " + conflict.resolution,
    );
  }

  for (const suggestion of input.suggestions) {
    lines.push(
      "Suggestion (" +
        (suggestion.status || "not decided") +
        "): " +
        suggestion.title +
        ". " +
        suggestion.proposal,
    );
  }

  if (input.pmNote) lines.push("PM note: " + input.pmNote);

  if (input.ideas.length) {
    lines.push("Ideas and notes so far:");
    input.ideas.slice(-15).forEach((idea) => {
      lines.push("- " + idea.kindLabel + ": " + idea.text);
    });
  }

  return lines.join("\n");
}
