import { useLayoutEffect, useRef, useState } from "preact/hooks";
import { type ComponentChildren } from "preact";
import { flushSync } from "../shared/preact-runtime";
import type { FeatureFacetsProps } from "../facets/feature-facets";
import { SvgIcon } from "../shared/feature-badges";
import {
  PeekCardShell,
  PeekHeader,
  PopoverDialog,
  PopoverFiltersBody,
  PopoverListSections,
  PopoverMenuList,
  type PeekConnectionItem,
  type PeekFooterButton,
  type PopoverMenuItem,
} from "../shared/overlay-primitives";
import type {
  FeatureTableDesign,
  FeatureTableStatus,
} from "../table/feature-table";

export interface WorkspacePeekCardProps {
  id: string;
  name: string;
  crumb: string;
  desc: string;
  stKey: string;
  setBy: boolean;
  autoSt: string;
  stOpts: readonly { k: string; t: string }[];
  list: { title: string; mine: boolean; pos: number; total: number } | null;
  queuePos: number;
  isFeature: boolean;
  prio: string;
  prioLabel: string;
  prios: readonly { k: string; t: string }[];
  status: FeatureTableStatus;
  design: FeatureTableDesign;
  bound: boolean;
  outdatedApproval?: boolean;
  waitingOn: string | null;
  conns: readonly PeekConnectionItem[];
  moreConns: number;
  note: string;
  noteOpen: boolean;
  canWrite: boolean;
  canApprove: boolean;
  onClose: () => void;
  onSt: (value: string) => void;
  onNudge: (delta: -1 | 1) => void;
  onTop: () => void;
  onPrio: (value: string) => void;
  onDesign: () => void;
  onPickPeer: (id: string) => void;
  onNoteOpen: () => void;
  onNoteSave: (text: string) => boolean;
  onDetails: () => void;
  onApprove: () => void;
  t: (text: string) => string;
}

export function WorkspacePeekCard(props: WorkspacePeekCardProps) {
  const { name, canWrite, list, t } = props;
  const footerButtons: PeekFooterButton[] = [
    ["wpk-details", "Details", "↵", props.onDetails, true],
    ...(props.bound
      ? ([
          [undefined, "Show on the design", "s", props.onDesign],
        ] as PeekFooterButton[])
      : []),
    ...(props.canApprove
      ? ([
          [
            "wpk-approve",
            props.outdatedApproval ? "Re-approve" : "Approve",
            "a",
            props.onApprove,
          ],
        ] as PeekFooterButton[])
      : []),
  ];

  return (
    <PeekCardShell
      {...props}
      prioPrefix="wpk"
      connsTitle="Relationships"
      notePrefix="wpk"
      footerButtons={footerButtons}
      topGridRows={
        <>
          <span className="l">{t("Status")}</span>
          <span className="cellrow nw">
            <span
              className={"ws-sw s-" + props.stKey + (props.setBy ? " by" : "")}
            />
            <select
              className="g-cond"
              aria-label={t("Status of " + name)}
              data-fkey="wpk-st"
              disabled={!canWrite}
              value={props.setBy ? props.stKey : ""}
              onChange={(event) => props.onSt(event.currentTarget.value)}
            >
              <option value="">
                {t("From the map") + ": " + t(props.autoSt)}
              </option>
              {props.stOpts.map((opt) => (
                <option key={opt.k} value={opt.k}>
                  {t(opt.t)}
                </option>
              ))}
            </select>
          </span>
          <span className="l">{t(list ? "Position" : "Queue")}</span>
          <span className="g-pk-q">
            {list ? (
              <>
                <b>
                  {list.pos
                    ? t("#" + list.pos + " of " + list.total)
                    : t("Not in it")}
                </b>
                <span className="who">
                  {list.mine ? list.title : t(list.title)}
                </span>
                <button
                  type="button"
                  className="g-mini"
                  disabled={list.pos === 1}
                  aria-label={t("Up (Alt ↑)")}
                  title={t("Up (Alt ↑)")}
                  onClick={() => props.onNudge(-1)}
                >
                  <SvgIcon name="i-up" />
                </button>
                <button
                  type="button"
                  className="g-mini"
                  disabled={!list.pos || list.pos === list.total}
                  aria-label={t("Down (Alt ↓)")}
                  title={t("Down (Alt ↓)")}
                  onClick={() => props.onNudge(1)}
                >
                  <SvgIcon name="i-down" />
                </button>
              </>
            ) : (
              <>
                <b>{props.queuePos ? "#" + props.queuePos : "—"}</b>
                <button type="button" className="g-mini" onClick={props.onTop}>
                  {t("To the top")}
                  <kbd>t</kbd>
                </button>
              </>
            )}
          </span>
        </>
      }
    />
  );
}

export interface WorkspaceEdgeRow {
  key: string;
  layerClass: string;
  aId: string;
  aName: string;
  bId: string;
  bName: string;
  directed: boolean;
  why: string | null;
  removable: boolean;
}

export interface WorkspaceEdgeCardProps {
  crumb: string;
  title: string;
  rows: readonly WorkspaceEdgeRow[];
  onClose: () => void;
  onPick: (id: string) => void;
  onUnlink: (a: string, b: string) => void;
  t: (text: string) => string;
}

export function WorkspaceEdgeCard(props: WorkspaceEdgeCardProps) {
  const { t } = props;
  return (
    <>
      <PeekHeader
        crumb={t(props.crumb)}
        title={t(props.title)}
        onClose={props.onClose}
        t={t}
      />
      <ul className="g-conn">
        {props.rows.map((row) => (
          <li key={row.key}>
            <span className={"g-ln l-" + row.layerClass} />
            <span>
              <button
                type="button"
                className="who-l"
                onClick={() => props.onPick(row.aId)}
              >
                {row.aName}
              </button>
              {row.directed ? " → " : " — "}
              <button
                type="button"
                className="who-l"
                onClick={() => props.onPick(row.bId)}
              >
                {row.bName}
              </button>
              {row.why ? <small>{t(row.why)}</small> : null}
            </span>
            {row.removable ? (
              <button
                type="button"
                className="ib"
                aria-label={t("Remove this link")}
                title={t("Remove this link")}
                onClick={() => props.onUnlink(row.aId, row.bId)}
              >
                <SvgIcon name="i-x" />
              </button>
            ) : (
              <span />
            )}
          </li>
        ))}
      </ul>
    </>
  );
}

export type WorkspaceMenuEntry = PopoverMenuItem;

export interface WorkspaceListPopEntry {
  id: string;
  title: string;
  count: number;
  mine: boolean;
  deletable: boolean;
}

export type WorkspacePopoverProps =
  | {
      kind: "lists";
      initQ: string;
      delId: string;
      ownLists: readonly WorkspaceListPopEntry[];
      smartLists: readonly WorkspaceListPopEntry[];
      flowLists: readonly WorkspaceListPopEntry[];
      onQ: (q: string) => void;
      onSelect: (id: string, additive: boolean) => void;
      onArmDel: (id: string) => void;
      onDel: (id: string, title: string) => void;
      onClose: () => void;
      t: (text: string) => string;
    }
  | {
      kind: "menu";
      title: string;
      items: readonly WorkspaceMenuEntry[];
      emptyText?: string;
      onClose: () => void;
      t: (text: string) => string;
    }
  | {
      kind: "add";
      placeholder: string;
      items: readonly WorkspaceMenuEntry[];
      onCreate: (title: string) => void;
      onClose: () => void;
      t: (text: string) => string;
    }
  | {
      kind: "pos";
      title: string;
      listTitle: string;
      listLength: number;
      onMove: (position: number) => void;
      onClose: () => void;
      t: (text: string) => string;
    }
  | {
      kind: "note" | "comment";
      title: string;
      kinds?: readonly { k: string; t: string }[];
      onSave: (text: string, kind: string) => void;
      onClose: () => void;
      t: (text: string) => string;
    }
  | {
      kind: "filters";
      hasFilters: boolean;
      facets: FeatureFacetsProps;
      onClearAll: () => void;
      onClose: () => void;
      t: (text: string) => string;
    };

export function WorkspacePopover(props: WorkspacePopoverProps) {
  const [listQuery, setListQuery] = useState(
    props.kind === "lists" ? props.initQ : "",
  );
  const [confirmDel, setConfirmDel] = useState(
    props.kind === "lists" ? props.delId : "",
  );
  const queryInputRef = useRef<HTMLInputElement>(null);
  const newInputRef = useRef<HTMLInputElement>(null);
  const posInputRef = useRef<HTMLInputElement>(null);
  const textAreaRef = useRef<HTMLTextAreaElement>(null);
  const kindRef = useRef<HTMLSelectElement>(null);
  const listsBodyRef = useRef<HTMLDivElement>(null);
  const { t } = props;

  const isLists = props.kind === "lists";
  const onQ = isLists ? props.onQ : null;
  useLayoutEffect(() => {
    const input = queryInputRef.current;
    if (!isLists || !input) return;
    const handleInput = () => {
      flushSync(() => setListQuery(input.value));
      onQ?.(input.value);
    };
    input.addEventListener("input", handleInput);
    return () => input.removeEventListener("input", handleInput);
  }, [isLists, onQ]);

  let posClass = "at-bar";
  let title = "";
  let extra: ComponentChildren = null;
  let body: ComponentChildren = null;

  if (props.kind === "lists") {
    posClass = "at-right";
    title = t("Lists");
    const sections: [string, readonly WorkspaceListPopEntry[]][] = [
      ["Your lists", props.ownLists],
      ["Smart lists", props.smartLists],
      ["User flows", props.flowLists],
    ];
    body = (
      <>
        <input
          ref={queryInputRef}
          type="search"
          placeholder={t("Find a list")}
          aria-label={t("Find a list")}
          data-fkey="wl-query"
          defaultValue={props.initQ}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.preventDefault();
              event.stopPropagation();
              props.onClose();
            } else if (event.key === "Enter") {
              const btn =
                listsBodyRef.current?.querySelector<HTMLButtonElement>(
                  "li:not([hidden]) button.pick:not([disabled])",
                );
              if (btn) {
                event.preventDefault();
                btn.click();
              }
            }
          }}
        />
        <div className="g-pop-lists" ref={listsBodyRef}>
          <PopoverListSections
            sections={sections}
            query={listQuery}
            matchTranslated
            fkeyPrefix="wlp:"
            delId={confirmDel}
            confirmAttr
            delAria={(name, confirming) =>
              (confirming ? t("Press again to delete") : t("Delete the list")) +
              " “" +
              name +
              "”"
            }
            onSelect={(item, additive) => props.onSelect(item.id, additive)}
            onDelete={(item) => {
              if (confirmDel !== item.id) {
                setConfirmDel(item.id);
                props.onArmDel(item.id);
                return;
              }
              setConfirmDel("");
              props.onDel(item.id, item.title);
            }}
            t={t}
          />
        </div>
      </>
    );
  } else if (props.kind === "menu") {
    title = props.title;
    body = props.emptyText ? (
      <p className="who">{t(props.emptyText)}</p>
    ) : (
      <PopoverMenuList
        items={props.items}
        fkeyPrefix="wm:"
        swatchClass="ws-sw s-"
        t={t}
      />
    );
  } else if (props.kind === "add") {
    title = t("Add to a list");
    const submitNew = () => {
      const v = (newInputRef.current?.value || "").trim();
      if (v) props.onCreate(v);
    };
    body = (
      <>
        <div className="g-new">
          <input
            ref={newInputRef}
            type="text"
            placeholder={t(props.placeholder)}
            aria-label={t("Name of the new list")}
            data-fkey="wm-new"
            onKeyDown={(event) => {
              if (event.key === "Enter" && newInputRef.current?.value.trim()) {
                event.preventDefault();
                submitNew();
              }
            }}
          />
          <button type="button" className="btn" onClick={submitNew}>
            {t("Create")}
          </button>
        </div>
        <PopoverMenuList
          items={props.items}
          fkeyPrefix="wm:"
          swatchClass="ws-sw s-"
          t={t}
        />
      </>
    );
  } else if (props.kind === "pos") {
    title = props.title;
    const submitPos = () => {
      const v = parseInt(posInputRef.current?.value || "", 10);
      if (v >= 1) props.onMove(v);
    };
    body = (
      <>
        <div className="g-new">
          <input
            ref={posInputRef}
            type="number"
            min={1}
            max={props.listLength + 1}
            defaultValue="1"
            aria-label={t("Position in " + props.listTitle)}
            data-fkey="wm-pos"
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                submitPos();
              }
            }}
          />
          <button type="button" className="btn" onClick={submitPos}>
            {t("Move")}
          </button>
        </div>
        <p className="who">
          {t(
            props.listLength +
              " in this list now. Pick a list on the left to order another one.",
          )}
        </p>
      </>
    );
  } else if (props.kind === "note" || props.kind === "comment") {
    title = props.title;
    const isComment = props.kind === "comment";
    const save = () => {
      const el = textAreaRef.current;
      const v = (el?.value || "").trim();
      if (!v) {
        el?.focus();
        return;
      }
      props.onSave(v, kindRef.current?.value || "idea");
    };
    body = (
      <>
        <textarea
          ref={textAreaRef}
          rows={3}
          placeholder={t(
            isComment
              ? "Added as a comment on each feature"
              : "Added to each feature's note",
          )}
          aria-label={t(isComment ? "Comment" : "Note")}
          data-fkey="wm-text"
          onKeyDown={(event) => {
            if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
              event.preventDefault();
              save();
            }
          }}
        />
        <div className="g-new">
          {isComment && props.kinds ? (
            <select
              ref={kindRef}
              className="ctl"
              aria-label={t("Kind of comment")}
            >
              {props.kinds.map((x) => (
                <option key={x.k} value={x.k}>
                  {t(x.t)}
                </option>
              ))}
            </select>
          ) : null}
          <button type="button" className="btn" onClick={save}>
            {t("Save")}
          </button>
          <span className="who">⌘ Enter</span>
        </div>
      </>
    );
  } else if (props.kind === "filters") {
    posClass = "at-left";
    title = t("Filter features");
    extra = props.hasFilters ? (
      <button type="button" className="linkbtn" onClick={props.onClearAll}>
        {t("Clear all")}
      </button>
    ) : null;
    body = (
      <PopoverFiltersBody
        hint="Features that do not match stay on the graph, dimmed. Layers are not filters."
        facets={props.facets}
        t={t}
      />
    );
  }

  return (
    <PopoverDialog
      posClass={posClass}
      ariaLabel={title}
      heading={title}
      extra={extra}
      onClose={props.onClose}
      t={t}
    >
      {body}
    </PopoverDialog>
  );
}
