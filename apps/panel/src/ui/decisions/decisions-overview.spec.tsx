import { renderToStaticMarkup } from "../../test/render-markup";
import { describe, expect, it } from "vitest";
import {
  DecisionsActivity,
  DecisionsTiles,
  type DecisionsActivityItem,
} from "./decisions-overview";

describe("DecisionsTiles", () => {
  it("renders pending counts and the owning panel's navigation affordance", () => {
    const markup = renderToStaticMarkup(
      <div className="dtiles">
        <DecisionsTiles
          t={(text) => text}
          onNavigateToSection={() => {}}
          tiles={[
            {
              id: "suggestions",
              title: "Suggestions to triage",
              count: 2,
              summary: "3 in all",
              targetId: "sec-suggestions",
            },
            {
              id: "questions",
              title: "Open questions",
              count: 0,
              summary: "2 in all",
              targetId: "sec-decisions",
            },
          ]}
        />
      </div>,
    );

    expect(markup).toContain('class="kpi hot"');
    expect(markup).toContain('class="kpi"');
    expect(markup).toContain("Suggestions to triage");
    expect(markup).toContain("Open questions");
    expect(markup).toContain('<b data-i18n-skip="">2</b>');
    expect(markup).toContain('data-i18n-skip=""');
  });
});

describe("DecisionsActivity", () => {
  const activity = (count: number): DecisionsActivityItem[] =>
    Array.from({ length: count }, (_, index) => ({
      id: "feature:" + index,
      title: "Feature " + index,
      summary: "Feature · note",
      byline: "Reviewer · 14 Dec 2026",
      isNew: index === 0,
      onActivate: () => {},
    }));

  it("limits the collapsed feed and exposes the expansion control", () => {
    const markup = renderToStaticMarkup(
      <ul className="qlist">
        <DecisionsActivity
          activity={activity(7)}
          expanded={false}
          emptyMessage="Nothing recorded yet."
          onToggleActivityExpanded={() => {}}
          t={(text) => text}
        />
      </ul>,
    );

    expect(markup.match(/<li>/g)).toHaveLength(6);
    expect(markup).toContain("Feature 0");
    expect(markup).toContain("Feature 4");
    expect(markup).not.toContain("Feature 5");
    expect(markup).toContain('data-fkey="act-all"');
    expect(markup).toContain("Show all 7");
    expect(markup).toContain('class="tag new"');
  });

  it("shows up to forty entries when expanded", () => {
    const markup = renderToStaticMarkup(
      <ul>
        <DecisionsActivity
          activity={activity(45)}
          expanded
          emptyMessage="Nothing recorded yet."
          onToggleActivityExpanded={() => {}}
          t={(text) => text}
        />
      </ul>,
    );

    expect(markup.match(/<li>/g)).toHaveLength(41);
    expect(markup).toContain("Feature 39");
    expect(markup).not.toContain("Feature 40");
    expect(markup).toContain("Show fewer");
  });

  it("renders the host-specific empty state", () => {
    const markup = renderToStaticMarkup(
      <ul>
        <DecisionsActivity
          activity={[]}
          expanded={false}
          emptyMessage="Nothing recorded yet."
          onToggleActivityExpanded={() => {}}
          t={(text) => text}
        />
      </ul>,
    );

    expect(markup).toContain("Nothing recorded yet.");
    expect(markup).toContain('class="who"');
    expect(markup).not.toContain("<button");
  });
});
