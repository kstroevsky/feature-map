import { describe, expect, it } from "vitest";
import {
  formatFeatureListExport,
  type FeatureExportRow,
} from "./feature-export";

const SAMPLE_ROWS: FeatureExportRow[] = [
  {
    name: "Export\tReport | CSV",
    isSuggested: false,
    area: "Data",
    phase: "1",
    statusLabel: "Clickable",
    walkthroughSteps: 3,
    boundCount: 5,
    priorityLabel: "Must",
    note: "Ship\nfirst\twith | pipes",
    url: "https://example.test/#f-export",
  },
  {
    name: "Audit trail",
    isSuggested: true,
    area: "Security",
    phase: "-",
    statusLabel: "Not designed",
    walkthroughSteps: 0,
    boundCount: 2,
    priorityLabel: "",
    note: "",
    url: "https://example.test/#f-audit",
  },
  {
    name: "Offline sync",
    isSuggested: false,
    area: "Core",
    phase: "2",
    statusLabel: "Not designed",
    walkthroughSteps: 0,
    boundCount: 0,
    priorityLabel: "Should",
    note: "",
    url: "https://example.test/#f-offline",
  },
];

describe("formatFeatureListExport", () => {
  it("formats TSV rows with tabs normalized and exact legacy column labels", () => {
    const tsv = formatFeatureListExport(SAMPLE_ROWS, "tsv");
    const lines = tsv.split("\n");
    expect(lines).toHaveLength(4);
    expect(lines[0]).toBe(
      "Feature\tArea\tPhase\tStatus\tDesign\tPriority\tNote\tLink",
    );
    expect(lines[1]).toBe(
      "Export Report | CSV\tData\tPhase 1\tClickable\t3-step walkthrough\tMust\tShip first with | pipes\thttps://example.test/#f-export",
    );
    expect(lines[2]).toBe(
      "Audit trail (suggested)\tSecurity\tNot phased\tSuggested\t2 outlined\t\t\thttps://example.test/#f-audit",
    );
    expect(lines[3]).toBe(
      "Offline sync\tCore\tPhase 2\tNot designed\t\tShould\t\thttps://example.test/#f-offline",
    );
  });

  it("formats Markdown tables with escaped pipes and preserves empty lists cleanly", () => {
    const md = formatFeatureListExport(SAMPLE_ROWS, "md");
    const lines = md.split("\n");
    expect(lines[0]).toBe(
      "| Feature | Area | Phase | Status | Design | Priority | Note | Link |",
    );
    expect(lines[1]).toBe("| --- | --- | --- | --- | --- | --- | --- | --- |");
    expect(lines[2]).toBe(
      "| Export\tReport \\| CSV | Data | Phase 1 | Clickable | 3-step walkthrough | Must | Ship first with \\| pipes | https://example.test/#f-export |",
    );
    expect(lines[3]).toContain(
      "| Audit trail (suggested) | Security | Not phased | Suggested | 2 outlined |",
    );

    const empty = formatFeatureListExport([], "md");
    expect(empty.split("\n")).toHaveLength(2);

    const emptyTsv = formatFeatureListExport([], "tsv");
    expect(emptyTsv).toBe(
      "Feature\tArea\tPhase\tStatus\tDesign\tPriority\tNote\tLink",
    );

    const unknownFallback = formatFeatureListExport(SAMPLE_ROWS, "unknown");
    expect(unknownFallback).toBe(md);
  });
});
