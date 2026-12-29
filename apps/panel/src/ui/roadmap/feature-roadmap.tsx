import { useRef, useState } from "preact/hooks";
import type { DragEvent, KeyboardEvent } from "../shared/preact-runtime";
import {
  FeatureDesignControl,
  FeatureFlags,
  FeatureStatusBadge,
  StatusBar,
  SvgIcon,
} from "../shared/feature-badges";
import type {
  FeatureTableDesign,
  FeatureTableFlag,
  FeatureTableStatus,
} from "../table/feature-table";

export interface FeatureRoadmapRow {
  id: string;
  kind: "feature" | "add";
  name: string;
  area: string;
  /** The app has all of it, and someone confirmed that: it waits behind the column's "built" button. */
  built?: boolean;
  inferredTitle?: string;
  movedTitle?: string;
  status: FeatureTableStatus;
  design: FeatureTableDesign;
  priority?: { className: string; text: string };
  flags: readonly FeatureTableFlag[];
}

export interface FeatureRoadmapColumn {
  id: string;
  title: string;
  summary: string;
  ariaLabel: string;
  emptyText: string;
  rows: readonly FeatureRoadmapRow[];
  /** What the head says in place of the number of cards. */
  count?: string;
  statusCounts: Readonly<Record<"live" | "clickable" | "drawn", number>>;
}

export interface FeatureRoadmapProps {
  columns: readonly FeatureRoadmapColumn[];
  selectedFeatureId: string | null;
  canWrite: boolean;
  /** Built features stay folded until asked for; a search or a filter shows whatever it finds. */
  foldBuilt?: boolean;
  onOpenFeature: (featureId: string) => void;
  onOpenDesign: (featureId: string) => void;
  onMoveFeature: (featureId: string, phaseId: string) => void;
  t?: (text: string) => string;
}

const identity = (text: string) => text;

function FeatureCard({
  row,
  selected,
  canWrite,
  dragging,
  phaseId,
  onOpenFeature,
  onOpenDesign,
  onDragStart,
  onDragEnd,
  onKeyDown,
  t,
}: {
  row: FeatureRoadmapRow;
  selected: boolean;
  canWrite: boolean;
  dragging: boolean;
  phaseId: string;
  onOpenFeature: (featureId: string) => void;
  onOpenDesign: (featureId: string) => void;
  onDragStart: (event: DragEvent<HTMLElement>, featureId: string) => void;
  onDragEnd: () => void;
  onKeyDown: (
    event: KeyboardEvent<HTMLButtonElement>,
    featureId: string,
    featureName: string,
    phaseId: string,
  ) => void;
  t: (text: string) => string;
}) {
  const draggable = canWrite && row.kind === "feature";

  return (
    <article
      className={
        "rc" +
        (row.kind === "add" ? " sugg" : "") +
        (dragging ? " dragging" : "")
      }
      aria-current={selected ? "true" : undefined}
      aria-grabbed={dragging ? "true" : undefined}
      draggable={draggable ? true : undefined}
      data-id={row.id}
      onDragStart={(event) => onDragStart(event, row.id)}
      onDragEnd={onDragEnd}
    >
      <button
        type="button"
        className="rname"
        data-fkey={"r:" + row.id}
        aria-keyshortcuts={
          draggable ? "Space ArrowLeft ArrowRight Enter Escape" : undefined
        }
        aria-describedby={draggable ? "roadmap-keyboard-help" : undefined}
        onKeyDown={(event) => onKeyDown(event, row.id, row.name, phaseId)}
        onClick={() => onOpenFeature(row.id)}
      >
        {row.name}
      </button>
      <div className="rmeta">
        <span>{row.area}</span>
        {row.inferredTitle ? (
          <span className="mk" title={t(row.inferredTitle)} />
        ) : null}
        {row.movedTitle ? (
          <span title={t(row.movedTitle)}>{t("moved")}</span>
        ) : null}
        <FeatureStatusBadge status={row.status} suggestedTitle t={t} />
        {row.design.kind === "bound" ? (
          <FeatureDesignControl
            design={row.design}
            featureId={row.id}
            onOpenDesign={onOpenDesign}
            t={t}
          />
        ) : null}
        {row.priority ? (
          <span className={row.priority.className}>{t(row.priority.text)}</span>
        ) : null}
        <FeatureFlags flags={row.flags} hideEmpty t={t} />
      </div>
    </article>
  );
}

export function FeatureRoadmap({
  columns,
  selectedFeatureId,
  canWrite,
  foldBuilt = false,
  onOpenFeature,
  onOpenDesign,
  onMoveFeature,
  t = identity,
}: FeatureRoadmapProps) {
  const [unfolded, setUnfolded] = useState<Readonly<Record<string, boolean>>>(
    {},
  );
  const draggingId = useRef<string | null>(null);
  const [activeDragId, setActiveDragId] = useState<string | null>(null);
  const [dropTargetId, setDropTargetId] = useState<string | null>(null);
  const [keyboardDragId, setKeyboardDragId] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");

  const handleDragStart = (
    event: DragEvent<HTMLElement>,
    featureId: string,
  ) => {
    draggingId.current = featureId;
    setKeyboardDragId(null);
    setActiveDragId(featureId);
    try {
      event.dataTransfer!.setData("text/plain", featureId);
      event.dataTransfer!.effectAllowed = "move";
    } catch {
      // Some browser automation environments expose a restricted DataTransfer.
    }
  };

  const handleDragEnd = () => {
    draggingId.current = null;
    setKeyboardDragId(null);
    setActiveDragId(null);
    setDropTargetId(null);
  };

  const handleDrop = (event: DragEvent<HTMLElement>, phaseId: string) => {
    event.preventDefault();
    setDropTargetId(null);
    const featureId = draggingId.current;
    draggingId.current = null;
    setKeyboardDragId(null);
    setActiveDragId(null);
    if (featureId) onMoveFeature(featureId, phaseId);
  };

  const handleKeyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
    featureId: string,
    featureName: string,
    sourcePhaseId: string,
  ) => {
    if (!canWrite) return;

    if (keyboardDragId !== featureId) {
      if (event.key !== " " && event.key !== "Spacebar") return;
      event.preventDefault();
      setKeyboardDragId(featureId);
      setActiveDragId(featureId);
      setDropTargetId(sourcePhaseId);
      setAnnouncement(
        `Picked up ${featureName}. Use the left and right arrow keys to choose a phase, Enter to move, or Escape to cancel.`,
      );
      return;
    }

    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      const currentIndex = columns.findIndex(
        (column) => column.id === dropTargetId,
      );
      const nextIndex = Math.max(
        0,
        Math.min(
          columns.length - 1,
          currentIndex + (event.key === "ArrowRight" ? 1 : -1),
        ),
      );
      const nextColumn = columns[nextIndex];
      if (nextColumn && nextColumn.id !== dropTargetId) {
        setDropTargetId(nextColumn.id);
        setAnnouncement(`${featureName} will move to ${nextColumn.title}.`);
      }
      return;
    }

    if (event.key === "Enter") {
      event.preventDefault();
      const target = columns.find((column) => column.id === dropTargetId);
      setKeyboardDragId(null);
      setActiveDragId(null);
      setDropTargetId(null);
      if (target && target.id !== sourcePhaseId) {
        onMoveFeature(featureId, target.id);
        setAnnouncement(`${featureName} moved to ${target.title}.`);
      } else {
        setAnnouncement(`${featureName} remains in its current phase.`);
      }
      return;
    }

    if (event.key === "Escape") {
      event.preventDefault();
      setKeyboardDragId(null);
      setActiveDragId(null);
      setDropTargetId(null);
      setAnnouncement(`Move cancelled for ${featureName}.`);
    }
  };

  const cards = (column: FeatureRoadmapColumn, built: boolean) =>
    column.rows
      .filter((row) => !!row.built === built)
      .map((row) => (
        <FeatureCard
          key={row.id}
          row={row}
          selected={selectedFeatureId === row.id}
          canWrite={canWrite}
          dragging={activeDragId === row.id}
          phaseId={column.id}
          onOpenFeature={onOpenFeature}
          onOpenDesign={onOpenDesign}
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
          onKeyDown={handleKeyDown}
          t={t}
        />
      ));
  const builtPart = (column: FeatureRoadmapColumn) => {
    const count = column.rows.filter((row) => row.built).length;
    if (!count) return null;
    if (!foldBuilt) return cards(column, true);
    const open = !!unfolded[column.id];
    return (
      <>
        <button
          type="button"
          className="gbtn"
          data-fkey={"rb:" + column.id}
          aria-expanded={open}
          onClick={() => setUnfolded({ ...unfolded, [column.id]: !open })}
        >
          <SvgIcon name="i-chev" className="icon chev" />
          {t(`${count} built`)}
        </button>
        {open ? cards(column, true) : null}
      </>
    );
  };

  return (
    <>
      {columns.map((column) => (
        <section
          key={column.id}
          className={"col" + (dropTargetId === column.id ? " drop" : "")}
          aria-label={t(column.ariaLabel)}
          data-phase-id={column.id}
          data-react-feature-roadmap=""
          onDragOver={(event) => {
            if (!draggingId.current) return;
            event.preventDefault();
            setDropTargetId((current) =>
              current === column.id ? current : column.id,
            );
          }}
          onDragLeave={(event) => {
            if (
              !event.currentTarget.contains(event.relatedTarget as Node | null)
            ) {
              setDropTargetId((current) =>
                current === column.id ? null : current,
              );
            }
          }}
          onDrop={(event) => handleDrop(event, column.id)}
        >
          <div className="colh">
            <div className="colh-top">
              <b>{t(column.title)}</b>
              <span className="cnt">
                {column.count ? t(column.count) : column.rows.length}
              </span>
            </div>
            <span className="s">{t(column.summary)}</span>
            <StatusBar
              counts={column.statusCounts}
              total={column.rows.length}
            />
          </div>
          {cards(column, false)}
          {builtPart(column)}
          {column.rows.length ? null : (
            <p className="col-empty">{t(column.emptyText)}</p>
          )}
        </section>
      ))}
      <span id="roadmap-keyboard-help" className="sr">
        {t(
          "Press Space to pick up a feature. Use the left and right arrow keys to choose a phase, Enter to move, or Escape to cancel.",
        )}
      </span>
      <span className="sr" role="status" aria-live="polite" aria-atomic="true">
        {t(announcement)}
      </span>
    </>
  );
}
