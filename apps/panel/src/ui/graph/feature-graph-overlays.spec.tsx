import { renderToStaticMarkup } from "../../test/render-markup";
import { describe, expect, it } from "vitest";
import {
  GraphActionBar,
  GraphHeader,
  GraphPeekCard,
} from "./feature-graph-overlays";
import { GraphPopover } from "./feature-graph-popovers";

const tr = (text: string) => `[${text}]`;

describe("graph overlays and popovers", () => {
  it("renders GraphHeader legend, disabled zero counts, summary, layers, and flow picker with translation", () => {
    const html = renderToStaticMarkup(
      <GraphHeader
        conditions={[
          { key: "approved", label: "Approved", summary: "Ready", count: 3 },
          {
            key: "review",
            label: "To review",
            summary: "Needs check",
            count: 0,
          },
        ]}
        doneCount={3}
        totalCount={5}
        layers={[
          {
            key: "flows",
            label: "Flows",
            summary: "User flows",
            shortcut: "f",
            count: 2,
            active: true,
          },
        ]}
        hasFlows={true}
        flowsOpen={true}
        onSelectCond={() => {}}
        onToggleLayer={() => {}}
        onToggleFlows={() => {}}
        t={tr}
      />,
    );
    expect(html).toContain('data-fkey="gk:approved"');
    expect(html).toContain(
      'class="ov-key zero" disabled="" data-fkey="gk:review"',
    );
    expect(html).toContain("<b>3</b>[ of 5 designed and decided]");
    expect(html).toContain('data-fkey="gl:flows"');
    expect(html).toContain('aria-expanded="true" data-fkey="gl-flows"');
  });

  it("enables Link in GraphActionBar only when exactly two features are selected", () => {
    const one = renderToStaticMarkup(
      <GraphActionBar
        selectedCount={1}
        activePopup="mark"
        onApprove={() => {}}
        onTogglePop={() => {}}
        onToTop={() => {}}
        onNewList={() => {}}
        onShowTable={() => {}}
        onClear={() => {}}
        t={tr}
      />,
    );
    expect(one).toContain("<b>[1 selected]</b>");
    expect(one).toContain(
      'data-fkey="gb:Mark as…" data-pop="1" aria-expanded="true"',
    );
    expect(one).toContain(
      'data-fkey="gb:Link" data-pop="1" aria-expanded="false" disabled=""',
    );

    const two = renderToStaticMarkup(
      <GraphActionBar
        selectedCount={2}
        activePopup=""
        onApprove={() => {}}
        onTogglePop={() => {}}
        onToTop={() => {}}
        onNewList={() => {}}
        onShowTable={() => {}}
        onClear={() => {}}
        t={tr}
      />,
    );
    expect(two).toContain(
      'data-fkey="gb:Link" data-pop="1" aria-expanded="false">[Link]',
    );
    expect(two).not.toContain(
      'data-fkey="gb:Link" data-pop="1" aria-expanded="false" disabled',
    );
    expect(two).toContain('data-fkey="gb-clear"');
  });

  it("renders GraphPeekCard writable vs read-only controls and translates badges and connections", () => {
    const baseProps = {
      id: "export",
      name: "Export report",
      crumb: "Reports · MVP",
      desc: "Download CSV.",
      cond: "review",
      savedCond: "",
      autoCond: "Ready for approval",
      conds: [{ k: "approved", t: "Approved" }],
      queuePos: 1,
      queueLen: 3,
      prio: "must",
      prioLabel: "Must",
      prios: [
        { k: "", t: "" },
        { k: "must", t: "Must" },
      ],
      status: {
        kind: "status" as const,
        className: "sts",
        text: "Live",
        title: "Live in the app",
      },
      design: {
        kind: "bound" as const,
        className: "dbtn",
        dataFkey: "bd:export",
        ariaLabel: "Show Export report",
        icon: "i-play",
        text: "2 steps",
      },
      bound: true,
      waitingOn: "Has a priority",
      conns: [
        {
          key: "c1",
          layer: "links",
          title: "Related to Audit",
          subtitle: "Your link",
          peers: [{ id: "audit", name: "Audit" }],
          morePeers: 0,
          otherId: "audit",
          onNavigate: null,
        },
      ],
      note: "Check headers",
      noteOpen: false,
      canApprove: true,
      onClose: () => {},
      onCond: () => {},
      onQueue: () => {},
      onPrio: () => {},
      onDesign: () => {},
      onPickPeer: () => {},
      onUnlink: () => {},
      onNoteOpen: () => {},
      onNoteSave: () => true,
      onDetails: () => {},
      onLink: () => {},
      onApprove: () => {},
      t: tr,
    };

    const writable = renderToStaticMarkup(
      <GraphPeekCard {...baseProps} canWrite={true} />,
    );
    expect(writable).toContain('data-fkey="pk-close"');
    expect(writable).toContain('data-fkey="pk-cond"');
    expect(writable).toContain('data-fkey="pk-top"');
    expect(writable).toContain('data-fkey="pk:export"');
    expect(writable).toContain('data-fkey="ta:pk:export"');
    expect(writable).toContain('data-fkey="pk-approve"');
    expect(writable).toContain("[Live]");
    expect(writable).toContain("[2 steps]");
    expect(writable).toContain("<b>[Related to Audit]</b>");
    expect(writable).toContain('<p class="g-pk-d">[Download CSV.]</p>');

    const readOnly = renderToStaticMarkup(
      <GraphPeekCard {...baseProps} canWrite={false} queuePos={0} />,
    );
    expect(readOnly).toContain('data-fkey="pk-cond" disabled=""');
    expect(readOnly).toContain('<span class="prio-t must">[Must]</span>');
    expect(readOnly).not.toContain('data-fkey="pk:export"');
    expect(readOnly).toContain('data-fkey="pk-first"');
    expect(readOnly).toContain('data-fkey="pk-end"');
  });

  it("renders all five GraphPopover kinds with translated facets, flows, areas, and delete confirmation", () => {
    const lists = renderToStaticMarkup(
      <GraphPopover
        kind="lists"
        targetCount={1}
        selPlural="1 selected feature"
        showNew={true}
        delId="l1"
        mine={[{ id: "l1", title: "Sprint", count: 2, mine: true }]}
        built={[{ id: "c:approved", title: "Approved", count: 3, mine: false }]}
        flows={[]}
        onCreate={() => {}}
        onSelect={() => {}}
        onAdd={() => {}}
        onDelete={() => {}}
        onClose={() => {}}
        t={tr}
      />,
    );
    expect(lists).toContain('data-fkey="gl-new"');
    expect(lists).toContain('aria-label="[Press again to delete Sprint]"');
    expect(lists).toContain("<span>[Approved]</span>");

    const filters = renderToStaticMarkup(
      <GraphPopover
        kind="filters"
        hasFilters={true}
        facets={{
          groups: [
            {
              id: "phase",
              label: "Phase",
              selectedCount: 1,
              collapsed: false,
              options: [
                {
                  id: "mvp",
                  label: "Phase 1",
                  count: 2,
                  selected: true,
                  title: "First release",
                  dot: false,
                },
              ],
            },
          ],
          onToggleGroup: () => {},
          onToggleOption: () => {},
        }}
        onClearAll={() => {}}
        onClose={() => {}}
        t={tr}
      />,
    );
    expect(filters).toContain('class="g-pop at-left"');
    expect(filters).toContain("[Phase]");
    expect(filters).toContain("[Phase 1]");
    expect(filters).toContain('title="[First release]"');

    const flows = renderToStaticMarkup(
      <GraphPopover
        kind="flows"
        flows={[{ id: "f1", title: "Export flow", count: 2, enabled: true }]}
        onSetAll={() => {}}
        onToggleFlow={() => {}}
        onClose={() => {}}
        t={tr}
      />,
    );
    expect(flows).toContain('data-fkey="gf:f1"');
    expect(flows).toContain("<span>[Export flow]</span>");

    const menu = renderToStaticMarkup(
      <GraphPopover
        kind="menu"
        title="Mark 1 feature as"
        atBar={true}
        items={[
          {
            label: "Approved",
            swatch: "approved",
            shortcut: "a",
            onSelect: () => {},
          },
        ]}
        onClose={() => {}}
        t={tr}
      />,
    );
    expect(menu).toContain('class="g-pop at-bar"');
    expect(menu).toContain('data-fkey="gm:0"');

    const link = renderToStaticMarkup(
      <GraphPopover
        kind="link"
        atBar={false}
        sourceName="Export"
        linkKind="needs"
        candidates={[{ id: "audit", name: "Audit", area: "Reports" }]}
        onLinkKind={() => {}}
        onPick={() => {}}
        onClose={() => {}}
        t={tr}
      />,
    );
    expect(link).toContain('data-fkey="gk-q"');
    expect(link).toContain("<small>[Reports]</small>");
    expect(link).toContain('aria-pressed="true">[It needs…]');
  });
});
