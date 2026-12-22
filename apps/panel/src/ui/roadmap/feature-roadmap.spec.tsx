import { renderToStaticMarkup } from "../../test/render-markup";
import { describe, expect, it } from "vitest";
import {
  FeatureRoadmap,
  type FeatureRoadmapColumn,
  type FeatureRoadmapRow,
} from "./feature-roadmap";

const feature: FeatureRoadmapRow = {
  id: "report-export",
  kind: "feature",
  name: "Export report",
  area: "Reports",
  inferredTitle: "Phase inferred from the existing app",
  movedTitle: "Moved by you from Later",
  status: {
    kind: "status",
    className: "st drawn",
    text: "Drawn",
    title: "Drawn in the design",
  },
  design: {
    kind: "bound",
    className: "dbtn",
    text: "1 outlined",
    ariaLabel: "Show Export report on the design",
    dataFkey: "d:report-export",
    icon: "i-frame",
  },
  priority: { className: "prio-t high", text: "High" },
  flags: [
    {
      id: "ready",
      className: "flag ok",
      title: "Ready to build",
      icon: "i-check",
    },
  ],
};

const columns: FeatureRoadmapColumn[] = [
  {
    id: "ready",
    title: "Ready",
    summary: "Ready to build",
    ariaLabel: "Ready, 1 feature",
    emptyText: "Nothing here with these filters.",
    rows: [feature],
    statusCounts: { live: 0, clickable: 0, drawn: 1 },
  },
  {
    id: "later",
    title: "Later",
    summary: "Planned for later",
    ariaLabel: "Later, 0 features",
    emptyText: "Nothing here with these filters.",
    rows: [],
    statusCounts: { live: 0, clickable: 0, drawn: 0 },
  },
];

const noop = () => {};

function renderRoadmap(canWrite: boolean) {
  return renderToStaticMarkup(
    <FeatureRoadmap
      columns={columns}
      selectedFeatureId="report-export"
      canWrite={canWrite}
      onOpenFeature={noop}
      onOpenDesign={noop}
      onMoveFeature={noop}
    />,
  );
}

describe("Feature Roadmap React presentation", () => {
  it("renders phase columns, feature metadata, selection and empty states", () => {
    const markup = renderRoadmap(true);

    expect(markup).toContain('data-phase-id="ready"');
    expect(markup).toContain('data-react-feature-roadmap=""');
    expect(markup).toContain('aria-label="Ready, 1 feature"');
    expect(markup).toContain('aria-current="true"');
    expect(markup).toContain('data-fkey="r:report-export"');
    expect(markup).toContain('data-fkey="d:report-export"');
    expect(markup).toContain("Export report");
    expect(markup).toContain("Reports");
    expect(markup).toContain("Moved by you from Later");
    expect(markup).toContain("High");
    expect(markup).toContain('class="flag ok"');
    expect(markup).toContain("Nothing here with these filters.");
  });

  it("exposes keyboard movement and drag targets when editing is allowed", () => {
    const markup = renderRoadmap(true);

    expect(markup).toContain('draggable="true"');
    expect(markup).toContain(
      'aria-keyshortcuts="Space ArrowLeft ArrowRight Enter Escape"',
    );
    expect(markup).toContain('aria-live="polite"');
    expect(markup).toContain("choose a phase");
  });

  it("keeps cards read-only when the host denies writes", () => {
    const markup = renderRoadmap(false);

    expect(markup).not.toContain('draggable="true"');
    expect(markup).not.toContain("aria-keyshortcuts");
  });
});
