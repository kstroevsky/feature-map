import { useRef, useState, type ReactNode } from "react";
import {
  FeatureFacets,
  type FeatureFacetsProps,
} from "../facets/feature-facets";
import { SvgIcon } from "../shared/feature-badges";

export interface GraphListEntry {
  id: string;
  title: string;
  count: number;
  mine: boolean;
}

export interface GraphFlowEntry {
  id: string;
  title: string;
  count: number;
  enabled: boolean;
}

export interface GraphMenuEntry {
  label: string;
  swatch?: string;
  shortcut?: string;
  onSelect: () => void;
}

export interface GraphLinkCandidate {
  id: string;
  name: string;
  area: string;
}

export type GraphPopoverProps =
  | {
      kind: "lists";
      targetCount: number;
      selPlural: string;
      showNew: boolean;
      delId: string;
      mine: readonly GraphListEntry[];
      built: readonly GraphListEntry[];
      flows: readonly GraphListEntry[];
      onCreate: (title: string) => void;
      onSelect: (id: string, title: string, additive: boolean) => void;
      onAdd: (id: string) => void;
      onDelete: (id: string, title: string) => void;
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
    }
  | {
      kind: "flows";
      flows: readonly GraphFlowEntry[];
      onSetAll: (enabled: boolean) => void;
      onToggleFlow: (id: string, enabled: boolean) => void;
      onClose: () => void;
      t: (text: string) => string;
    }
  | {
      kind: "menu";
      title: string;
      atBar: boolean;
      items: readonly GraphMenuEntry[];
      onClose: () => void;
      t: (text: string) => string;
    }
  | {
      kind: "link";
      atBar: boolean;
      sourceName: string | null;
      linkKind: string;
      candidates: readonly GraphLinkCandidate[];
      onLinkKind: (kind: string) => void;
      onPick: (targetId: string) => void;
      onClose: () => void;
      t: (text: string) => string;
    };

export function GraphPopover(props: GraphPopoverProps) {
  const newInputRef = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState<{ kind: string; text: string }>({
    kind: props.kind,
    text: "",
  });
  const { t } = props;
  const query = search.kind === props.kind ? search.text : "";
  const setQuery = (text: string) => setSearch({ kind: props.kind, text });
  const q = query.trim().toLowerCase();

  let posClass = "at-right";
  let ariaLabel: string;
  let heading: string;
  let extra: ReactNode = null;
  let body: ReactNode;

  if (props.kind === "lists") {
    ariaLabel = heading = t("Lists");
    const saveNew = () => {
      const input = newInputRef.current;
      const trimmed = (input ? input.value : "").trim();
      if (!trimmed) {
        input?.focus();
        return;
      }
      props.onCreate(trimmed);
      if (input) input.value = "";
    };
    const sections: [string, readonly GraphListEntry[]][] = [
      ["Your lists", props.mine],
      ["Built from the map", props.built],
      ["User flows", props.flows],
    ];
    body = (
      <>
        {props.showNew || props.targetCount ? (
          <div className="g-new">
            <input
              ref={newInputRef}
              type="text"
              placeholder={t("Name a list of the " + props.selPlural)}
              aria-label={t("Name of the new list")}
              data-fkey="gl-new"
              disabled={!props.targetCount}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  saveNew();
                }
              }}
            />
            <button
              type="button"
              className="btn"
              disabled={!props.targetCount}
              onClick={saveNew}
            >
              {t("Save")}
            </button>
          </div>
        ) : null}
        <input
          type="search"
          placeholder={t("Find a list")}
          aria-label={t("Find a list")}
          data-fkey="gl-q"
          value={query}
          onChange={(event) => setQuery(event.currentTarget.value)}
        />
        <div className="g-pop-lists">
          {!props.mine.length ? (
            <p className="who">
              {t(
                props.targetCount
                  ? "Name the selection above to keep it as a list."
                  : "Select features (Shift-click or drag), then press n to keep them as a list.",
              )}
            </p>
          ) : null}
          {sections.map(([title, entries]) =>
            entries.length ? (
              <div key={title} style={{ display: "contents" }}>
                <h4 className="eyebrow">{t(title)}</h4>
                <ul className="g-lists">
                  {entries.map((item) => {
                    const confirming = props.delId === item.id;
                    return (
                      <li
                        key={item.id}
                        hidden={!!q && !item.title.toLowerCase().includes(q)}
                      >
                        <button
                          type="button"
                          className="pick"
                          data-fkey={"gl:" + item.id}
                          disabled={!item.count}
                          title={t(
                            "Select these features (Shift adds them to the selection)",
                          )}
                          onClick={(event) =>
                            props.onSelect(item.id, item.title, event.shiftKey)
                          }
                        >
                          <span>{item.mine ? item.title : t(item.title)}</span>
                          <small>{item.count}</small>
                        </button>
                        {item.mine && props.targetCount ? (
                          <button
                            type="button"
                            className="ib"
                            aria-label={t(
                              "Add the " +
                                props.selPlural +
                                " to " +
                                item.title,
                            )}
                            title={t("Add the selected")}
                            onClick={() => props.onAdd(item.id)}
                          >
                            <SvgIcon name="i-check" />
                          </button>
                        ) : null}
                        {item.mine ? (
                          <button
                            type="button"
                            className="ib"
                            aria-label={t(
                              (confirming
                                ? "Press again to delete "
                                : "Delete ") + item.title,
                            )}
                            title={t(
                              confirming
                                ? "Press again to delete"
                                : "Delete the list",
                            )}
                            onClick={() => props.onDelete(item.id, item.title)}
                          >
                            <SvgIcon name={confirming ? "i-check" : "i-x"} />
                          </button>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : null,
          )}
        </div>
      </>
    );
  } else if (props.kind === "filters") {
    posClass = "at-left";
    ariaLabel = heading = t("Filter features");
    extra = props.hasFilters ? (
      <button type="button" className="linkbtn" onClick={props.onClearAll}>
        {t("Clear all")}
      </button>
    ) : null;
    body = (
      <>
        <p className="who">
          {t("Features that do not match stay on the graph, dimmed.")}
        </p>
        <div className="side-in" style={{ padding: 0 }}>
          <FeatureFacets {...props.facets} t={props.facets.t || t} />
        </div>
      </>
    );
  } else if (props.kind === "flows") {
    ariaLabel = heading = t("User flows to show");
    extra = (
      <span className="cellrow">
        <button
          type="button"
          className="linkbtn"
          onClick={() => props.onSetAll(true)}
        >
          {t("All")}
        </button>
        <button
          type="button"
          className="linkbtn"
          onClick={() => props.onSetAll(false)}
        >
          {t("None")}
        </button>
      </span>
    );
    body = (
      <ul className="g-lists">
        {props.flows.map((fl) => (
          <li key={fl.id}>
            <label className="pick">
              <input
                type="checkbox"
                data-fkey={"gf:" + fl.id}
                checked={fl.enabled}
                onChange={(event) =>
                  props.onToggleFlow(fl.id, event.currentTarget.checked)
                }
              />
              <span>{t(fl.title)}</span>
              <small>{fl.count}</small>
            </label>
          </li>
        ))}
      </ul>
    );
  } else if (props.kind === "menu") {
    posClass = props.atBar ? "at-bar" : "at-right";
    ariaLabel = heading = t(props.title);
    body = (
      <ul className="g-menu">
        {props.items.map((item, i) => (
          <li key={i}>
            <button type="button" data-fkey={"gm:" + i} onClick={item.onSelect}>
              {item.swatch ? (
                <span className={"g-sw c-" + item.swatch} />
              ) : null}
              {t(item.label)}
              {item.shortcut ? <kbd>{item.shortcut}</kbd> : null}
            </button>
          </li>
        ))}
      </ul>
    );
  } else {
    posClass = props.atBar ? "at-bar" : "at-right";
    ariaLabel = t("Link to another feature");
    heading = props.sourceName
      ? t("Link “" + props.sourceName + "” to…")
      : t("Select a feature first");
    body = props.sourceName ? (
      <>
        <div className="seg" role="group" aria-label={t("Kind of link")}>
          {(
            [
              ["needs", "It needs…"],
              ["related", "Related to…"],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              aria-pressed={props.linkKind === k}
              onClick={() => props.onLinkKind(k)}
            >
              {t(label)}
            </button>
          ))}
        </div>
        <input
          type="search"
          placeholder={t("Find the other feature")}
          aria-label={t("Find the other feature")}
          data-fkey="gk-q"
          value={query}
          onChange={(event) => setQuery(event.currentTarget.value)}
        />
        <ul className="g-lists">
          {props.candidates.map((cand) => (
            <li
              key={cand.id}
              hidden={
                !!q && !(cand.name + " " + cand.area).toLowerCase().includes(q)
              }
            >
              <button
                type="button"
                className="pick"
                onClick={() => props.onPick(cand.id)}
              >
                <span>{cand.name}</span>
                <small>{t(cand.area)}</small>
              </button>
            </li>
          ))}
        </ul>
      </>
    ) : null;
  }

  return (
    <div className={"g-pop " + posClass} role="dialog" aria-label={ariaLabel}>
      <div className="g-pop-h">
        <h3>{heading}</h3>
        <span className="cellrow">
          {extra}
          <button
            type="button"
            className="ib"
            aria-label={t("Close (Esc)")}
            title={t("Close (Esc)")}
            onClick={props.onClose}
          >
            <SvgIcon name="i-x" />
          </button>
        </span>
      </div>
      {body}
    </div>
  );
}
