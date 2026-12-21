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
      railOpen: boolean;
      filterCount: number;
      undoLabel: string | null;
      redoLabel: string | null;
      onToggleLists: () => void;
      onToggleRail: () => void;
      onToggleFilters: () => void;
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

export function ViewModeControls(props: ViewModeControlsProps) {
  const { t } = props;
  if (props.mode === "table") return null;

  if (props.mode === "ws") {
    return (
      <>
        <button
          type="button"
          className="btn"
          aria-expanded={props.menu === "lists"}
          data-fkey="wt:lists"
          onClick={props.onToggleLists}
        >
          <SvgIcon name="i-list" />
          {t("Lists")}
        </button>
        <button
          type="button"
          className="btn"
          aria-pressed={props.railOpen}
          data-fkey="wt:rail"
          title={t("Show or hide the list order")}
          onClick={props.onToggleRail}
        >
          {t("Order")}
        </button>
        <button
          type="button"
          className="btn"
          data-pop="1"
          aria-expanded={props.menu === "filters"}
          data-fkey="wt:filters"
          onClick={props.onToggleFilters}
        >
          <SvgIcon name="i-filter" />
          {t("Filters")}
          {props.filterCount ? (
            <span className="n mono">{props.filterCount}</span>
          ) : null}
          <kbd>.</kbd>
        </button>
        <button
          type="button"
          className="btn"
          disabled={props.undoLabel === null}
          data-fkey="wt:undo"
          title={
            props.undoLabel !== null
              ? t("Undo: " + props.undoLabel + " (⌘Z)")
              : t("Nothing to undo")
          }
          onClick={props.onUndo}
        >
          {t("Undo")}
          <kbd>⌘Z</kbd>
        </button>
        <button
          type="button"
          className="btn"
          disabled={props.redoLabel === null}
          data-fkey="wt:redo"
          title={
            props.redoLabel !== null
              ? t("Redo: " + props.redoLabel + " (⇧⌘Z)")
              : t("Nothing to redo")
          }
          onClick={props.onRedo}
        >
          {t("Redo")}
        </button>
      </>
    );
  }

  if (props.mode === "graph") {
    return (
      <>
        <button
          type="button"
          className="btn"
          data-pop="1"
          aria-expanded={props.popup === "filters"}
          data-fkey="gt:."
          onClick={props.onToggleFilters}
        >
          <SvgIcon name="i-filter" />
          {t("Filters")}
          {props.filterCount ? (
            <span className="n mono">{props.filterCount}</span>
          ) : null}
          <kbd>.</kbd>
        </button>
        <button
          type="button"
          className="btn"
          data-pop="1"
          aria-expanded={props.popup === "lists"}
          data-fkey="gt:l"
          onClick={props.onToggleLists}
        >
          <SvgIcon name="i-list" />
          {t("Lists")}
          {props.listCount ? (
            <span className="n mono">{props.listCount}</span>
          ) : null}
          <kbd>l</kbd>
        </button>
        <button
          type="button"
          className="btn"
          aria-pressed={props.queueOpen}
          data-fkey="gt:q"
          onClick={props.onToggleQueue}
        >
          <SvgIcon name="i-queue" />
          {t("Queue")}
          {props.queueCount ? (
            <span className="n mono">{props.queueCount}</span>
          ) : null}
          <kbd>q</kbd>
        </button>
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

export function KeyboardHelpDialog({ t }: KeyboardHelpDialogProps) {
  return (
    <>
      <h2>{t("Keyboard shortcuts")}</h2>
      <div>
        <span>{t("Search")}</span>
        <kbd>/</kbd>
      </div>
      <div>
        <span>{t("Next or previous feature")}</span>
        <span>
          <kbd>j</kbd> <kbd>k</kbd>
        </span>
      </div>
      <div>
        <span>{t("Open details")}</span>
        <kbd>Enter</kbd>
      </div>
      <div>
        <span>{t("Show on the design")}</span>
        <kbd>s</kbd>
      </div>
      <div>
        <span>{t("Previous or next on the design")}</span>
        <span>
          <kbd>[</kbd> <kbd>]</kbd>
        </span>
      </div>
      <div>
        <span>{t("Switch view")}</span>
        <span>
          <kbd>1</kbd>–<kbd>6</kbd>
        </span>
      </div>
      <div>
        <span>{t("Close")}</span>
        <kbd>Esc</kbd>
      </div>
      <h2 className="keys-sub">{t("On the graph")}</h2>
      <div>
        <span>{t("Read a feature, then its details")}</span>
        <span>
          {t("click, ")}
          <kbd>Enter</kbd>
        </span>
      </div>
      <div>
        <span>{t("Select more")}</span>
        <span>
          <kbd>Shift</kbd>
          {t("-click, drag, ")}
          <kbd>Space</kbd>
        </span>
      </div>
      <div>
        <span>{t("Select every feature lit")}</span>
        <span>
          <kbd>⌘</kbd> <kbd>A</kbd>
        </span>
      </div>
      <div>
        <span>{t("Move to the top of your queue")}</span>
        <kbd>t</kbd>
      </div>
      <div>
        <span>{t("Up or down in your queue")}</span>
        <span>
          <kbd>Alt</kbd> <kbd>↑</kbd> <kbd>↓</kbd>
        </span>
      </div>
      <div>
        <span>{t("Approve")}</span>
        <kbd>a</kbd>
      </div>
      <div>
        <span>{t("Mark as…")}</span>
        <kbd>m</kbd>
      </div>
      <div>
        <span>{t("Must, Should, Could, Won't, none")}</span>
        <span>
          <kbd>Shift</kbd> <kbd>1</kbd>–<kbd>4</kbd>, <kbd>0</kbd>
        </span>
      </div>
      <div>
        <span>{t("Lists; a new list from the selection")}</span>
        <span>
          <kbd>l</kbd> <kbd>n</kbd>
        </span>
      </div>
      <div>
        <span>{t("Link two features")}</span>
        <kbd>c</kbd>
      </div>
      <div>
        <span>{t("Queue; filters")}</span>
        <span>
          <kbd>q</kbd> <kbd>.</kbd>
        </span>
      </div>
      <div>
        <span>{t("Layers: flows, decisions, same screen, your links")}</span>
        <span>
          <kbd>f</kbd> <kbd>d</kbd> <kbd>w</kbd> <kbd>y</kbd>
        </span>
      </div>
    </>
  );
}
