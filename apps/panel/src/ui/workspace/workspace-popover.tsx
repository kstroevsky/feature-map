import { useLayoutEffect, useRef, useState } from "preact/hooks";
import { type ComponentChildren } from "preact";
import { flushSync } from "../shared/preact-runtime";
import type { FeatureFacetsProps } from "../facets/feature-facets";
import {
  PopoverDialog,
  PopoverFiltersBody,
  PopoverListSections,
  PopoverMenuList,
  type PopoverMenuItem,
} from "../shared/overlay-primitives";
import type { OpenWorkView } from "./workspace-row";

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
      kind: "links";
      items: readonly {
        key: string;
        label: string;
        summary: string;
        shortcut: string;
        on: boolean;
        onToggle: () => void;
      }[];
      onClose: () => void;
      t: (text: string) => string;
    }
  | {
      kind: "open";
      items: readonly OpenWorkView[];
      /** Open items about no feature on the map: only the Decisions view has them. */
      elsewhere: number;
      onDecisions: () => void;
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

  let posClass = "at-menu";
  let title = "";
  let extra: ComponentChildren = null;
  let body: ComponentChildren = null;

  if (props.kind === "lists") {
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
        swatchClass="ws-sw tl mt s-"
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
          swatchClass="ws-sw tl mt s-"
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
  } else if (props.kind === "links") {
    title = t("Kinds of links");
    body = (
      <ul className="ws-links">
        {props.items.map((item) => (
          <li key={item.key}>
            <button
              type="button"
              role="switch"
              aria-checked={item.on}
              data-fkey={"wr:" + item.key}
              onClick={item.onToggle}
            >
              <i aria-hidden="true" />
              <span>{item.label}</span>
              <kbd>{item.shortcut}</kbd>
              <small>{item.summary}</small>
            </button>
          </li>
        ))}
      </ul>
    );
  } else if (props.kind === "open") {
    posClass += " wide";
    title = t("Open items");
    body = (
      <>
        <ul className="ws-open">
          {props.items.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                data-fkey={"wqa:" + item.id}
                aria-pressed={item.on}
                title={t("Light up the features that wait for it")}
                onClick={item.onMark}
                onPointerEnter={() => item.onPreview(true)}
                onPointerLeave={() => item.onPreview(false)}
              >
                <b className={item.kind === "s" ? "c-idea" : "c-decision"}>
                  {item.kind === "s" ? "+" : "?"}
                </b>
                <span>{item.title}</span>
                <small>
                  {item.waits} • {item.where}
                </small>
              </button>
              <button
                type="button"
                className="linkbtn"
                aria-label={t("Open it") + ": " + item.title}
                onClick={item.onOpen}
              >
                {t("Open it")}
              </button>
            </li>
          ))}
        </ul>
        {props.elsewhere ? (
          <button type="button" className="linkbtn" onClick={props.onDecisions}>
            {t(
              props.elsewhere + " more about no feature on the map: Decisions",
            )}
          </button>
        ) : null}
      </>
    );
  } else if (props.kind === "filters") {
    posClass += " tall";
    title = t("Filter features");
    extra = props.hasFilters ? (
      <button type="button" className="linkbtn" onClick={props.onClearAll}>
        {t("Clear all")}
      </button>
    ) : null;
    body = (
      <PopoverFiltersBody
        hint="Features that do not match stay on the map, dimmed."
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
