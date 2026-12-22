import { renderToStaticMarkup } from "../../test/render-markup";
import { describe, expect, it } from "vitest";
import { FeatureQueue, type FeatureQueueProps } from "./feature-queue";

const props: FeatureQueueProps = {
  items: [
    {
      id: "report-export",
      name: "Export report",
      area: "Reports",
      condition: "drawn",
      conditionLabel: "Designed",
    },
    {
      id: "breadcrumbs",
      name: "Workspace navigation",
      area: "Navigation",
      condition: "live",
      conditionLabel: "Working",
    },
  ],
  canWrite: true,
  peekedId: "breadcrumbs",
  onOpen: () => {},
  onMove: () => {},
  onRemove: () => {},
  onDragStart: () => {},
  onDragEnd: () => {},
  onDropBefore: () => {},
};

describe("Feature queue React presentation", () => {
  it("preserves queue order, feature actions and drag affordances", () => {
    const markup = renderToStaticMarkup(<FeatureQueue {...props} />);

    expect(markup).toContain('class="g-q-h"');
    expect(markup).toContain('class="mono muted">2</span>');
    expect(markup).toContain('draggable="true" data-id="report-export"');
    expect(markup).toContain('class="g-sw c-drawn"');
    expect(markup).toContain('data-fkey="q:report-export"');
    expect(markup).toMatch(/aria-label="Up: Export report"[^>]*disabled=""/);
    expect(markup).toMatch(
      /aria-label="Down: Workspace navigation"[^>]*disabled=""/,
    );
    expect(markup).toContain('class="is-peek"');
    expect(markup).toContain(
      'aria-label="Take out of your queue: Workspace navigation"',
    );
  });

  it("renders the empty state and omits drag support when read-only", () => {
    const empty = renderToStaticMarkup(<FeatureQueue {...props} items={[]} />);
    const readOnly = renderToStaticMarkup(
      <FeatureQueue {...props} canWrite={false} />,
    );

    expect(empty).toContain('class="g-q-empty"');
    expect(empty).toContain("Nothing here yet.");
    expect(empty).not.toContain("<ol");
    expect(readOnly).not.toContain('draggable="true"');
    expect(readOnly).toContain('data-id="report-export"');
  });
});
