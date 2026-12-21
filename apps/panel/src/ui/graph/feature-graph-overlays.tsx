import {
  FeatureDesignControl,
  FeatureStatusBadge,
  SvgIcon,
} from "../shared/feature-badges";
import { DisclosureNoteSlot } from "../shared/review-controls";
import type {
  FeatureTableDesign,
  FeatureTableStatus,
} from "../table/feature-table";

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
  const buttons: (
    | null
    | [
        label: string,
        key: string,
        onClick: () => void,
        popup?: string,
        disabled?: boolean,
      ]
  )[] = [
    ["Approve", "a", onApprove],
    ["Mark as…", "m", () => onTogglePop("mark"), "mark"],
    ["Priority…", "⇧1–4", () => onTogglePop("prio"), "prio"],
    ["Phase…", "", () => onTogglePop("phase"), "phase"],
    null,
    ["To the top", "t", onToTop],
    ["Lists…", "l", () => onTogglePop("lists"), "lists"],
    ["New list", "n", onNewList, "lists"],
    ["Link", "c", () => onTogglePop("link"), "link", selectedCount !== 2],
    ["Show in the table", "", onShowTable],
    null,
  ];
  return (
    <div
      className="g-bar"
      role="toolbar"
      aria-label={t("Actions for the selected features")}
    >
      <b>{t(selectedCount + " selected")}</b>
      {buttons.map((spec, i) =>
        spec ? (
          <button
            key={spec[0]}
            type="button"
            data-fkey={"gb:" + spec[0]}
            data-pop={spec[3] ? "1" : undefined}
            aria-expanded={spec[3] ? activePopup === spec[3] : undefined}
            disabled={spec[4]}
            onClick={spec[2]}
          >
            {t(spec[0])}
            {spec[1] ? <kbd>{spec[1]}</kbd> : null}
          </button>
        ) : (
          <span key={"sep:" + i} className="sep" />
        ),
      )}
      <button
        type="button"
        aria-label={t("Clear the selection (Esc)")}
        title={t("Clear (Esc)")}
        data-fkey="gb-clear"
        onClick={onClear}
      >
        <SvgIcon name="i-x" />
      </button>
    </div>
  );
}

export interface PeekConnectionPeer {
  id: string;
  name: string;
}

export interface PeekConnectionItem {
  key: string;
  layer: string;
  title: string;
  subtitle: string;
  peers: readonly PeekConnectionPeer[];
  morePeers: number;
  otherId: string | null;
  onNavigate: (() => void) | null;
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
  const { id, name, prio, queuePos, queueLen, canWrite, t } = props;
  const showNote = !!(props.note || props.noteOpen || canWrite);
  const queueButtons: [
    fkey: string,
    icon: "i-top" | "i-up" | "i-down" | "i-x",
    label: string,
    disabled: boolean,
    action: PeekQueueAction,
  ][] = [
    ["pk-top", "i-top", "Move to the top (t)", queuePos === 1, "top"],
    ["pk-up", "i-up", "Up (Alt ↑)", queuePos === 1, "up"],
    ["pk-down", "i-down", "Down (Alt ↓)", queuePos === queueLen, "down"],
    ["pk-drop", "i-x", "Take it out of your queue", false, "drop"],
  ];
  const footerButtons: [
    fkey: string,
    label: string,
    key: string,
    onClick: () => void,
    primary?: boolean,
  ][] = [
    ["pk-details", "Details", "↵", props.onDetails, true],
    ...(props.bound
      ? ([
          ["pk-show", "Show on the design", "s", props.onDesign],
        ] as typeof footerButtons)
      : []),
    ["pk-link", "Link to…", "c", props.onLink],
    ...(props.canApprove
      ? ([
          ["pk-approve", "Approve", "a", props.onApprove],
        ] as typeof footerButtons)
      : []),
  ];

  return (
    <>
      <div className="g-pk-h">
        <div>
          <span className="g-pk-crumb">{props.crumb}</span>
          <h3 className="g-pk-t" tabIndex={-1}>
            {name}
          </h3>
        </div>
        <button
          type="button"
          className="ib"
          aria-label={t("Close (Esc)")}
          title={t("Close (Esc)")}
          data-fkey="pk-close"
          onClick={props.onClose}
        >
          <SvgIcon name="i-x" />
        </button>
      </div>
      {props.desc ? <p className="g-pk-d">{t(props.desc)}</p> : null}
      <div className="g-pk-grid">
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
        <span className="l">{t("Priority")}</span>
        {canWrite ? (
          <span className="psel">
            <select
              aria-label={t("Priority for " + name)}
              data-v={prio}
              data-fkey={"pk:" + id}
              value={prio}
              onClick={(event) => event.stopPropagation()}
              onChange={(event) => props.onPrio(event.currentTarget.value)}
            >
              {props.prios.map((opt) => (
                <option key={opt.k} value={opt.k}>
                  {opt.k ? t(opt.t) : "—"}
                </option>
              ))}
            </select>
          </span>
        ) : (
          <span
            className={"prio-t " + prio}
            title={prio ? undefined : t("No priority set")}
          >
            {t(props.prioLabel)}
          </span>
        )}
        <span className="l">{t("Design")}</span>
        <span className="cellrow">
          <FeatureStatusBadge status={props.status} t={t} />
          <FeatureDesignControl
            design={props.design}
            featureId={id}
            onOpenDesign={props.onDesign}
            t={t}
          />
        </span>
        {props.waitingOn ? (
          <>
            <span className="l">{t("Waiting on")}</span>
            <span>{props.waitingOn}</span>
          </>
        ) : null}
      </div>
      {props.conns.length ? (
        <div className="g-pk-sec">
          <h4 className="eyebrow">{t("Connected")}</h4>
          <ul className="g-conn">
            {props.conns.map((item) => (
              <li key={item.key}>
                <span className={"g-ln l-" + item.layer} />
                <span>
                  {item.onNavigate ? (
                    <button
                      type="button"
                      className="who-l"
                      onClick={item.onNavigate}
                    >
                      <b>{t(item.title)}</b>
                    </button>
                  ) : (
                    <b>{t(item.title)}</b>
                  )}
                  <small>
                    {t(item.subtitle)}
                    {item.peers.length ? (
                      <>
                        {t(" · with ")}
                        {item.peers.map((peer, index) => (
                          <span key={peer.id}>
                            {index ? ", " : ""}
                            <button
                              type="button"
                              className="who-l"
                              onClick={() => props.onPickPeer(peer.id)}
                            >
                              {peer.name}
                            </button>
                          </span>
                        ))}
                        {item.morePeers
                          ? t(" and " + item.morePeers + " more")
                          : null}
                      </>
                    ) : null}
                  </small>
                </span>
                {item.otherId ? (
                  <button
                    type="button"
                    className="ib"
                    aria-label={t("Remove this link")}
                    title={t("Remove this link")}
                    onClick={() => props.onUnlink(item.otherId!)}
                  >
                    <SvgIcon name="i-x" />
                  </button>
                ) : (
                  <span />
                )}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {showNote ? (
        <div className="g-pk-sec">
          <h4 className="eyebrow">{t("Note")}</h4>
          <DisclosureNoteSlot
            key={"pk:" + id}
            noteKey={"pk:" + id}
            value={props.note}
            open={props.noteOpen}
            canWrite={canWrite}
            placeholder={t("Scope, open questions, links to issues")}
            label={t("Your note on " + name)}
            cta={t("Add a note")}
            onOpen={props.onNoteOpen}
            onSave={props.onNoteSave}
          />
        </div>
      ) : null}
      <div className="g-pk-foot">
        {footerButtons.map(([fkey, label, key, onClick, primary]) => (
          <button
            key={fkey}
            type="button"
            className={"g-mini" + (primary ? " primary" : "")}
            data-fkey={fkey}
            onClick={onClick}
          >
            {t(label)}
            <kbd>{key}</kbd>
          </button>
        ))}
      </div>
    </>
  );
}
