export interface FeatureExportRow {
  name: string;
  isSuggested: boolean;
  area: string;
  phase: string;
  statusLabel: string;
  walkthroughSteps: number;
  boundCount: number;
  priorityLabel: string;
  note: string;
  url: string;
}

const HEADERS = [
  "Feature",
  "Area",
  "Phase",
  "Status",
  "Design",
  "Priority",
  "Note",
  "Link",
] as const;

/** Format a feature table snapshot as TSV or Markdown matching the legacy export menu. */
export function formatFeatureListExport(
  rows: readonly FeatureExportRow[],
  format: "tsv" | "md" | string,
): string {
  const cells = rows.map((row) => [
    row.name + (row.isSuggested ? " (suggested)" : ""),
    row.area,
    row.phase === "-" ? "Not phased" : "Phase " + row.phase,
    row.isSuggested ? "Suggested" : row.statusLabel,
    row.walkthroughSteps
      ? row.walkthroughSteps + "-step walkthrough"
      : row.boundCount
        ? row.boundCount + " outlined"
        : "",
    row.priorityLabel,
    (row.note || "").replace(/\s+/g, " "),
    row.url,
  ]);

  if (format === "tsv") {
    return [[...HEADERS], ...cells]
      .map((line) =>
        line.map((cell) => String(cell).replace(/\t/g, " ")).join("\t"),
      )
      .join("\n");
  }

  return [
    "| " + HEADERS.join(" | ") + " |",
    "|" + HEADERS.map(() => " --- ").join("|") + "|",
    ...cells.map(
      (line) =>
        "| " +
        line.map((cell) => String(cell).replace(/\|/g, "\\|")).join(" | ") +
        " |",
    ),
  ].join("\n");
}
