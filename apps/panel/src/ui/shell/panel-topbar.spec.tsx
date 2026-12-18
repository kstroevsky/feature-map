import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PanelTopbar, type PanelTopbarProps } from "./panel-topbar";

const props: PanelTopbarProps = {
  logoHtml: '<svg aria-hidden="true"><circle r="4" /></svg>',
  labels: {
    brand: "Project map",
    views: "Sections",
    features: "Capabilities",
    roadmap: "Plan",
    flows: "Journeys",
    decisions: "Choices",
    boards: "Boards",
    reference: "Sources",
    search: "Search capabilities",
    searchPlaceholder: "Search capabilities, boards, notes",
  },
  currentView: "decisions",
  searchValue: "export",
  onSearchInput: () => {},
  onSearchKeyDown: () => {},
  onRoute: () => {},
  featureNewsCount: 3,
  decisionCount: 2,
  designSync: {
    visible: true,
    warning: true,
    text: "2 features lost design bindings",
    title: "Designs were last checked recently.",
  },
  sync: {
    status: "live",
    text: "Decisions saved",
    title: "Saved for everyone.",
  },
};

describe("panel topbar", () => {
  it("renders navigation, current view, search, badges and status", () => {
    const html = renderToStaticMarkup(<PanelTopbar {...props} />);

    expect(html).toContain('href="#features"');
    expect(html).toContain("data-react-panel-topbar");
    expect(html).toContain("Capabilities");
    expect(html).toContain('aria-label="Sections"');
    expect(html).toContain('data-view="decisions" aria-current="page"');
    expect(html).toContain('id="q" type="search"');
    expect(html).toContain('placeholder="Search capabilities, boards, notes"');
    expect(html).toContain('value="export"');
    expect(html).toContain('id="nb-features"');
    expect(html).toContain('id="nb-decisions"');
    expect(html).toContain("2 features lost design bindings");
    expect(html).toContain('data-s="live"');
    expect(html).toContain("Decisions saved");
  });

  it("hides optional badges and the design-sync link when empty", () => {
    const html = renderToStaticMarkup(
      <PanelTopbar
        {...props}
        featureNewsCount={0}
        decisionCount={0}
        designSync={{ visible: false, warning: false, text: "", title: "" }}
      />,
    );

    expect(html).toContain('id="nb-features" hidden=""');
    expect(html).toContain('id="nb-decisions" hidden=""');
    expect(html).toContain('id="dsync"');
    expect(html).toContain('id="dsync" href="#boards" hidden=""');
  });
});
