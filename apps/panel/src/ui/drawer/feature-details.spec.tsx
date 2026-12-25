import { renderToStaticMarkup } from "../../test/render-markup";
import { describe, expect, it, vi } from "vitest";
import {
  FeatureDrawerDetails,
  type FeatureDrawerDetailsProps,
} from "./feature-details";

const baseProps: FeatureDrawerDetailsProps = {
  featureId: "report-export",
  featureName: "Report export",
  phase: {
    className: "ph p1 moved",
    title: "Moved by you from Later",
    label: "Now",
    inferred: true,
    inferredTitle: "Phase inferred by Claude",
  },
  status: {
    className: "live",
    label: "In the app",
    title: "Works in the app · from the build",
    platforms: [
      {
        name: "iOS",
        state: "works",
        marker: "✓",
        title: "iOS: works · build 12",
      },
    ],
    gap: { title: "Open gap", label: "Gap: export details" },
  },
  priority: { className: "high", label: "High" },
  description: "Export a session as a reusable report.",
  provenance: {
    confirmed: false,
    source: "the feature list",
    draftSource: "the project's materials",
  },
  checks: [
    {
      platform: "iOS",
      state: "works",
      marker: "✓",
      detail: "works · build 12 · 2026-12-15 · smoke test",
    },
  ],
  parity: {
    state: "different",
    note: "The new flow is intentionally shorter.",
    reference: "Legacy export screen",
  },
  issues: [
    {
      number: 42,
      title: "Keep the export name",
      state: "open",
      url: "https://example.test/42",
    },
    { number: 43, title: "Document the file type", state: "closed" },
  ],
  canWrite: true,
  onConfirm: vi.fn(),
  onUndoConfirmation: vi.fn(),
  t: (text) => text,
};

describe("FeatureDrawerDetails", () => {
  it("renders the existing drawer detail structure and feature hooks", () => {
    const markup = renderToStaticMarkup(
      <FeatureDrawerDetails {...baseProps} />,
    );

    expect(markup).toContain('class="dr-title"');
    expect(markup).toContain('class="dr-pills"');
    expect(markup).toContain('class="ph p1 moved"');
    expect(markup).toContain('class="st live"');
    expect(markup).toContain('class="prio-t high"');
    expect(markup).toContain('class="dr-desc"');
    expect(markup).toContain('data-fkey="confirm:report-export"');
    expect(markup).toContain('aria-label="Checked in the running app"');
    expect(markup).toContain('class="note-box news-box"');
    expect(markup).toContain('aria-label="Issues"');
    expect(markup).toContain('href="https://example.test/42"');
    expect(markup).toContain("#43 Document the file type");
  });

  it("preserves read-only details and hides confirmation actions", () => {
    const markup = renderToStaticMarkup(
      <FeatureDrawerDetails {...baseProps} canWrite={false} />,
    );

    expect(markup).toContain("Report export");
    expect(markup).toContain("Open gap");
    expect(markup).not.toContain('data-fkey="confirm:report-export"');
    expect(markup).not.toContain('data-fkey="unconfirm:report-export"');
  });

  it("shows the undo action for confirmed features", () => {
    const markup = renderToStaticMarkup(
      <FeatureDrawerDetails
        {...baseProps}
        provenance={{
          ...baseProps.provenance,
          confirmed: true,
          confirmedBy: "Anna",
          confirmedAt: "15 Dec 2026",
        }}
      />,
    );

    expect(markup).toContain("Confirmed by Anna");
    expect(markup).toContain('data-fkey="unconfirm:report-export"');
    expect(markup).not.toContain('data-fkey="confirm:report-export"');
  });

  it("translates the complete provenance and parity phrases", () => {
    const markup = renderToStaticMarkup(
      <FeatureDrawerDetails
        {...baseProps}
        provenance={{
          ...baseProps.provenance,
          confirmed: true,
          confirmedBy: "Anna",
          confirmedAt: "15 Dec 2026",
        }}
        t={(text) => `translated:${text}`}
      />,
    );

    expect(markup).toContain(
      "translated:Status from the feature list. Confirmed by Anna · 15 Dec 2026. ",
    );
    expect(markup).toContain(
      "translated:Intentionally different from the original. ",
    );
    expect(markup).toContain("translated: The original: ");
  });

  it("translates visible and accessible labels at render time", () => {
    const markup = renderToStaticMarkup(
      <FeatureDrawerDetails
        {...baseProps}
        t={(text) => `translated:${text}`}
      />,
    );

    expect(markup).toContain("translated:Now");
    expect(markup).toContain("translated:High");
    expect(markup).toContain("translated:Drafted by Claude");
    expect(markup).toContain("translated:Confirm");
    expect(markup).toContain(
      'aria-label="translated:Checked in the running app"',
    );
    expect(markup).toContain('aria-label="translated:Issues"');
  });

  it("leaves the project's own words as they are written", () => {
    const markup = renderToStaticMarkup(
      <FeatureDrawerDetails
        {...baseProps}
        t={(text) => `translated:${text}`}
      />,
    );

    for (const own of [
      "Report export",
      "Export a session as a reusable report.",
      "Keep the export name",
      "The new flow is intentionally shorter.",
      "Legacy export screen",
    ]) {
      expect(markup).toContain(own);
      expect(markup).not.toContain("translated:" + own);
    }
  });
});
