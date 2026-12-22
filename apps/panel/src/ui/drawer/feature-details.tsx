import { SvgIcon } from "../shared/feature-badges";

export interface FeatureDrawerPhaseView {
  className: string;
  title: string;
  label: string;
  inferred?: boolean;
  inferredTitle?: string;
}

export interface FeatureDrawerPlatformView {
  name: string;
  state: string;
  marker: string;
  title: string;
}

export interface FeatureDrawerStatusView {
  className: string;
  label: string;
  title: string;
  platforms: readonly FeatureDrawerPlatformView[];
  gap?: { title: string; label: string } | null;
}

export interface FeatureDrawerCheckView {
  platform: string;
  state: string;
  marker: string;
  detail: string;
}

export interface FeatureDrawerProvenanceView {
  confirmed: boolean;
  source: string;
  draftSource: string;
  confirmedBy?: string;
  confirmedAt?: string;
}

export interface FeatureDrawerParityView {
  state: "different" | "same";
  note?: string;
  reference?: string;
}

export interface FeatureDrawerIssueView {
  number: number | string;
  title: string;
  state: "open" | "closed";
  url?: string | null;
}

export interface FeatureDrawerDetailsProps {
  featureId: string;
  featureName: string;
  phase: FeatureDrawerPhaseView;
  status: FeatureDrawerStatusView;
  priority?: { className: string; label: string } | null;
  description?: string;
  provenance: FeatureDrawerProvenanceView;
  checks: readonly FeatureDrawerCheckView[];
  parity?: FeatureDrawerParityView | null;
  issues: readonly FeatureDrawerIssueView[];
  canWrite: boolean;
  onConfirm: () => void;
  onUndoConfirmation: () => void;
  t: (text: string) => string;
}

/** Present feature details while the legacy panel owns confirmation commands and saved state. */
export function FeatureDrawerDetails({
  featureId,
  featureName,
  phase,
  status,
  priority,
  description,
  provenance,
  checks,
  parity,
  issues,
  canWrite,
  onConfirm,
  onUndoConfirmation,
  t,
}: FeatureDrawerDetailsProps) {
  return (
    <>
      <h2 className="dr-title" tabIndex={-1}>
        {t(featureName)}
      </h2>
      <div className="dr-pills">
        <span className="cellrow">
          <span className={phase.className} title={t(phase.title)}>
            {t(phase.label)}
          </span>
          {phase.inferred ? (
            <span
              className="mk"
              title={t(phase.inferredTitle || "inferred")}
              aria-label={t("inferred")}
            />
          ) : null}
        </span>
        <span className="cellrow">
          <span className={`st ${status.className}`} title={t(status.title)}>
            {t(status.label)}
          </span>
          {status.platforms.map((platform) => (
            <span
              key={platform.name}
              className={`plat ${platform.state}`}
              title={t(platform.title)}
              aria-label={t(platform.title)}
            >
              {t(platform.name)} {platform.marker}
            </span>
          ))}
          {status.gap ? (
            <span
              className="gap"
              title={t(status.gap.title)}
              aria-label={t(status.gap.label)}
            >
              <SvgIcon name="i-gap" />
            </span>
          ) : null}
        </span>
        {priority ? (
          <span className={`prio-t ${priority.className}`}>
            {t(priority.label)}
          </span>
        ) : null}
      </div>
      {description ? <p className="dr-desc">{t(description)}</p> : null}
      <p className={`who prov${provenance.confirmed ? "" : " draft"}`}>
        {provenance.confirmed ? (
          <>
            {t(
              "Status from " +
                provenance.source +
                ". Confirmed" +
                (provenance.confirmedBy
                  ? " by " + provenance.confirmedBy
                  : "") +
                (provenance.confirmedAt ? " · " + provenance.confirmedAt : "") +
                ". ",
            )}
            {canWrite ? (
              <button
                type="button"
                className="linkbtn"
                data-fkey={`unconfirm:${featureId}`}
                onClick={onUndoConfirmation}
              >
                {t("Undo")}
              </button>
            ) : null}
          </>
        ) : (
          <>
            <span className="tag draftmark">{t("Drafted by Claude")}</span>
            {t(
              " from " +
                provenance.draftSource +
                ". Status from " +
                provenance.source +
                ". ",
            )}
            {canWrite ? (
              <button
                type="button"
                className="linkbtn"
                data-fkey={`confirm:${featureId}`}
                onClick={onConfirm}
              >
                {t("Confirm")}
              </button>
            ) : null}
          </>
        )}
      </p>
      {checks.length ? (
        <ul className="plat-list" aria-label={t("Checked in the running app")}>
          {checks.map((check) => (
            <li key={check.platform}>
              <span className={`plat ${check.state}`}>
                {t(check.platform)} {check.marker}
              </span>{" "}
              {t(check.detail)}
            </li>
          ))}
        </ul>
      ) : null}
      {parity ? (
        <div className="note-box news-box">
          <SvgIcon name="i-frame" />
          <span>
            {parity.state === "different" ? (
              <>
                <b>{t("Intentionally different from the original. ")}</b>
                {parity.note ? t(parity.note) : ""}
                {parity.reference ? (
                  <span className="who">
                    {t(" The original: ")}
                    {t(parity.reference)}
                  </span>
                ) : null}
              </>
            ) : (
              <>
                <b>{t("As in the original: ")}</b>
                {parity.reference ? t(parity.reference) : ""}
              </>
            )}
          </span>
        </div>
      ) : null}
      {issues.length ? (
        <ul className="plat-list" aria-label={t("Issues")}>
          {issues.map((issue) => (
            <li key={String(issue.number)}>
              <span
                className={`plat ${issue.state === "open" ? "fails" : "works"}`}
              >
                {t(issue.state)}
              </span>{" "}
              {issue.url ? (
                <a
                  href={issue.url}
                  target="_blank"
                  rel="noopener"
                  data-fkey={"dr-issue:" + issue.number}
                >
                  #{issue.number} {t(issue.title)}
                </a>
              ) : (
                `#${issue.number} ${t(issue.title)}`
              )}
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}
