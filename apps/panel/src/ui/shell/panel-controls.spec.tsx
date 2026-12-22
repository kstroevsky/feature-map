import { renderToStaticMarkup } from "../../test/render-markup";
import { describe, expect, it } from "vitest";
import {
  ActiveFilterBar,
  KeyboardHelpDialog,
  ViewModeControls,
} from "./panel-controls";

const id = (text: string) => text;

describe("panel controls", () => {
  it("renders removable active filter chips with accessible labels", () => {
    const html = renderToStaticMarkup(
      <ActiveFilterBar
        chips={[
          { key: "phase:mvp", label: "MVP", onRemove: () => {} },
          { key: "q", label: "“export”", onRemove: () => {} },
        ]}
        t={id}
      />,
    );
    expect(html).toContain('aria-label="Remove filter MVP"');
    expect(html).toContain('aria-label="Remove filter “export”"');
    expect(html).toContain("#i-x");
  });

  it("renders workspace, graph, overview, and empty table mode controls", () => {
    expect(renderToStaticMarkup(<ViewModeControls mode="table" t={id} />)).toBe(
      "",
    );

    const wsHtml = renderToStaticMarkup(
      <ViewModeControls
        mode="ws"
        menu="lists"
        railOpen={true}
        filterCount={2}
        undoLabel="Approve"
        redoLabel={null}
        onToggleLists={() => {}}
        onToggleRail={() => {}}
        onToggleFilters={() => {}}
        onUndo={() => {}}
        onRedo={() => {}}
        t={id}
      />,
    );
    expect(wsHtml).toContain('data-fkey="wt:lists"');
    expect(wsHtml).toContain('aria-expanded="true"');
    expect(wsHtml).toContain('data-fkey="wt:rail"');
    expect(wsHtml).toContain('aria-pressed="true"');
    expect(wsHtml).toContain('data-fkey="wt:filters"');
    expect(wsHtml).toContain('<span class="n mono">2</span>');
    expect(wsHtml).toContain('title="Undo: Approve (⌘Z)"');
    expect(wsHtml).toContain('data-fkey="wt:redo"');
    expect(wsHtml).toContain('title="Nothing to redo"');

    const graphHtml = renderToStaticMarkup(
      <ViewModeControls
        mode="graph"
        popup="filters"
        filterCount={1}
        listCount={3}
        queueCount={4}
        queueOpen={true}
        onToggleFilters={() => {}}
        onToggleLists={() => {}}
        onToggleQueue={() => {}}
        t={id}
      />,
    );
    expect(graphHtml).toContain('data-fkey="gt:."');
    expect(graphHtml).toContain('data-fkey="gt:l"');
    expect(graphHtml).toContain('data-fkey="gt:q"');
    expect(graphHtml).toContain('aria-pressed="true"');

    const mapHtml = renderToStaticMarkup(
      <ViewModeControls
        mode="map"
        colorOptions={[
          { key: "design", label: "Design" },
          { key: "ready", label: "Readiness" },
        ]}
        selectedColor="ready"
        showNames={true}
        onSelectColor={() => {}}
        onToggleNames={() => {}}
        t={id}
      />,
    );
    expect(mapHtml).toContain('data-fkey="ovc:design"');
    expect(mapHtml).toContain('data-fkey="ovc:ready"');
    expect(mapHtml).toContain('data-fkey="ov-names"');
    expect(mapHtml).toContain("checked");
  });

  it("translates keyboard help headings and shortcut descriptions", () => {
    const html = renderToStaticMarkup(
      <KeyboardHelpDialog
        t={(text) =>
          text === "Keyboard shortcuts" ? "Сочетания клавиш" : text
        }
      />,
    );
    expect(html).toContain("<h2>Сочетания клавиш</h2>");
    expect(html).toContain('<h2 class="keys-sub">On the graph</h2>');
    expect(html).toContain("<kbd>/</kbd>");
    expect(html).toContain("<kbd>Shift</kbd>");
  });
});
