import { SvgIcon } from "../shared/feature-badges";
import { MiniTile, type TileLook } from "./tile";

export interface KeyRow {
  key: string;
  label: string;
  title: string;
  look: TileLook;
  count: number;
  on: boolean;
}

export interface WorkspaceKeyProps {
  open: boolean;
  statuses: readonly KeyRow[];
  sizes: readonly KeyRow[];
}

/** What the marks mean. A row lights its features while pointed at, and keeps them lit when clicked. */
export function WorkspaceKey({
  value,
  onToggle,
  onMark,
  onPreview,
  t,
}: {
  value: WorkspaceKeyProps;
  onToggle: () => void;
  onMark: (key: string) => void;
  onPreview: (key: string) => void;
  t: (text: string) => string;
}) {
  const row = (item: KeyRow) => (
    <button
      key={item.key}
      type="button"
      data-fkey={"wkf:" + item.key}
      aria-pressed={item.on}
      aria-label={item.title + ": " + item.count}
      title={item.title + ": " + item.count}
      disabled={!item.count && !item.on}
      onClick={() => onMark(item.key)}
      onPointerEnter={() => onPreview(item.key)}
      onPointerLeave={() => onPreview("")}
    >
      <MiniTile look={item.look} />
      <span>{item.label}</span>
    </button>
  );
  return (
    <section className="ws-key" aria-label={t("Key")}>
      <button
        type="button"
        className="ws-key-h eyebrow"
        data-fkey="wkey"
        aria-expanded={value.open}
        onClick={onToggle}
      >
        {t("Key")}
        <SvgIcon name="i-chev" />
      </button>
      {value.open ? (
        <>
          <div className="ws-key-g">{value.statuses.map(row)}</div>
          <div className="ws-key-g three">{value.sizes.map(row)}</div>
        </>
      ) : null}
    </section>
  );
}
