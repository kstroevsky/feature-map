import type { BoardSummary } from "../../../../../packages/core/src/project/board-summary";

export interface BoardTableProps {
  rows: readonly BoardSummary[];
  onSelectBoard: (boardId: string) => void;
}

/** Read-only board summary. Navigation stays with the owning panel controller. */
export function BoardTableBody({ rows, onSelectBoard }: BoardTableProps) {
  return (
    <>
      {rows.map((board) => (
        <tr key={board.id}>
          <td>
            <span className="cellrow">
              <span className="tt">{board.title}</span>
              {board.tier && (
                <span className={`tier${board.primaryTier ? " t1" : ""}`}>
                  {board.tier}
                </span>
              )}
            </span>
            <span className="sub mono">{board.subtitle}</span>
          </td>
          <td className="t">
            {board.use}
            {board.note && <span className="sub">{board.note}</span>}
          </td>
          <td className="mono t">{board.screens}</td>
          <td className="r">
            {board.featureCount ? (
              <button
                type="button"
                className="linkbtn num"
                aria-label={`Show the ${board.featureCount} features drawn on ${board.title}`}
                onClick={() => onSelectBoard(board.id)}
              >
                {board.featureCount}
              </button>
            ) : (
              <span className="muted">0</span>
            )}
          </td>
          <td>
            {board.boundCount ? (
              <span className="cov">
                <span className="num">{board.boundCount} bound</span>
                <span className="who">
                  {board.walkthroughCount} walkthroughs
                </span>
              </span>
            ) : (
              <span className="muted">Not bound</span>
            )}
          </td>
          <td>
            {board.externalUrl && (
              <a
                className="ext"
                href={board.externalUrl}
                target="_blank"
                rel="noopener"
              >
                Open in Claude
                <svg className="icon" aria-hidden="true">
                  <use href="#i-ext" />
                </svg>
              </a>
            )}
          </td>
        </tr>
      ))}
    </>
  );
}
