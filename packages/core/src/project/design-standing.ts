/** Where the canvas's own marks say a board stands. The tool reads them (`tool/lib/marks.mjs`). */
export type StandingKey =
  | "done"
  | "partial"
  | "agreed"
  | "discuss"
  | "later"
  | "refused";

interface MarkedBoard {
  file: string;
  standing?: { k: StandingKey } | null | undefined;
}

interface MarkedCanvas {
  id: string;
  boards: readonly MarkedBoard[];
}

const ORDER: readonly StandingKey[] = [
  "done",
  "partial",
  "agreed",
  "discuss",
  "later",
  "refused",
];

/**
 * The best standing among the boards that draw a feature. A board without a mark says nothing against the feature,
 * so one is enough for the answer to be null: only a feature whose every board is marked takes a standing from them.
 */
export function designStanding(
  bindings: readonly { canvas: string; board: string }[],
  canvases: readonly MarkedCanvas[],
): StandingKey | null {
  let best = Infinity;
  for (const { canvas, board } of bindings) {
    const mark = canvases
      .find((item) => item.id === canvas)
      ?.boards.find((item) => item.file === board)?.standing;
    if (!mark) return null;
    best = Math.min(best, ORDER.indexOf(mark.k));
  }
  return ORDER[best] || null;
}
