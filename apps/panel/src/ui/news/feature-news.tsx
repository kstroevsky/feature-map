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
}

export function FeatureNewsBadge({ count }: { count: number }) {
  return count ? <>{count}</> : null;
}

/** Present last-visit changes while the legacy host owns their projection and actions. */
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
}: FeatureNewsProps) {
  return (
    <>
      <span className="news-h">
        {title}
        <small>{seenAt}</small>
      </span>
      <span className="news-n">{summary}</span>
      <span className="news-acts">
        {featureCount ? (
          <button
            type="button"
            className="linkbtn"
            aria-pressed={showFeatures}
            data-fkey="news-show"
            onClick={onShowFeatures}
          >
            {showFeaturesLabel}
          </button>
        ) : null}
        <button
          type="button"
          className="linkbtn"
          data-fkey="news-seen"
          onClick={onMarkSeen}
        >
          {markSeenLabel}
        </button>
      </span>
      <details className="news-more">
        <summary>{whatChangedLabel}</summary>
        <ul className="qlist">
          {features.slice(0, 12).map((feature) => (
            <li key={feature.id}>
              <button type="button" onClick={() => onOpenFeature(feature.id)}>
                <span>
                  {feature.name}
                  <small>{feature.what}</small>
                </span>
                <span className="who">{feature.when}</span>
              </button>
            </li>
          ))}
          {features.length > 12 ? (
            <li className="who">{moreFeaturesLabel}</li>
          ) : null}
          {calls.slice(0, 8).map((call) => (
            <li key={call.id}>
              <button type="button" onClick={call.onActivate}>
                <span>
                  {call.title}
                  <small>{call.summary}</small>
                </span>
                <span className="who">{call.byline}</span>
              </button>
            </li>
          ))}
          {boardsSummary ? <li className="who">{boardsSummary}</li> : null}
          {removedSummary ? <li className="who">{removedSummary}</li> : null}
        </ul>
      </details>
    </>
  );
}
