import type { BoardSummary } from "../../../../../packages/core/src/project/board-summary";
import { SvgIcon } from "../shared/feature-badges";

export interface BoardTableProps {
  rows: readonly BoardSummary[];
  onSelectBoard: (boardId: string) => void;
  t: (text: string) => string;
}

const drawnIn = (board: BoardSummary) => (
  <span className="sub mono" data-i18n-skip="">
    {board.subtitle}
  </span>
);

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
            {board.files.length > 2 ? (
              <details className="dd">
                <summary data-i18n-skip="">
                  {t(`${board.files.length} files`)}
                </summary>
                {drawnIn(board)}
              </details>
            ) : (
              drawnIn(board)
            )}
          </td>
          <td className="t" data-i18n-skip="">
            {board.use}
            {board.note && <span className="sub">{board.note}</span>}
          </td>
          <td
            className={`mono t${board.screens === "—" ? " none" : ""}`}
            data-l={t("Screens")}
            data-i18n-skip=""
          >
            {board.screens}
          </td>
          <td className="r" data-l={t("Features")}>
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
          <td data-l={t("On the design")}>
            {board.boundCount ? (
              <span className="cov">
                <span className="num">{t(`${board.boundCount} bound`)}</span>
                {board.walkthroughCount > 0 && (
                  <span className="who">
                    {t(
                      `${board.walkthroughCount} walkthrough${board.walkthroughCount === 1 ? "" : "s"}`,
                    )}
                  </span>
                )}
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
                <SvgIcon name="i-ext" />
              </a>
            )}
          </td>
        </tr>
      ))}
    </>
  );
}
