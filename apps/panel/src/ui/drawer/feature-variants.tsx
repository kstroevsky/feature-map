import { SvgIcon } from "../shared/feature-badges";
import { DisclosureNoteSlot } from "../shared/review-controls";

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
  whyNote?: {
    value: string;
    open: boolean;
    featureName: string;
    onOpen: () => void;
    onSave: (value: string) => boolean;
  };
  statusLine?: string | null;
  goneRejected?: string | null;
  goneOpen?: string | null;
  readOnlyMessage?: string | null;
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
  whyNote,
  statusLine,
  goneRejected,
  goneOpen,
  readOnlyMessage,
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
                data-fkey={context + "vo:" + featureId + ":" + row.name}
                onClick={() => onOpenVariant(row.name)}
              >
                <SvgIcon name={row.hasSteps ? "i-play" : "i-frame"} />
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
          <SvgIcon name="i-frame" />
          {t("Compare side by side")}
        </button>
        {canWrite && canClearChoice ? (
          <button
            type="button"
            className="linkbtn"
            data-fkey={context + "vclr:" + featureId}
            onClick={onClearChoice}
          >
            {t("Clear the choice")}
          </button>
        ) : null}
      </div>
      {whyNote ? (
        <DisclosureNoteSlot
          key={"vari:" + featureId}
          noteKey={"vari:" + featureId}
          value={whyNote.value}
          open={whyNote.open}
          canWrite={canWrite}
          placeholder={t(
            "Why this way: what it does better, what to take from the others",
          )}
          label={t("Why, for " + whyNote.featureName)}
          cta={t("Write why")}
          onOpen={whyNote.onOpen}
          onSave={whyNote.onSave}
        />
      ) : null}
      {statusLine ? <p className="who">{t(statusLine)}</p> : null}
      {goneRejected ? <p className="who">{t(goneRejected)}</p> : null}
      {goneOpen ? (
        <div className="note-box">
          <SvgIcon name="i-gap" />
          <span>
            <b>{t("Left the design without a choice: ")}</b>
            {t(goneOpen)}
          </span>
        </div>
      ) : null}
      {readOnlyMessage ? <p className="ro-note">{t(readOnlyMessage)}</p> : null}
    </>
  );
}
