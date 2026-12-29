import { renderToStaticMarkup } from "../../test/render-markup";
import { describe, expect, it } from "vitest";
import { FeatureKpis, type FeatureKpisProps } from "./feature-kpis";

const props: FeatureKpisProps = {
  phaseOptions: [
    { id: "mvp", label: "MVP", title: "MVP · Current release" },
    { id: "later", label: "Later", title: "Later · Future work" },
  ],
  selectedPhase: "mvp",
  phaseTitle: "MVP · Current release",
  ready: 2,
  total: 5,
  readyText: "verified everywhere",
  readyActive: false,
  blockers: [
    {
      key: "noprio",
      label: "without a priority",
      count: 2,
      active: false,
      disabled: false,
    },
    {
      key: "undesigned",
      label: "not designed",
      count: 0,
      active: false,
      disabled: true,
    },
  ],
  flowSummary: { agreed: 1, total: 2 },
  onSelectPhase: () => {},
  onToggleReady: () => {},
  onToggleBlocker: () => {},
  onOpenFlows: () => {},
};

describe("Feature KPIs React presentation", () => {
  it("leads with what the app has, then the readiness of what is left", () => {
    const app = {
      inApp: 8,
      confirmed: 6,
      total: 10,
      active: false,
      parts: [
        {
          key: "app:partial",
          label: "partly built",
          count: 2,
          active: false,
          disabled: false,
        },
      ],
    };
    const markup = renderToStaticMarkup(
      <FeatureKpis {...props} ready={0} total={2} app={app} />,
    );
    // Two of the eight are there by their words alone: the bar shows them, the number does not claim them.
    expect(markup).toContain("<b>6</b> of 10 confirmed in the app");
    expect(markup).toContain('style="width:60%"');
    expect(markup).toContain('class="found" style="width:20%"');
    expect(markup).toContain('data-fkey="rc:app:partial"');
    expect(markup).toContain("<b>0 of 2 left</b> verified everywhere");
    expect(markup.indexOf("in the app")).toBeLessThan(
      markup.indexOf("0 of 2 left"),
    );

    const done = renderToStaticMarkup(
      <FeatureKpis {...props} ready={0} total={0} blockers={[]} app={app} />,
    );
    expect(done).not.toContain('data-fkey="rd-main"');
  });

  it("preserves phase controls, readiness progress and blocker states", () => {
    const markup = renderToStaticMarkup(<FeatureKpis {...props} />);

    expect(markup).toContain('class="seg rd-seg"');
    expect(markup).toContain('aria-label="Phase to check"');
    expect(markup).toContain('data-fkey="rp:mvp"');
    expect(markup).toContain('aria-pressed="true"');
    expect(markup).toContain('title="MVP · Current release"');
    expect(markup).toContain('class="rd-main"');
    expect(markup).toContain('data-fkey="rd-main"');
    expect(markup).toContain("<b>2</b> of 5 verified everywhere");
    expect(markup).toContain('class="rd-bar"');
    expect(markup).toContain('style="width:40%"');
    expect(markup).toContain('aria-label="What blocks the rest"');
    expect(markup).toContain('data-fkey="rc:noprio"');
    expect(markup).toContain('class="rd-chip zero"');
    expect(markup).toContain('data-fkey="rc:undesigned"');
    expect(markup).toContain("disabled");
    expect(markup).toContain("1 of 2");
    expect(markup).toContain("flows agreed");
  });

  it("renders an empty readiness bar and omits the flow action when absent", () => {
    const markup = renderToStaticMarkup(
      <FeatureKpis
        {...props}
        ready={0}
        total={0}
        blockers={[]}
        flowSummary={null}
      />,
    );

    expect(markup).toContain('style="width:0%"');
    expect(markup).not.toContain("flows agreed");
  });

  it("translates both exact readyText entries and pattern-based readiness phrases", () => {
    const tr = (text: string) =>
      text === "ready to build"
        ? "готово к разработке"
        : text
            .replace(
              /\bof (\d+) designed and decided\b/g,
              "из $1 нарисованы и решены",
            )
            .replace(/ of /g, " из ");

    const exact = renderToStaticMarkup(
      <FeatureKpis {...props} readyText="ready to build" t={tr} />,
    );
    expect(exact).toContain("<b>2</b> из 5 готово к разработке");

    const pattern = renderToStaticMarkup(
      <FeatureKpis {...props} readyText="designed and decided" t={tr} />,
    );
    expect(pattern).toContain("<b>2</b> из 5 нарисованы и решены");
  });
});
