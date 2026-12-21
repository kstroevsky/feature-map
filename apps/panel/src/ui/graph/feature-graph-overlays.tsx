import { SvgIcon } from "../shared/feature-badges";
import {
  FloatingActionBar,
  PeekCardShell,
  type ActionBarButtonSpec,
  type PeekConnectionItem,
  type PeekConnectionPeer,
  type PeekFooterButton,
} from "../shared/overlay-primitives";
import type {
  FeatureTableDesign,
  FeatureTableStatus,
} from "../table/feature-table";

export type { PeekConnectionItem, PeekConnectionPeer };

export interface GraphLegendCondition {
  key: string;
  label: string;
  summary: string;
  count: number;
}

export interface GraphLayerToggle {
  key: string;
  label: string;
  summary: string;
  shortcut: string;
  count: number;
  active: boolean;
}

export interface GraphHeaderProps {
  conditions: readonly GraphLegendCondition[];
  doneCount: number;
  totalCount: number;
  layers: readonly GraphLayerToggle[];
  hasFlows: boolean;
  flowsOpen: boolean;
  onSelectCond: (key: string, additive: boolean) => void;
  onToggleLayer: (key: string) => void;
  onToggleFlows: () => void;
  t: (text: string) => string;
}

export function GraphHeader({
  conditions,
  doneCount,
  totalCount,
  layers,
  hasFlows,
  flowsOpen,
  onSelectCond,
  onToggleLayer,
  onToggleFlows,
  t,
}: GraphHeaderProps) {
  return (
    <>
      <div>
        <div
          className="g-legend"
          role="group"
          aria-label={t("Conditions. Press one to select those features.")}
        >
          {conditions.map((c) => (
            <button
              key={c.key}
              type="button"
              className={"ov-key" + (c.count ? "" : " zero")}
              disabled={!c.count}
              data-fkey={"gk:" + c.key}
              title={t(c.summary)}
              onClick={(event) => onSelectCond(c.key, event.shiftKey)}
            >
              <span className={"g-sw c-" + c.key} />
              {t(c.label)}
              <b>{c.count}</b>
            </button>
          ))}
        </div>
        <p className="g-sum">
          <b>{doneCount}</b>
          {t(" of " + totalCount + " designed and decided")}
        </p>
      </div>
      <div
        className="g-layers"
        role="group"
        aria-label={t("Connections to show")}
      >
        <span className="eyebrow">{t("Connections")}</span>
        {layers.map((ly) => (
          <span key={ly.key} style={{ display: "contents" }}>
            <button
              type="button"
              className="g-layer"
              aria-pressed={ly.active}
              data-fkey={"gl:" + ly.key}
              title={t(ly.summary)}
              onClick={() => onToggleLayer(ly.key)}
            >
              <span className={"g-ln l-" + ly.key} />
              {t(ly.label)}
              <span className="n">{ly.count}</span>
              <kbd>{ly.shortcut}</kbd>
            </button>
            {ly.key === "flows" && hasFlows ? (
              <button
                type="button"
                className="g-more"
                data-pop="1"
                aria-label={t("Choose the user flows to show")}
                title={t("Choose the flows")}
                aria-expanded={flowsOpen}
                data-fkey="gl-flows"
                onClick={onToggleFlows}
              >
                <SvgIcon name="i-chev" />
              </button>
            ) : null}
          </span>
        ))}
      </div>
    </>
  );
}

export interface GraphActionBarProps {
  selectedCount: number;
  activePopup: string;
  onApprove: () => void;
  onTogglePop: (name: string) => void;
  onToTop: () => void;
  onNewList: () => void;
  onShowTable: () => void;
  onClear: () => void;
  t: (text: string) => string;
}

export function GraphActionBar({
  selectedCount,
  activePopup,
  onApprove,
  onTogglePop,
  onToTop,
  onNewList,
  onShowTable,
  onClear,
  t,
}: GraphActionBarProps) {
  const buttons: ActionBarButtonSpec[] = [
    ["gb:Approve", t("Approve"), "a", onApprove],
    [
      "gb:Mark as…",
      t("Mark as…"),
      "m",
      () => onTogglePop("mark"),
      true,
      activePopup === "mark",
    ],
    [
      "gb:Priority…",
      t("Priority…"),
      "⇧1–4",
      () => onTogglePop("prio"),
      true,
      activePopup === "prio",
    ],
    [
      "gb:Phase…",
      t("Phase…"),
      "",
      () => onTogglePop("phase"),
      true,
      activePopup === "phase",
    ],
    null,
    ["gb:To the top", t("To the top"), "t", onToTop],
    [
      "gb:Lists…",
      t("Lists…"),
      "l",
      () => onTogglePop("lists"),
      true,
      activePopup === "lists",
    ],
    [
      "gb:New list",
      t("New list"),
      "n",
      onNewList,
      true,
      activePopup === "lists",
    ],
    [
      "gb:Link",
      t("Link"),
      "c",
      () => onTogglePop("link"),
      true,
      activePopup === "link",
      selectedCount !== 2,
    ],
    ["gb:Show in the table", t("Show in the table"), "", onShowTable],
    null,
  ];
  return (
    <FloatingActionBar
      className="g-bar"
      selectedCount={selectedCount}
      buttons={buttons}
      clearFkey="gb-clear"
      onClear={onClear}
      t={t}
    />
  );
}

export type PeekQueueAction = "top" | "up" | "down" | "drop" | "end";

export interface GraphPeekCardProps {
  id: string;
  name: string;
  crumb: string;
  desc: string;
  cond: string;
  savedCond: string;
  autoCond: string;
  conds: readonly { k: string; t: string }[];
  queuePos: number;
  queueLen: number;
  prio: string;
  prioLabel: string;
  prios: readonly { k: string; t: string }[];
  status: FeatureTableStatus;
  design: FeatureTableDesign;
  bound: boolean;
  outdatedApproval?: boolean;
  waitingOn: string | null;
  conns: readonly PeekConnectionItem[];
  note: string;
  noteOpen: boolean;
  canWrite: boolean;
  canApprove: boolean;
  onClose: () => void;
  onCond: (value: string) => void;
  onQueue: (action: PeekQueueAction) => void;
  onPrio: (value: string) => void;
  onDesign: () => void;
  onPickPeer: (id: string) => void;
  onUnlink: (otherId: string) => void;
  onNoteOpen: () => void;
  onNoteSave: (text: string) => boolean;
  onDetails: () => void;
  onLink: () => void;
  onApprove: () => void;
  t: (text: string) => string;
}

export function GraphPeekCard(props: GraphPeekCardProps) {
  const { name, queuePos, queueLen, canWrite, t } = props;
  const queueButtons: [string, string, string, boolean, PeekQueueAction][] = [
    ["pk-top", "i-top", "Move to the top (t)", queuePos === 1, "top"],
    ["pk-up", "i-up", "Up (Alt ↑)", queuePos === 1, "up"],
    ["pk-down", "i-down", "Down (Alt ↓)", queuePos === queueLen, "down"],
    ["pk-drop", "i-x", "Take it out of your queue", false, "drop"],
  ];
  const footerButtons: PeekFooterButton[] = [
    ["pk-details", "Details", "↵", props.onDetails, true],
    ...(props.bound
      ? ([
          ["pk-show", "Show on the design", "s", props.onDesign],
        ] as PeekFooterButton[])
      : []),
    ["pk-link", "Link to…", "c", props.onLink],
    ...(props.canApprove
      ? ([
          [
            "pk-approve",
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
      closeFkey="pk-close"
      prioPrefix="pk"
      connsTitle="Connected"
      notePrefix="pk"
      footerButtons={footerButtons}
      topGridRows={
        <>
          <span className="l">{t("Condition")}</span>
          <span className="cellrow nw">
            <span className={"g-sw c-" + props.cond} />
            <select
              className="g-cond"
              aria-label={t("Condition of " + name)}
              data-fkey="pk-cond"
              disabled={!canWrite}
              value={props.savedCond}
              onChange={(event) => props.onCond(event.currentTarget.value)}
            >
              <option value="">
                {t("From the map") + ": " + t(props.autoCond)}
              </option>
              {props.conds.map((opt) => (
                <option key={opt.k} value={opt.k}>
                  {t(opt.t)}
                </option>
              ))}
            </select>
          </span>
          <span className="l">{t("Order")}</span>
          <div className="g-pk-q">
            {queuePos ? (
              <>
                <span>
                  <b>{"#" + queuePos}</b>
                  {t(" in your queue")}
                </span>
                {queueButtons.map(([fkey, icon, label, disabled, action]) => (
                  <button
                    key={fkey}
                    type="button"
                    className="g-mini"
                    disabled={disabled}
                    data-fkey={fkey}
                    aria-label={t(label)}
                    title={t(label)}
                    onClick={() => props.onQueue(action)}
                  >
                    <SvgIcon name={icon} />
                  </button>
                ))}
              </>
            ) : (
              <>
                <button
                  type="button"
                  className="g-mini"
                  data-fkey="pk-first"
                  onClick={() => props.onQueue("top")}
                >
                  {t("Make it first")}
                  <kbd>t</kbd>
                </button>
                <button
                  type="button"
                  className="g-mini"
                  data-fkey="pk-end"
                  onClick={() => props.onQueue("end")}
                >
                  {t("Add to the end")}
                </button>
              </>
            )}
          </div>
        </>
      }
    />
  );
}
