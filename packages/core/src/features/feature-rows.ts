import type { DesignCatalogue } from "../project/design-catalogue";
import type { ResolvedFeatureSource } from "../project/sources";

export interface FeatureRowInput {
  id?: string | null;
  area: string;
  name: string;
  desc?: string | null;
  phase?: string | null;
  inferred?: boolean;
  phaseFrom?: string | null;
  status?: string | null;
  note?: string | null;
  src?: string | null;
  quality?: boolean;
  retired?: string | null;
}

export interface FeatureRowBoard {
  id: string;
  canvas?: string;
}

export interface FeatureRowBinding {
  canvas: string;
  board?: string;
}

export interface FeatureRowBindingFacts {
  bound: number;
  steps: number;
  bindings?: readonly FeatureRowBinding[];
}

export interface FeatureRowAssociation {
  features: readonly string[];
}

export interface FeatureRowSuggestion extends FeatureRowAssociation {
  kind: string;
}

/** How a feature appears on the design: replayed, outlined, absent, or a quality with no screen. */
export type FeatureDesign = "walk" | "outlined" | "quality" | "unbound";

export interface DerivedFeatureRow<
  TSuggestion extends FeatureRowSuggestion,
  TDecision extends FeatureRowAssociation,
  TConflict extends FeatureRowAssociation,
> {
  kind: "feature";
  i: number;
  id: string;
  area: string;
  name: string;
  desc: string;
  phase: string;
  inf: boolean;
  phaseFrom: string;
  proto: string;
  pnote: string;
  src: string;
  status: string;
  srcs: ResolvedFeatureSource[];
  boardIds: string[];
  bound: number;
  steps: number;
  quality: boolean;
  retired: string;
  design: FeatureDesign;
  statusFrom: string;
  gap: boolean;
  sugg: TSuggestion[];
  decs: TDecision[];
  confs: TConflict[];
}

export interface BuildFeatureRowsOptions<
  TSuggestion extends FeatureRowSuggestion,
  TDecision extends FeatureRowAssociation,
  TConflict extends FeatureRowAssociation,
> {
  rows: readonly FeatureRowInput[];
  slug: (name: string) => string;
  resolveSources: (source: string) => readonly ResolvedFeatureSource[];
  boards: readonly FeatureRowBoard[];
  /** The boards a drawn file stands on; without it only a board that names its canvas is found. */
  boardsOf?: DesignCatalogue["boardsOf"];
  bindingsByFeature: Readonly<
    Record<string, FeatureRowBindingFacts | undefined>
  >;
  suggestions: readonly TSuggestion[];
  decisions: readonly TDecision[];
  conflicts: readonly TConflict[];
}

/** Build the feature rows from project records and the host's resolved bindings. */
export function buildFeatureRows<
  TSuggestion extends FeatureRowSuggestion,
  TDecision extends FeatureRowAssociation,
  TConflict extends FeatureRowAssociation,
>(
  options: BuildFeatureRowsOptions<TSuggestion, TDecision, TConflict>,
): Array<DerivedFeatureRow<TSuggestion, TDecision, TConflict>> {
  return options.rows.map((row, index) => {
    const id = row.id || options.slug(row.name);
    const source = row.src || "";
    const sources = [...options.resolveSources(source)];
    const bindingFacts = Object.prototype.hasOwnProperty.call(
      options.bindingsByFeature,
      id,
    )
      ? options.bindingsByFeature[id]
      : undefined;
    const bound = bindingFacts?.bound || 0;
    const steps = bindingFacts?.steps || 0;
    const boardIds = new Set(
      sources.flatMap((resolved) =>
        "board" in resolved && resolved.board ? [resolved.board] : [],
      ),
    );

    if (bound) {
      for (const binding of bindingFacts?.bindings || []) {
        for (const board of options.boards) {
          if (board.canvas === binding.canvas) boardIds.add(board.id);
        }
        if (options.boardsOf && binding.board)
          for (const id of options.boardsOf(binding.canvas, binding.board))
            boardIds.add(id);
      }
    }

    const status = row.status || "none";
    const quality = !!row.quality;

    return {
      kind: "feature",
      i: index,
      id,
      area: row.area,
      name: row.name,
      desc: row.desc || "",
      phase: row.phase || "-",
      inf: !!row.inferred || row.phaseFrom === "app",
      phaseFrom: row.phaseFrom || "",
      proto: status,
      pnote: row.note || "",
      src: source,
      status,
      srcs: sources,
      boardIds: [...boardIds],
      bound,
      steps,
      quality,
      retired: row.retired || "",
      design: steps
        ? "walk"
        : bound
          ? "outlined"
          : quality
            ? "quality"
            : "unbound",
      statusFrom: "the feature list",
      gap: false,
      sugg: options.suggestions.filter(
        (suggestion) =>
          suggestion.kind === "improve" && suggestion.features.includes(id),
      ),
      decs: options.decisions.filter((decision) =>
        decision.features.includes(id),
      ),
      confs: options.conflicts.filter((conflict) =>
        conflict.features.includes(id),
      ),
    };
  });
}
