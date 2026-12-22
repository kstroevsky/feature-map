export interface FeatureNewsFeature {
  id: string;
  name: string;
  what: string;
  when: string;
}

export interface FeatureNewsCall {
  id: string;
  title: string;
  summary: string;
  byline: string;
  onActivate: () => void;
}

export interface FeatureNewsProps {
  title: string;
  seenAt: string;
  summary: string;
  featureCount: number;
  features: readonly FeatureNewsFeature[];
  calls: readonly FeatureNewsCall[];
  boardsSummary?: string | null;
  removedSummary?: string | null;
  showFeatures: boolean;
  showFeaturesLabel: string;
  markSeenLabel: string;
  whatChangedLabel: string;
  moreFeaturesLabel: string;
  onOpenFeature: (featureId: string) => void;
  onShowFeatures: () => void;
  onMarkSeen: () => void;
  t?: (text: string) => string;
}

const id = (text: string) => text;

/** Present last-visit changes while the host owns their projection and actions. */
export function FeatureNews({
  title,
  seenAt,
  summary,
  featureCount,
  features,
  calls,
  boardsSummary,
  removedSummary,
  showFeatures,
  showFeaturesLabel,
  markSeenLabel,
  whatChangedLabel,
  moreFeaturesLabel,
  onOpenFeature,
  onShowFeatures,
  onMarkSeen,
  t = id,
}: FeatureNewsProps) {
  return (
    <>
      <span className="news-h">
        {t(title)}
        <small>{t(seenAt)}</small>
      </span>
      <span className="news-n">{t(summary)}</span>
      <span className="news-acts">
        {featureCount ? (
          <button
            type="button"
            className="linkbtn"
            aria-pressed={showFeatures}
            data-fkey="news-show"
            onClick={onShowFeatures}
          >
            {t(showFeaturesLabel)}
          </button>
        ) : null}
        <button
          type="button"
          className="linkbtn"
          data-fkey="news-seen"
          onClick={onMarkSeen}
        >
          {t(markSeenLabel)}
        </button>
      </span>
      <details className="news-more">
        <summary>{t(whatChangedLabel)}</summary>
        <ul className="qlist">
          {features.slice(0, 12).map((feature) => (
            <li key={feature.id}>
              <button type="button" onClick={() => onOpenFeature(feature.id)}>
                <span>
                  {feature.name}
                  <small>{t(feature.what)}</small>
                </span>
                <span className="who">{t(feature.when)}</span>
              </button>
            </li>
          ))}
          {features.length > 12 ? (
            <li className="who">{t(moreFeaturesLabel)}</li>
          ) : null}
          {calls.slice(0, 8).map((call) => (
            <li key={call.id}>
              <button type="button" onClick={call.onActivate}>
                <span>
                  {call.title}
                  <small>{t(call.summary)}</small>
                </span>
                <span className="who">{t(call.byline)}</span>
              </button>
            </li>
          ))}
          {boardsSummary ? <li className="who">{t(boardsSummary)}</li> : null}
          {removedSummary ? <li className="who">{t(removedSummary)}</li> : null}
        </ul>
      </details>
    </>
  );
}
