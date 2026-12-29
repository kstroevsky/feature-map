export interface FeatureKpisPhaseOption {
  id: string;
  label: string;
  title: string;
}

export interface FeatureKpisBlocker {
  key: string;
  label: string;
  count: number;
  active: boolean;
  disabled: boolean;
}

/** How much of the phase the app already has; the readiness beside it is then about what is left. */
export interface FeatureKpisApp {
  inApp: number;
  /** The part of `inApp` someone confirmed. */
  confirmed: number;
  total: number;
  active: boolean;
  parts: readonly FeatureKpisBlocker[];
}

export interface FeatureKpisProps {
  app?: FeatureKpisApp | null;
  onToggleApp?: () => void;
  phaseOptions: readonly FeatureKpisPhaseOption[];
  selectedPhase: string;
  phaseTitle: string;
  ready: number;
  total: number;
  readyText: string;
  readyActive: boolean;
  blockers: readonly FeatureKpisBlocker[];
  flowSummary: { agreed: number; total: number } | null;
  onSelectPhase: (phaseId: string) => void;
  onToggleReady: () => void;
  onToggleBlocker: (key: string) => void;
  onOpenFlows: () => void;
  t?: (text: string) => string;
}

const id = (text: string) => text;

const percent = (part: number, total: number) =>
  `${total ? (part / total) * 100 : 0}%`;

export function FeatureKpis({
  app = null,
  onToggleApp,
  phaseOptions,
  selectedPhase,
  phaseTitle,
  ready,
  total,
  readyText,
  readyActive,
  blockers,
  flowSummary,
  onSelectPhase,
  onToggleReady,
  onToggleBlocker,
  onOpenFlows,
  t = id,
}: FeatureKpisProps) {
  const chip = (item: FeatureKpisBlocker) => (
    <button
      key={item.key}
      type="button"
      className={"rd-chip" + (item.count ? "" : " zero")}
      aria-pressed={item.active}
      disabled={item.disabled}
      data-fkey={`rc:${item.key}`}
      onClick={() => onToggleBlocker(item.key)}
    >
      <b>{item.count}</b> {t(item.label)}
    </button>
  );

  return (
    <>
      <div className="seg rd-seg" role="group" aria-label={t("Phase to check")}>
        {phaseOptions.map((phase) => (
          <button
            key={phase.id}
            type="button"
            aria-pressed={phase.id === selectedPhase}
            data-fkey={`rp:${phase.id}`}
            title={t(phase.title)}
            onClick={() => onSelectPhase(phase.id)}
          >
            {t(phase.label)}
          </button>
        ))}
      </div>
      {app ? (
        <>
          <button
            type="button"
            className="rd-main"
            aria-pressed={app.active}
            data-fkey="rd-app"
            onClick={onToggleApp}
          >
            <span className="k">{t(phaseTitle)}</span>
            <span className="rd-num">
              <b>{app.confirmed}</b>
              {t(` of ${app.total} confirmed in the app`)}
            </span>
            <span className="rd-bar" aria-hidden="true">
              <i style={{ width: percent(app.confirmed, app.total) }} />
              <i
                className="found"
                style={{ width: percent(app.inApp - app.confirmed, app.total) }}
              />
            </span>
          </button>
          <div
            className="rd-chips in-app"
            role="group"
            aria-label={t("How far the app is")}
          >
            {app.parts.map(chip)}
          </div>
        </>
      ) : null}
      {app && !total ? null : (
        <button
          type="button"
          className={app ? "rd-chip" : "rd-main"}
          aria-pressed={readyActive}
          data-fkey="rd-main"
          onClick={onToggleReady}
        >
          {app ? (
            <>
              <b>{t(`${ready} of ${total} left`)}</b> {t(readyText)}
            </>
          ) : (
            <>
              <span className="k">{t(phaseTitle)}</span>
              <span className="rd-num">
                <b>{ready}</b>
                {t(` of ${total} ${t(readyText)}`)}
              </span>
              <span className="rd-bar" aria-hidden="true">
                <i style={{ width: percent(ready, total) }} />
              </span>
            </>
          )}
        </button>
      )}
      <div
        className="rd-chips"
        role="group"
        aria-label={t("What blocks the rest")}
      >
        {blockers.map(chip)}
      </div>
      {flowSummary ? (
        <button type="button" className="rd-chip" onClick={onOpenFlows}>
          <b>{t(`${flowSummary.agreed} of ${flowSummary.total}`)}</b>{" "}
          {t(flowSummary.total === 1 ? "flow agreed" : "flows agreed")}
        </button>
      ) : null}
    </>
  );
}
