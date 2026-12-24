import { SvgIcon } from "../shared/feature-badges";

export interface DrawerReadinessItem {
  key: string;
  label: string;
  ok: boolean;
}

export interface DrawerReadinessChecklistProps {
  excludedMessage: string | null;
  ready: boolean;
  readyLabel: string;
  notReadyLabel: string;
  notReadyHeading: string;
  items: readonly DrawerReadinessItem[];
  t: (text: string) => string;
}

export function DrawerReadinessChecklist({
  excludedMessage,
  ready,
  readyLabel,
  notReadyLabel,
  notReadyHeading,
  items,
  t,
}: DrawerReadinessChecklistProps) {
  if (excludedMessage !== null) {
    return excludedMessage ? <p className="who">{t(excludedMessage)}</p> : null;
  }
  return (
    <div
      className="checks"
      role="group"
      aria-label={t(ready ? readyLabel : notReadyLabel)}
    >
      <span className="checks-h">
        {t(ready ? readyLabel : notReadyHeading)}
      </span>
      {items.map((item) => (
        <span key={item.key} className={"chk" + (item.ok ? " ok" : "")}>
          <SvgIcon name={item.ok ? "i-check" : "i-dash"} />
          {t(item.label)}
        </span>
      ))}
    </div>
  );
}

export interface DrawerProjectDocEvidence {
  key: string;
  summary: string;
  location: string;
}

export interface DrawerProjectCodeEvidence {
  key: string;
  fileName: string;
  title: string;
  isTest: boolean;
}

export interface DrawerRelatedFeatureLink {
  id: string;
  name: string;
}

export interface DrawerProjectEvidenceProps {
  docs: readonly DrawerProjectDocEvidence[];
  totalDocs: number;
  expanded: boolean;
  boards: readonly string[];
  codeFiles: readonly DrawerProjectCodeEvidence[];
  hasTests: boolean;
  related: readonly DrawerRelatedFeatureLink[];
  onToggleExpand: () => void;
  t: (text: string) => string;
}

export function DrawerProjectEvidence({
  docs,
  totalDocs,
  expanded,
  boards,
  codeFiles,
  hasTests,
  related,
  onToggleExpand,
  t,
}: DrawerProjectEvidenceProps) {
  if (!totalDocs && !boards.length && !codeFiles.length && !related.length) {
    return null;
  }
  return (
    <section className="dr-sec" aria-labelledby="dr-evid">
      <h3 className="eyebrow" id="dr-evid">
        {t("In the project")}
      </h3>
      {totalDocs ? (
        <>
          <ul className="elist evlist" aria-label={t("Where it is described")}>
            {docs.map((item) => (
              <li key={item.key}>
                <span className="stepn plain">§</span>
                <span data-i18n-skip="">
                  {item.summary}
                  <small className="mono">{item.location}</small>
                </span>
              </li>
            ))}
          </ul>
          {totalDocs > 3 ? (
            <button
              type="button"
              className="linkbtn"
              data-fkey="dr-ev"
              onClick={onToggleExpand}
            >
              {expanded
                ? t("Show fewer")
                : t("Show all " + totalDocs + " places")}
            </button>
          ) : null}
        </>
      ) : null}
      {boards.length ? (
        <p className="evrow">
          <span className="l">{t("Boards named")}</span>
          {boards.map((name, index) => (
            <span key={name + ":" + index} className="tag" data-i18n-skip="">
              {name}
            </span>
          ))}
        </p>
      ) : null}
      {codeFiles.length ? (
        <p className="evrow">
          <span className="l">{t(hasTests ? "Code and tests" : "Code")}</span>
          {codeFiles.map((file) => (
            <span
              key={file.key}
              className={"tag mono" + (file.isTest ? " evtest" : "")}
              data-i18n-skip=""
              title={file.title}
            >
              {file.fileName}
            </span>
          ))}
        </p>
      ) : null}
      {related.length ? (
        <p className="evrow">
          <span className="l">{t("Related")}</span>
          {related.map((item) => (
            <a
              key={item.id}
              className="tag"
              data-i18n-skip=""
              href={"#f-" + item.id}
              data-fkey={"dr-rel:" + item.id}
            >
              {item.name}
            </a>
          ))}
        </p>
      ) : null}
    </section>
  );
}

export interface DrawerAppPlace {
  key: string;
  marker: string;
  negative: boolean;
  kindLabel: string;
  detail: string | null;
  location: string;
}

export interface DrawerAppEvidenceProps {
  statusKey: string;
  statusLabel: string;
  screens: readonly string[];
  /** Where it is when the branches differ, already translated: branch names are not words. */
  where: string | null;
  standing: string | null;
  earlier: {
    label: string;
    by: string;
    note: string;
    why: string;
  } | null;
  verdictPrefix: string | null;
  verdictNote: string | null;
  unverifiedHint: boolean;
  places: readonly DrawerAppPlace[];
  totalPlaces: number;
  expanded: boolean;
  related: readonly DrawerRelatedFeatureLink[];
  onToggleExpand: () => void;
  t: (text: string) => string;
}

export function DrawerAppEvidence({
  statusKey,
  statusLabel,
  screens,
  where,
  standing,
  earlier,
  verdictPrefix,
  verdictNote,
  unverifiedHint,
  places,
  totalPlaces,
  expanded,
  related,
  onToggleExpand,
  t,
}: DrawerAppEvidenceProps) {
  return (
    <section className="dr-sec" aria-labelledby="dr-app">
      <h3 className="eyebrow" id="dr-app">
        {t("In the app")}
      </h3>
      <p className="evrow">
        <span className={"tag appst app-" + statusKey}>{t(statusLabel)}</span>
        {screens.length ? (
          <>
            <span className="l">{t("Screens")}</span>
            {screens.map((screen, index) => (
              <span
                key={screen + ":" + index}
                className="tag"
                data-i18n-skip=""
              >
                {screen}
              </span>
            ))}
          </>
        ) : null}
      </p>
      {where ? (
        <p className="who" data-i18n-skip="">
          {where}
        </p>
      ) : null}
      {verdictPrefix ? (
        <p className="who">
          {t(verdictPrefix)}
          {verdictNote ? <span data-i18n-skip="">{verdictNote}</span> : null}
        </p>
      ) : unverifiedHint && !earlier ? (
        <p className="who">
          {t("Reading the code will tell whether it is there.")}
        </p>
      ) : null}
      {standing ? <p className="who">{t(standing)}</p> : null}
      {totalPlaces ? (
        <>
          <ul className="elist evlist" aria-label={t("Where it is in the app")}>
            {places.map((place) => (
              <li
                key={place.key}
                className={place.negative ? "apneg" : undefined}
              >
                <span className="stepn plain">{place.marker}</span>
                <span>
                  <span className="l">{t(place.kindLabel)}</span>
                  {place.detail ? (
                    <span data-i18n-skip="">{" " + place.detail}</span>
                  ) : null}
                  <small className="mono" data-i18n-skip="">
                    {place.location}
                  </small>
                </span>
              </li>
            ))}
          </ul>
          {totalPlaces > 3 ? (
            <button
              type="button"
              className="linkbtn"
              data-fkey="dr-app"
              onClick={onToggleExpand}
            >
              {expanded
                ? t("Show fewer")
                : t("Show all " + totalPlaces + " places")}
            </button>
          ) : null}
        </>
      ) : null}
      {earlier ? (
        <div className="earlier" role="group" aria-labelledby="dr-app-earlier">
          <p className="evrow">
            <span className="l" id="dr-app-earlier">
              {t("Earlier answer, to check again")}
            </span>
            <span className="tag">{t(earlier.label)}</span>
          </p>
          {earlier.why ? <p className="who">{t(earlier.why)}</p> : null}
          {earlier.by || earlier.note ? (
            <p className="who" data-i18n-skip="">
              {[earlier.by, earlier.note].filter(Boolean).join(": ")}
            </p>
          ) : null}
        </div>
      ) : null}
      {related.length ? (
        <p className="evrow">
          <span className="l">{t("Built with")}</span>
          {related.map((item) => (
            <a
              key={item.id}
              className="tag"
              data-i18n-skip=""
              href={"#f-" + item.id}
              data-fkey={"dr-built:" + item.id}
              title={t("Shares the app's files with this feature")}
            >
              {item.name}
            </a>
          ))}
        </p>
      ) : null}
    </section>
  );
}
