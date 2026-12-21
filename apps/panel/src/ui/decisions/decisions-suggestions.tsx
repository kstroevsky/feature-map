export interface DecisionsSuggestionFilterOption {
  key: string;
  label: string;
  count: number;
}

export interface DecisionsSuggestionFeatureChip {
  id: string;
  name: string;
}

export interface DecisionsSuggestionPhaseBadge {
  className: string;
  text: string;
}

export interface DecisionsSuggestionRow {
  id: string;
  kind: string;
  title: string;
  subtext: string;
  features: readonly DecisionsSuggestionFeatureChip[];
  problem: string;
  proposal: string;
  phaseBadge: DecisionsSuggestionPhaseBadge | null;
  status: string;
  whoLine: string | null;
}

export interface DecisionsSuggestionFilterProps {
  options: readonly DecisionsSuggestionFilterOption[];
  activeFilter: string;
  onSelectFilter: (filterKey: string) => void;
  t: (text: string) => string;
}

export interface DecisionsSuggestionTableProps {
  rows: readonly DecisionsSuggestionRow[];
  activeFilter: string;
  canWrite: boolean;
  onSelectAddFeature: (suggestionId: string) => void;
  onOpenFeature: (featureId: string) => void;
  onSetStatus: (suggestionId: string, status: string) => void;
  t: (text: string) => string;
}

const TRIAGE_OPTIONS = [
  { key: "accepted", label: "Accept" },
  { key: "later", label: "Later" },
  { key: "rejected", label: "Reject" },
] as const;

/** Suggestion triage filter bar for the Decisions view. */
export function DecisionsSuggestionFilter({
  options,
  activeFilter,
  onSelectFilter,
  t,
}: DecisionsSuggestionFilterProps) {
  return (
    <>
      {options.map((option) => (
        <button
          key={option.key}
          type="button"
          className="fbtn"
          aria-pressed={activeFilter === option.key}
          data-fkey={`sf:${option.key}`}
          data-decisions-suggestions-island=""
          data-i18n-skip=""
          onClick={() => onSelectFilter(option.key)}
        >
          {t(option.label)}
          <span className="n">{option.count}</span>
        </button>
      ))}
    </>
  );
}

/** Suggestion triage rows for the Decisions view; persistence stays in the host controller. */
export function DecisionsSuggestionTableBody({
  rows,
  activeFilter,
  canWrite,
  onSelectAddFeature,
  onOpenFeature,
  onSetStatus,
  t,
}: DecisionsSuggestionTableProps) {
  if (!rows.length) {
    return (
      <tr data-decisions-suggestions-island="">
        <td colSpan={5} className="t" data-i18n-skip="">
          {t(
            activeFilter === "untriaged"
              ? "Nothing waiting: every suggestion has a call."
              : "None here.",
          )}
        </td>
      </tr>
    );
  }

  return (
    <>
      {rows.map((row) => (
        <tr
          key={row.id}
          id={`s-${row.id}`}
          className={row.status === "rejected" ? "done" : undefined}
          data-decisions-suggestions-island=""
          data-i18n-skip=""
        >
          <td>
            {row.kind === "add" ? (
              <>
                <button
                  type="button"
                  className="linkbtn tt"
                  onClick={() => onSelectAddFeature(row.id)}
                >
                  {row.title}
                </button>
                <span className="sub">{t(row.subtext)}</span>
              </>
            ) : (
              <>
                <span className="tt">{row.title}</span>
                <span className="sub">{t(row.subtext)}</span>
                <div className="fchips">
                  {row.features.map((feature, index) => (
                    <button
                      key={`${feature.id}:${index}`}
                      type="button"
                      className="fchip"
                      data-fkey={`fc:${feature.id}`}
                      onClick={() => onOpenFeature(feature.id)}
                    >
                      {feature.name}
                    </button>
                  ))}
                </div>
              </>
            )}
          </td>
          <td className="t">{row.problem}</td>
          <td className="t">{row.proposal}</td>
          <td>
            {row.phaseBadge ? (
              <span className={row.phaseBadge.className}>
                {t(row.phaseBadge.text)}
              </span>
            ) : null}
          </td>
          <td>
            <div
              className="seg"
              role="group"
              aria-label={t(`Your call on ${row.title}`)}
            >
              {TRIAGE_OPTIONS.map((option) => {
                const pressed = row.status === option.key;
                return (
                  <button
                    key={option.key}
                    type="button"
                    aria-pressed={pressed}
                    disabled={!canWrite}
                    data-fkey={`st:${row.id}:${option.key}`}
                    onClick={() =>
                      onSetStatus(row.id, pressed ? "" : option.key)
                    }
                  >
                    {t(option.label)}
                  </button>
                );
              })}
            </div>
            {row.whoLine ? <span className="who">{t(row.whoLine)}</span> : null}
          </td>
        </tr>
      ))}
    </>
  );
}
