import { renderToStaticMarkup } from "../../test/render-markup";
import { describe, expect, it } from "vitest";
import {
  DrawerAppEvidence,
  DrawerProjectEvidence,
  DrawerReadinessChecklist,
} from "./feature-drawer-evidence";
import {
  AddFeatureDrawer,
  DrawerDesignSection,
  DrawerFooterNav,
  DrawerOverviewBanners,
  DrawerReferenceSections,
  DrawerTabs,
} from "./feature-drawer-sections";

const id = (text: string) => text;

describe("drawer sections and evidence", () => {
  it("renders AddFeatureDrawer with triage buttons and proposal copy", () => {
    const html = renderToStaticMarkup(
      <AddFeatureDrawer
        name="Audit log"
        phaseClass="ph ph-later"
        phaseText="Later"
        statusKey="none"
        statusLabel="Not drawn"
        statusTitle={null}
        problem="No history."
        proposal="Add audit trail."
        suggestionId="sug-1"
        suggestionTitle="Audit log"
        status="accepted"
        canWrite={true}
        whoLine="Set by Maya · Dec 20"
        readOnlyMessage={null}
        proposedSummary="Proposed for Later in Reports."
        onSetStatus={() => {}}
        t={id}
      />,
    );
    expect(html).toContain('data-fkey="dra:sug-1:accepted"');
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain("Why it is needed");
    expect(html).toContain("Add audit trail.");
  });

  it("renders drawer tabs, heal/drift/news/project banners, and design slot", () => {
    const tabsHtml = renderToStaticMarkup(
      <DrawerTabs
        activeTab="overview"
        ideaCount={3}
        onSelectTab={() => {}}
        t={id}
      />,
    );
    expect(tabsHtml).toContain('data-fkey="dt:overview"');
    expect(tabsHtml).toContain('data-fkey="dt:work"');
    expect(tabsHtml).toContain('<span class="n">3</span>');

    const bannersHtml = renderToStaticMarkup(
      <DrawerOverviewBanners
        heals={[
          {
            key: "h1",
            label: "Export",
            file: "Main.html",
            tag: "button",
            to: "Download",
            scorePercent: 95,
            accepted: false,
            canAccept: true,
          },
        ]}
        driftDetails="Lost: Export button"
        newsWhat="edited"
        projectNote={{
          isGap: true,
          prefix: "Gap: ",
          text: "Missing empty state",
        }}
        onAcceptHeal={() => {}}
        t={id}
      />,
    );
    expect(bannersHtml).toContain('data-fkey="heal:h1"');
    expect(bannersHtml).toContain("The design changed under this feature.");
    expect(bannersHtml).toContain("Since your last visit:");
    expect(bannersHtml).toContain("Missing empty state");

    const outdatedHtml = renderToStaticMarkup(
      <DrawerOverviewBanners
        heals={[]}
        outdatedApproval={{
          changedAt: "5 Mar 2026",
          canWrite: true,
          onReapprove: () => {},
        }}
        driftDetails={null}
        newsWhat={null}
        projectNote={null}
        onAcceptHeal={() => {}}
        t={id}
      />,
    );
    expect(outdatedHtml).toContain("data-outdated-approval");
    expect(outdatedHtml).toContain('data-fkey="dr-reapprove"');
    expect(outdatedHtml).toContain("5 Mar 2026");
    expect(outdatedHtml).toContain("Re-approve");
    expect(outdatedHtml).not.toContain("disabled");

    const readOnlyOutdatedHtml = renderToStaticMarkup(
      <DrawerOverviewBanners
        heals={[]}
        outdatedApproval={{
          changedAt: null,
          canWrite: false,
          onReapprove: () => {},
        }}
        driftDetails={null}
        newsWhat={null}
        projectNote={null}
        onAcceptHeal={() => {}}
        t={id}
      />,
    );
    expect(readOnlyOutdatedHtml).toContain("data-outdated-approval");
    expect(readOnlyOutdatedHtml).toContain("disabled");

    const designHtml = renderToStaticMarkup(
      <DrawerDesignSection
        bound={true}
        steps={2}
        boundCountLabel="3 elements"
        elements={[
          { key: "e1", step: 1, label: "Export button", detail: "Main · App" },
        ]}
        totalElements={6}
        expanded={false}
        unboundText={null}
        onOpenDesign={() => {}}
        onToggleExpand={() => {}}
        t={id}
      />,
    );
    expect(designHtml).toContain('data-fkey="dr-show"');
    expect(designHtml).toContain("dr-prev-slot");
    expect(designHtml).toContain('data-fkey="dr-els"');
    expect(designHtml).toContain("Show all 6 elements");
  });

  it("renders readiness checklist, project evidence, app evidence, references, and footer", () => {
    const readyHtml = renderToStaticMarkup(
      <DrawerReadinessChecklist
        excludedMessage={null}
        ready={false}
        readyLabel="Ready to build"
        notReadyLabel="Not ready to build"
        notReadyHeading="Not ready to build yet"
        items={[
          { key: "unplaced", label: "In a phase", ok: true },
          { key: "noprio", label: "Has a priority", ok: false },
        ]}
        t={id}
      />,
    );
    expect(readyHtml).toContain("Not ready to build yet");
    expect(readyHtml).toContain("#i-check");
    expect(readyHtml).toContain("#i-dash");

    const evidHtml = renderToStaticMarkup(
      <DrawerProjectEvidence
        docs={[{ key: "d1", summary: "Spec note", location: "docs/spec.md:4" }]}
        totalDocs={4}
        expanded={false}
        boards={["Main"]}
        codeFiles={[
          {
            key: "c1",
            fileName: "export.ts",
            title: "src/export.ts:10",
            isTest: false,
          },
        ]}
        hasTests={false}
        related={[{ id: "other", name: "Other feature" }]}
        onToggleExpand={() => {}}
        t={id}
      />,
    );
    expect(evidHtml).toContain('data-fkey="dr-ev"');
    expect(evidHtml).toContain("Show all 4 places");
    expect(evidHtml).toContain('href="#f-other"');

    const appHtml = renderToStaticMarkup(
      <DrawerAppEvidence
        statusKey="in"
        statusLabel="In the app"
        screens={["Reports"]}
        where="main: not found · feat/next: built"
        verdictPrefix="Checked by reading the code: "
        verdictNote="Verified"
        standing={null}
        earlier={null}
        unverifiedHint={false}
        places={[
          {
            key: "p1",
            marker: "✓",
            negative: false,
            kindLabel: "Read",
            detail: null,
            location: "src/reports.ts",
          },
        ]}
        totalPlaces={4}
        expanded={false}
        related={[{ id: "other", name: "Other feature" }]}
        onToggleExpand={() => {}}
        t={id}
      />,
    );
    expect(appHtml).toContain('data-fkey="dr-app"');
    expect(appHtml).toContain("app-in");
    expect(appHtml).toContain(
      '<p class="who" data-i18n-skip="">main: not found · feat/next: built</p>',
    );

    const refsHtml = renderToStaticMarkup(
      <DrawerReferenceSections
        sources={[
          {
            key: "s1",
            title: "Main board",
            detail: "Primary",
            monoDetail: false,
            raw: null,
            url: "https://example.test/board",
          },
        ]}
        suggestions={[
          {
            id: "sug-2",
            title: "Improve CSV",
            problem: "Slow",
            proposal: "Stream rows",
            status: "later",
            phaseClass: "ph ph-mvp",
            phaseText: "MVP",
            whoLine: null,
          },
        ]}
        canWrite={true}
        decisions={[
          {
            id: "q1",
            title: "Default format?",
            kindLabel: "Question",
            done: false,
            statusLabel: "Open",
          },
        ]}
        flows={[
          {
            id: "fl-1",
            firstStep: 2,
            title: "Export report",
            meta: "Step 2 · Analyst",
            stateClass: "sts done",
            stateLabel: "Agreed",
          },
        ]}
        onSetSuggestionStatus={() => {}}
        onShowDecision={() => {}}
        onShowFlow={() => {}}
        t={id}
      />,
    );
    expect(refsHtml).toContain("Where it is specified");
    expect(refsHtml).toContain('data-fkey="dr:sug-2:later"');
    expect(refsHtml).toContain("Decisions that touch it");
    expect(refsHtml).toContain("In user flows");

    const footerHtml = renderToStaticMarkup(
      <DrawerFooterNav positionText="1 of 4 in this list" t={id} />,
    );
    expect(footerHtml).toContain("1 of 4 in this list");
    expect(footerHtml).toContain("<kbd>j</kbd>");
  });

  it("shows an answer to check again apart from the current state", () => {
    const render = (
      standing: string | null,
      earlier: {
        label: string;
        by: string;
        note: string;
        why: string;
      } | null,
    ) =>
      renderToStaticMarkup(
        <DrawerAppEvidence
          statusKey="code"
          statusLabel="In the app's code"
          screens={[]}
          where={null}
          standing={standing}
          earlier={earlier}
          verdictPrefix={null}
          verdictNote={null}
          unverifiedHint={false}
          places={[]}
          totalPlaces={0}
          expanded={false}
          related={[]}
          onToggleExpand={() => {}}
          t={id}
        />,
      );
    const again = render(null, {
      label: "Partly in the app",
      by: "claude · 2026-12-20",
      note: "Only CSV is exported",
      why: "The cited line is gone.",
    });
    expect(again).toContain("Earlier answer, to check again");
    expect(again).toContain("Partly in the app");
    expect(again).toContain("The cited line is gone.");
    expect(again).toContain("claude · 2026-12-20: Only CSV is exported");

    const held = render(
      "Nothing has changed in the cited code since someone looked.",
      null,
    );
    expect(held).toContain("Nothing has changed in the cited code");
    expect(held).not.toContain("Earlier answer, to check again");
  });

  const appAnswer = (over: Partial<Parameters<typeof DrawerAppEvidence>[0]>) =>
    renderToStaticMarkup(
      <DrawerAppEvidence
        statusKey="none"
        statusLabel="Not found in the app"
        screens={[]}
        where={null}
        standing={null}
        earlier={null}
        verdictPrefix={null}
        verdictNote={null}
        unverifiedHint={true}
        places={[]}
        totalPlaces={0}
        expanded={false}
        related={[]}
        onToggleExpand={() => {}}
        t={id}
        {...over}
      />,
    );
  const earlierAnswer = {
    label: "Partly in the app",
    by: "claude",
    note: "Only CSV is exported",
    why: "The cited line is gone.",
  };

  it("does not promise what reading the code will tell when somebody has read it", () => {
    const hint = "Reading the code will tell";
    expect(appAnswer({})).toContain(hint);
    expect(appAnswer({ earlier: earlierAnswer })).not.toContain(hint);
  });

  it("leaves out the reason of an earlier answer when it is not a known one", () => {
    const html = appAnswer({ earlier: { ...earlierAnswer, why: "" } });
    expect(html).toContain("Earlier answer, to check again");
    expect(html).not.toContain('<p class="who"></p>');
  });

  it("keeps an earlier answer apart from today's evidence, in a named group", () => {
    const html = renderToStaticMarkup(
      <DrawerAppEvidence
        statusKey="code"
        statusLabel="In the app's code"
        screens={[]}
        where={null}
        standing={null}
        earlier={{
          label: "Partly in the app",
          by: "claude",
          note: "Only CSV is exported",
          why: "The cited line is gone.",
        }}
        verdictPrefix={null}
        verdictNote={null}
        unverifiedHint={false}
        places={[
          {
            key: "p1",
            marker: "·",
            negative: false,
            kindLabel: "Mentions export",
            detail: null,
            location: "src/reports.ts",
          },
        ]}
        totalPlaces={4}
        expanded={false}
        related={[{ id: "other", name: "Other feature" }]}
        onToggleExpand={() => {}}
        t={id}
      />,
    );
    const group = html.indexOf('role="group"');
    expect(group).toBeGreaterThan(html.indexOf("Show all 4 places"));
    expect(group).toBeLessThan(html.indexOf("Built with"));
    expect(html.indexOf("src/reports.ts")).toBeLessThan(group);
    const name = /aria-labelledby="(dr-app-[^"]+)"/.exec(html)?.[1];
    expect(html).toContain(`id="${name}">Earlier answer, to check again<`);
  });
});
