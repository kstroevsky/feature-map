import { renderToStaticMarkup } from "../../test/render-markup";
import { describe, expect, it } from "vitest";
import {
  WorkspaceActionBar,
  WorkspaceKeyPanel,
  WorkspaceTopBar,
} from "./workspace-chrome";
import {
  WorkspaceEdgeCard,
  WorkspacePeekCard,
  WorkspacePopover,
} from "./workspace-overlays";
import { WorkspaceRail } from "./workspace-rail";

const tr = (text: string) => `[${text}]`;

describe("workspace chrome components", () => {
  it("renders WorkspaceTopBar controls, layers, and flow picker with translation", () => {
    const html = renderToStaticMarkup(
      <WorkspaceTopBar
        level="micro"
        layout="hierarchy"
        lines={true}
        areaLinks={false}
        screenLines={true}
        hasScreen={true}
        layers={[
          {
            key: "flow",
            label: "Flows",
            summary: "User flows",
            shortcut: "1",
            active: true,
          },
          {
            key: "screen",
            label: "Same screen",
            summary: "Shared screens",
            shortcut: "3",
            active: true,
          },
        ]}
        flows={[{ id: "f1", title: "Export flow" }]}
        activeFlow="f1"
        onLevel={() => {}}
        onLayout={() => {}}
        onRelayout={() => {}}
        onToggle={() => {}}
        onLayer={() => {}}
        onFlow={() => {}}
        t={tr}
      />,
    );
    expect(html).toContain('aria-pressed="true" data-fkey="wlv:micro"');
    expect(html).toContain('aria-pressed="true" data-fkey="wly:hierarchy"');
    expect(html).toContain('data-fkey="wre"');
    expect(html).toContain('data-fkey="wsw:screenLines"');
    expect(html).toContain('data-fkey="wr:flow"');
    expect(html).toContain('data-fkey="wflow"');
    expect(html).toContain("[Export flow]");
  });

  it("renders WorkspaceActionBar with conditional list removal and Link pair rule", () => {
    const one = renderToStaticMarkup(
      <WorkspaceActionBar
        selectedCount={1}
        activeMenu="status"
        rmList="Sprint"
        onApprove={() => {}}
        onMenu={() => {}}
        onRmList={() => {}}
        onTop={() => {}}
        onTable={() => {}}
        onClear={() => {}}
        t={tr}
      />,
    );
    expect(one).toContain("<b>[1 selected]</b>");
    expect(one).toContain('data-fkey="wb:Remove from “Sprint”"');
    expect(one).toContain(
      'data-fkey="wb:Link" data-pop="1" aria-expanded="false" disabled=""',
    );

    const two = renderToStaticMarkup(
      <WorkspaceActionBar
        selectedCount={2}
        activeMenu=""
        rmList={null}
        onApprove={() => {}}
        onMenu={() => {}}
        onRmList={() => {}}
        onTop={() => {}}
        onTable={() => {}}
        onClear={() => {}}
        t={tr}
      />,
    );
    expect(two).not.toContain(
      'data-fkey="wb:Link" data-pop="1" aria-expanded="false" disabled',
    );
  });

  it("renders WorkspaceKeyPanel open and shut states with status filter counts", () => {
    const open = renderToStaticMarkup(
      <WorkspaceKeyPanel
        open={true}
        micro={true}
        areasOpen={false}
        featsOpen={true}
        counts={{
          decision: 2,
          approved: 4,
          approvedByYou: 1,
          refine: 3,
          experimental: 1,
        }}
        filters={["decision"]}
        onToggle={() => {}}
        onSec={() => {}}
        onFilter={() => {}}
        onClear={() => {}}
        t={tr}
      />,
    );
    expect(open).toContain('data-fkey="wkey"');
    expect(open).toContain('aria-expanded="false" data-fkey="wks:areas"');
    expect(open).toContain('aria-pressed="true" data-fkey="wkf:decision"');
    expect(open).toContain("[filled: by you (1)]");
    expect(open).toContain("ws-key-clear");

    const shut = renderToStaticMarkup(
      <WorkspaceKeyPanel
        open={false}
        micro={false}
        areasOpen={true}
        featsOpen={false}
        counts={{
          decision: 0,
          approved: 0,
          approvedByYou: 0,
          refine: 0,
          experimental: 0,
        }}
        filters={[]}
        onToggle={() => {}}
        onSec={() => {}}
        onFilter={() => {}}
        onClear={() => {}}
        t={tr}
      />,
    );
    expect(shut).toContain('aria-expanded="false" data-fkey="wkey"');
    expect(shut).not.toContain('data-fkey="wks:areas"');
  });

  it("renders WorkspaceRail sections and focused draggable order list", () => {
    const html = renderToStaticMarkup(
      <WorkspaceRail
        activeListId="l1"
        ownLists={[{ id: "l1", title: "Sprint", count: 1, mine: true }]}
        smartLists={[
          { id: "smart:queue", title: "Your queue", count: 0, mine: false },
        ]}
        flowLists={[
          { id: "flow:f1", title: "Export flow", count: 1, mine: false },
        ]}
        focusedList={{
          id: "l1",
          title: "Sprint",
          mine: true,
          items: [
            {
              id: "export",
              name: "Export report",
              area: "Reports",
              status: "approved",
              setBy: true,
              selected: true,
            },
          ],
        }}
        canWrite={true}
        onNewList={() => {}}
        onFocusList={() => {}}
        onCloseFocus={() => {}}
        onPickFeature={() => {}}
        onDragStart={() => {}}
        onDropOn={() => {}}
        t={tr}
      />,
    );
    expect(html).toContain('data-fkey="wl:l1"');
    expect(html).toContain('data-fkey="wo:export"');
    expect(html).toContain('draggable="true" data-id="export" class="sel"');
    expect(html).toContain("[Your queue]");
    expect(html).toContain("<small>[Reports]</small>");
  });

  it("renders WorkspacePeekCard, WorkspaceEdgeCard, and WorkspacePopover variants with translation", () => {
    const peek = renderToStaticMarkup(
      <WorkspacePeekCard
        id="export"
        name="Export report"
        crumb="[Reports] · [MVP]"
        desc="Download CSV."
        stKey="approved"
        setBy={true}
        autoSt="Needs refinement"
        stOpts={[{ k: "approved", t: "Approved" }]}
        list={{ title: "Sprint", mine: true, pos: 1, total: 2 }}
        queuePos={1}
        isFeature={true}
        prio="must"
        prioLabel="Must"
        prios={[{ k: "must", t: "Must" }]}
        status={{
          kind: "status",
          className: "sts",
          text: "Live",
          title: "Live",
        }}
        design={{
          kind: "bound",
          className: "dbtn",
          dataFkey: "bd:export",
          ariaLabel: "Show Export report",
          icon: "i-play",
          text: "2 steps",
        }}
        bound={true}
        waitingOn={null}
        conns={[
          {
            key: "c1",
            layer: "links",
            title: "Related to Audit",
            subtitle: "Your link",
            peers: [],
            morePeers: 0,
            otherId: "audit",
            onNavigate: null,
          },
        ]}
        moreConns={2}
        note=""
        noteOpen={false}
        canWrite={true}
        canApprove={false}
        onClose={() => {}}
        onSt={() => {}}
        onNudge={() => {}}
        onTop={() => {}}
        onPrio={() => {}}
        onDesign={() => {}}
        onPickPeer={() => {}}
        onNoteOpen={() => {}}
        onNoteSave={() => true}
        onDetails={() => {}}
        onApprove={() => {}}
        t={tr}
      />,
    );
    expect(peek).toContain('data-fkey="wpk-st"');
    expect(peek).toContain('data-fkey="wpk:export"');
    expect(peek).toContain('data-fkey="wpk-details"');
    expect(peek).toContain("[Live]");
    expect(peek).toContain("[2 steps]");
    expect(peek).toContain("<b>[Related to Audit]</b>");
    expect(peek).toContain("[and 2 more in the details]");

    const edge = renderToStaticMarkup(
      <WorkspaceEdgeCard
        crumb="Your link"
        title="Needs"
        rows={[
          {
            key: "r1",
            layerClass: "links",
            aId: "export",
            aName: "Export",
            bId: "audit",
            bName: "Audit",
            directed: true,
            why: "Same board",
            removable: true,
          },
        ]}
        onClose={() => {}}
        onPick={() => {}}
        onUnlink={() => {}}
        t={tr}
      />,
    );
    expect(edge).toContain("[Your link]");
    expect(edge).toContain("[Remove this link]");

    const listsPop = renderToStaticMarkup(
      <WorkspacePopover
        kind="lists"
        initQ=""
        delId="l1"
        ownLists={[
          { id: "l1", title: "Sprint", count: 2, mine: true, deletable: true },
        ]}
        smartLists={[]}
        flowLists={[]}
        onQ={() => {}}
        onSelect={() => {}}
        onArmDel={() => {}}
        onDel={() => {}}
        onClose={() => {}}
        t={tr}
      />,
    );
    expect(listsPop).toContain('data-fkey="wl-query"');
    expect(listsPop).toContain('data-fkey="wlp:l1"');
    expect(listsPop).toContain('data-confirm="1"');

    const filtersPop = renderToStaticMarkup(
      <WorkspacePopover
        kind="filters"
        hasFilters={true}
        facets={{
          groups: [
            {
              id: "phase",
              label: "Phase",
              selectedCount: 1,
              collapsed: false,
              options: [],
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
    expect(filtersPop).toContain("[Phase]");
    expect(filtersPop).toContain("[Clear all]");

    const addPop = renderToStaticMarkup(
      <WorkspacePopover
        kind="add"
        placeholder="New list from the 2 selected features"
        items={[{ label: "Sprint", raw: true, count: 2, onSelect: () => {} }]}
        onCreate={() => {}}
        onClose={() => {}}
        t={tr}
      />,
    );
    expect(addPop).toContain('data-fkey="wm-new"');
    expect(addPop).toContain('data-fkey="wm:0"');

    const posPop = renderToStaticMarkup(
      <WorkspacePopover
        kind="pos"
        title="Move to position"
        listTitle="Sprint"
        listLength={3}
        onMove={() => {}}
        onClose={() => {}}
        t={tr}
      />,
    );
    expect(posPop).toContain('data-fkey="wm-pos"');

    const commentPop = renderToStaticMarkup(
      <WorkspacePopover
        kind="comment"
        title="Comment on 2 features"
        kinds={[{ k: "idea", t: "Idea" }]}
        onSave={() => {}}
        onClose={() => {}}
        t={tr}
      />,
    );
    expect(commentPop).toContain('data-fkey="wm-text"');
    expect(commentPop).toContain("[Idea]");
  });
});
