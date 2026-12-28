// What a click, a key or a menu does to the workspace session.
import { byId, hideTip, T } from "../dom";
import { fmCore } from "../globals";
import { BYID, feats } from "../project-data";
import { rtOpenDrawer, rtRenderWork } from "../runtime";
import { wsList } from "../selectors";
import { st } from "../ui-state";
import { TILE_NAMES, wsLit } from "./marks";
import { wsTiles } from "./model";
import { showPreview } from "./preview";
import { WS, WSV, wsSave, wsSelection } from "./session";

export function wsSelect(ids: readonly string[], addTo?: boolean): void {
  const next = addTo ? WS.sel.slice() : [];
  for (const id of ids) if (BYID[id] && !next.includes(id)) next.push(id);
  WS.sel = next;
  WS.menu = "";
  rtRenderWork();
}

/** The features an action works on: the selection, else the open card, else the focused tile. */
export function wsTargets(): string[] {
  if (WS.sel.length) return WS.sel.slice();
  const one = WS.peek || WS.focus;
  return one ? [one] : [];
}

function focusOn(id: string): void {
  if (WS.focus !== id) WS.more = {};
  WS.focus = id;
  st.sel = id;
  WS.menu = "";
}

/** A click on a tile: open its card, close it again, or with Shift or ⌘ add it to the selection. */
export function wsPick(id: string, additive: boolean): void {
  hideTip();
  if (additive) wsSelection.getState().toggleSelectedId(id);
  else {
    WS.peek = WS.peek === id && !st.drawer ? "" : id;
  }
  focusOn(id);
  if (!additive && st.drawer) rtOpenDrawer(id, false);
  else rtRenderWork();
}

/** Open a feature's card from a list, a link or a search, wherever its tile is. */
export function wsGo(id: string): void {
  if (!BYID[id]) return;
  focusOn(id);
  WS.peek = id;
  if (WS.area && BYID[id]!.area !== WS.area) WS.area = "";
  if (st.drawer) rtOpenDrawer(id, false);
  else rtRenderWork();
}

export function wsDetails(id: string): void {
  focusOn(id);
  rtOpenDrawer(id, true);
}

/** A click on empty space: close what is open first, so a long selection is not lost by a slip of the hand. */
export function wsClear(): void {
  if (WS.peek || WS.menu) WS.peek = WS.menu = "";
  else if (WS.sel.length) WS.sel = [];
  else return;
  rtRenderWork();
}

export function wsFocusList(id: string, additive: boolean): void {
  const L = wsList(id);
  if (!L) return;
  if (additive) {
    wsSelect(L.ids, true);
    return;
  }
  WS.list = WS.list === id ? "" : id;
  WS.mark = "";
  // The pointer still rests on the row that was clicked: show what was chosen, not the preview of it.
  showPreview(null);
  rtRenderWork();
}

/** Light one group of features, or put the light out when it is already on. */
export function wsSpotlight(key: string): void {
  WS.mark = WS.mark === key ? "" : key;
  WS.list = "";
  WS.menu = "";
  showPreview(null);
  rtRenderWork();
}

/** Open an area as a list; an empty name goes back to the whole map. */
export function wsOpenArea(area: string): Promise<void> {
  WS.area = area && feats.some((r) => r.area === area) ? area : "";
  WS.tab = "";
  WS.menu = "";
  if (WS.area && WS.peek && BYID[WS.peek]?.area !== WS.area) WS.peek = "";
  rtRenderWork();
  return Promise.resolve();
}

export function wsPickArea(area: string, additive: boolean): void {
  if (!additive) {
    void wsOpenArea(area);
    return;
  }
  const lit = wsLit();
  wsSelect(
    feats
      .filter((r) => r.area === area && lit.has(r.id))
      .map((r) => r.id)
      .filter((id) => wsTiles()[id]?.status !== "out"),
    true,
  );
}

export function wsLayer(k: string): void {
  WSV.links = { ...WSV.links, [k]: !WSV.links[k] };
  wsSave();
  rtRenderWork();
}

export function wsMenu(name: string): void {
  WS.menu = WS.menu === name ? "" : name;
  WS.menuFocus = !!WS.menu;
  if (WS.menu === "lists") {
    WS.listQuery = "";
    WS.confirmDeleteList = "";
  }
  rtRenderWork();
}

/** Tell a screen reader what just changed on the map. */
export function wsAnnounce(text: string): void {
  const live = byId("wsLive");
  if (live && live.textContent !== text) live.textContent = text;
}

/** Move the keyboard to the nearest tile in that direction. */
export function wsArrow(key: string): void {
  const places = WS.pos || {};
  const ids = Object.keys(places);
  if (!ids.length) return;
  let next: string | null = ids[0]!;
  if (WS.focus && places[WS.focus]) {
    const points = ids.map((id) => ({
      id,
      x: places[id]![0],
      y: places[id]![1],
    }));
    next = fmCore().findDirectionalTarget(
      points[ids.indexOf(WS.focus)]!,
      points,
      key as "ArrowUp" | "ArrowDown" | "ArrowLeft" | "ArrowRight",
    );
  }
  if (!next) return;
  WS.focus = next;
  st.sel = next;
  rtRenderWork();
  const tile = document.querySelector<HTMLElement>(
    `#wsView [data-tile="${CSS.escape(next)}"]`,
  );
  tile?.focus();
  const row = wsTiles()[next];
  if (row) {
    wsAnnounce(
      `${row.r.name} · ${T(TILE_NAMES[row.status] || "")} · ${T(row.r.area)}`,
    );
  }
}
