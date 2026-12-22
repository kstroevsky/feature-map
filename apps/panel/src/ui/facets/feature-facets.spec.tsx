import { renderToStaticMarkup } from "../../test/render-markup";
import { describe, expect, it } from "vitest";
import { FeatureFacets, type FeatureFacetsProps } from "./feature-facets";

const props: FeatureFacetsProps = {
  groups: [
    {
      id: "phase",
      label: "Phase",
      selectedCount: 1,
      collapsed: false,
      options: [
        {
          id: "mvp",
          label: "MVP",
          count: 2,
          selected: true,
          title: "Minimum viable product",
          dot: false,
        },
        {
          id: "later",
          label: "Later",
          count: 0,
          selected: false,
          title: null,
          dot: false,
        },
      ],
    },
    {
      id: "status",
      label: "Status",
      selectedCount: 0,
      collapsed: true,
      options: [
        {
          id: "live",
          label: "Live",
          count: 1,
          selected: false,
          title: null,
          dot: true,
        },
      ],
    },
  ],
  onToggleGroup: () => {},
  onToggleOption: () => {},
};

describe("Feature facets React presentation", () => {
  it("preserves group headings, selected counts and checkbox states", () => {
    const markup = renderToStaticMarkup(<FeatureFacets {...props} />);

    expect(markup).toContain(
      'class="facet" role="group" aria-labelledby="fh-phase"',
    );
    expect(markup).toContain(
      'id="fh-phase" aria-expanded="true" data-fkey="fh:phase"',
    );
    expect(markup).toContain('class="fh-n">1</span>');
    expect(markup).toMatch(
      /<input(?=[^>]*data-fkey="f:phase:mvp")[^>]*checked=""/,
    );
    expect(markup).toContain('title="Minimum viable product"');
    expect(markup).toContain('class="fc zero"');
    expect(markup).toContain('data-fkey="f:phase:later"');
    expect(markup).toContain('id="fh-status" aria-expanded="false"');
    expect(markup).not.toContain('data-fkey="f:status:live"');
  });

  it("renders status dots with the legacy class and label structure", () => {
    const markup = renderToStaticMarkup(
      <FeatureFacets
        {...props}
        groups={[
          {
            ...props.groups[1]!,
            collapsed: false,
          },
        ]}
      />,
    );

    expect(markup).toContain('<span class="st live">Live</span>');
    expect(markup).toContain('class="fc"');
  });
});
