import { renderToStaticMarkup } from "../../test/render-markup";
import { describe, expect, it } from "vitest";
import {
  FeatureTableBody,
  FeatureTableCopyMenu,
  type FeatureTableGroup,
  type FeatureTableProps,
  type FeatureTableRow,
} from "./feature-table";

const row: FeatureTableRow = {
  id: "account-settings",
  kind: "feature",
  name: "Account settings",
  desc: "Manage the account and its preferences.",
  area: "Account",
  suggestedLabel: "Suggested",
  phase: {
    className: "ph p1 moved",
    title: "Moved by you from Later",
    text: "MVP",
    inferredTitle: "Phase inferred by Claude",
  },
  status: {
    kind: "status",
    className: "st live",
    text: "Live",
    title: "Works in production",
    platforms: [
      {
        id: "web",
        className: "plat works",
        title: "Web: works · build 42",
        ariaLabel: "Web: works · build 42",
        text: "Web ✓",
      },
    ],
    gap: {
      title: "Known gap: export is incomplete",
      ariaLabel: "Gap: export is incomplete",
    },
  },
  design: {
    kind: "bound",
    className: "dbtn outl",
    text: "2 outlined",
    ariaLabel: "Show Account settings on the design: 2 elements",
    icon: "i-frame",
    dataFkey: "d:account-settings",
  },
  priority: {
    kind: "select",
    value: "must",
    text: "",
    ariaLabel: "Priority for Account settings",
    dataFkey: "p:account-settings",
    options: [
      { value: "", label: "—" },
      { value: "must", label: "Must" },
      { value: "should", label: "Should" },
    ],
  },
  flags: [
    {
      id: "ready",
      className: "flag ok",
      title: "Ready to build",
      icon: "i-check",
    },
    {
      id: "issues",
      className: "flag hot",
      title: "2 open issues",
      ariaLabel: "2 open issues",
      icon: "i-link",
      text: "2",
    },
  ],
};

function makeGroup(
  rows: readonly FeatureTableRow[],
  overrides: Partial<FeatureTableGroup> = {},
): FeatureTableGroup {
  return {
    key: "MVP",
    label: "MVP",
    subtitle: "Current phase",
    collapsed: false,
    rows,
    statusCounts: { live: 1, clickable: 0, drawn: 0 },
    ...overrides,
  };
}

function render(groups: readonly FeatureTableGroup[]) {
  const props: FeatureTableProps = {
    groups,
    groupBy: "phase",
    selectedFeatureId: "account-settings",
    t: (text) => text,
    onOpenFeature: () => {},
    onOpenDesign: () => {},
    onSetPriority: () => {},
    onToggleGroup: () => {},
  };

  return renderToStaticMarkup(
    <table>
      <tbody>
        <FeatureTableBody {...props} />
      </tbody>
    </table>,
  );
}

describe("FeatureTableBody", () => {
  it("renders grouped feature rows and preserves their table affordances", () => {
    const markup = render([makeGroup([row])]);

    expect(markup).toContain('class="gh"');
    expect(markup).toContain('aria-expanded="true"');
    expect(markup).toContain('data-fkey="g:phase:MVP"');
    expect(markup).toContain("Current phase");
    expect(markup).toContain('aria-selected="true"');
    expect(markup).toContain('data-fkey="n:account-settings"');
    expect(markup).toContain('class="ph p1 moved"');
    expect(markup).toContain('class="plat works"');
    expect(markup).toContain('aria-label="Gap: export is incomplete"');
    expect(markup).toContain('class="dbtn outl"');
    expect(markup).toContain('data-fkey="d:account-settings"');
    expect(markup).toContain('data-fkey="p:account-settings"');
    expect(markup).toContain('data-v="must"');
    expect(markup).toContain('class="flag ok"');
    expect(markup).toContain('aria-label="2 open issues"');
  });

  it("keeps collapsed groups visible while hiding their rows", () => {
    const markup = render([
      makeGroup([row], {
        collapsed: true,
        statusCounts: { live: 0, clickable: 1, drawn: 0 },
      }),
    ]);

    expect(markup).toContain('aria-expanded="false"');
    expect(markup).toContain("MVP");
    expect(markup).not.toContain("Account settings");
    expect(markup).toContain('style="width:100%"');
  });

  it("renders suggested and quality rows and escapes project text", () => {
    const suggested: FeatureTableRow = {
      ...row,
      id: "suggested-item",
      kind: "add",
      name: "<img src=x onerror=alert(1)>",
      suggestedLabel: "Suggested addition",
      status: {
        kind: "suggested",
        className: "st sugg",
        text: "Suggested",
      },
      design: { kind: "unbound", text: "—", ariaLabel: "Not on the design" },
      priority: { kind: "muted", value: "", text: "—" },
      flags: [],
    };
    const quality: FeatureTableRow = {
      ...row,
      id: "quality-check",
      name: "Build quality",
      status: {
        kind: "quality",
        className: "st quality",
        text: "Quality",
        title: "Checked in the build",
      },
      design: {
        kind: "not-screen",
        text: "Not a screen",
        title: "A quality: nothing on the design to outline",
      },
    };
    const markup = render([
      makeGroup([suggested, quality], {
        statusCounts: { live: 0, clickable: 0, drawn: 0 },
      }),
    ]);

    expect(markup).toContain("Suggested addition");
    expect(markup).toContain('class="st sugg"');
    expect(markup).toContain("&lt;img");
    expect(markup).not.toContain("<img");
    expect(markup).toContain('class="st quality"');
    expect(markup).toContain("Not a screen");
  });
});

describe("FeatureTableCopyMenu", () => {
  it("renders both export formats and delegates their actions", () => {
    const markup = renderToStaticMarkup(
      <FeatureTableCopyMenu t={(text) => text} onCopy={() => {}} />,
    );

    expect(markup).toContain('data-copy-format="md"');
    expect(markup).toContain("As a Markdown table");
    expect(markup).toContain('data-copy-format="tsv"');
    expect(markup).toContain("As rows for a spreadsheet");
  });
});
