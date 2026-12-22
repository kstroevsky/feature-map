import { SvgIcon } from "../shared/feature-badges";

export interface FeatureDrawerHeaderProps {
  area: string;
  featureId: string;
  canPrevious: boolean;
  canNext: boolean;
  t: (text: string) => string;
  onCopyLink: () => void;
  onPrevious: () => void;
  onNext: () => void;
  onClose: () => void;
}

/** Present drawer navigation while the legacy panel owns navigation and copy actions. */
export function FeatureDrawerHeader({
  area,
  featureId,
  canPrevious,
  canNext,
  t,
  onCopyLink,
  onPrevious,
  onNext,
  onClose,
}: FeatureDrawerHeaderProps) {
  return (
    <>
      <span className="dr-crumb">
        {area} · <span className="mono">{featureId}</span>
      </span>
      <button
        type="button"
        className="ib"
        aria-label={t("Copy a link to this feature")}
        title={t("Copy link")}
        data-fkey="dr-link"
        onClick={onCopyLink}
      >
        <SvgIcon name="i-link" />
      </button>
      <button
        type="button"
        className="ib"
        aria-label={t("Previous feature (k)")}
        title={t("Previous (k)")}
        disabled={!canPrevious}
        data-fkey="dr-previous"
        onClick={onPrevious}
      >
        <SvgIcon name="i-left" />
      </button>
      <button
        type="button"
        className="ib"
        aria-label={t("Next feature (j)")}
        title={t("Next (j)")}
        disabled={!canNext}
        data-fkey="dr-next"
        onClick={onNext}
      >
        <SvgIcon name="i-right" />
      </button>
      <button
        type="button"
        className="ib"
        aria-label={t("Close details (Esc)")}
        title={t("Close (Esc)")}
        data-fkey="dr-close"
        onClick={onClose}
      >
        <SvgIcon name="i-x" />
      </button>
    </>
  );
}
