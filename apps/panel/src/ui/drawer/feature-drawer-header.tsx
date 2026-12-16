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

function Icon({ name }: { name: string }) {
  return (
    <svg className="icon" aria-hidden="true">
      <use href={`#${name}`} />
    </svg>
  );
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
        onClick={onCopyLink}
      >
        <Icon name="i-link" />
      </button>
      <button
        type="button"
        className="ib"
        aria-label={t("Previous feature (k)")}
        title={t("Previous (k)")}
        disabled={!canPrevious}
        onClick={onPrevious}
      >
        <Icon name="i-left" />
      </button>
      <button
        type="button"
        className="ib"
        aria-label={t("Next feature (j)")}
        title={t("Next (j)")}
        disabled={!canNext}
        onClick={onNext}
      >
        <Icon name="i-right" />
      </button>
      <button
        type="button"
        className="ib"
        aria-label={t("Close details (Esc)")}
        title={t("Close (Esc)")}
        data-fkey="dr-close"
        onClick={onClose}
      >
        <Icon name="i-x" />
      </button>
    </>
  );
}
