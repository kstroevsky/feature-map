// The frame around the map: left column (lists, order, key), the row above it and the toolbar.
import {
  wsDeleteList,
  wsMove,
  wsMoveTo,
  wsNudge,
  wsRedo,
  wsRemoveFrom,
  wsSetStatus,
  wsUndo,
} from "../commands";
import { T, toast } from "../dom";
import { BYID, feats, WREL } from "../project-data";
import { rtGo, rtRenderWork } from "../runtime";
import { match, splitWsLists, wsList } from "../selectors";
import { featureFilters, PM } from "../ui-state";
import {
  wsFocusList,
  wsGo,
  wsMenu,
  wsSelect,
  wsSpotlight,
  wsTargets,
} from "./actions";
import { lookOf } from "./map/words";
import { listName, openWork, TILE_WORDS, wsMark } from "./marks";
import { wsTiles, type WsTile } from "./model";
import { showPreview } from "./preview";
import { WS, wsSave, WSV } from "./session";

/** Rows of the key: a sample tile, its name, how many there are; each one lights its features. */
function keyRows() {
  type Look = Omit<ReturnType<typeof lookOf>, "status"> & {
    status: WsTile["status"] | "none";
  };
  const look = (patch: Partial<Look>): Look => ({
    status: "none",
    calls: 1,
    size: 1 as const,
    quality: false,
    isNew: false,
    outdated: false,
    ...patch,
  });
  const row = (key: string, label: string, patch: Partial<Look>) => ({
    key,
    label: T(label),
    title: wsMark(key)?.title || T(label),
    look: look(patch),
    count: wsMark(key)?.ids.length || 0,
    on: WS.mark === key,
  });
  const status = (key: WsTile["status"]) =>
    row("st:" + key, TILE_WORDS[key], { status: key });
  return {
    statuses: [
      status("ready"),
      status("approved"),
      status("decision"),
      status("idea"),
      status("update"),
      status("experimental"),
      status("refine"),
      row("is:new", "New", { isNew: true }),
      row("kind:feature", "Feature", {}),
      row("kind:quality", "Quality", { quality: true }),
    ],
    sizes: (["0 links", "1–5", "6+"] as const).map((label, i) =>
      row("size:" + i, label, { size: i as 0 | 1 | 2 }),
    ),
  };
}

export function buildSideProps() {
  const L = WS.list ? wsList(WS.list) : null;
  const tiles = wsTiles();
  const own = !!L && (L.kind === "mine" || L.kind === "queue");
  return {
    activeListId: WS.list,
    ...splitWsLists((x) => ({
      id: x.id,
      title: listName(x),
      count: x.ids.length,
      hot: x.id === "smart:decision" && x.ids.length > 0,
    })),
    order:
      L && L.kind !== "flow"
        ? {
            id: L.id,
            title: listName(L),
            own,
            deletable: L.kind === "mine" && !!PM.canWrite,
            confirming: WS.confirmDeleteList === L.id,
            items: L.ids.map((id) => ({
              id,
              name: BYID[id]!.name,
              look: lookOf(tiles[id]!),
              picked: WS.peek === id,
              selected: WS.sel.includes(id),
            })),
          }
        : null,
    canWrite: !!PM.canWrite,
    legend: { open: !!WSV.key, ...keyRows() },
    onToggleKey: () => {
      WSV.key = !WSV.key;
      wsSave();
      rtRenderWork();
    },
    onMark: wsSpotlight,
    onPreviewMark: (key: string) =>
      showPreview((key !== WS.mark && wsMark(key)?.ids) || null),
    onPreviewList: (id: string) =>
      showPreview((id !== WS.list && wsList(id)?.ids) || null),
    onFind: () => wsMenu("lists"),
    onNewList: () => {
      if (!wsTargets().length) {
        toast("Select features first, then name the list.");
        return;
      }
      wsMenu("add");
    },
    onFocusList: wsFocusList,
    onCloseOrder: () => {
      WS.list = "";
      WS.confirmDeleteList = "";
      rtRenderWork();
    },
    onDeleteList: () => {
      if (!L) return;
      if (WS.confirmDeleteList !== L.id) {
        WS.confirmDeleteList = L.id;
        rtRenderWork();
        return;
      }
      WS.confirmDeleteList = "";
      wsDeleteList(L.id, L.t, () => {
        WS.list = "";
      });
    },
    onPickFeature: (id: string, additive: boolean) => {
      if (additive) wsSelect([id], true);
      else wsGo(id);
    },
    onNudge: wsNudge,
    onRemove: (id: string) => L && wsRemoveFrom(L, [id]),
    onDragStart: (id: string) => {
      WS.drag = id;
    },
    onDropOn: (target: string) => {
      const moving = WS.drag;
      WS.drag = "";
      if (!moving || moving === target || !L) return;
      const at = L.ids.filter((x) => x !== moving).indexOf(target) + 1;
      wsMoveTo(
        `Move “${BYID[moving]!.name}” to #${at} in “${L.t}”`,
        L,
        [moving],
        at,
      );
    },
    t: T,
  };
}

function selectionProps() {
  const ids = WS.sel;
  const L = WS.list ? wsList(WS.list) : null;
  const names = ids.slice(0, 3).map((id) => BYID[id]?.name || id);
  return {
    selectedCount: ids.length,
    names: names.join(", ") + (ids.length > 3 ? "…" : ""),
    activeMenu: WS.menu,
    rmList: L && (L.kind === "mine" || L.kind === "queue") ? L.t : null,
    onApprove: () => wsSetStatus(ids, "approved"),
    onMenu: wsMenu,
    onRmList: () => L && wsRemoveFrom(L, ids),
    onTop: () => wsMove(ids, 1),
    onTable: () => {
      featureFilters.setOnlyFilter({
        t: "Selected in the workspace",
        ids: ids.slice(),
      });
      rtGo("table");
    },
    onClear: () => {
      WS.sel = [];
      WS.menu = "";
      rtRenderWork();
    },
  };
}

export const workView = (item: ReturnType<typeof openWork>[number]) => {
  const areas = [...new Set(item.ids.map((id) => BYID[id]!.area))];
  const n = item.ids.length;
  return {
    id: item.id,
    kind: item.kind,
    title: T(item.t),
    waits: T(n === 1 ? "1 feature waits" : `${n} features wait`),
    where:
      areas.length > 1 ? `${T(areas[0]!)} +${areas.length - 1}` : T(areas[0]!),
    on: WS.mark === "ask:" + item.id,
    onMark: () => wsSpotlight("ask:" + item.id),
    onOpen: item.open,
    onPreview: (enter: boolean) =>
      showPreview(enter && WS.mark !== "ask:" + item.id ? item.ids : null),
  };
};

export function buildRowProps() {
  // An area opened as a list shows its own open items, so there the row is only for a selection.
  if (!feats.length || (WS.area && !WS.sel.length)) return null;
  const work = WS.sel.length ? [] : openWork();
  return {
    selection: WS.sel.length ? selectionProps() : null,
    first: work.slice(0, 3).map(workView),
    total: work.length,
    menuOpen: WS.menu === "open",
    onAll: () => wsMenu("open"),
    t: T,
  };
}

/** What the map shows right now, with a way back to everything. */
function nowShowing(filterCount: number) {
  const L = WS.list ? wsList(WS.list) : null;
  if (L) {
    return {
      title: listName(L),
      count: L.ids.length,
      onOpen: null,
    };
  }
  const mark = wsMark();
  if (mark) {
    const item = openWork().find((x) => "ask:" + x.id === WS.mark);
    return { ...mark, count: mark.ids.length, onOpen: item?.open || null };
  }
  if (!filterCount || !feats.length) return null;
  const n = feats.filter((r) => match(r)).length;
  return {
    title: T(
      n ? `${n} of ${feats.length} match` : "No features match these filters.",
    ),
    count: null,
    onOpen: null,
  };
}

export function buildToolbarProps(
  filterCount: number,
  clearFilters: () => void,
) {
  const undo = WS.undo.at(-1) as { label?: string } | undefined;
  const redo = WS.redo.at(-1) as { label?: string } | undefined;
  const tiles = Object.values(wsTiles()).filter((x) => x.status !== "out");
  const ready = tiles.filter(
    (x) => x.status === "ready" || x.status === "approved",
  );
  return {
    mode: "ws",
    menu: WS.menu,
    sideOpen: !!WSV.rail,
    filterCount,
    now: nowShowing(filterCount),
    summary: feats.length
      ? T(`${ready.length} of ${tiles.length} ready or approved`)
      : "",
    linksOn: WREL.filter((x) => WSV.links[x.k]).length,
    linksAll: WREL.length,
    undoLabel: undo ? undo.label || "" : null,
    redoLabel: redo ? redo.label || "" : null,
    onClearNow: () => {
      if (!WS.list && !WS.mark) return clearFilters();
      WS.list = "";
      WS.mark = "";
      rtRenderWork();
    },
    onToggleSide: () => {
      WSV.rail = !WSV.rail;
      wsSave();
      rtRenderWork();
    },
    onToggleFilters: () => wsMenu("filters"),
    onToggleLinks: () => wsMenu("links"),
    onUndo: wsUndo,
    onRedo: wsRedo,
    t: T,
  };
}
