import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  FeatureNews,
  FeatureNewsBadge,
  type FeatureNewsProps,
} from "./feature-news";

const props: FeatureNewsProps = {
  title: "New since your last visit",
  seenAt: "14 Dec 2026",
  summary:
    "2 features changed · 1 removed · 1 board updated · 1 call by others",
  featureCount: 2,
  features: [
    {
      id: "report-export",
      name: "Export report",
      what: "changed on the design; edited in the list",
      when: "15 Dec",
    },
  ],
  calls: [
    {
      id: "decision-1",
      title: "Export format question",
      summary: "Question · open",
      byline: "Reviewer · 15 Dec",
      onActivate: () => {},
    },
  ],
  boardsSummary: "Boards updated: Summary (new), Archive (+2 / −1).",
  removedSummary: "Removed from the list: Legacy export.",
  showFeatures: false,
  showFeaturesLabel: "Show these features",
  markSeenLabel: "Mark as seen",
  whatChangedLabel: "What changed",
  moreFeaturesLabel: "and 1 more: Show these features lists them all.",
  onOpenFeature: () => {},
  onShowFeatures: () => {},
  onMarkSeen: () => {},
};

describe("FeatureNews React presentation", () => {
  it("renders the last-visit summary, feature and activity entries", () => {
    const markup = renderToStaticMarkup(<FeatureNews {...props} />);

    expect(markup).toContain('class="news-h"');
    expect(markup).toContain("New since your last visit");
    expect(markup).toContain('aria-pressed="false"');
    expect(markup).toContain('data-fkey="news-show"');
    expect(markup).toContain('data-fkey="news-seen"');
    expect(markup).toContain('class="news-more"');
    expect(markup).toContain("Export report");
    expect(markup).toContain("changed on the design; edited in the list");
    expect(markup).toContain("Export format question");
    expect(markup).toContain("Reviewer · 15 Dec");
    expect(markup).toContain(
      "Boards updated: Summary (new), Archive (+2 / −1).",
    );
    expect(markup).toContain("Removed from the list: Legacy export.");
  });

  it("limits visible entries and omits the feature filter when no features changed", () => {
    const features = Array.from({ length: 13 }, (_, index) => ({
      id: `feature-${index}`,
      name: `Feature ${index}`,
      what: "changed",
      when: "15 Dec",
    }));
    const markup = renderToStaticMarkup(
      <FeatureNews
        {...props}
        featureCount={0}
        features={features}
        calls={[]}
        boardsSummary={null}
        removedSummary={null}
      />,
    );

    expect(markup).not.toContain('data-fkey="news-show"');
    expect(markup).toContain("Feature 11");
    expect(markup).toContain("and 1 more: Show these features lists them all.");
    expect(markup).not.toContain("Feature 12</span>");
  });

  it("renders a count only when feature changes exist", () => {
    expect(renderToStaticMarkup(<FeatureNewsBadge count={3} />)).toBe("3");
    expect(renderToStaticMarkup(<FeatureNewsBadge count={0} />)).toBe("");
  });
});
