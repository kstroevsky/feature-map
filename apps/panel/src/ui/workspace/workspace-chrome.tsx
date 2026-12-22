import { useLayoutEffect, useRef } from "preact/hooks";
import { type ComponentChildren } from "preact";
import { SvgIcon } from "../shared/feature-badges";
import {
  FloatingActionBar,
  type ActionBarButtonSpec,
} from "../shared/overlay-primitives";

export interface WorkspaceTopLayer {
  key: string;
  label: string;
  summary: string;
  shortcut: string;
  active: boolean;
}

export interface WorkspaceTopBarProps {
  level: string;
  layout: string;
  lines: boolean;
  areaLinks: boolean;
  screenLines: boolean;
  hasScreen: boolean;
  layers: readonly WorkspaceTopLayer[];
  flows: readonly { id: string; title: string }[];
  activeFlow: string;
  onLevel: (level: string) => void;
  onLayout: (layout: string) => void;
  onRelayout: () => void;
  onToggle: (
    key: "lines" | "areaLinks" | "screenLines",
    value: boolean,
  ) => void;
  onLayer: (key: string) => void;
  onFlow: (flowId: string) => void;
  t: (text: string) => string;
}

const LAYER_CLASS: Record<string, string> = {
  flow: "flows",
  decision: "decisions",
  screen: "screens",
  needs: "links",
  related: "related",
};

function SegGroup({
  label,
  prefix,
  value,
  options,
  onSelect,
  t,
}: {
  label: string;
  prefix: string;
  value: string;
  options: readonly (readonly [string, string, string?])[];
  onSelect: (k: string) => void;
  t: (text: string) => string;
}) {
  return (
    <div className="seg" role="group" aria-label={t(label)}>
      {options.map(([k, text, kbd]) => (
        <button
          key={k}
          type="button"
          aria-pressed={value === k}
          data-fkey={prefix + k}
          onClick={() => onSelect(k)}
        >
          {t(text)}
          {kbd ? <kbd>{kbd}</kbd> : null}
        </button>
      ))}
    </div>
  );
}

export function WorkspaceTopBar(props: WorkspaceTopBarProps) {
  const { t, onFlow } = props;
  const flowSelectRef = useRef<HTMLSelectElement>(null);
  useLayoutEffect(() => {
    const select = flowSelectRef.current;
    if (!select) return;
    const onChange = () => onFlow(select.value);
    select.addEventListener("change", onChange);
    return () => select.removeEventListener("change", onChange);
  }, [onFlow, props.flows.length]);
  const switches: [
    "lines" | "areaLinks" | "screenLines",
    string,
    string,
    string,
    boolean,
  ][] = [
    [
      "lines",
      "All lines",
      "6",
      "Draw every relationship faintly, not only those of the feature in focus",
      props.lines,
    ],
    [
      "areaLinks",
      "Between areas",
      "7",
      "Zoomed out: separate lines for each relationship layer",
      props.areaLinks,
    ],
    ...(props.hasScreen
      ? ([
          [
            "screenLines",
            "Screen lines",
            "",
            "Draw dotted lines between features on the same board",
            props.screenLines,
          ],
        ] as [
          "lines" | "areaLinks" | "screenLines",
          string,
          string,
          string,
          boolean,
        ][])
      : []),
  ];

  return (
    <>
      <SegGroup
        label="Zoom level"
        prefix="wlv:"
        value={props.level}
        options={[
          ["macro", "Areas"],
          ["micro", "Features"],
        ]}
        onSelect={props.onLevel}
        t={t}
      />
      <SegGroup
        label="Layout"
        prefix="wly:"
        value={props.layout}
        options={[
          ["force", "Force", "f"],
          ["hierarchy", "Hierarchy", "h"],
        ]}
        onSelect={props.onLayout}
        t={t}
      />
      <button
        type="button"
        className="btn"
        data-fkey="wre"
        title={t("Lay everything out again")}
        onClick={props.onRelayout}
      >
        {t("Re-arrange")}
      </button>
      {switches.map(([key, label, kbd, title, checked]) => (
        <label key={key} className="switch" title={t(title)}>
          <input
            type="checkbox"
            data-fkey={"wsw:" + key}
            checked={checked}
            onChange={(event) =>
              props.onToggle(key, event.currentTarget.checked)
            }
          />
          <span>
            {t(label)}
            {kbd ? <kbd>{kbd}</kbd> : null}
          </span>
        </label>
      ))}
      <div
        className="g-layers"
        role="group"
        aria-label={t("Relationship layers")}
      >
        <span className="eyebrow">{t("Relationships")}</span>
        {props.layers.map((ly) => (
          <span key={ly.key} style={{ display: "contents" }}>
            <button
              type="button"
              className="g-layer"
              aria-pressed={ly.active}
              data-fkey={"wr:" + ly.key}
              title={t(ly.summary)}
              onClick={() => props.onLayer(ly.key)}
            >
              <span className={"g-ln l-" + (LAYER_CLASS[ly.key] || ly.key)} />
              {t(ly.label)}
              <kbd>{ly.shortcut}</kbd>
            </button>
            {ly.key === "flow" && props.flows.length ? (
              <select
                ref={flowSelectRef}
                className="ctl ws-flow"
                aria-label={t("User flow to show")}
                data-fkey="wflow"
                value={props.activeFlow}
                onChange={() => {}}
              >
                <option value="">{t("All flows")}</option>
                {props.flows.map((fl) => (
                  <option key={fl.id} value={fl.id}>
                    {t(fl.title)}
                  </option>
                ))}
              </select>
            ) : null}
          </span>
        ))}
      </div>
    </>
  );
}

export interface WorkspaceActionBarProps {
  selectedCount: number;
  activeMenu: string;
  rmList: string | null;
  onApprove: () => void;
  onMenu: (menu: string) => void;
  onRmList: () => void;
  onTop: () => void;
  onTable: () => void;
  onClear: () => void;
  t: (text: string) => string;
}

export function WorkspaceActionBar(props: WorkspaceActionBarProps) {
  const { selectedCount, activeMenu, t } = props;
  const pop = (
    label: string,
    kbd: string,
    name: string,
    disabled?: boolean,
  ): ActionBarButtonSpec => [
    "wb:" + label,
    t(label),
    kbd,
    () => props.onMenu(name),
    true,
    activeMenu === name,
    disabled,
  ];
  const buttons: ActionBarButtonSpec[] = [
    ["wb:Approve", t("Approve"), "a", props.onApprove],
    pop("Status…", "m", "status"),
    pop("Priority…", "⇧1–4", "prio"),
    pop("Phase…", "", "phase"),
    null,
    pop("Add to list…", "l", "add"),
    ...(props.rmList
      ? ([
          [
            "wb:Remove from “" + props.rmList + "”",
            t("Remove from “" + props.rmList + "”"),
            "",
            props.onRmList,
          ],
        ] as ActionBarButtonSpec[])
      : []),
    pop("Position…", "p", "pos"),
    ["wb:To the top", t("To the top"), "t", props.onTop],
    null,
    pop("Note", "n", "note"),
    pop("Comment", "c", "comment"),
    pop("Link", "x", "link", selectedCount !== 2),
    ["wb:Table", t("Table"), "", props.onTable],
    null,
  ];
  return (
    <FloatingActionBar
      className="g-bar ws-bar"
      selectedCount={selectedCount}
      buttons={buttons}
      onClear={props.onClear}
      t={t}
    />
  );
}

export interface WorkspaceKeyPanelProps {
  open: boolean;
  micro: boolean;
  areasOpen: boolean;
  featsOpen: boolean;
  counts: {
    decision: number;
    approved: number;
    approvedByYou: number;
    refine: number;
    experimental: number;
  };
  filters: readonly string[];
  onToggle: () => void;
  onSec: (id: "areas" | "feats") => void;
  onFilter: (cond: string) => void;
  onClear: () => void;
  t: (text: string) => string;
}

function Km({ children }: { children: ComponentChildren }) {
  return (
    <svg
      className="ws-km"
      width={28}
      height={20}
      viewBox="0 0 28 20"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

function Dot({ x, r, c }: { x: number; r: number; c: string }) {
  return <circle cx={x} cy={10} r={r} className={c} />;
}

function KText({ x, c, children }: { x: number; c: string; children: string }) {
  return (
    <text
      x={x}
      y={10.5}
      className={c}
      text-anchor="middle"
      dominant-baseline="central"
    >
      {children}
    </text>
  );
}

function Pill({ text, cls }: { text: string; cls: string }) {
  return (
    <Km>
      <rect x={1} y={4} width={26} height={12} rx={6} className={cls} />
      <KText x={14} c="k-pt">
        {text}
      </KText>
    </Km>
  );
}

export function WorkspaceKeyPanel(props: WorkspaceKeyPanelProps) {
  const { open, micro, counts, filters, t } = props;
  const statusRows: [string, ComponentChildren, string, number, string?][] = [
    [
      "decision",
      <Km key="d">
        <Dot x={7} r={5.5} c="k-dec" />
        <Dot x={20} r={7} c="k-dec" />
        <KText x={20} c="k-in">
          2
        </KText>
      </Km>,
      "Needs decision",
      counts.decision,
      "a number: its open calls",
    ],
    [
      "approved",
      <Km key="a">
        <Dot x={7} r={5} c="k-ok" />
        <Dot x={20} r={5} c="k-okby" />
      </Km>,
      "Approved",
      counts.approved,
      counts.approvedByYou
        ? "filled: by you (" + counts.approvedByYou + ")"
        : "filled once you approve",
    ],
    [
      "refine",
      <Km key="r">
        <Dot x={14} r={6.5} c="k-ref" />
      </Km>,
      "Needs refinement",
      counts.refine,
    ],
    [
      "experimental",
      <Km key="e">
        <Dot x={14} r={6.5} c="k-exp" />
      </Km>,
      "Experimental",
      counts.experimental,
    ],
  ];

  const keyGrid = (cells: [ComponentChildren, string][]) => (
    <div className="ws-key-grid">
      {cells.map(([mark, label]) => (
        <div key={label} className="ws-key-cell">
          {mark}
          <span>{t(label)}</span>
        </div>
      ))}
    </div>
  );

  const section = (
    id: "areas" | "feats",
    title: string,
    sub: string,
    lit: boolean,
    isOpen: boolean,
    body: ComponentChildren,
  ) => (
    <div className={"ws-key-sec" + (lit ? "" : " dim")}>
      <button
        type="button"
        className="ws-key-sh"
        aria-expanded={isOpen}
        data-fkey={"wks:" + id}
        onClick={() => props.onSec(id)}
      >
        <span className="eyebrow">{t(title)}</span>
        <span className="s">{t(sub)}</span>
        <SvgIcon name="i-chev" className="icon chev" />
      </button>
      {isOpen ? body : null}
    </div>
  );

  return (
    <>
      <button
        type="button"
        className="ws-key-h"
        aria-expanded={open}
        data-fkey="wkey"
        onClick={props.onToggle}
      >
        <SvgIcon name="i-help" />
        <span>{t("Key")}</span>
        <SvgIcon name="i-chev" className="icon chev" />
      </button>
      {open ? (
        <>
          {section(
            "areas",
            "Areas",
            "zoomed out",
            !micro,
            props.areasOpen,
            <>
              <div className="ws-key-row">
                <Km>
                  <Dot x={14} r={8.5} c="k-trk" />
                  <path
                    d="M14 1.5 A8.5 8.5 0 0 1 22.1 12.6"
                    className="k-arc"
                  />
                  <Dot x={11} r={1.7} c="k-ok" />
                  <Dot x={17} r={2} c="k-dec" />
                </Km>
                <span className="lab">
                  {t("One dot per feature")}
                  <small>{t("Green arc: features ready or approved")}</small>
                </span>
                <span />
              </div>
              {keyGrid([
                [<Pill key="p1" text="3" cls="k-p-dec" />, "To decide"],
                [<Pill key="p2" text="1" cls="k-p-ref" />, "To refine"],
              ])}
            </>,
          )}
          {section(
            "feats",
            "Features",
            "zoomed in",
            micro,
            props.featsOpen,
            <>
              {statusRows.map(([key, mark, label, count, sub]) => {
                const pressed = filters.includes(key);
                return (
                  <button
                    key={key}
                    type="button"
                    className="ws-key-row"
                    aria-pressed={pressed}
                    data-fkey={"wkf:" + key}
                    title={t(
                      pressed ? "Show every feature again" : "Show only these",
                    )}
                    onClick={() => props.onFilter(key)}
                  >
                    {mark}
                    <span className="lab">
                      {t(label)}
                      {sub ? <small>{t(sub)}</small> : null}
                    </span>
                    <b>{count}</b>
                  </button>
                );
              })}
              {keyGrid([
                [
                  <Km key="ml">
                    <Dot x={7} r={3.5} c="k-neu" />
                    <Dot x={19} r={7.5} c="k-neu" />
                  </Km>,
                  "More links",
                ],
                [
                  <Km key="q">
                    <rect
                      x={8}
                      y={4}
                      width={12}
                      height={12}
                      rx={2.5}
                      className="k-neu"
                    />
                  </Km>,
                  "A quality",
                ],
                [<Pill key="lp" text="#2" cls="k-p-ink" />, "List place"],
                [
                  <Pill key="nv" text={t("new")} cls="k-p-new" />,
                  "Since last visit",
                ],
              ])}
            </>,
          )}
          {filters.length ? (
            <button
              type="button"
              className="linkbtn ws-key-clear"
              onClick={props.onClear}
            >
              {t("Show every status again")}
            </button>
          ) : null}
        </>
      ) : null}
    </>
  );
}
