import { useRef, useState, type DragEvent, type KeyboardEvent } from "react";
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
  statusCounts: Readonly<Record<"live" | "clickable" | "drawn", number>>;
}

export interface FeatureRoadmapProps {
  columns: readonly FeatureRoadmapColumn[];
  selectedFeatureId: string | null;
  canWrite: boolean;
  onOpenFeature: (featureId: string) => void;
  onOpenDesign: (featureId: string) => void;
  onMoveFeature: (featureId: string, phaseId: string) => void;
}

function Icon({ name }: { name: string }) {
  return (
    <svg className="icon" aria-hidden="true">
      <use href={"#" + name} />
    </svg>
  );
}

function StatusBar({
  counts,
  total,
}: {
  counts: FeatureRoadmapColumn["statusCounts"];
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

function Status({ status }: { status: FeatureTableStatus }) {
  if (status.kind === "suggested" || status.kind === "quality") {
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

function Design({
  design,
  featureId,
  onOpenDesign,
}: {
  design: FeatureTableDesign;
  featureId: string;
  onOpenDesign: (featureId: string) => void;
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

function Flags({ flags }: { flags: readonly FeatureTableFlag[] }) {
  if (!flags.length) return null;
  return (
    <span className="flags">
      {flags.map((flag) => (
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
  );
}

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
          <span className="mk" title={row.inferredTitle} />
        ) : null}
        {row.movedTitle ? <span title={row.movedTitle}>moved</span> : null}
        <Status status={row.status} />
        {row.design.kind === "bound" ? (
          <Design
            design={row.design}
            featureId={row.id}
            onOpenDesign={onOpenDesign}
          />
        ) : null}
        {row.priority ? (
          <span className={row.priority.className}>{row.priority.text}</span>
        ) : null}
        <Flags flags={row.flags} />
      </div>
    </article>
  );
}

export function FeatureRoadmap({
  columns,
  selectedFeatureId,
  canWrite,
  onOpenFeature,
  onOpenDesign,
  onMoveFeature,
}: FeatureRoadmapProps) {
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
      event.dataTransfer.setData("text/plain", featureId);
      event.dataTransfer.effectAllowed = "move";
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

  return (
    <>
      {columns.map((column) => (
        <section
          key={column.id}
          className={"col" + (dropTargetId === column.id ? " drop" : "")}
          aria-label={column.ariaLabel}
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
              <b>{column.title}</b>
              <span className="cnt">{column.rows.length}</span>
            </div>
            <span className="s">{column.summary}</span>
            <StatusBar
              counts={column.statusCounts}
              total={column.rows.length}
            />
          </div>
          {column.rows.length ? (
            column.rows.map((row) => (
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
              />
            ))
          ) : (
            <p className="col-empty">{column.emptyText}</p>
          )}
        </section>
      ))}
      <span id="roadmap-keyboard-help" className="sr">
        Press Space to pick up a feature. Use the left and right arrow keys to
        choose a phase, Enter to move, or Escape to cancel.
      </span>
      <span className="sr" role="status" aria-live="polite" aria-atomic="true">
        {announcement}
      </span>
    </>
  );
}
