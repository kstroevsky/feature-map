import { Fragment, type MouseEvent } from "react";

export interface FeatureTableFlag {
  id: string;
  className: string;
  title: string;
  ariaLabel?: string;
  icon?: string;
  text?: string;
}

export interface FeatureTablePlatform {
  id: string;
  className: string;
  title: string;
  ariaLabel: string;
  text: string;
}

export interface FeatureTableStatus {
  kind: "suggested" | "quality" | "status";
  className: string;
  text: string;
  title?: string;
  platforms?: readonly FeatureTablePlatform[];
  gap?: { title: string; ariaLabel: string };
}

export interface FeatureTablePhase {
  className: string;
  title: string;
  text: string;
  inferredTitle?: string;
}

export interface FeatureTableDesign {
  kind: "not-screen" | "unbound" | "bound";
  text: string;
  title?: string;
  ariaLabel?: string;
  icon?: string;
  className?: string;
  dataFkey?: string;
}

export interface FeatureTablePriority {
  kind: "muted" | "text" | "select";
  value: string;
  text: string;
  className?: string;
  title?: string;
  ariaLabel?: string;
  dataFkey?: string;
  options?: readonly { value: string; label: string }[];
}

export interface FeatureTableRow {
  id: string;
  kind: "feature" | "add";
  name: string;
  desc: string;
  area: string;
  suggestedLabel: string;
  retiredTitle?: string;
  phase: FeatureTablePhase;
  status: FeatureTableStatus;
  design: FeatureTableDesign;
  priority: FeatureTablePriority;
  flags: readonly FeatureTableFlag[];
}

export interface FeatureTableGroup {
  key: string;
  label: string;
  subtitle: string;
  collapsed: boolean;
  rows: readonly FeatureTableRow[];
  statusCounts: Readonly<Record<"live" | "clickable" | "drawn", number>>;
}

export interface FeatureTableProps {
  groups: readonly FeatureTableGroup[];
  groupBy: string;
  selectedFeatureId: string | null;
  t: (text: string) => string;
  onOpenFeature: (featureId: string) => void;
  onOpenDesign: (featureId: string) => void;
  onSetPriority: (featureId: string, priority: string) => void;
  onToggleGroup: (groupKey: string) => void;
}

function Icon({
  name,
  className = "icon",
}: {
  name: string;
  className?: string;
}) {
  return (
    <svg className={className} aria-hidden="true">
      <use href={"#" + name} />
    </svg>
  );
}

export interface FeatureTableCopyMenuProps {
  t: (text: string) => string;
  onCopy: (format: "md" | "tsv") => void;
}

/** Render the table export menu while the legacy host prepares and copies its data. */
export function FeatureTableCopyMenu({ t, onCopy }: FeatureTableCopyMenuProps) {
  return (
    <>
      <button type="button" data-copy-format="md" onClick={() => onCopy("md")}>
        <span>{t("As a Markdown table")}</span>
        <small>{t("For issues, docs and chat")}</small>
      </button>
      <button
        type="button"
        data-copy-format="tsv"
        onClick={() => onCopy("tsv")}
      >
        <span>{t("As rows for a spreadsheet")}</span>
        <small>{t("Paste into Sheets or Excel")}</small>
      </button>
    </>
  );
}

function StatusBar({
  counts,
  total,
}: {
  counts: FeatureTableGroup["statusCounts"];
  total: number;
}) {
  const denominator = total || 1;
  return (
    <span className="sbar" aria-hidden="true">
      {(["live", "clickable", "drawn"] as const).map((status) =>
        counts[status] ? (
          <i
            key={status}
            className={status}
            style={{ width: (counts[status] / denominator) * 100 + "%" }}
          />
        ) : null,
      )}
    </span>
  );
}

function StatusCell({ status }: { status: FeatureTableStatus }) {
  if (status.kind === "suggested") {
    return <span className={status.className}>{status.text}</span>;
  }

  if (status.kind === "quality") {
    return (
      <span className={status.className} title={status.title}>
        {status.text}
      </span>
    );
  }

  return (
    <span className="cellrow">
      <span className={status.className} title={status.title}>
        {status.text}
      </span>
      {status.platforms?.map((platform) => (
        <span
          key={platform.id}
          className={platform.className}
          title={platform.title}
          aria-label={platform.ariaLabel}
        >
          {platform.text}
        </span>
      ))}
      {status.gap ? (
        <span
          className="gap"
          title={status.gap.title}
          aria-label={status.gap.ariaLabel}
        >
          <Icon name="i-gap" />
        </span>
      ) : null}
    </span>
  );
}

function DesignCell({
  design,
  onOpenDesign,
  featureId,
}: {
  design: FeatureTableDesign;
  onOpenDesign: (featureId: string) => void;
  featureId: string;
}) {
  if (design.kind !== "bound") {
    return (
      <span
        className="muted"
        title={design.title}
        aria-label={design.ariaLabel}
      >
        {design.text}
      </span>
    );
  }

  return (
    <button
      type="button"
      className={design.className || "dbtn"}
      data-fkey={design.dataFkey}
      aria-label={design.ariaLabel}
      onClick={(event) => {
        event.stopPropagation();
        onOpenDesign(featureId);
      }}
    >
      <Icon name={design.icon || "i-frame"} />
      {design.text}
    </button>
  );
}

function PriorityCell({
  priority,
  featureId,
  onSetPriority,
}: {
  priority: FeatureTablePriority;
  featureId: string;
  onSetPriority: (featureId: string, priority: string) => void;
}) {
  if (priority.kind === "muted") {
    return <span className="muted">{priority.text}</span>;
  }

  if (priority.kind === "text") {
    return (
      <span className={priority.className} title={priority.title}>
        {priority.text}
      </span>
    );
  }

  return (
    <span className="psel">
      <select
        aria-label={priority.ariaLabel}
        data-v={priority.value}
        data-fkey={priority.dataFkey}
        value={priority.value}
        onClick={(event) => event.stopPropagation()}
        onChange={(event) => onSetPriority(featureId, event.target.value)}
      >
        {priority.options?.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </span>
  );
}

function FeatureRow({
  row,
  selected,
  t,
  onOpenFeature,
  onOpenDesign,
  onSetPriority,
}: {
  row: FeatureTableRow;
  selected: boolean;
  t: (text: string) => string;
  onOpenFeature: (featureId: string) => void;
  onOpenDesign: (featureId: string) => void;
  onSetPriority: (featureId: string, priority: string) => void;
}) {
  const handleRowClick = (event: MouseEvent<HTMLTableRowElement>) => {
    const target = event.target as Element | null;
    if (target?.closest("select,a,button.dbtn")) return;
    onOpenFeature(row.id);
  };

  return (
    <tr
      className="fr"
      data-id={row.id}
      aria-selected={selected}
      onClick={handleRowClick}
    >
      <td className="c-name-td">
        <div className="nm">
          <div className="nm-top">
            <button
              type="button"
              className="fname"
              data-fkey={"n:" + row.id}
              title={row.name}
              onClick={(event) => {
                event.stopPropagation();
                onOpenFeature(row.id);
              }}
            >
              {row.name}
            </button>
            {row.kind === "add" ? (
              <span className="tag">{row.suggestedLabel}</span>
            ) : null}
            {row.retiredTitle ? (
              <span className="tag" title={row.retiredTitle}>
                {t("Not in the checklist")}
              </span>
            ) : null}
          </div>
          <span className="fdesc" title={row.desc}>
            {row.desc}
          </span>
        </div>
      </td>
      <td className="c-area c-area-td">{row.area}</td>
      <td>
        <span className="cellrow">
          <span className={row.phase.className} title={row.phase.title}>
            {row.phase.text}
          </span>
          {row.phase.inferredTitle ? (
            <span
              className="mk"
              title={row.phase.inferredTitle}
              aria-label={t("inferred")}
            />
          ) : null}
        </span>
      </td>
      <td>
        <StatusCell status={row.status} />
      </td>
      <td>
        <DesignCell
          design={row.design}
          featureId={row.id}
          onOpenDesign={onOpenDesign}
        />
      </td>
      <td>
        <PriorityCell
          priority={row.priority}
          featureId={row.id}
          onSetPriority={onSetPriority}
        />
      </td>
      <td className="c-flags-td">
        <span className="flags">
          {row.flags.map((flag) => (
            <span
              key={flag.id}
              className={flag.className}
              title={flag.title}
              aria-label={flag.ariaLabel}
            >
              {flag.icon ? <Icon name={flag.icon} /> : null}
              {flag.text}
            </span>
          ))}
        </span>
      </td>
    </tr>
  );
}

export function FeatureTableBody({
  groups,
  groupBy,
  selectedFeatureId,
  t,
  onOpenFeature,
  onOpenDesign,
  onSetPriority,
  onToggleGroup,
}: FeatureTableProps) {
  return (
    <>
      {groups.map((group) => (
        <Fragment key={group.key || "__ungrouped"}>
          {group.key ? (
            <tr className="gh">
              <th colSpan={7} scope="rowgroup">
                <button
                  type="button"
                  className="gbtn"
                  aria-expanded={!group.collapsed}
                  data-fkey={"g:" + groupBy + ":" + group.key}
                  onClick={() => onToggleGroup(group.key)}
                >
                  <Icon name="i-chev" className="icon chev" />
                  {group.label}
                  <span className="n">{group.rows.length}</span>
                  {group.subtitle ? (
                    <span className="gsub">{group.subtitle}</span>
                  ) : null}
                  <StatusBar
                    counts={group.statusCounts}
                    total={group.rows.length}
                  />
                </button>
              </th>
            </tr>
          ) : null}
          {!group.collapsed
            ? group.rows.map((row) => (
                <FeatureRow
                  key={row.id}
                  row={row}
                  selected={selectedFeatureId === row.id}
                  t={t}
                  onOpenFeature={onOpenFeature}
                  onOpenDesign={onOpenDesign}
                  onSetPriority={onSetPriority}
                />
              ))
            : null}
        </Fragment>
      ))}
    </>
  );
}
