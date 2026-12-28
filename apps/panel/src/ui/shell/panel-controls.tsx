import { SvgIcon } from "../shared/feature-badges";

export interface ActiveFilterChip {
  key: string;
  label: string;
  onRemove: () => void;
}

export interface ActiveFilterBarProps {
  chips: readonly ActiveFilterChip[];
  t: (text: string) => string;
}

export function ActiveFilterBar({ chips, t }: ActiveFilterBarProps) {
  return (
    <>
      {chips.map((chip) => (
        <button
          key={chip.key}
          type="button"
          className="achip"
          aria-label={t("Remove filter " + chip.label)}
          onClick={chip.onRemove}
        >
          {chip.label}
          <SvgIcon name="i-x" />
        </button>
      ))}
    </>
  );
}

export interface OverviewColorOption {
  key: string;
  label: string;
}

export type ViewModeControlsProps =
  | { mode: "table"; t: (text: string) => string }
  | {
      mode: "ws";
      menu: string;
      sideOpen: boolean;
      filterCount: number;
      /** The list, the group or the filters that light a part of the map; null when the whole map is lit. */
      now: {
        title: string;
        count: number | null;
        onOpen: (() => void) | null;
      } | null;
      summary: string;
      linksOn: number;
      linksAll: number;
      undoLabel: string | null;
      redoLabel: string | null;
      onClearNow: () => void;
      onToggleSide: () => void;
      onToggleFilters: () => void;
      onToggleLinks: () => void;
      onUndo: () => void;
      onRedo: () => void;
      t: (text: string) => string;
    }
  | {
      mode: "graph";
      popup: string;
      filterCount: number;
      listCount: number;
      queueCount: number;
      queueOpen: boolean;
      onToggleFilters: () => void;
      onToggleLists: () => void;
      onToggleQueue: () => void;
      t: (text: string) => string;
    }
  | {
      mode: "map";
      colorOptions: readonly OverviewColorOption[];
      selectedColor: string;
      showNames: boolean;
      onSelectColor: (key: string) => void;
      onToggleNames: (checked: boolean) => void;
      t: (text: string) => string;
    };

function ModeButton({
  fkey,
  label,
  icon,
  count,
  kbd,
  pop,
  expanded,
  pressed,
  disabled,
  title,
  onClick,
  t,
}: {
  fkey: string;
  label: string;
  icon?: string;
  count?: number;
  kbd?: string;
  pop?: boolean;
  expanded?: boolean;
  pressed?: boolean;
  disabled?: boolean;
  title?: string;
  onClick: () => void;
  t: (text: string) => string;
}) {
  return (
    <button
      type="button"
      className="btn"
      data-fkey={fkey}
      data-pop={pop ? "1" : undefined}
      aria-expanded={expanded}
      aria-pressed={pressed}
      disabled={disabled}
      title={title}
      onClick={onClick}
    >
      {icon ? <SvgIcon name={icon} /> : null}
      {t(label)}
      {count ? <span className="n mono">{count}</span> : null}
      {kbd ? <kbd>{kbd}</kbd> : null}
    </button>
  );
}

export function ViewModeControls(props: ViewModeControlsProps) {
  const { t } = props;
  if (props.mode === "table") return null;

  if (props.mode === "ws") {
    return (
      <>
        {props.now ? (
          <span className="ws-now">
            <b>{props.now.title}</b> {props.now.count}
            {props.now.onOpen ? (
              <button
                type="button"
                className="linkbtn"
                data-fkey="wt:open"
                onClick={props.now.onOpen}
              >
                {t("Open it")}
              </button>
            ) : null}
            <button
              type="button"
              className="ib"
              data-fkey="wt:clear"
              aria-label={t("Show the whole map")}
              title={t("Show the whole map")}
              onClick={props.onClearNow}
            >
              <SvgIcon name="i-x" />
            </button>
          </span>
        ) : (
          <span className="ws-sum">{props.summary}</span>
        )}
        <ModeButton
          fkey="wt:rail"
          label="Lists"
          icon="i-list"
          pressed={props.sideOpen}
          title={t("Show or hide the lists and the key")}
          onClick={props.onToggleSide}
          t={t}
        />
        <ModeButton
          fkey="wt:filters"
          label="Filters"
          icon="i-filter"
          pop
          expanded={props.menu === "filters"}
          count={props.filterCount}
          kbd="."
          onClick={props.onToggleFilters}
          t={t}
        />
        <ModeButton
          fkey="wt:links"
          label={"Links: " + props.linksOn + " of " + props.linksAll}
          pop
          expanded={props.menu === "links"}
          onClick={props.onToggleLinks}
          t={t}
        />
        <ModeButton
          fkey="wt:undo"
          label="Undo"
          kbd="⌘Z"
          disabled={props.undoLabel === null}
          title={
            props.undoLabel !== null
              ? t("Undo: " + props.undoLabel + " (⌘Z)")
              : t("Nothing to undo")
          }
          onClick={props.onUndo}
          t={t}
        />
        <ModeButton
          fkey="wt:redo"
          label="Redo"
          disabled={props.redoLabel === null}
          title={
            props.redoLabel !== null
              ? t("Redo: " + props.redoLabel + " (⇧⌘Z)")
              : t("Nothing to redo")
          }
          onClick={props.onRedo}
          t={t}
        />
      </>
    );
  }

  if (props.mode === "graph") {
    return (
      <>
        <ModeButton
          fkey="gt:."
          label="Filters"
          icon="i-filter"
          pop
          expanded={props.popup === "filters"}
          count={props.filterCount}
          kbd="."
          onClick={props.onToggleFilters}
          t={t}
        />
        <ModeButton
          fkey="gt:l"
          label="Lists"
          icon="i-list"
          pop
          expanded={props.popup === "lists"}
          count={props.listCount}
          kbd="l"
          onClick={props.onToggleLists}
          t={t}
        />
        <ModeButton
          fkey="gt:q"
          label="Queue"
          icon="i-queue"
          pressed={props.queueOpen}
          count={props.queueCount}
          kbd="q"
          onClick={props.onToggleQueue}
          t={t}
        />
      </>
    );
  }

  return (
    <>
      <span className="ctl-l">
        {t("Color by")}
        <div className="seg" role="group" aria-label={t("Color by")}>
          {props.colorOptions.map((opt) => (
            <button
              key={opt.key}
              type="button"
              aria-pressed={props.selectedColor === opt.key}
              data-fkey={"ovc:" + opt.key}
              onClick={() => props.onSelectColor(opt.key)}
            >
              {t(opt.label)}
            </button>
          ))}
        </div>
      </span>
      <label className="switch">
        <input
          type="checkbox"
          data-fkey="ov-names"
          checked={props.showNames}
          onChange={(event) => props.onToggleNames(event.currentTarget.checked)}
        />
        <span>{t("Names")}</span>
      </label>
    </>
  );
}

export interface KeyboardHelpDialogProps {
  t: (text: string) => string;
}

const GENERAL_SHORTCUTS: readonly (readonly [string, string])[] = [
  ["Command palette", "«⌘» «K»"],
  ["Search", "«/»"],
  ["Next or previous feature", "«j» «k»"],
  ["Open details", "«Enter»"],
  ["Show on the design", "«s»"],
  ["Previous or next on the design", "«[» «]»"],
  ["Switch view", "«1»–«6»"],
  ["Close", "«Esc»"],
];

const WORKSPACE_SHORTCUTS: readonly (readonly [string, string])[] = [
  ["Read a feature, then its details", "click, «Enter»"],
  ["Go to the next tile", "«←» «→» «↑» «↓»"],
  ["Select more", "«Shift»-click, drag, «Space»"],
  ["Select every feature lit", "«⌘» «A»"],
  ["Open an area as a list, and back", "«e»"],
  ["Kinds of links", "«1»–«5»"],
  ["Approve", "«a»"],
  ["Status; place in the list", "«m» «p»"],
  ["Move to the top of your queue", "«t»"],
  ["Must, Should, Could, Won't, none", "«Shift» «1»–«4», «0»"],
  ["Add to a list; note; comment", "«l» «n» «c»"],
  ["Link two features", "«x»"],
  ["Filters", "«.»"],
  ["Undo; redo", "«⌘» «Z», «⌘» «Y»"],
];

const GRAPH_SHORTCUTS: readonly (readonly [string, string])[] = [
  ["Read a feature, then its details", "click, «Enter»"],
  ["Select more", "«Shift»-click, drag, «Space»"],
  ["Select every feature lit", "«⌘» «A»"],
  ["Move to the top of your queue", "«t»"],
  ["Up or down in your queue", "«Alt» «↑» «↓»"],
  ["Approve", "«a»"],
  ["Mark as…", "«m»"],
  ["Must, Should, Could, Won't, none", "«Shift» «1»–«4», «0»"],
  ["Lists; a new list from the selection", "«l» «n»"],
  ["Link two features", "«c»"],
  ["Queue; filters", "«q» «.»"],
  ["Layers: flows, decisions, same screen, your links", "«f» «d» «w» «y»"],
];

function renderKeyRow(
  label: string,
  spec: string,
  t: (text: string) => string,
) {
  const parts = spec.split(/(«[^»]+»)/).filter(Boolean);
  const first = parts[0];
  return (
    <div key={label}>
      <span>{t(label)}</span>
      {parts.length === 1 && first && first.startsWith("«") ? (
        <kbd>{first.slice(1, -1)}</kbd>
      ) : (
        <span>
          {parts.map((part, i) =>
            part.startsWith("«") ? (
              <kbd key={i}>{part.slice(1, -1)}</kbd>
            ) : (
              t(part)
            ),
          )}
        </span>
      )}
    </div>
  );
}

export function KeyboardHelpDialog({ t }: KeyboardHelpDialogProps) {
  return (
    <>
      <h2>{t("Keyboard shortcuts")}</h2>
      {GENERAL_SHORTCUTS.map(([label, spec]) => renderKeyRow(label, spec, t))}
      <h2 className="keys-sub">{t("In the workspace")}</h2>
      {WORKSPACE_SHORTCUTS.map(([label, spec]) => renderKeyRow(label, spec, t))}
      <h2 className="keys-sub">{t("On the graph")}</h2>
      {GRAPH_SHORTCUTS.map(([label, spec]) => renderKeyRow(label, spec, t))}
    </>
  );
}
