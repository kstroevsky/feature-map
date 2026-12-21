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

export interface FeatureKpisProps {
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

export function FeatureKpis({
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
  const progress = total ? (ready / total) * 100 : 0;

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
      <button
        type="button"
        className="rd-main"
        aria-pressed={readyActive}
        data-fkey="rd-main"
        onClick={onToggleReady}
      >
        <span className="k">{t(phaseTitle)}</span>
        <span className="rd-num">
          <b>{ready}</b>
          {t(` of ${total} ${t(readyText)}`)}
        </span>
        <span className="rd-bar" aria-hidden="true">
          <i style={{ width: `${progress}%` }} />
        </span>
      </button>
      <div
        className="rd-chips"
        role="group"
        aria-label={t("What blocks the rest")}
      >
        {blockers.map((blocker) => (
          <button
            key={blocker.key}
            type="button"
            className={"rd-chip" + (blocker.count ? "" : " zero")}
            aria-pressed={blocker.active}
            disabled={blocker.disabled}
            data-fkey={`rc:${blocker.key}`}
            onClick={() => onToggleBlocker(blocker.key)}
          >
            <b>{blocker.count}</b> {t(blocker.label)}
          </button>
        ))}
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
