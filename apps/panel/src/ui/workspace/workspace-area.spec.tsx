import { renderToStaticMarkup } from "../../test/render-markup";
import { describe, expect, it } from "vitest";
import type { TileLook } from "./tile";
import { WorkspaceArea, type WorkspaceAreaProps } from "./workspace-area";
import { WorkspacePopover } from "./workspace-popover";

const none = () => {};
const t = (text: string) => text;
const look = (status: string): TileLook => ({
  status,
  calls: 1,
  size: 0,
  quality: false,
  isNew: false,
  outdated: false,
});
const row = (id: string, status: string, word: string, opacity = 1) => ({
  id,
  name: "Feature " + id,
  look: look(status),
  label: "Feature " + id,
  word,
  pressed: false,
  selected: false,
  opacity,
  current: id === "a",
});
const area = (more: Partial<WorkspaceAreaProps> = {}) =>
  renderToStaticMarkup(
    <WorkspaceArea
      view="area"
      title="Share"
      ready={1}
      total={2}
      dock={[
        {
          area: "Core",
          title: "Core",
          ready: 3,
          total: 4,
          label: "Core 3/4",
          parts: [],
        },
      ]}
      tabs={[{ key: "all", label: "All", count: 2, on: true }]}
      perColumn={0}
      rows={[row("a", "ready", ""), row("b", "decision", "Decide", 0.15)]}
      summary={null}
      onBack={none}
      onArea={none}
      onTab={none}
      onPick={none}
      onDetails={none}
      onFocus={none}
      t={t}
      {...more}
    />,
  );

describe("an area as a list", () => {
  it("names every feature and says a word only about those that need work", () => {
    const html = area();
    expect(html).toContain('<span class="wn">Feature a</span></button>');
    expect(html).toContain('<small class="c-decision">Decide</small>');
    expect(html).toContain('<li style="opacity:0.15">');
    expect(html).toContain("--rows:1");
    expect(html.match(/data-tile="[^"]*"[^>]*tabindex="0"/g)).toHaveLength(1);
  });

  it("keeps the other areas and the way back in reach", () => {
    const html = area();
    expect(html).toContain('data-fkey="wa-back"');
    expect(html).toContain('aria-label="Core 3/4"');
  });

  it("lists six of the calls that wait here, and counts the rest", () => {
    const asks = Array.from({ length: 8 }, (_, i) => ({
      id: "q" + i,
      kind: i ? "q" : "s",
      title: `Call ${i}.`,
      onOpen: none,
    }));
    const html = area({ summary: { asks, ties: [] } });
    expect(html.match(/Call \d\./g)).toHaveLength(6);
    expect(html).toContain('<b class="c-idea">+</b>');
    expect(html).toContain("And 2 more");
    expect(html).not.toContain("Linked areas");
    expect(area({ summary: { asks: [], ties: [] } })).not.toContain("wa-sum");
  });
});

describe("the menus of the workspace", () => {
  it("shows each kind of link as a switch with its key", () => {
    const html = renderToStaticMarkup(
      <WorkspacePopover
        kind="links"
        items={[
          {
            key: "flow",
            label: "Flow",
            summary: "Steps of a user flow",
            shortcut: "1",
            on: true,
            onToggle: none,
          },
          {
            key: "screen",
            label: "Screen",
            summary: "On the same screen",
            shortcut: "3",
            on: false,
            onToggle: none,
          },
        ]}
        onClose={none}
        t={t}
      />,
    );
    expect(html.match(/role="switch" aria-checked="(true|false)"/g)).toEqual([
      'role="switch" aria-checked="true"',
      'role="switch" aria-checked="false"',
    ]);
    expect(html).toContain("<kbd>3</kbd>");
  });

  it("lists the open items and says how many belong to no feature", () => {
    const open = (elsewhere: number) =>
      renderToStaticMarkup(
        <WorkspacePopover
          kind="open"
          items={[
            {
              id: "q1",
              kind: "q",
              title: "Which file types?",
              waits: "6 features wait",
              where: "Share",
              on: true,
              onMark: none,
              onOpen: none,
              onPreview: none,
            },
          ]}
          elsewhere={elsewhere}
          onDecisions={none}
          onClose={none}
          t={t}
        />,
      );
    expect(open(0)).toContain('aria-label="Open it: Which file types?"');
    expect(open(0)).not.toContain("about no feature");
    expect(open(3)).toContain("3 more about no feature on the map: Decisions");
  });
});
