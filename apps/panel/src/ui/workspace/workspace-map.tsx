import { useMemo } from "preact/hooks";
import { useSyncExternalStore } from "../shared/preact-runtime";
import { AreaBar, tileClass, TileMark, type TileLook } from "./tile";
import { useLasso } from "./use-lasso";
import { useMapHover } from "./use-map-hover";
import {
  FlowPath,
  HoverCard,
  TieBands,
  Wires,
  type FlowPathView,
  type HoverView,
  type TiesView,
  type WireView,
} from "./workspace-map-lines";

export interface MapTile {
  id: string;
  x: number;
  y: number;
  look: TileLook;
  /** Why it is ringed: picked, selected, linked, on the path of a user flow. */
  ring: string;
  pressed: boolean;
  label: string;
  opacity: number;
  current: boolean;
}

export interface MapBox {
  area: string;
  x: number;
  y: number;
  w: number;
  h: number;
  small: boolean;
  /** Lines of the longest title in its row of boxes: all tiles of a row start at one height. */
  rowLines: number;
  /** The title fills the head, so the note moves to the line of the bar. */
  long: boolean;
  title: string;
  ready: number;
  total: number;
  waiting: number;
  note: string;
  label: string;
  parts: readonly { status: string; share: number }[];
  tiles: readonly MapTile[];
}

export interface PreviewSource {
  get: () => readonly string[] | null;
  subscribe: (run: () => void) => () => void;
}

export interface WorkspaceMapProps {
  view: "map";
  width: number;
  height: number;
  boxes: readonly MapBox[];
  picked: string;
  pin: WireView | null;
  path: FlowPathView | null;
  pills: readonly {
    id: string;
    n: number;
    x: number;
    y: number;
    opacity: number;
  }[];
  preview: PreviewSource;
  hover: (id: string) => HoverView | null;
  ties: (area: string) => TiesView | null;
  onPick: (id: string, additive: boolean) => void;
  onDetails: (id: string) => void;
  onArea: (area: string, additive: boolean) => void;
  onLasso: (ids: readonly string[], additive: boolean) => void;
  onEmpty: () => void;
  onFocus: (id: string) => void;
  t: (text: string) => string;
}

const UNSEEN = { preview: 0.35, tied: 0.15 };

type Keys = { shiftKey: boolean; metaKey: boolean; ctrlKey: boolean };
const additive = (event: Keys) =>
  event.shiftKey || event.metaKey || event.ctrlKey;

const idUnder = (target: EventTarget | null, name: "tile" | "area") =>
  (target as Element | null)?.closest<HTMLElement>(`[data-${name}]`)?.dataset[
    name
  ] || "";

/** Every feature as one tile, grouped by area. Places never change; hovering, filters and choices only relight it. */
export function WorkspaceMap(props: WorkspaceMapProps) {
  const { boxes, width, height } = props;
  const previewed = useSyncExternalStore(
    props.preview.subscribe,
    props.preview.get,
  );
  const hover = useMapHover();
  const lasso = useLasso(boxes, props.onLasso);
  const ties = useMemo(
    () => (hover.area && !previewed ? props.ties(hover.area) : null),
    [hover.area, previewed, props.ties],
  );
  const pointed =
    hover.tile && hover.tile !== props.picked && !lasso.box ? hover.tile : "";
  const info = useMemo(
    () => (pointed ? props.hover(pointed) : null),
    [pointed, props.hover],
  );
  const all = boxes.flatMap((box) => box.tiles);
  const at = info && all.find((tile) => tile.id === pointed);
  const count = (info && hover.dot && info.count) || "";
  const counted = count && pointed;
  const near = info && hover.resting && !props.pin && !props.path ? info : null;

  const shown = previewed || ties?.ids;
  // A preview takes the place of the user flow as a whole: its line, its numbers and the marks under them.
  const path = shown ? null : props.path;
  const map = useMemo(() => {
    const lit = shown && new Set(shown);
    const unseen = previewed ? UNSEEN.preview : UNSEEN.tied;
    return boxes.map((box) => (
      <section
        key={box.area}
        className={
          "bx" +
          (box.small ? " sm" : box.long ? " lg" : "") +
          (ties ? (ties.areas.includes(box.area) ? " on" : " off") : "")
        }
        style={{
          left: box.x,
          top: box.y,
          width: box.w,
          height: box.h,
          "--more": box.rowLines - 1,
        }}
      >
        <button
          type="button"
          className="ah"
          data-area={box.area}
          data-fkey={"wa:" + box.area}
          aria-label={box.label}
        >
          <span className="tt">
            <span className="wn">{box.title}</span>
            {"\u00a0"}
            <span className="ct">
              {box.ready}/{box.total}
            </span>
          </span>
          <AreaBar parts={box.parts} />
          <span className={"nt" + (box.waiting ? " hot" : "")}>{box.note}</span>
        </button>
        {box.tiles.map((tile) => (
          <button
            key={tile.id}
            type="button"
            className={tileClass(tile.look, tile.ring)}
            data-tile={tile.id}
            data-fkey={"wn:" + tile.id}
            tabIndex={tile.current ? 0 : -1}
            aria-pressed={tile.pressed}
            aria-label={tile.label}
            style={{
              left: tile.x - box.x - 1,
              top: tile.y - box.y - 1,
              opacity: lit ? (lit.has(tile.id) ? 1 : unseen) : tile.opacity,
            }}
          >
            <TileMark
              look={tile.look}
              count={tile.id === counted ? count : ""}
            />
          </button>
        ))}
      </section>
    ));
  }, [boxes, shown, previewed, ties, counted, count]);

  return (
    <div
      className={"wm" + (lasso.box ? " drawing" : "") + (path ? " steps" : "")}
      style={{ width, height }}
      onPointerDown={lasso.start}
      onPointerOver={(event) => {
        if (event.pointerType === "touch") return;
        hover.enter(
          idUnder(event.target, "tile"),
          idUnder(event.target, "area"),
          !!(event.target as Element).closest(".td"),
        );
      }}
      onPointerLeave={() => hover.enter("", "")}
      onFocusIn={(event) => {
        const target = event.target as Element;
        const id = idUnder(target, "tile");
        if (id) props.onFocus(id);
        if (target.matches(":focus-visible")) {
          hover.enter(id, idUnder(target, "area"));
        }
      }}
      onFocusOut={() => hover.enter("", "")}
      onClick={(event) => {
        if (lasso.justDrew()) return;
        const id = idUnder(event.target, "tile");
        const area = idUnder(event.target, "area");
        hover.enter("", "");
        if (id) props.onPick(id, additive(event));
        else if (area) props.onArea(area, additive(event));
        else props.onEmpty();
      }}
      onContextMenu={(event) => {
        // On a Mac, Ctrl with a click asks for a menu and sends no click.
        const id = event.ctrlKey ? idUnder(event.target, "tile") : "";
        if (!id) return;
        event.preventDefault();
        props.onPick(id, true);
      }}
      onDblClick={(event) => {
        const id = idUnder(event.target, "tile");
        if (id && !additive(event)) props.onDetails(id);
      }}
    >
      {map}
      <svg className="wires" width={width} height={height} aria-hidden="true">
        {path ? <Wires wire={path} kind="path" /> : null}
        {props.pin && !previewed && !ties ? (
          <Wires wire={props.pin} kind="pin" />
        ) : null}
        {near ? <Wires wire={near} kind="near" /> : null}
        {ties ? <TieBands ties={ties} /> : null}
      </svg>
      {near
        ? all
            .filter((tile) => near.ids.includes(tile.id))
            .map((tile) => (
              <i
                key={tile.id}
                className="near"
                style={{ left: tile.x, top: tile.y }}
              />
            ))
        : null}
      {path ? <FlowPath path={path} /> : null}
      {previewed || ties
        ? null
        : props.pills.map((pill) => (
            <span
              key={pill.id}
              className="pn"
              aria-hidden="true"
              style={{ left: pill.x, top: pill.y, opacity: pill.opacity }}
            >
              {pill.n}
            </span>
          ))}
      {ties
        ? ties.labels.map((label) => (
            <span
              key={label.area}
              className="tie"
              aria-hidden="true"
              style={{ left: label.x, top: label.y }}
            >
              {label.words.length
                ? label.words.map((word) => <b key={word}>{word}</b>)
                : props.t(label.area)}
            </span>
          ))
        : null}
      {info && at ? (
        <HoverCard
          info={info}
          dot={hover.dot}
          at={at}
          width={width}
          height={height}
        />
      ) : null}
      {lasso.box ? (
        <i
          className="lasso"
          style={{
            left: lasso.box.x,
            top: lasso.box.y,
            width: lasso.box.w,
            height: lasso.box.h,
          }}
        />
      ) : null}
    </div>
  );
}
