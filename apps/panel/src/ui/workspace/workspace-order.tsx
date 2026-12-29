import { useState } from "preact/hooks";
import { SvgIcon } from "../shared/feature-badges";
import { MiniTile, type TileLook } from "./tile";

export interface WorkspaceOrderView {
  id: string;
  title: string;
  /** Members can be taken out: one of the person's own lists or the queue. */
  own: boolean;
  deletable: boolean;
  confirming: boolean;
  items: readonly {
    id: string;
    name: string;
    look: TileLook;
    picked: boolean;
    selected: boolean;
  }[];
}

/** The open list in its exact order. Drag a row, or use its arrows. */
export function WorkspaceOrder({
  order,
  canWrite,
  onClose,
  onDelete,
  onPick,
  onNudge,
  onRemove,
  onDragStart,
  onDropOn,
  t,
}: {
  order: WorkspaceOrderView;
  canWrite: boolean;
  onClose: () => void;
  onDelete: () => void;
  onPick: (id: string, additive: boolean) => void;
  onNudge: (id: string, delta: -1 | 1) => void;
  onRemove: (id: string) => void;
  onDragStart: (id: string) => void;
  onDropOn: (id: string) => void;
  t: (text: string) => string;
}) {
  const [dragged, setDragged] = useState("");
  const [over, setOver] = useState("");
  const last = order.items.length - 1;
  const tool = (
    id: string,
    label: string,
    icon: string,
    off: boolean,
    run: () => void,
  ) => (
    <button
      type="button"
      className="ib"
      disabled={off}
      aria-label={t(label) + ": " + id}
      title={t(label)}
      onClick={run}
    >
      <SvgIcon name={icon} />
    </button>
  );
  return (
    <section className="ws-focus">
      <div className="ws-side-h">
        <h3 className="eyebrow">{t("Order")}</h3>
        <button
          type="button"
          className="ib"
          data-fkey="wo-close"
          aria-label={t("Close the list")}
          title={t("Close the list")}
          onClick={onClose}
        >
          <SvgIcon name="i-x" />
        </button>
      </div>
      {order.items.length ? (
        canWrite ? (
          <p>{t("Drag a row to move it")}</p>
        ) : null
      ) : (
        <p>
          {t(
            order.own
              ? "Empty. Select features and press l to add them."
              : "Nothing in it right now.",
          )}
        </p>
      )}
      {order.deletable ? (
        <button
          type="button"
          className="linkbtn del"
          data-fkey="wo-delete"
          data-confirm={order.confirming ? "1" : undefined}
          onClick={onDelete}
        >
          {t(order.confirming ? "Press again to delete" : "Delete the list")}
        </button>
      ) : null}
      <ol className="ws-order">
        {order.items.map((item, i) => (
          <li
            key={item.id}
            data-id={item.id}
            draggable={canWrite || undefined}
            className={
              (item.picked ? "on" : item.selected ? "sel" : "") +
              (over === item.id && dragged !== item.id ? " drop" : "")
            }
            onDragStart={(event) => {
              setDragged(item.id);
              onDragStart(item.id);
              event.dataTransfer?.setData("text/plain", item.id);
              if (event.dataTransfer) event.dataTransfer.effectAllowed = "move";
            }}
            onDragEnd={() => {
              setDragged("");
              setOver("");
            }}
            onDragOver={(event) => {
              if (!dragged) return;
              event.preventDefault();
              setOver(item.id);
            }}
            onDrop={(event) => {
              event.preventDefault();
              setDragged("");
              setOver("");
              onDropOn(item.id);
            }}
          >
            <span className="pos">{i + 1}</span>
            <button
              type="button"
              className="wn"
              data-fkey={"wo:" + item.id}
              title={item.name}
              onClick={(event) => onPick(item.id, event.shiftKey)}
            >
              <MiniTile look={item.look} />
              <span>{item.name}</span>
            </button>
            {canWrite ? (
              <span className="tools">
                {tool(item.name, "Move up", "i-up", i === 0, () =>
                  onNudge(item.id, -1),
                )}
                {tool(item.name, "Move down", "i-down", i === last, () =>
                  onNudge(item.id, 1),
                )}
                {order.own
                  ? tool(item.name, "Remove from the list", "i-x", false, () =>
                      onRemove(item.id),
                    )
                  : null}
              </span>
            ) : null}
          </li>
        ))}
      </ol>
    </section>
  );
}
