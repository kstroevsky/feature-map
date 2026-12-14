import type { ProjectDesignBoard } from "./design-catalogue";

export interface BoardSummaryFeature {
  id: string;
  boardIds: readonly string[];
  steps: number;
}

export interface BoardSummaryBinding {
  canvas: string;
}

export interface BoardSummary {
  id: string;
  title: string;
  tier: string;
  primaryTier: boolean;
  subtitle: string;
  use: string;
  note: string;
  screens: string;
  featureCount: number;
  boundCount: number;
  walkthroughCount: number;
  externalUrl: string;
}

export interface BoardSummaryOptions {
  boards: readonly ProjectDesignBoard[];
  features: readonly BoardSummaryFeature[];
  bindings: Readonly<
    Record<string, readonly BoardSummaryBinding[] | undefined>
  >;
  links: Readonly<Record<string, string | undefined>>;
  primaryTier?: string;
}

function safeExternalUrl(value: unknown): string {
  if (typeof value !== "string") return "";

  try {
    const url = new URL(value);
    return /^https?:$/.test(url.protocol) && !url.username && !url.password
      ? url.href
      : "";
  } catch {
    return "";
  }
}

/** Prepare read-only board table rows for the legacy and React renderers. */
export function projectBoardSummaries({
  boards,
  features,
  bindings,
  links,
  primaryTier,
}: BoardSummaryOptions): BoardSummary[] {
  return boards.map((board) => {
    const featureCount = features.filter((feature) =>
      feature.boardIds.includes(board.id),
    ).length;
    const onDesign = board.canvas
      ? features.filter((feature) =>
          (Object.prototype.hasOwnProperty.call(bindings, feature.id)
            ? bindings[feature.id] || []
            : []
          ).some((binding) => binding.canvas === board.canvas),
        )
      : [];

    return {
      id: board.id,
      title: board.title,
      tier: board.tier || "",
      primaryTier: !!board.tier && board.tier === primaryTier,
      subtitle:
        (board.files || []).join(", ") || (board.auto ? "Mirrored design" : ""),
      use: board.use || "",
      note: typeof board.note === "string" ? board.note : "",
      screens: (board.screens || []).join(" ") || "—",
      featureCount,
      boundCount: onDesign.length,
      walkthroughCount: onDesign.filter((feature) => feature.steps).length,
      externalUrl:
        typeof board.url === "string" &&
        Object.prototype.hasOwnProperty.call(links, board.url)
          ? safeExternalUrl(links[board.url])
          : "",
    };
  });
}
