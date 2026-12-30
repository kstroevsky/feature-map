import { renderToStaticMarkup } from "../../test/render-markup";
import { describe, expect, it } from "vitest";
import { FeatureStatusBadge } from "../shared/feature-badges";
import { DecisionsCardList, type DecisionsCardItem } from "./decisions-cards";

describe("DecisionsCardList", () => {
  const questionCard: DecisionsCardItem = {
    id: "q-format",
    kind: "dec",
    heading: "Which export format is default?",
    isOpen: true,
    status: "open",
    statusBadge: "Open",
    assumption: "CSV",
    why: "Compatibility with spreadsheets",
    features: [
      { id: "report-export", name: "Export report" },
      { id: "report-export", name: "Export report" },
    ],
    whoLine: null,
    noteText: "",
    noteOpen: false,
  };

  const conflictCard: DecisionsCardItem = {
    id: "c-overlap",
    kind: "conf",
    heading: "Two export buttons overlap",
    isOpen: false,
    status: "resolved",
    statusBadge: "Resolved",
    quote: "Download CSV now",
    where: "Header toolbar",
    recommendation: "Keep the single Export menu.",
    dependsOn: { id: "q-format", question: "Which export format is default?" },
    suggestion: { id: "sug-1", title: "Merge export controls" },
    features: [{ id: "report-export", name: "Export report" }],
    whoLine: "Resolved by Reviewer · 21 Dec 2026",
    noteText: "Kept one primary button.",
    noteOpen: true,
  };

  const render = (card: DecisionsCardItem, canWrite = true) =>
    renderToStaticMarkup(
      <DecisionsCardList
        cards={[card]}
        designsAssumeLabel="The designs assume"
        canWrite={canWrite}
        onOpenFeature={() => {}}
        onShowDecision={() => {}}
        onShowSuggestion={() => {}}
        onSetStatus={() => {}}
        onAccept={() => {}}
        onOpenNote={() => {}}
        onSaveNote={() => {}}
        t={(text) => text}
      />,
    );
  const ACCEPT = 'data-fkey="ar:q-format"';

  it("shows a question's recommended answer with a button that accepts it", () => {
    const html = render({ ...questionCard, recommendation: "CSV, for now" });
    expect(html).toContain("<dt>Recommendation</dt><dd>CSV, for now");
    expect(html).toContain(ACCEPT);
    expect(render(questionCard)).not.toContain("Recommendation");
    expect(render(questionCard)).not.toContain(ACCEPT);
  });

  it("offers to accept only where that would not replace an answer", () => {
    const card = { ...questionCard, recommendation: "CSV, for now" };
    expect(render(card, false)).not.toContain(ACCEPT);
    expect(render({ ...card, noteText: "PDF" })).not.toContain(ACCEPT);
    expect(render({ ...card, noteOpen: true })).not.toContain(ACCEPT);
    expect(
      render({ ...card, isOpen: false, status: "decided", noteOpen: true }),
    ).not.toContain(ACCEPT);
  });

  it("offers a conflict's recommendation the same way", () => {
    expect(
      render({
        ...conflictCard,
        isOpen: true,
        status: "open",
        noteText: "",
        noteOpen: false,
      }),
    ).toContain('data-fkey="ar:c-overlap"');
  });

  it("renders open question cards with C6 hooks, CTA button, and read-only note", () => {
    const writable = renderToStaticMarkup(
      <div className="dgrid">
        <DecisionsCardList
          cards={[questionCard]}
          designsAssumeLabel="The designs assume"
          canWrite
          onOpenFeature={() => {}}
          onShowDecision={() => {}}
          onShowSuggestion={() => {}}
          onSetStatus={() => {}}
          onAccept={() => {}}
          onOpenNote={() => {}}
          onSaveNote={() => {}}
          t={(text) => (text === "Open" ? "Открыто" : text)}
        />
      </div>,
    );

    expect(writable).toContain('id="d-q-format"');
    expect(writable).toContain('data-decisions-cards-island=""');
    expect(writable).toContain('data-i18n-skip=""');
    expect(writable).toContain("Открыто");
    expect(writable).toContain("The designs assume");
    expect(writable).toContain("CSV");
    expect(writable).toContain('data-fkey="fc:report-export"');
    expect(writable).toContain('data-fkey="ds:q-format:open"');
    expect(writable).toContain('data-fkey="ds:q-format:decided"');
    expect(writable).toContain('data-fkey="an:dec:q-format"');
    expect(writable).toContain("Write the decision");

    const readOnly = renderToStaticMarkup(
      <div className="dgrid">
        <DecisionsCardList
          cards={[questionCard]}
          designsAssumeLabel="The designs assume"
          canWrite={false}
          onOpenFeature={() => {}}
          onShowDecision={() => {}}
          onShowSuggestion={() => {}}
          onSetStatus={() => {}}
          onAccept={() => {}}
          onOpenNote={() => {}}
          onSaveNote={() => {}}
          t={(text) => text}
        />
      </div>,
    );
    expect(readOnly).toContain("disabled");
    expect(readOnly).not.toContain('data-fkey="an:dec:q-format"');
  });

  it("renders conflict cards with quote, dependency links, done badge, and open textarea", () => {
    const markup = renderToStaticMarkup(
      <div className="dgrid">
        <DecisionsCardList
          cards={[conflictCard]}
          designsAssumeLabel="The designs assume"
          canWrite
          onOpenFeature={() => {}}
          onShowDecision={() => {}}
          onShowSuggestion={() => {}}
          onSetStatus={() => {}}
          onAccept={() => {}}
          onOpenNote={() => {}}
          onSaveNote={() => {}}
          t={(text) => text}
        />
      </div>,
    );

    expect(markup).toContain('id="d-c-overlap"');
    expect(markup).toContain('class="sts done"');
    expect(markup).toContain('<dd class="q">Download CSV now</dd>');
    expect(markup).toContain("Header toolbar");
    expect(markup).toContain("Depends on");
    expect(markup).toContain("Which export format is default?");
    expect(markup).toContain("Suggestion");
    expect(markup).toContain("Merge export controls");
    expect(markup).toContain('data-fkey="ds:c-overlap:resolved"');
    expect(markup).toContain('aria-pressed="true"');
    expect(markup).toContain("Resolved by Reviewer · 21 Dec 2026");
    expect(markup).toContain('data-fkey="ta:dec:c-overlap"');
    expect(markup).toContain("Kept one primary button.");
  });

  it("omits title attribute on suggested FeatureStatusBadge while preserving it on quality", () => {
    const suggested = renderToStaticMarkup(
      <FeatureStatusBadge
        status={{
          kind: "suggested",
          className: "st none",
          text: "Suggested",
          title: "Should not render on suggested",
        }}
      />,
    );
    const quality = renderToStaticMarkup(
      <FeatureStatusBadge
        status={{
          kind: "quality",
          className: "st qual",
          text: "Quality",
          title: "Quality explanation",
        }}
      />,
    );
    const roadmapSuggested = renderToStaticMarkup(
      <FeatureStatusBadge
        suggestedTitle
        status={{
          kind: "suggested",
          className: "st none",
          text: "Suggested",
          title: "Roadmap tooltip",
        }}
      />,
    );
    expect(suggested).toBe('<span class="st none">Suggested</span>');
    expect(roadmapSuggested).toBe(
      '<span class="st none" title="Roadmap tooltip">Suggested</span>',
    );
    expect(quality).toBe(
      '<span class="st qual" title="Quality explanation">Quality</span>',
    );
  });
});
