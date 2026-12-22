import { Fragment } from "preact";
import type { MouseEvent } from "../shared/preact-runtime";
import {
  FeatureDesignControl,
  FeatureFlags,
  FeatureStatusBadge,
  StatusBar,
  SvgIcon,
} from "../shared/feature-badges";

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

function PriorityCell({
  priority,
  featureId,
  t,
  onSetPriority,
}: {
  priority: FeatureTablePriority;
  featureId: string;
  t: (text: string) => string;
  onSetPriority: (featureId: string, priority: string) => void;
}) {
  if (priority.kind === "muted") {
    return <span className="muted">{t(priority.text)}</span>;
  }

  if (priority.kind === "text") {
    return (
      <span
        className={priority.className}
        title={priority.title ? t(priority.title) : undefined}
      >
        {t(priority.text)}
      </span>
    );
  }

  return (
    <span className="psel">
      <select
        aria-label={priority.ariaLabel ? t(priority.ariaLabel) : undefined}
        data-v={priority.value}
        data-fkey={priority.dataFkey}
        value={priority.value}
        onClick={(event) => event.stopPropagation()}
        onChange={(event) =>
          onSetPriority(featureId, event.currentTarget.value)
        }
      >
        {priority.options?.map((option) => (
          <option key={option.value} value={option.value}>
            {t(option.label)}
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
              <span className="tag">{t(row.suggestedLabel)}</span>
            ) : null}
            {row.retiredTitle ? (
              <span className="tag" title={t(row.retiredTitle)}>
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
          <span className={row.phase.className} title={t(row.phase.title)}>
            {t(row.phase.text)}
          </span>
          {row.phase.inferredTitle ? (
            <span
              className="mk"
              title={t(row.phase.inferredTitle)}
              aria-label={t("inferred")}
            />
          ) : null}
        </span>
      </td>
      <td>
        <FeatureStatusBadge status={row.status} t={t} />
      </td>
      <td>
        <FeatureDesignControl
          design={row.design}
          featureId={row.id}
          onOpenDesign={onOpenDesign}
          t={t}
        />
      </td>
      <td>
        <PriorityCell
          priority={row.priority}
          featureId={row.id}
          t={t}
          onSetPriority={onSetPriority}
        />
      </td>
      <td className="c-flags-td">
        <FeatureFlags flags={row.flags} t={t} />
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
                  <SvgIcon name="i-chev" className="icon chev" />
                  {groupBy === "area" ? group.label : t(group.label)}
                  <span className="n">{group.rows.length}</span>
                  {group.subtitle ? (
                    <span className="gsub">{t(group.subtitle)}</span>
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
