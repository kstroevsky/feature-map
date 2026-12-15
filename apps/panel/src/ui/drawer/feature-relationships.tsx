export type FeatureRelationshipLayer = "decisions" | "screens" | "links";

export interface FeatureRelationshipItemView {
  key: string;
  layer: FeatureRelationshipLayer;
  title: string;
  description: string;
  onNavigate?: (() => void) | null;
  onRemove?: (() => void) | null;
}

export interface FeatureRelationshipsProps {
  rows: readonly FeatureRelationshipItemView[];
  t: (text: string) => string;
}

/** Present prepared feature relationships while the legacy panel owns their actions. */
export function FeatureRelationships({ rows, t }: FeatureRelationshipsProps) {
  return (
    <>
      <h3 className="eyebrow">
        {t("Relationships")} <span className="n">{rows.length}</span>
      </h3>
      <ul className="g-conn">
        {rows.map((row) => (
          <li key={row.key}>
            <span className={`g-ln l-${row.layer}`} />
            <span>
              {row.onNavigate ? (
                <button
                  type="button"
                  className="who-l"
                  onClick={row.onNavigate}
                >
                  <b>{t(row.title)}</b>
                </button>
              ) : (
                <b>{t(row.title)}</b>
              )}
              <small>{t(row.description)}</small>
            </span>
            {row.onRemove ? (
              <button
                type="button"
                className="ib"
                aria-label={t("Remove this link")}
                title={t("Remove this link")}
                onClick={row.onRemove}
              >
                <svg className="icon" aria-hidden="true">
                  <use href="#i-x" />
                </svg>
              </button>
            ) : (
              <span />
            )}
          </li>
        ))}
      </ul>
    </>
  );
}
