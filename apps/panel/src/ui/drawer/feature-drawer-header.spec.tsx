import { renderToStaticMarkup } from "../../test/render-markup";
import { describe, expect, it } from "vitest";
import { FeatureDrawerHeader } from "./feature-drawer-header";

describe("FeatureDrawerHeader React presentation", () => {
  it("preserves the feature breadcrumb and drawer controls", () => {
    const markup = renderToStaticMarkup(
      <FeatureDrawerHeader
        area="Reports"
        featureId="report-export"
        canPrevious={false}
        canNext={true}
        t={(text) => text}
        onCopyLink={() => {}}
        onPrevious={() => {}}
        onNext={() => {}}
        onClose={() => {}}
      />,
    );

    expect(markup).toContain('class="dr-crumb"');
    expect(markup).toContain("Reports · ");
    expect(markup).toContain('class="mono">report-export</span>');
    expect(markup).toContain('aria-label="Copy a link to this feature"');
    expect(markup).toContain('aria-label="Previous feature (k)"');
    expect(markup).toContain('aria-label="Next feature (j)"');
    expect(markup).toContain('aria-label="Close details (Esc)"');
    expect(markup).toMatch(
      /aria-label="Previous feature \(k\)"[^>]*disabled=""/,
    );
    expect(markup).not.toMatch(
      /aria-label="Next feature \(j\)"[^>]*disabled=""/,
    );
  });
});
