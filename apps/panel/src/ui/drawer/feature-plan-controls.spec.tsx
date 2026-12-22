import { renderToStaticMarkup } from "../../test/render-markup";
import { describe, expect, it, vi } from "vitest";
import {
  FeaturePlanControls,
  type FeaturePlanControlsProps,
} from "./feature-plan-controls";

const baseProps: FeaturePlanControlsProps = {
  featureName: "Export",
  priority: "must",
  priorityOptions: [
    { k: "must", t: "Must" },
    { k: "should", t: "Should" },
  ],
  phase: "mvp",
  phaseSource: "mvp",
  phaseFrom: "app",
  phaseInferred: false,
  phaseOptions: [
    { k: "mvp", t: "MVP" },
    { k: "later", t: "Later" },
  ],
  canWrite: true,
  onChange: vi.fn(),
  t: (text) => text,
};

describe("FeaturePlanControls", () => {
  it("renders project-defined choices and preserves the active values", () => {
    const markup = renderToStaticMarkup(<FeaturePlanControls {...baseProps} />);

    expect(markup).toContain('role="group" aria-label="Priority for Export"');
    expect(markup).toContain('data-fkey="dr-prio:must"');
    expect(markup).toContain('aria-pressed="true"');
    expect(markup).toContain('id="dr-phase"');
    expect(markup).toContain('value="mvp"');
    expect(markup).toContain('selected=""');
    expect(markup).toContain("MVP (in the app)");
    const inferredMarkup = renderToStaticMarkup(
      <FeaturePlanControls
        {...baseProps}
        phase="later"
        phaseSource="later"
        phaseFrom="roadmap"
        phaseInferred
      />,
    );
    expect(inferredMarkup).toContain("Later (roadmap, inferred)");
  });

  it("keeps controls visible and disabled when the page is read-only", () => {
    const markup = renderToStaticMarkup(
      <FeaturePlanControls {...baseProps} canWrite={false} />,
    );

    expect(markup).toContain('data-fkey="dr-prio:must"');
    expect(markup).toContain('data-fkey="dr-phase"');
    expect(markup.match(/disabled=""/g)).toHaveLength(3);
  });

  it("uses the render-time translator for visible and accessible labels", () => {
    const markup = renderToStaticMarkup(
      <FeaturePlanControls {...baseProps} t={(text) => `translated:${text}`} />,
    );

    expect(markup).toContain("translated:Priority");
    expect(markup).toContain('aria-label="translated:Priority for Export"');
    expect(markup).toContain("MVP translated: (in the app)");
  });
});
