import { SvgIcon } from "../shared/feature-badges";
import { WorkspaceKey, type WorkspaceKeyProps } from "./workspace-key";
import { WorkspaceOrder, type WorkspaceOrderView } from "./workspace-order";

export interface SideList {
  id: string;
  title: string;
  count: number;
  /** Features in it hold work back. */
  hot: boolean;
}

export interface WorkspaceSideProps {
  activeListId: string;
  ownLists: readonly SideList[];
  smartLists: readonly SideList[];
  flowLists: readonly SideList[];
  order: WorkspaceOrderView | null;
  canWrite: boolean;
  legend: WorkspaceKeyProps;
  onToggleKey: () => void;
  onMark: (key: string) => void;
  onPreviewMark: (key: string) => void;
  onPreviewList: (id: string) => void;
  onFind: () => void;
  onNewList: () => void;
  onFocusList: (id: string, additive: boolean) => void;
  onCloseOrder: () => void;
  onDeleteList: () => void;
  onPickFeature: (id: string, additive: boolean) => void;
  onNudge: (id: string, delta: -1 | 1) => void;
  onRemove: (id: string) => void;
  onDragStart: (id: string) => void;
  onDropOn: (id: string) => void;
  t: (text: string) => string;
}

/** The left column: lists and user flows to light on the map, the order of the open list, and the key. */
export function WorkspaceSide(props: WorkspaceSideProps) {
  const { t } = props;
  const lists = (items: readonly SideList[], plain?: boolean) => (
    <ul className="ws-lists">
      {items.map((item) => (
        <li key={item.id}>
          <button
            type="button"
            data-fkey={"wl:" + item.id}
            aria-pressed={props.activeListId === item.id}
            title={
              item.title +
              ". " +
              t(
                "Click to light it on the map; Shift-click to select its features",
              )
            }
            onClick={(event) => props.onFocusList(item.id, event.shiftKey)}
            onPointerEnter={() => props.onPreviewList(item.id)}
            onPointerLeave={() => props.onPreviewList("")}
          >
            <span>{item.title}</span>
            <small className={plain ? "plain" : item.hot ? "hot" : undefined}>
              {item.count}
            </small>
          </button>
        </li>
      ))}
    </ul>
  );
  return (
    <>
      <div className="ws-side-in">
        <div className="ws-side-h">
          <h3 className="eyebrow">{t("Your lists")}</h3>
          <button
            type="button"
            className="ib"
            data-fkey="wl-find"
            aria-label={t("Find a list")}
            title={t("Find a list")}
            onClick={props.onFind}
          >
            <SvgIcon name="i-search" />
          </button>
          {props.canWrite ? (
            <button
              type="button"
              className="linkbtn"
              data-fkey="wl-new"
              onClick={props.onNewList}
            >
              {t("+ New")}
            </button>
          ) : null}
        </div>
        {lists(props.ownLists)}
        <h3 className="eyebrow">{t("Smart lists")}</h3>
        {lists(props.smartLists)}
        {props.order ? (
          <WorkspaceOrder
            key={props.order.id}
            order={props.order}
            canWrite={props.canWrite}
            onClose={props.onCloseOrder}
            onDelete={props.onDeleteList}
            onPick={props.onPickFeature}
            onNudge={props.onNudge}
            onRemove={props.onRemove}
            onDragStart={props.onDragStart}
            onDropOn={props.onDropOn}
            t={t}
          />
        ) : props.flowLists.length ? (
          <>
            <h3 className="eyebrow">{t("User flows")}</h3>
            {lists(props.flowLists, true)}
          </>
        ) : null}
      </div>
      <WorkspaceKey
        value={props.legend}
        onToggle={props.onToggleKey}
        onMark={props.onMark}
        onPreview={props.onPreviewMark}
        t={t}
      />
    </>
  );
}
