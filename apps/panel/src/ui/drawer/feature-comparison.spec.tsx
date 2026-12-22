import { renderToStaticMarkup } from "../../test/render-markup";
import { describe, expect, it, vi } from "vitest";
import { FeatureComparison } from "./feature-comparison";

describe("FeatureComparison", () => {
  it("renders two labelled panes with host-owned frame and error slots", () => {
    const markup = renderToStaticMarkup(
      <FeatureComparison
        panes={[
          { name: "summary", title: "Summary", state: "chosen" },
          { name: "archive", title: "Archive", state: "rejected" },
        ]}
        onPlay={vi.fn()}
      />,
    );

    expect(markup.match(/class="fb-pane"/g)).toHaveLength(2);
    expect(markup).toContain('data-fb-variant="summary"');
    expect(markup).toContain('data-fb-variant="archive"');
    expect(markup).toContain('aria-label="Summary"');
    expect(markup).toContain('aria-label="Archive"');
    expect(markup).toContain('class="fb-vst chosen"');
    expect(markup).toContain('class="fb-vst rejected"');
    expect(markup.match(/data-fb-pane-host=""/g)).toHaveLength(2);
    expect(markup.match(/data-fb-pane-errors=""/g)).toHaveLength(2);
    expect(markup.match(/Play this one/g)).toHaveLength(2);
  });
});
