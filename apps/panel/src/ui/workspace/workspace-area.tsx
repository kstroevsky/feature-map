import { SvgIcon } from "../shared/feature-badges";
import { AreaBar, MiniTile, type AreaPart, type TileLook } from "./tile";

export interface AreaDockItem {
  area: string;
  title: string;
  ready: number;
  total: number;
  label: string;
  parts: readonly AreaPart[];
}

export interface AreaRow {
  id: string;
  name: string;
  look: TileLook;
  label: string;
  /** Said only when the feature is not simply ready, so the eye finds what needs work. */
  word: string;
  pressed: boolean;
  selected: boolean;
  opacity: number;
  current: boolean;
}

export interface WorkspaceAreaProps {
  view: "area";
  title: string;
  ready: number;
  total: number;
  dock: readonly AreaDockItem[];
  tabs: readonly { key: string; label: string; count: number; on: boolean }[];
  perColumn: number;
  rows: readonly AreaRow[];
  summary: {
    asks: readonly {
      id: string;
      kind: string;
      title: string;
      onOpen: () => void;
    }[];
    ties: readonly { area: string; title: string; words: string }[];
  } | null;
  onBack: () => void;
  onArea: (area: string, additive: boolean) => void;
  onTab: (key: string) => void;
  onPick: (id: string, additive: boolean) => void;
  onDetails: (id: string) => void;
  onFocus: (id: string) => void;
  t: (text: string) => string;
}

const MAX_ASKS = 6;
const isAsk = (kind: string) => kind !== "s";

/** One area as a list of names, with the other areas one click away. */
export function WorkspaceArea(props: WorkspaceAreaProps) {
  const { t, summary } = props;
  const asks = summary?.asks || [];
  return (
    <div className="wa">
      <nav className="wa-dock" aria-label={t("Other areas")}>
        {props.dock.map((item) => (
          <button
            key={item.area}
            type="button"
            data-fkey={"wa:" + item.area}
            aria-label={item.label}
            onClick={(event) => props.onArea(item.area, event.shiftKey)}
          >
            <span className="wn">{item.title}</span>
            <span className="ct">
              {item.ready}/{item.total}
            </span>
            <AreaBar parts={item.parts} />
          </button>
        ))}
      </nav>
      <div className="wa-h">
        <button
          type="button"
          className="linkbtn"
          data-fkey="wa-back"
          onClick={props.onBack}
        >
          ← {t("All areas")}
        </button>
        <h2>
          {props.title}{" "}
          <span className="ct">
            {props.ready}/{props.total}
          </span>
        </h2>
        <div
          className="wa-tabs"
          role="group"
          aria-label={t("Show features by status")}
        >
          {props.tabs.map((tab) => (
            <button
              key={tab.key}
              type="button"
              aria-pressed={tab.on}
              data-fkey={"wat:" + tab.key}
              onClick={() => props.onTab(tab.key)}
            >
              {tab.label} ({tab.count})
            </button>
          ))}
        </div>
      </div>
      <div className="wa-body">
        <ul
          className="wa-list"
          style={{ "--rows": Math.max(1, props.perColumn) }}
          onFocusIn={(event) => {
            const id = (event.target as HTMLElement).dataset.tile;
            if (id) props.onFocus(id);
          }}
        >
          {props.rows.map((row) => (
            <li key={row.id} style={{ opacity: row.opacity }}>
              <button
                type="button"
                data-tile={row.id}
                data-fkey={"wn:" + row.id}
                className={row.selected ? "sel" : undefined}
                tabIndex={row.current ? 0 : -1}
                aria-pressed={row.pressed}
                aria-label={row.label}
                onClick={(event) =>
                  props.onPick(
                    row.id,
                    event.shiftKey || event.metaKey || event.ctrlKey,
                  )
                }
                onContextMenu={(event) => {
                  if (!event.ctrlKey) return;
                  event.preventDefault();
                  props.onPick(row.id, true);
                }}
                onDblClick={() => props.onDetails(row.id)}
              >
                <MiniTile look={row.look} />
                <span className="wn">{row.name}</span>
                {row.word ? (
                  <small className={"c-" + row.look.status}>{row.word}</small>
                ) : null}
              </button>
            </li>
          ))}
        </ul>
        {summary && (asks.length || summary.ties.length) ? (
          <div className="wa-sum">
            {asks.length ? (
              <>
                <h3 className="eyebrow">{t("Waiting here")}</h3>
                <ul>
                  {asks.slice(0, MAX_ASKS).map((ask) => (
                    <li key={ask.id}>
                      <button type="button" onClick={ask.onOpen}>
                        <b
                          className={isAsk(ask.kind) ? "c-decision" : "c-idea"}
                        >
                          {isAsk(ask.kind) ? "?" : "+"}
                        </b>
                        <span>{ask.title}</span>
                        <SvgIcon name="i-right" />
                      </button>
                    </li>
                  ))}
                </ul>
                {asks.length > MAX_ASKS ? (
                  <p>{t("And " + (asks.length - MAX_ASKS) + " more")}</p>
                ) : null}
              </>
            ) : null}
            {summary.ties.length ? (
              <>
                <h3 className="eyebrow">{t("Linked areas")}</h3>
                <ul>
                  {summary.ties.map((tie) => (
                    <li key={tie.area}>
                      <button
                        type="button"
                        onClick={() => props.onArea(tie.area, false)}
                      >
                        <span>{tie.title}</span>
                        <small>{tie.words}</small>
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
