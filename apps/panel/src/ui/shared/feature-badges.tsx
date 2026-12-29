import type { ComponentChildren } from "preact";
import type {
  FeatureTableDesign,
  FeatureTableFlag,
  FeatureTableStatus,
} from "../table/feature-table";

export function SvgIcon({
  name,
  className = "icon",
}: {
  name: string;
  className?: string;
}) {
  return (
    <svg className={className} aria-hidden="true">
      <use href={"#" + name} />
    </svg>
  );
}

/** A row that says how much waits behind it, and shows or hides it. */
export function FoldButton({
  open,
  fkey,
  onToggle,
  children,
}: {
  open: boolean;
  fkey: string;
  onToggle: () => void;
  children: ComponentChildren;
}) {
  return (
    <button
      type="button"
      className="gbtn"
      aria-expanded={open}
      data-fkey={fkey}
      data-i18n-skip=""
      onClick={onToggle}
    >
      <SvgIcon name="i-chev" className="icon chev" />
      {children}
    </button>
  );
}

export function StatusBar({
  counts,
  total,
}: {
  counts: Readonly<Record<"live" | "clickable" | "drawn", number>>;
  total: number;
}) {
  const denominator = total || 1;
  return (
    <span className="sbar" aria-hidden="true">
      {(["live", "clickable", "drawn"] as const).map((status) =>
        counts[status] ? (
          <i
            key={status}
            className={status}
            style={{ width: (counts[status] / denominator) * 100 + "%" }}
          />
        ) : null,
      )}
    </span>
  );
}

const id = (text: string) => text;

export function FeatureStatusBadge({
  status,
  suggestedTitle = false,
  t = id,
}: {
  status: FeatureTableStatus;
  suggestedTitle?: boolean;
  t?: (text: string) => string;
}) {
  const tr = (text?: string) => (text ? t(text) : text);
  if (status.kind === "suggested" || status.kind === "quality") {
    return (
      <span
        className={status.className}
        title={
          status.kind === "quality" || suggestedTitle
            ? tr(status.title)
            : undefined
        }
      >
        {t(status.text)}
      </span>
    );
  }

  return (
    <span className="cellrow">
      <span className={status.className} title={tr(status.title)}>
        {t(status.text)}
      </span>
      {status.platforms?.map((platform) => (
        <span
          key={platform.id}
          className={platform.className}
          title={tr(platform.title)}
          aria-label={tr(platform.ariaLabel)}
        >
          {t(platform.text)}
        </span>
      ))}
      {status.gap ? (
        <span
          className="gap"
          title={tr(status.gap.title)}
          aria-label={tr(status.gap.ariaLabel)}
        >
          <SvgIcon name="i-gap" />
        </span>
      ) : null}
    </span>
  );
}

export function FeatureDesignControl({
  design,
  featureId,
  onOpenDesign,
  t = id,
}: {
  design: FeatureTableDesign;
  featureId: string;
  onOpenDesign: (featureId: string) => void;
  t?: (text: string) => string;
}) {
  const tr = (text?: string) => (text ? t(text) : text);
  if (design.kind !== "bound") {
    return (
      <span
        className="muted"
        title={tr(design.title)}
        aria-label={tr(design.ariaLabel)}
      >
        {t(design.text)}
      </span>
    );
  }

  return (
    <button
      type="button"
      className={design.className || "dbtn"}
      data-fkey={design.dataFkey}
      aria-label={tr(design.ariaLabel)}
      onClick={(event) => {
        event.stopPropagation();
        onOpenDesign(featureId);
      }}
    >
      <SvgIcon name={design.icon || "i-frame"} />
      {t(design.text)}
    </button>
  );
}

export function FeatureFlags({
  flags,
  hideEmpty = false,
  t = id,
}: {
  flags: readonly FeatureTableFlag[];
  hideEmpty?: boolean;
  t?: (text: string) => string;
}) {
  if (hideEmpty && !flags.length) return null;
  return (
    <span className="flags">
      {flags.map((flag) => (
        <span
          key={flag.id}
          className={flag.className}
          title={t(flag.title)}
          aria-label={flag.ariaLabel ? t(flag.ariaLabel) : undefined}
        >
          {flag.icon ? <SvgIcon name={flag.icon} /> : null}
          {flag.text ? t(flag.text) : flag.text}
        </span>
      ))}
    </span>
  );
}
