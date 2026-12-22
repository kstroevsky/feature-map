import { renderToStaticMarkup } from "../../test/render-markup";
import { describe, expect, it, vi } from "vitest";
import {
  CommandPalette,
  filterCommandPaletteItems,
  type CommandPaletteItem,
} from "./command-palette";

const identity = (text: string) => text;

function makeItems(): CommandPaletteItem[] {
  return [
    {
      id: "view:table",
      group: "Views",
      label: "Table",
      detail: "Features",
      shortcut: "1",
      onSelect: vi.fn(),
    },
    {
      id: "feature:export-pdf",
      group: "Features",
      label: "Export PDF",
      rawLabel: true,
      detail: "Reporting",
      rawDetail: true,
      keywords: "export-pdf outdated download",
      onSelect: vi.fn(),
    },
    {
      id: "flow:fl-export",
      group: "User flows",
      label: "Export report flow",
      rawLabel: true,
      detail: "Analyst",
      rawDetail: true,
      onSelect: vi.fn(),
    },
    {
      id: "action:clear-filters",
      group: "Actions",
      label: "Clear all filters",
      onSelect: vi.fn(),
    },
  ];
}

describe("CommandPalette", () => {
  it("renders nothing when closed and renders grouped options when open", () => {
    const items = makeItems();
    expect(
      renderToStaticMarkup(
        <CommandPalette
          open={false}
          items={items}
          onSelectItem={() => {}}
          onClose={() => {}}
          t={identity}
        />,
      ),
    ).toBe("");

    const html = renderToStaticMarkup(
      <CommandPalette
        open={true}
        items={items}
        onSelectItem={() => {}}
        onClose={() => {}}
        t={identity}
      />,
    );
    expect(html).toContain("data-react-command-palette");
    expect(html).toContain('role="dialog"');
    expect(html).toContain('data-fkey="cmd-input"');
    expect(html).toContain('data-cmd-id="view:table"');
    expect(html).toContain('data-cmd-id="feature:export-pdf"');
    expect(html).toContain("Reporting");
    expect(html).toContain("Clear all filters");
  });

  it("renders an empty message when no items exist", () => {
    const html = renderToStaticMarkup(
      <CommandPalette
        open={true}
        items={[]}
        onSelectItem={() => {}}
        onClose={() => {}}
        t={identity}
      />,
    );
    expect(html).toContain("No matching commands");
  });

  it("filters across multiple tokens, keywords, and translated Russian labels", () => {
    const items = makeItems();
    const ru: Record<string, string> = {
      Views: "Разделы",
      Table: "Таблица",
      Features: "Функции",
      Actions: "Действия",
      "Clear all filters": "Сбросить все фильтры",
    };
    const t = (text: string) => ru[text] || text;

    expect(
      filterCommandPaletteItems(items, "pdf outdated", t).map((x) => x.id),
    ).toEqual(["feature:export-pdf"]);
    expect(
      filterCommandPaletteItems(items, "сбросить фильтры", t).map((x) => x.id),
    ).toEqual(["action:clear-filters"]);
    expect(
      filterCommandPaletteItems(items, "разделы таблица", t).map((x) => x.id),
    ).toEqual(["view:table"]);
    expect(
      filterCommandPaletteItems(items, "table", t).map((x) => x.id),
    ).toEqual(["view:table"]);
    expect(filterCommandPaletteItems(items, "no-such-match", t)).toEqual([]);
  });

  it("puts name matches ahead of description matches and keeps each group together", () => {
    const feature = (id: string, label: string, keywords = "") => ({
      id,
      group: "Features",
      label,
      rawLabel: true,
      keywords,
      onSelect: () => {},
    });
    const items: CommandPaletteItem[] = [
      {
        id: "view:decisions",
        group: "Views",
        label: "Decisions",
        keywords: "consent line",
        onSelect: () => {},
      },
      ...Array.from({ length: 60 }, (_, i) =>
        feature(`described-${i}`, `Screen ${i}`, "shows the consent line"),
      ),
      feature("per-session", "Per-session consent screen"),
      feature("lines", "Consent lines archive"),
      feature("exact", "Consent line"),
      {
        id: "flow:withdraw",
        group: "User flows",
        label: "Withdraw consent",
        rawLabel: true,
        onSelect: () => {},
      },
    ];
    const ids = (query: string) =>
      filterCommandPaletteItems(items, query, identity).map((x) => x.id);

    expect(ids("Consent line").slice(0, 3)).toEqual([
      "exact",
      "lines",
      "described-0",
    ]);
    expect(ids("consent").slice(0, 3)).toEqual([
      "lines",
      "exact",
      "per-session",
    ]);
    expect(ids("consent")).toHaveLength(50);

    // Arrow keys follow the list on screen, so one group must never be split by another.
    const groups = filterCommandPaletteItems(items, "consent", identity).map(
      (x) => x.group,
    );
    expect(groups.filter((g, i) => g !== groups[i - 1])).toEqual([
      ...new Set(groups),
    ]);
  });

  it("ranks by the translated name as well as the source name", () => {
    const items: CommandPaletteItem[] = [
      {
        id: "feature:sheet",
        group: "Features",
        label: "Экспорт",
        rawLabel: true,
        keywords: "таблица table",
        onSelect: () => {},
      },
      { id: "view:table", group: "Views", label: "Table", onSelect: () => {} },
    ];
    const t = (text: string) => (text === "Table" ? "Таблица" : text);
    for (const query of ["таблица", "table"]) {
      expect(filterCommandPaletteItems(items, query, t)[0]!.id).toBe(
        "view:table",
      );
    }
  });

  it("caps results at 50 entries for large feature catalogs", () => {
    const many: CommandPaletteItem[] = Array.from({ length: 120 }, (_, i) => ({
      id: `feature:f-${i}`,
      group: "Features",
      label: `Feature ${i}`,
      rawLabel: true,
      onSelect: () => {},
    }));
    expect(filterCommandPaletteItems(many, "", identity)).toHaveLength(50);
    expect(filterCommandPaletteItems(many, "feature", identity)).toHaveLength(
      50,
    );
  });
});
