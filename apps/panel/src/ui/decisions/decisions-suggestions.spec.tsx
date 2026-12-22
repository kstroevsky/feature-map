import { renderToStaticMarkup } from "../../test/render-markup";
import { describe, expect, it } from "vitest";
import {
  DecisionsSuggestionFilter,
  DecisionsSuggestionTableBody,
  type DecisionsSuggestionRow,
} from "./decisions-suggestions";

describe("DecisionsSuggestionFilter", () => {
  it("renders translated filter buttons, counts, and C6 data-fkey hooks", () => {
    const markup = renderToStaticMarkup(
      <div role="group">
        <DecisionsSuggestionFilter
          activeFilter="untriaged"
          onSelectFilter={() => {}}
          t={(text) =>
            text === "Waiting for you"
              ? "Ждёт вас"
              : text === "All"
                ? "Все"
                : text
          }
          options={[
            { key: "untriaged", label: "Waiting for you", count: 2 },
            { key: "accepted", label: "Accepted", count: 1 },
            { key: "all", label: "All", count: 3 },
          ]}
        />
      </div>,
    );

    expect(markup).toContain('data-fkey="sf:untriaged"');
    expect(markup).toContain('aria-pressed="true"');
    expect(markup).toContain("Ждёт вас");
    expect(markup).toContain('<span class="n">2</span>');
    expect(markup).toContain('data-fkey="sf:all"');
    expect(markup).toContain("Все");
    expect(markup).toContain('data-decisions-suggestions-island=""');
    expect(markup).toContain('data-i18n-skip=""');
  });
});

describe("DecisionsSuggestionTableBody", () => {
  const sampleRows: DecisionsSuggestionRow[] = [
    {
      id: "add-export",
      kind: "add",
      title: "Add CSV export",
      subtext: "New feature · Reports · Agent",
      features: [],
      problem: "Users cannot export tables.",
      proposal: "Add CSV download button.",
      phaseBadge: { className: "p p2", text: "P2" },
      status: "",
      whoLine: null,
    },
    {
      id: "improve-sync",
      kind: "improve",
      title: "Clarify sync state",
      subtext: "Improves · Designer",
      features: [{ id: "report-export", name: "Report export" }],
      problem: "Sync status is hidden.",
      proposal: "Show explicit sync badge.",
      phaseBadge: null,
      status: "rejected",
      whoLine: "Set by Reviewer · 20 Dec 2026",
    },
  ];

  it("renders add and improve rows with C6 hooks, rejected class, and read-only state", () => {
    const markup = renderToStaticMarkup(
      <table>
        <tbody>
          <DecisionsSuggestionTableBody
            rows={sampleRows}
            activeFilter="all"
            canWrite={false}
            onSelectAddFeature={() => {}}
            onOpenFeature={() => {}}
            onSetStatus={() => {}}
            t={(text) => text}
          />
        </tbody>
      </table>,
    );

    expect(markup).toContain('id="s-add-export"');
    expect(markup).toContain('class="linkbtn tt"');
    expect(markup).toContain("New feature · Reports · Agent");
    expect(markup).toContain('class="p p2"');
    expect(markup).toContain('id="s-improve-sync" class="done"');
    expect(markup).toContain('data-fkey="fc:report-export"');
    expect(markup).toContain('data-fkey="st:improve-sync:rejected"');
    expect(markup).toContain('aria-pressed="true"');
    expect(markup).toContain("disabled");
    expect(markup).toContain("Set by Reviewer · 20 Dec 2026");
  });

  it("renders filter-specific empty states when no rows match", () => {
    const untriaged = renderToStaticMarkup(
      <table>
        <tbody>
          <DecisionsSuggestionTableBody
            rows={[]}
            activeFilter="untriaged"
            canWrite
            onSelectAddFeature={() => {}}
            onOpenFeature={() => {}}
            onSetStatus={() => {}}
            t={(text) => text}
          />
        </tbody>
      </table>,
    );
    const filtered = renderToStaticMarkup(
      <table>
        <tbody>
          <DecisionsSuggestionTableBody
            rows={[]}
            activeFilter="accepted"
            canWrite
            onSelectAddFeature={() => {}}
            onOpenFeature={() => {}}
            onSetStatus={() => {}}
            t={(text) => text}
          />
        </tbody>
      </table>,
    );

    expect(untriaged).toContain(
      "Nothing waiting: every suggestion has a call.",
    );
    expect(filtered).toContain("None here.");
  });

  it("toggles active status off when clicking the already-selected triage option", () => {
    const calls: Array<[string, string]> = [];
    const targetRow = sampleRows[1]!;
    const tree = DecisionsSuggestionTableBody({
      rows: [targetRow],
      activeFilter: "all",
      canWrite: true,
      onSelectAddFeature: () => {},
      onOpenFeature: () => {},
      onSetStatus: (id, status) => calls.push([id, status]),
      t: (text) => text,
    });
    const rowElements = tree.props.children as Array<{
      props: { children: unknown[] };
    }>;
    const rowEl = rowElements[0]!;
    const triageCell = rowEl.props.children[4] as {
      props: {
        children: Array<{
          props: { children: Array<{ props: { onClick: () => void } }> };
        }>;
      };
    };
    const buttons = triageCell.props.children[0]!.props.children;
    buttons[0]!.props.onClick(); // Accept -> "accepted"
    buttons[2]!.props.onClick(); // Reject (already active) -> ""
    expect(calls).toEqual([
      ["improve-sync", "accepted"],
      ["improve-sync", ""],
    ]);
  });

  it("assigns distinct React keys when a suggestion references the same feature twice", () => {
    const duplicateRow: DecisionsSuggestionRow = {
      ...sampleRows[1]!,
      features: [
        { id: "report-export", name: "Report export" },
        { id: "report-export", name: "Report export" },
      ],
    };
    const tree = DecisionsSuggestionTableBody({
      rows: [duplicateRow],
      activeFilter: "all",
      canWrite: true,
      onSelectAddFeature: () => {},
      onOpenFeature: () => {},
      onSetStatus: () => {},
      t: (text) => text,
    });
    const rowEl = (
      tree.props.children as Array<{
        props: {
          children: Array<{
            props: {
              children: {
                props: {
                  children: Array<{
                    props?: { children?: Array<{ key: string }> };
                  }>;
                };
              };
            };
          }>;
        };
      }>
    )[0]!;
    const chipListEl = rowEl.props.children[0]!.props.children.props
      .children[2] as unknown as {
      type: (props: unknown) => { props: { children: Array<{ key: string }> } };
      props: unknown;
    };
    const chips = chipListEl.type(chipListEl.props).props.children;
    expect(chips.map((chip) => chip.key)).toEqual([
      "report-export:0",
      "report-export:1",
    ]);
  });
});
