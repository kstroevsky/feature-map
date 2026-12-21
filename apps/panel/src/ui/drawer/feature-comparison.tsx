export interface FeatureComparisonPaneView {
  name: string;
  title: string;
  state: "chosen" | "rejected" | "";
}

export interface FeatureComparisonProps {
  panes: readonly [FeatureComparisonPaneView, FeatureComparisonPaneView];
  onPlay: (name: string) => void;
  t?: (text: string) => string;
}

const id = (text: string) => text;

export interface FeatureComparisonPaneHost {
  name: string;
  fitHost: HTMLElement;
  errorHost: HTMLElement;
}

export interface FeatureComparisonMount {
  panes: FeatureComparisonPaneHost[];
  unmount: () => void;
}

/** Render comparison chrome while the design viewer owns board frames and interaction. */
export function FeatureComparison({
  panes,
  onPlay,
  t = id,
}: FeatureComparisonProps) {
  return (
    <>
      {panes.map((pane) => (
        <section
          key={pane.name}
          className="fb-pane"
          aria-label={pane.title}
          data-fb-variant={pane.name}
        >
          <div className="fb-phead">
            <b>{pane.title}</b>
            {pane.state ? (
              <span className={`fb-vst ${pane.state}`}>
                {t(pane.state === "chosen" ? "chosen" : "not chosen")}
              </span>
            ) : null}
            <button
              type="button"
              className="fb-btn fb-ghost"
              onClick={() => onPlay(pane.name)}
            >
              {t("Play this one")}
            </button>
          </div>
          <div className="fb-pstage">
            <div className="fb-fit fb-vp" data-fb-pane-host="" />
            <div className="fb-pfail-host" data-fb-pane-errors="" />
          </div>
        </section>
      ))}
    </>
  );
}
