import { useState } from "preact/hooks";
import { SvgIcon } from "../shared/feature-badges";

export interface FeatureQueueItem {
  id: string;
  name: string;
  area: string;
  condition: string;
  conditionLabel: string;
}

export interface FeatureQueueProps {
  items: readonly FeatureQueueItem[];
  canWrite: boolean;
  peekedId: string;
  onOpen: (id: string) => void;
  onMove: (id: string, direction: -1 | 1) => void;
  onRemove: (id: string) => void;
  onDragStart: (id: string) => void;
  onDragEnd: () => void;
  onDropBefore: (id: string, beforeId: string) => void;
  t?: (text: string) => string;
}

const id = (text: string) => text;

function Icon({ name }: { name: string }) {
  return <SvgIcon name={`i-${name}`} />;
}

export function FeatureQueue({
  items,
  canWrite,
  peekedId,
  onOpen,
  onMove,
  onRemove,
  onDragStart,
  onDragEnd,
  onDropBefore,
  t = id,
}: FeatureQueueProps) {
  const [draggedId, setDraggedId] = useState("");
  const [dropTargetId, setDropTargetId] = useState("");

  return (
    <>
      <div className="g-q-h">
        <h3>
          <Icon name="queue" />
          {t("Your queue")}
          <span className="mono muted">{items.length}</span>
        </h3>
        <p>
          {t(
            "The exact order to work through. Drag to reorder; t puts the selection first.",
          )}
        </p>
      </div>
      {!items.length ? (
        <p className="g-q-empty">
          {t(
            "Nothing here yet. Select features and press t to put them first, or use Make it first on a feature's card.",
          )}
        </p>
      ) : (
        <ol
          onDragOver={(event) => {
            if (draggedId) event.preventDefault();
          }}
          onDrop={(event) => {
            event.preventDefault();
            const id = draggedId;
            setDraggedId("");
            setDropTargetId("");
            if (id) onDropBefore(id, "");
            else onDragEnd();
          }}
        >
          {items.map((item, index) => (
            <li
              key={item.id}
              draggable={canWrite ? true : undefined}
              data-id={item.id}
              className={
                [
                  peekedId === item.id ? "is-peek" : "",
                  draggedId === item.id ? "dragging" : "",
                  dropTargetId === item.id ? "drop" : "",
                ]
                  .filter(Boolean)
                  .join(" ") || undefined
              }
              onDragStart={(event) => {
                setDraggedId(item.id);
                setDropTargetId("");
                onDragStart(item.id);
                try {
                  event.dataTransfer!.setData("text/plain", item.id);
                  event.dataTransfer!.effectAllowed = "move";
                } catch {
                  // Drag state still works when a browser omits DataTransfer.
                }
              }}
              onDragEnd={() => {
                setDraggedId("");
                setDropTargetId("");
                onDragEnd();
              }}
              onDragOver={(event) => {
                if (!draggedId) return;
                event.preventDefault();
                setDropTargetId(item.id);
              }}
              onDragLeave={(event) => {
                const nextTarget = event.relatedTarget;
                if (
                  nextTarget instanceof Node &&
                  event.currentTarget.contains(nextTarget)
                ) {
                  return;
                }
                setDropTargetId((current) =>
                  current === item.id ? "" : current,
                );
              }}
              onDrop={(event) => {
                event.preventDefault();
                event.stopPropagation();
                const id = draggedId;
                setDraggedId("");
                setDropTargetId("");
                if (id) onDropBefore(id, item.id);
                else onDragEnd();
              }}
            >
              <span className="pos">{index + 1}</span>
              <span className={`g-sw c-${item.condition}`} />
              <button
                type="button"
                className="nm"
                data-fkey={`q:${item.id}`}
                onClick={() => onOpen(item.id)}
              >
                <span>{item.name}</span>
                <small>
                  {item.area} · {t(item.conditionLabel)}
                </small>
              </button>
              <span className="acts">
                <button
                  type="button"
                  className="ib"
                  aria-label={t(`Up: ${item.name}`)}
                  title={t("Up")}
                  disabled={index === 0}
                  onClick={() => onMove(item.id, -1)}
                >
                  <Icon name="up" />
                </button>
                <button
                  type="button"
                  className="ib"
                  aria-label={t(`Down: ${item.name}`)}
                  title={t("Down")}
                  disabled={index === items.length - 1}
                  onClick={() => onMove(item.id, 1)}
                >
                  <Icon name="down" />
                </button>
                <button
                  type="button"
                  className="ib"
                  aria-label={t(`Take out of your queue: ${item.name}`)}
                  title={t("Take it out")}
                  onClick={() => onRemove(item.id)}
                >
                  <Icon name="x" />
                </button>
              </span>
            </li>
          ))}
        </ol>
      )}
    </>
  );
}
