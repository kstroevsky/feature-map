import {
  FloatingActionBar,
  type ActionBarButtonSpec,
} from "../shared/overlay-primitives";

export interface OpenWorkView {
  id: string;
  /** "s" is a suggestion; the others are calls that hold features back. */
  kind: string;
  title: string;
  waits: string;
  where: string;
  on: boolean;
  onMark: () => void;
  onOpen: () => void;
  onPreview: (enter: boolean) => void;
}

export interface WorkspaceSelectionProps {
  selectedCount: number;
  names: string;
  activeMenu: string;
  rmList: string | null;
  onApprove: () => void;
  onMenu: (menu: string) => void;
  onRmList: () => void;
  onTop: () => void;
  onTable: () => void;
  onClear: () => void;
}

export interface WorkspaceRowProps {
  selection: WorkspaceSelectionProps | null;
  first: readonly OpenWorkView[];
  total: number;
  menuOpen: boolean;
  onAll: () => void;
  t: (text: string) => string;
}

function SelectionBar(
  props: WorkspaceSelectionProps & { t: (text: string) => string },
) {
  const { t } = props;
  const pop = (
    label: string,
    kbd: string,
    name: string,
    off?: boolean,
  ): ActionBarButtonSpec => [
    "wb:" + label,
    t(label),
    kbd,
    () => props.onMenu(name),
    true,
    props.activeMenu === name,
    off,
  ];
  const act = (
    label: string,
    kbd: string,
    run: () => void,
  ): ActionBarButtonSpec => ["wb:" + label, t(label), kbd, run];
  /** The open list is named on the left, so the button stays short and the bar stays one line. */
  const remove = (list: string): ActionBarButtonSpec => [
    "wb:Remove from “" + list + "”",
    t("Remove from the list"),
    "",
    props.onRmList,
  ];
  return (
    <FloatingActionBar
      className="ws-bar"
      selectedCount={props.selectedCount}
      names={props.names}
      buttons={[
        act("Approve", "a", props.onApprove),
        pop("Status…", "m", "status"),
        pop("Priority…", "⇧1–4", "prio"),
        pop("Phase…", "", "phase"),
        pop("Add to list…", "l", "add"),
        ...(props.rmList ? [remove(props.rmList)] : []),
        pop("Position…", "p", "pos"),
        act("To the top", "t", props.onTop),
        pop("Note", "n", "note"),
        pop("Comment", "c", "comment"),
        pop("Link", "x", "link", props.selectedCount !== 2),
        act("Table", "", props.onTable),
      ]}
      onClear={props.onClear}
      t={t}
    />
  );
}

/** One row above the map: what to decide first, or what to do with the selection. */
export function WorkspaceRow(props: WorkspaceRowProps) {
  const { t, selection } = props;
  if (selection) return <SelectionBar {...selection} t={t} />;
  if (!props.total) {
    return (
      <div className="wq">
        <div className="wq-h">
          <h2 className="eyebrow">{t("Decide first")}</h2>
        </div>
        <p>{t("No open items")}</p>
      </div>
    );
  }
  return (
    <div className="wq">
      <div className="wq-h">
        <h2 className="eyebrow">{t("Decide first")}</h2>
        <button
          type="button"
          className="linkbtn"
          data-fkey="wq:all"
          aria-expanded={props.menuOpen}
          onClick={props.onAll}
        >
          {t("All " + props.total + " open items")}
        </button>
      </div>
      {props.first.map((item, i) => (
        <button
          key={item.id}
          type="button"
          className="wq-i"
          data-fkey={"wq:" + item.id}
          aria-pressed={item.on}
          title={t("Light up the features that wait for it")}
          onClick={item.onMark}
          onPointerEnter={() => item.onPreview(true)}
          onPointerLeave={() => item.onPreview(false)}
        >
          <b>#{i + 1}</b>
          <span className="wn">{item.title}</span>
          <small className={item.kind === "s" ? "c-idea" : "c-decision"}>
            {item.waits} • {item.where}
          </small>
        </button>
      ))}
    </div>
  );
}
