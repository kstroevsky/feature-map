export interface DecisionsOverviewTile {
  id: string;
  title: string;
  count: number;
  summary: string;
  targetId: string;
}

export interface DecisionsActivityItem {
  id: string;
  title: string;
  summary: string;
  byline: string;
  isNew: boolean;
  onActivate: () => void;
}

export interface DecisionsOverviewProps {
  tiles: readonly DecisionsOverviewTile[];
  activity: readonly DecisionsActivityItem[];
  expanded: boolean;
  emptyMessage: string;
  onNavigateToSection: (targetId: string) => void;
  onToggleActivityExpanded: () => void;
  t: (text: string) => string;
}

export function DecisionsTiles({
  tiles,
  onNavigateToSection,
  t,
}: Pick<DecisionsOverviewProps, "tiles" | "onNavigateToSection" | "t">) {
  return (
    <>
      {tiles.map((tile) => (
        <button
          key={tile.id}
          type="button"
          className={"kpi" + (tile.count ? " hot" : "")}
          onClick={() => onNavigateToSection(tile.targetId)}
        >
          <span className="k" data-i18n-skip="">
            {t(tile.title)}
          </span>
          <b data-i18n-skip="">{tile.count}</b>
          <span data-i18n-skip="">{t(tile.summary)}</span>
        </button>
      ))}
    </>
  );
}

export function DecisionsActivity({
  activity,
  expanded,
  emptyMessage,
  onToggleActivityExpanded,
  t,
}: Pick<
  DecisionsOverviewProps,
  "activity" | "expanded" | "emptyMessage" | "onToggleActivityExpanded" | "t"
>) {
  if (!activity.length) {
    return (
      <li className="who" data-i18n-skip="">
        {t(emptyMessage)}
      </li>
    );
  }

  return (
    <>
      {activity.slice(0, expanded ? 40 : 5).map((item) => (
        <li key={item.id}>
          <button type="button" onClick={item.onActivate}>
            <span data-i18n-skip="">
              {item.title ? t(item.title) : null}
              {item.isNew ? (
                <>
                  {" "}
                  <span className="tag new">{t("New")}</span>
                </>
              ) : null}
              <small>{t(item.summary)}</small>
            </span>
            <span className="who" data-i18n-skip="">
              {item.byline}
            </span>
          </button>
        </li>
      ))}
      {activity.length > 5 ? (
        <li>
          <button
            type="button"
            className="linkbtn"
            data-fkey="act-all"
            onClick={onToggleActivityExpanded}
          >
            {t(expanded ? "Show fewer" : "Show all " + activity.length)}
          </button>
        </li>
      ) : null}
    </>
  );
}
