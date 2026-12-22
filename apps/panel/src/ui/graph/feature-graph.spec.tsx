import { renderToStaticMarkup } from "../../test/render-markup";
import { describe, expect, it } from "vitest";
import { FeatureGraph, type FeatureGraphProps } from "./feature-graph";

const graph: FeatureGraphProps = {
  areas: [
    {
      id: "Reports",
      name: "Reports",
      x: 10,
      y: 20,
      radius: 32,
      ringRadius: 36,
      progressDashArray: "56.5 226.2",
      progressTransform: "rotate(-90 10.0 20.0)",
      countLabel: "1/4",
      ariaLabel: "Reports: 1 of 4 designed and decided. Select its features.",
    },
  ],
  bundles: [
    {
      index: 0,
      path: "M10 20Q30 40 50 60",
      layer: "flows",
      strokeWidth: "4.5",
    },
  ],
  edges: [
    {
      index: 0,
      path: "M10 20Q30 40 50 60",
      a: "report-export",
      b: "settings",
      layer: "links",
      dim: false,
      dir: true,
    },
  ],
  nodes: [
    {
      id: "report-export",
      name: "Export report",
      condition: "approved",
      x: 10,
      y: 20,
      dim: false,
      selected: true,
      peek: false,
      queuePosition: 1,
      isNew: true,
      ariaLabel: "Export report · Approved · #1 in your queue",
      tabIndex: 0,
    },
    {
      id: "settings",
      name: "Settings",
      condition: "experimental",
      x: 50,
      y: 60,
      dim: true,
      selected: false,
      peek: true,
      queuePosition: null,
      isNew: false,
      ariaLabel: "Settings · Experimental",
      tabIndex: -1,
    },
  ],
};

function renderGraph() {
  return renderToStaticMarkup(
    <svg className="g-svg" viewBox="0 0 100 100" role="group">
      <FeatureGraph {...graph} />
    </svg>,
  );
}

describe("Feature Graph React presentation", () => {
  it("renders area progress, connection layers and edge hit targets", () => {
    const markup = renderGraph();

    expect(markup).toContain('class="g-area"');
    expect(markup).toContain('class="arc"');
    expect(markup).toContain('stroke-dasharray="56.5 226.2"');
    expect(markup).toContain('class="g-b l-flows"');
    expect(markup).toContain('class="g-e l-links"');
    expect(markup).toContain('class="g-hit"');
    expect(markup).toContain('data-e="0"');
    expect(markup).toContain('data-b="0"');
    expect(markup).toContain('marker-end="url(#ga-links)"');
  });

  it("preserves accessible node state, queue badges and special conditions", () => {
    const markup = renderGraph();

    expect(markup).toContain('data-fkey="g:report-export"');
    expect(markup).toContain('aria-pressed="true"');
    expect(markup).toContain('tabindex="0"');
    expect(markup).toContain('class="g-n c-approved is-sel"');
    expect(markup).toContain('class="nw"');
    expect(markup).toContain('class="rk"');
    expect(markup).toContain('class="g-n c-experimental dim is-peek"');
    expect(markup).toContain('transform="rotate(45)"');
  });
});
