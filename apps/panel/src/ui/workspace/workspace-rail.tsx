import { useRef, useState } from "preact/hooks";
import { SvgIcon } from "../shared/feature-badges";

export interface WorkspaceRailListItem {
  id: string;
  title: string;
  count: number;
  mine: boolean;
}

export interface WorkspaceRailOrderItem {
  id: string;
  name: string;
  area: string;
  status: string;
  setBy: boolean;
  selected: boolean;
}

export interface WorkspaceRailFocusedList {
  id: string;
  title: string;
  mine: boolean;
  items: readonly WorkspaceRailOrderItem[];
}

export interface WorkspaceRailProps {
  activeListId: string;
  ownLists: readonly WorkspaceRailListItem[];
  smartLists: readonly WorkspaceRailListItem[];
  flowLists: readonly WorkspaceRailListItem[];
  focusedList: WorkspaceRailFocusedList | null;
  canWrite: boolean;
  onNewList: () => void;
  onFocusList: (id: string, additive: boolean) => void;
  onCloseFocus: () => void;
  onPickFeature: (id: string, additive: boolean) => void;
  onDragStart: (id: string) => void;
  onDropOn: (targetId: string) => void;
  t: (text: string) => string;
}

export function WorkspaceRail(props: WorkspaceRailProps) {
  const draggedIdRef = useRef("");
  const [dropTargetId, setDropTargetId] = useState("");
  const { t } = props;

  const sections: [
    title: string,
    items: readonly WorkspaceRailListItem[],
    hasNew: boolean,
  ][] = [
    ["Your lists", props.ownLists, true],
    ["Smart lists", props.smartLists, false],
    ["User flows", props.flowLists, false],
  ];

  const focused = props.focusedList;

  return (
    <>
      {sections.map(([title, items, hasNew]) =>
        items.length || hasNew ? (
          <div key={title} style={{ display: "contents" }}>
            <div className="ws-rail-h">
              <h3 className="eyebrow">{t(title)}</h3>
              {hasNew ? (
                <button
                  type="button"
                  className="linkbtn"
                  onClick={props.onNewList}
                >
                  {t("+ New")}
                </button>
              ) : null}
            </div>
            <ul className="g-lists">
              {items.map((item) => {
                const active = props.activeListId === item.id;
                return (
                  <li key={item.id} className={active ? "on" : undefined}>
                    <button
                      type="button"
                      className="pick"
                      data-fkey={"wl:" + item.id}
                      aria-pressed={active}
                      title={t(
                        "Click to order it and light it up; Shift-click to select its features",
                      )}
                      onClick={(event) =>
                        props.onFocusList(item.id, event.shiftKey)
                      }
                    >
                      <span>{item.mine ? item.title : t(item.title)}</span>
                      <small>{item.count}</small>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ) : null,
      )}
      {focused ? (
        <div className="ws-focus">
          <div className="ws-rail-h">
            <h3 className="eyebrow">
              {t(
                "Order of “" +
                  (focused.mine ? focused.title : t(focused.title)) +
                  "”",
              )}
            </h3>
            <button
              type="button"
              className="ib"
              aria-label={t("Stop focusing this list")}
              title={t("Stop focusing it")}
              onClick={props.onCloseFocus}
            >
              <SvgIcon name="i-x" />
            </button>
          </div>
          {focused.items.length ? (
            <ol className="ws-order">
              {focused.items.map((item, index) => (
                <li
                  key={item.id}
                  draggable={props.canWrite || undefined}
                  data-id={item.id}
                  className={
                    [
                      item.selected ? "sel" : "",
                      dropTargetId === item.id ? "drop" : "",
                    ]
                      .filter(Boolean)
                      .join(" ") || undefined
                  }
                  onDragStart={(event) => {
                    draggedIdRef.current = item.id;
                    props.onDragStart(item.id);
                    try {
                      event.dataTransfer!.setData("text/plain", item.id);
                      event.dataTransfer!.effectAllowed = "move";
                    } catch {
                      /* ignore */
                    }
                  }}
                  onDragEnd={() => {
                    draggedIdRef.current = "";
                    setDropTargetId("");
                  }}
                  onDragOver={(event) => {
                    if (!draggedIdRef.current) return;
                    event.preventDefault();
                    if (dropTargetId !== item.id) setDropTargetId(item.id);
                  }}
                  onDragLeave={() => {
                    if (dropTargetId === item.id) setDropTargetId("");
                  }}
                  onDrop={(event) => {
                    event.preventDefault();
                    draggedIdRef.current = "";
                    setDropTargetId("");
                    props.onDropOn(item.id);
                  }}
                >
                  <span className="pos">{index + 1}</span>
                  <span
                    className={
                      "ws-sw s-" + item.status + (item.setBy ? " by" : "")
                    }
                  />
                  <button
                    type="button"
                    className="nm"
                    data-fkey={"wo:" + item.id}
                    onClick={(event) =>
                      props.onPickFeature(item.id, event.shiftKey)
                    }
                  >
                    <span>{item.name}</span>
                    <small>{t(item.area)}</small>
                  </button>
                </li>
              ))}
            </ol>
          ) : (
            <p className="who">
              {t(
                focused.mine
                  ? "Empty. Select features and press l to add them."
                  : "Nothing in it right now.",
              )}
            </p>
          )}
        </div>
      ) : null}
    </>
  );
}
