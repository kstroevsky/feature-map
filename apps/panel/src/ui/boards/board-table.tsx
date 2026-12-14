import type { BoardSummary } from "../../../../../packages/core/src/project/board-summary";

export interface BoardTableProps {
  rows: readonly BoardSummary[];
  onSelectBoard: (boardId: string) => void;
  t: (text: string) => string;
}

/** Read-only board summary. Navigation stays with the owning panel controller. */
export function BoardTableBody({ rows, onSelectBoard, t }: BoardTableProps) {
  return (
    <>
      {rows.map((board) => (
        <tr key={board.id}>
          <td>
            <span className="cellrow" data-i18n-skip="">
              <span className="tt">{board.title}</span>
              {board.tier && (
                <span className={`tier${board.primaryTier ? " t1" : ""}`}>
                  {board.tier}
                </span>
              )}
            </span>
            <span className="sub mono" data-i18n-skip="">
              {board.subtitle}
            </span>
          </td>
          <td className="t" data-i18n-skip="">
            {board.use}
            {board.note && <span className="sub">{board.note}</span>}
          </td>
          <td className="mono t" data-i18n-skip="">
            {board.screens}
          </td>
          <td className="r">
            {board.featureCount ? (
              <button
                type="button"
                className="linkbtn num"
                aria-label={t(
                  `Show the ${board.featureCount} feature${board.featureCount === 1 ? "" : "s"} drawn on ${board.title}`,
                )}
                data-i18n-skip=""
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
                <span className="num">{t(`${board.boundCount} bound`)}</span>
                <span className="who">
                  {t(
                    `${board.walkthroughCount} walkthrough${board.walkthroughCount === 1 ? "" : "s"}`,
                  )}
                </span>
              </span>
            ) : (
              <span className="muted">{t("Not bound")}</span>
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
                {t("Open in Claude")}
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
