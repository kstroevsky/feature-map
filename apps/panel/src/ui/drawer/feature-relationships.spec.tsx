import { renderToStaticMarkup } from "../../test/render-markup";
import { describe, expect, it, vi } from "vitest";
import {
  FeatureRelationships,
  type FeatureRelationshipsProps,
} from "./feature-relationships";

const baseProps: FeatureRelationshipsProps = {
  rows: [
    {
      key: "links:breadcrumbs",
      layer: "links",
      title: "Needs Workspace navigation",
      description: "Your link",
      onRemove: vi.fn(),
    },
    {
      key: "decisions:shared-question",
      layer: "decisions",
      title: "Shared export question",
      description: "Open question · with Workspace navigation",
      onNavigate: vi.fn(),
    },
  ],
  t: (text) => text,
};

describe("FeatureRelationships", () => {
  it("renders prepared relationship rows and their available actions", () => {
    const markup = renderToStaticMarkup(
      <FeatureRelationships {...baseProps} />,
    );

    expect(markup).toContain("Relationships");
    expect(markup).toContain('<span class="n">2</span>');
    expect(markup).toContain('class="g-ln l-links"');
    expect(markup).toContain("Needs Workspace navigation");
    expect(markup).toContain('aria-label="Remove this link"');
    expect(markup).toContain('class="who-l"');
    expect(markup).toContain("Shared export question");
  });

  it("translates visible and accessible labels at render time", () => {
    const markup = renderToStaticMarkup(
      <FeatureRelationships
        {...baseProps}
        t={(text) => `translated:${text}`}
      />,
    );

    expect(markup).toContain("translated:Relationships");
    expect(markup).toContain("translated:Needs Workspace navigation");
    expect(markup).toContain(
      "translated:Open question · with Workspace navigation",
    );
    expect(markup).toContain('aria-label="translated:Remove this link"');
  });

  it("renders an empty list without inventing relationship actions", () => {
    const markup = renderToStaticMarkup(
      <FeatureRelationships rows={[]} t={(text) => text} />,
    );

    expect(markup).toContain('<span class="n">0</span>');
    expect(markup).toContain('<ul class="g-conn"></ul>');
    expect(markup).not.toContain("Remove this link");
  });
});
