import { renderToStaticMarkup } from "../../test/render-markup";
import { describe, expect, it } from "vitest";
import type { TileLook } from "./tile";
import type { WorkspaceOrderView } from "./workspace-order";
import { WorkspaceRow, type WorkspaceSelectionProps } from "./workspace-row";
import { WorkspaceSide, type WorkspaceSideProps } from "./workspace-side";

const none = () => {};
const look: TileLook = {
  status: "ready",
  calls: 0,
  size: 0,
  quality: false,
  isNew: false,
  outdated: false,
};
const row = (id: string) => ({
  id,
  name: "Feature " + id,
  look,
  picked: false,
  selected: false,
});
const order = (more: Partial<WorkspaceOrderView> = {}): WorkspaceOrderView => ({
  id: "l1",
  title: "Next release",
  own: true,
  deletable: true,
  confirming: false,
  items: [row("a"), row("b"), row("c")],
  ...more,
});
const side = (more: Partial<WorkspaceSideProps> = {}) =>
  renderToStaticMarkup(
    <WorkspaceSide
      activeListId=""
      ownLists={[{ id: "l1", title: "Next release", count: 3, hot: false }]}
      smartLists={[
        { id: "smart:decision", title: "Needs decision", count: 4, hot: true },
      ]}
      flowLists={[
        { id: "smart:flow:f1", title: "Share a link", count: 2, hot: false },
      ]}
      order={null}
      canWrite={true}
      legend={{
        open: true,
        statuses: [
          {
            key: "st:ready",
            label: "Ready",
            title: "Ready",
            look,
            count: 2,
            on: false,
          },
          {
            key: "st:idea",
            label: "Idea",
            title: "Idea",
            look,
            count: 0,
            on: false,
          },
          {
            key: "is:new",
            label: "New",
            title: "New",
            look,
            count: 0,
            on: true,
          },
        ],
        sizes: [],
      }}
      onToggleKey={none}
      onMark={none}
      onPreviewMark={none}
      onPreviewList={none}
      onFind={none}
      onNewList={none}
      onFocusList={none}
      onCloseOrder={none}
      onDeleteList={none}
      onPickFeature={none}
      onNudge={none}
      onRemove={none}
      onDragStart={none}
      onDropOn={none}
      t={(text) => text}
      {...more}
    />,
  );
const tag = (html: string, mark: string) =>
  html.match(new RegExp(`<button[^>]*${mark}[^>]*>`))?.[0];

describe("the left column of the workspace", () => {
  it("shows the open list as pressed and what holds work back as hot", () => {
    const html = side({ activeListId: "l1" });
    expect(tag(html, 'data-fkey="wl:l1"')).toContain('aria-pressed="true"');
    expect(tag(html, 'data-fkey="wl:smart:decision"')).toContain(
      'aria-pressed="false"',
    );
    expect(html).toContain('<small class="hot">4</small>');
    expect(html).toContain('<small class="plain">2</small>');
  });

  it("puts the order of the open list in the place of the user flows", () => {
    expect(side()).toContain("User flows");
    const html = side({ order: order() });
    expect(html).not.toContain("User flows");
    expect(html.match(/data-fkey="wo:[abc]"/g)).toHaveLength(3);
  });

  it("moves a row by buttons too, and stops at both ends", () => {
    const html = side({ order: order() });
    const off = (label: string) =>
      / disabled/.test(tag(html, `aria-label="${label}"`)!);
    expect(off("Move up: Feature a")).toBe(true);
    expect(off("Move down: Feature a")).toBe(false);
    expect(off("Move up: Feature c")).toBe(false);
    expect(off("Move down: Feature c")).toBe(true);
  });

  it("takes features only out of the person's own lists", () => {
    const smart = order({ own: false, deletable: false });
    expect(side({ order: order() })).toContain("Remove from the list: ");
    expect(side({ order: smart })).not.toContain("Remove from the list: ");
    expect(side({ order: smart })).not.toContain('data-fkey="wo-delete"');
  });

  it("asks for a second press before it deletes a list", () => {
    expect(side({ order: order() })).toContain("Delete the list");
    const html = side({ order: order({ confirming: true }) });
    expect(html).toContain("Press again to delete");
    expect(html).toContain('data-confirm="1"');
  });

  it("only shows when nothing can be saved", () => {
    const html = side({ order: order(), canWrite: false });
    expect(html).not.toContain('data-fkey="wl-new"');
    expect(html).not.toContain("draggable");
    expect(html).not.toContain("Move up");
  });

  it("turns off a row of the key that would light nothing, unless it is on", () => {
    const html = side();
    expect(tag(html, 'data-fkey="wkf:st:ready"')).not.toContain(" disabled");
    expect(tag(html, 'data-fkey="wkf:st:idea"')).toContain(" disabled");
    expect(tag(html, 'data-fkey="wkf:is:new"')).not.toContain(" disabled");
    const folded = side({ legend: { open: false, statuses: [], sizes: [] } });
    expect(tag(folded, 'data-fkey="wkey"')).toContain('aria-expanded="false"');
  });
});

describe("the row above the map", () => {
  const item = {
    id: "q1",
    kind: "q",
    title: "Which file types?",
    waits: "6 features wait",
    where: "Share",
    on: false,
    onMark: none,
    onOpen: none,
    onPreview: none,
  };
  const draw = (
    selection: WorkspaceSelectionProps | null,
    first = [item],
    total = 12,
  ) =>
    renderToStaticMarkup(
      <WorkspaceRow
        selection={selection}
        first={first}
        total={total}
        menuOpen={false}
        onAll={none}
        t={(text) => text}
      />,
    );
  const selected = (selectedCount: number): WorkspaceSelectionProps => ({
    selectedCount,
    names: "Export, Settings",
    activeMenu: "",
    rmList: null,
    onApprove: none,
    onMenu: none,
    onRmList: none,
    onTop: none,
    onTable: none,
    onClear: none,
  });

  it("names what to decide first, and says so when nothing waits", () => {
    const html = draw(null);
    expect(html).toContain("All 12 open items");
    expect(html).toContain("<b>#1</b>");
    expect(html).toContain("6 features wait • Share");
    const quiet = draw(null, [], 0);
    expect(quiet).toContain("Decide first");
    expect(quiet).toContain("No open items");
    expect(quiet).not.toContain("<button");
  });

  it("becomes the actions of a selection; two features can be linked", () => {
    const off = (count: number) =>
      / disabled/.test(tag(draw(selected(count)), 'data-fkey="wb:Link"')!);
    expect(draw(selected(2))).not.toContain("Decide first");
    expect([off(1), off(2), off(3)]).toEqual([true, false, true]);
  });

  it("takes features off the open list with a short button, whatever the list is called", () => {
    const html = draw({
      ...selected(1),
      rmList: "A very long name of a list",
    });
    const button = tag(
      html,
      'data-fkey="wb:Remove from “A very long name of a list”"',
    );
    expect(button).toBeDefined();
    expect(html).toContain("Remove from the list");
    expect(html).not.toContain(">Remove from “");
    expect(draw(selected(1))).not.toContain("Remove from");
  });
});
