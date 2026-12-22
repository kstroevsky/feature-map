export interface FeaturePlanPriorityOption {
  k: string;
  t: string;
  clear?: boolean;
}

export interface FeaturePlanPhaseOption {
  k: string;
  t: string;
}

export interface FeaturePlanControlsProps {
  featureName: string;
  priority: string;
  priorityOptions: readonly FeaturePlanPriorityOption[];
  phase: string;
  phaseOptions: readonly FeaturePlanPhaseOption[];
  phaseSource: string;
  phaseFrom: string;
  phaseInferred: boolean;
  canWrite: boolean;
  onChange: (field: "priority" | "phase", value: string) => void;
  t: (text: string) => string;
}

/** The editable priority and phase controls for a feature's drawer plan. */
export function FeaturePlanControls({
  featureName,
  priority,
  priorityOptions,
  phase,
  phaseOptions,
  phaseSource,
  phaseFrom,
  phaseInferred,
  canWrite,
  onChange,
  t,
}: FeaturePlanControlsProps) {
  return (
    <>
      <span className="l">{t("Priority")}</span>
      <div
        className="seg"
        role="group"
        aria-label={t("Priority for " + featureName)}
      >
        {priorityOptions.map((option) => (
          <button
            key={option.k}
            type="button"
            aria-pressed={priority === option.k}
            disabled={!canWrite}
            data-fkey={"dr-prio:" + option.k}
            onClick={() =>
              onChange(
                "priority",
                priority === option.k && option.clear !== false ? "" : option.k,
              )
            }
          >
            {t(option.t)}
          </button>
        ))}
      </div>
      <label htmlFor="dr-phase">{t("Phase")}</label>
      <select
        className="ctl"
        id="dr-phase"
        data-fkey="dr-phase"
        disabled={!canWrite}
        value={phase}
        onChange={(event) => onChange("phase", event.currentTarget.value)}
      >
        {phaseOptions.map((option) => {
          const suffix =
            option.k === phaseSource
              ? " " +
                t(
                  phaseFrom === "app"
                    ? " (in the app)"
                    : phaseInferred
                      ? " (roadmap, inferred)"
                      : " (roadmap)",
                ).trim()
              : "";
          return (
            <option key={option.k} value={option.k}>
              {t(option.t) + suffix}
            </option>
          );
        })}
      </select>
    </>
  );
}
