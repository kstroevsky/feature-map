export interface FeatureVariantItemView {
  name: string;
  title: string;
  description: string;
  state: "chosen" | "rejected" | "";
  explicitlyRejected: boolean;
  hasSteps: boolean;
}

export interface FeatureVariantsProps {
  featureId: string;
  context: string;
  rows: readonly FeatureVariantItemView[];
  chosenVariantName: string;
  canClearChoice: boolean;
  canWrite: boolean;
  onOpenVariant: (name: string) => void;
  onChooseVariant: (name: string) => void;
  onToggleRejection: (name: string) => void;
  onCompare: () => void;
  onClearChoice: () => void;
  t: (text: string) => string;
}

/** Present design variants while the legacy panel owns their actions and state. */
export function FeatureVariants({
  featureId,
  context,
  rows,
  chosenVariantName,
  canClearChoice,
  canWrite,
  onOpenVariant,
  onChooseVariant,
  onToggleRejection,
  onCompare,
  onClearChoice,
  t,
}: FeatureVariantsProps) {
  return (
    <>
      <ul className="vlist">
        {rows.map((row) => {
          const chosen = row.state === "chosen";
          const status = chosen
            ? "Chosen"
            : row.state
              ? row.explicitlyRejected
                ? "Rejected"
                : "Not chosen"
              : "Open";
          const showReject =
            !chosen && !(chosenVariantName && !row.explicitlyRejected);
          const previewLabel = t("Show " + row.title + " on the design");

          return (
            <li
              key={row.name}
              className={"vrow" + (row.state ? " " + row.state : "")}
            >
              <span className="vname">
                <b>{row.title}</b>
                <small>{row.description}</small>
              </span>
              <span
                className={"sts" + (chosen ? " done" : row.state ? " off" : "")}
              >
                {t(status)}
              </span>
              <button
                type="button"
                className="ib"
                title={previewLabel}
                aria-label={previewLabel}
                onClick={() => onOpenVariant(row.name)}
              >
                <svg className="icon" aria-hidden="true">
                  <use href={row.hasSteps ? "#i-play" : "#i-frame"} />
                </svg>
              </button>
              {canWrite ? (
                <span className="vact">
                  {!chosen ? (
                    <button
                      type="button"
                      className="btn"
                      data-fkey={context + "vc:" + featureId + ":" + row.name}
                      onClick={() => onChooseVariant(row.name)}
                    >
                      {t("Choose")}
                    </button>
                  ) : null}
                  {showReject ? (
                    <button
                      type="button"
                      className="btn"
                      data-fkey={context + "vr:" + featureId + ":" + row.name}
                      onClick={() => onToggleRejection(row.name)}
                    >
                      {t(row.explicitlyRejected ? "Undo reject" : "Reject")}
                    </button>
                  ) : null}
                </span>
              ) : null}
            </li>
          );
        })}
      </ul>
      <div className="cellrow">
        <button
          type="button"
          className="btn"
          data-fkey={context + "vcmp:" + featureId}
          onClick={onCompare}
        >
          <svg className="icon" aria-hidden="true">
            <use href="#i-frame" />
          </svg>
          {t("Compare side by side")}
        </button>
        {canWrite && canClearChoice ? (
          <button type="button" className="linkbtn" onClick={onClearChoice}>
            {t("Clear the choice")}
          </button>
        ) : null}
      </div>
    </>
  );
}
