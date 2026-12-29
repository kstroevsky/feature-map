// Everything the map view draws, from the session and the filters.
import { T } from "../../dom";
import { fmCore } from "../../globals";
import { BYID, feats } from "../../project-data";
import { wsList } from "../../selectors";
import { wsClear, wsDetails, wsPick, wsPickArea, wsSelect } from "../actions";
import { wsLit } from "../marks";
import { wsTiles, type WsTile } from "../model";
import { preview } from "../preview";
import { WS } from "../session";
import { flowPath, tiesFrom, wires } from "./lines";
import {
  centersOf,
  layoutFor,
  TILE,
  titleOf,
  type Layout,
  type Point,
} from "./places";
import { hoverOf, lookOf, tileLabel } from "./words";

/** Numbers on every tile of a longer list would hide the statuses. */
const MAX_PILLS = 40;
const CARD_LINES = 9;
const CARD = 352;

export function areaBoxes(layout: Layout) {
  const tiles = wsTiles();
  const byArea: Record<string, WsTile["status"][]> = {};
  for (const r of feats) (byArea[r.area] ||= []).push(tiles[r.id]!.status);
  return layout.boxes.map((box) => {
    const n = fmCore().tallyTiles(byArea[box.area] || []);
    const waits = n.waiting ? T(`${n.waiting} waiting`) : T("No decisions");
    return {
      ...box,
      title: titleOf(box.area),
      ready: n.ready,
      total: n.total,
      waiting: n.waiting,
      note: waits,
      parts: [
        ["ready", n.ready],
        ["decision", n.waiting],
        ["idea", n.ideas],
        ["refine", n.refine],
        ["experimental", n.experimental],
      ].map(([status, count]) => ({
        status: status as string,
        share: n.total ? (Number(count) / n.total) * 100 : 0,
      })),
      label: `${T(box.area)} ${n.ready}/${n.total}, ${waits}. ${[
        `${n.ready} ${T("ready or approved")}`,
        `${n.ideas} ${T("ideas & updates")}`,
        `${n.refine} ${T("need refinement")}`,
        `${n.experimental} ${T("experimental")}`,
      ].join(", ")}.`,
    };
  });
}

/** Remember where things stand, for arrow keys and tests. */
function remember(layout: Layout, centers: Record<string, Point>): void {
  WS.pos = Object.fromEntries(
    Object.entries(centers).map(([id, p]) => [id, [p.x, p.y]]),
  );
  WS.boxes = areaBoxes(layout).map((b) => ({
    a: b.area,
    x1: b.x,
    y1: b.y,
    x2: b.x + b.w,
    y2: b.y + b.h,
    ok: b.ready,
    n: b.total,
  }));
}

export function buildMapProps(width: number) {
  const layout = layoutFor(width);
  const centers = centersOf(layout);
  remember(layout, centers);
  const lit = wsLit();
  const tiles = wsTiles();
  const path = flowPath(layout, centers);
  const picked = WS.peek && centers[WS.peek] ? WS.peek : "";
  const pin = picked && !path ? wires(picked, centers, CARD_LINES) : null;
  const linked = new Set(pin?.ids || []);
  const selected = new Set(WS.sel);
  const onPath = new Set(path?.stops.map((stop) => stop.id));
  const besidePath = new Set(path?.others);
  const list = WS.list && !path ? wsList(WS.list) : null;
  const pills = list && list.ids.length <= MAX_PILLS ? list.ids : [];
  const ring = (id: string) =>
    id === picked
      ? " pk"
      : selected.has(id)
        ? " ms"
        : onPath.has(id)
          ? " sp"
          : linked.has(id)
            ? " lk"
            : besidePath.has(id)
              ? " rg"
              : "";
  const opacity = (id: string) =>
    id === picked || linked.has(id) || selected.has(id)
      ? 1
      : lit.has(id)
        ? linked.size
          ? 0.4
          : 1
        : 0.15;
  const focus = WS.focus && centers[WS.focus] ? WS.focus : feats[0]?.id || "";
  return {
    view: "map",
    width: layout.width,
    height: layout.height,
    boxes: areaBoxes(layout).map((box) => ({
      ...box,
      tiles: feats
        .filter((r) => r.area === box.area)
        .map((r) => ({
          id: r.id,
          ...layout.tiles[r.id]!,
          look: lookOf(tiles[r.id]!),
          ring: ring(r.id),
          pressed: r.id === picked || selected.has(r.id),
          label: tileLabel(tiles[r.id]!),
          opacity: opacity(r.id),
          current: r.id === focus,
        })),
    })),
    picked,
    pin,
    path,
    pills: pills.flatMap((id, i) =>
      centers[id]
        ? [
            {
              id,
              n: i + 1,
              x: layout.tiles[id]!.x - 8,
              y: layout.tiles[id]!.y - 9,
              opacity: opacity(id),
            },
          ]
        : [],
    ),
    preview,
    hover: hoverOf(centers),
    ties: tiesFrom(layout),
    onPick: wsPick,
    onDetails: wsDetails,
    onArea: wsPickArea,
    onLasso: wsSelect,
    onEmpty: wsClear,
    onFocus: (id: string) => {
      WS.focus = id;
    },
    t: T,
  };
}

/** The card stands at the right edge and moves to the left one only when it would cover the picked tile. */
export function cardSide(width: number): "left" | "right" {
  const at = BYID[WS.peek] && WS.pos?.[WS.peek];
  return at && !WS.area && width > 2 * CARD && at[0] + TILE / 2 > width - CARD
    ? "left"
    : "right";
}
