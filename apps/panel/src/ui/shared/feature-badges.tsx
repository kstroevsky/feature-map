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

export function FeatureStatusBadge({
  status,
  suggestedTitle = false,
}: {
  status: FeatureTableStatus;
  suggestedTitle?: boolean;
}) {
  if (status.kind === "suggested" || status.kind === "quality") {
    return (
      <span
        className={status.className}
        title={
          status.kind === "quality" || suggestedTitle ? status.title : undefined
        }
      >
        {status.text}
      </span>
    );
  }

  return (
    <span className="cellrow">
      <span className={status.className} title={status.title}>
        {status.text}
      </span>
      {status.platforms?.map((platform) => (
        <span
          key={platform.id}
          className={platform.className}
          title={platform.title}
          aria-label={platform.ariaLabel}
        >
          {platform.text}
        </span>
      ))}
      {status.gap ? (
        <span
          className="gap"
          title={status.gap.title}
          aria-label={status.gap.ariaLabel}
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
}: {
  design: FeatureTableDesign;
  featureId: string;
  onOpenDesign: (featureId: string) => void;
}) {
  if (design.kind !== "bound") {
    return (
      <span
        className="muted"
        title={design.title}
        aria-label={design.ariaLabel}
      >
        {design.text}
      </span>
    );
  }

  return (
    <button
      type="button"
      className={design.className || "dbtn"}
      data-fkey={design.dataFkey}
      aria-label={design.ariaLabel}
      onClick={(event) => {
        event.stopPropagation();
        onOpenDesign(featureId);
      }}
    >
      <SvgIcon name={design.icon || "i-frame"} />
      {design.text}
    </button>
  );
}

export function FeatureFlags({
  flags,
  hideEmpty = false,
}: {
  flags: readonly FeatureTableFlag[];
  hideEmpty?: boolean;
}) {
  if (hideEmpty && !flags.length) return null;
  return (
    <span className="flags">
      {flags.map((flag) => (
        <span
          key={flag.id}
          className={flag.className}
          title={flag.title}
          aria-label={flag.ariaLabel}
        >
          {flag.icon ? <SvgIcon name={flag.icon} /> : null}
          {flag.text}
        </span>
      ))}
    </span>
  );
}
