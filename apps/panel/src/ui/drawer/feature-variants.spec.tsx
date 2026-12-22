import { renderToStaticMarkup } from "../../test/render-markup";
import { describe, expect, it, vi } from "vitest";
import { FeatureVariants, type FeatureVariantsProps } from "./feature-variants";

const baseProps: FeatureVariantsProps = {
  featureId: "report-export",
  context: "dv",
  rows: [
    {
      name: "compact",
      title: "Compact",
      description: "Summary · 2 elements · 1 step",
      state: "chosen",
      explicitlyRejected: false,
      hasSteps: true,
    },
    {
      name: "detailed",
      title: "Detailed",
      description: "Details · 3 elements",
      state: "rejected",
      explicitlyRejected: true,
      hasSteps: false,
    },
    {
      name: "cards",
      title: "Cards",
      description: "Cards · 4 elements",
      state: "rejected",
      explicitlyRejected: false,
      hasSteps: false,
    },
  ],
  chosenVariantName: "compact",
  canClearChoice: true,
  canWrite: true,
  onOpenVariant: vi.fn(),
  onChooseVariant: vi.fn(),
  onToggleRejection: vi.fn(),
  onCompare: vi.fn(),
  onClearChoice: vi.fn(),
  t: (text) => text,
};

describe("FeatureVariants", () => {
  it("renders variant status, design actions and existing feature keys", () => {
    const markup = renderToStaticMarkup(<FeatureVariants {...baseProps} />);

    expect(markup).toContain('class="vrow chosen"');
    expect(markup).toContain('class="vrow rejected"');
    expect(markup).toContain("Chosen");
    expect(markup).toContain("Rejected");
    expect(markup).toContain("Not chosen");
    expect(markup).toContain('data-fkey="dvvc:report-export:detailed"');
    expect(markup).toContain('data-fkey="dvvr:report-export:detailed"');
    expect(markup).not.toContain('data-fkey="dvvr:report-export:cards"');
    expect(markup).toContain('data-fkey="dvvcmp:report-export"');
    expect(markup).toContain('aria-label="Show Compact on the design"');
    expect(markup).toContain('href="#i-play"');
    expect(markup).toContain("Compare side by side");
    expect(markup).toContain("Clear the choice");
  });

  it("keeps preview and comparison available in read-only mode", () => {
    const markup = renderToStaticMarkup(
      <FeatureVariants
        {...baseProps}
        canWrite={false}
        canClearChoice={false}
      />,
    );

    expect(markup).toContain('aria-label="Show Compact on the design"');
    expect(markup).toContain("Compare side by side");
    expect(markup).not.toContain('data-fkey="dvvc:');
    expect(markup).not.toContain('data-fkey="dvvr:');
    expect(markup).not.toContain("Clear the choice");
  });

  it("translates visible and accessible labels at render time", () => {
    const markup = renderToStaticMarkup(
      <FeatureVariants {...baseProps} t={(text) => `translated:${text}`} />,
    );

    expect(markup).toContain("translated:Chosen");
    expect(markup).toContain("translated:Undo reject");
    expect(markup).toContain("translated:Compare side by side");
    expect(markup).toContain(
      'aria-label="translated:Show Compact on the design"',
    );
    expect(markup).toContain("translated:Clear the choice");
  });

  it("renders optional why note, status, gone variant notices, and read-only note", () => {
    const markup = renderToStaticMarkup(
      <FeatureVariants
        {...baseProps}
        canWrite={false}
        whyNote={{
          value: "Faster for triage",
          open: false,
          featureName: "Report export",
          onOpen: vi.fn(),
          onSave: vi.fn(() => true),
        }}
        statusLine="Chosen by Alex · Dec 20"
        goneRejected="Old left the design, as decided."
        goneOpen="Legacy. Choose another way."
        readOnlyMessage="Recording decisions needs edit access to this page."
      />,
    );

    expect(markup).toContain('aria-label="Why, for Report export"');
    expect(markup).toContain("Faster for triage");
    expect(markup).toContain('<p class="who">Chosen by Alex · Dec 20</p>');
    expect(markup).toContain(
      '<p class="who">Old left the design, as decided.</p>',
    );
    expect(markup).toContain("Left the design without a choice: ");
    expect(markup).toContain("Legacy. Choose another way.");
    expect(markup).toContain(
      '<p class="ro-note">Recording decisions needs edit access to this page.</p>',
    );
  });
});
