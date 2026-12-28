// Menus and small forms that open over the map: statuses, lists, notes, links, filters and open items.
import {
  buildPairLinkItems,
  buildPhaseMenuItems,
  buildPrioMenuItems,
  wsAddTo,
  wsComment,
  wsCount,
  wsDeleteList,
  wsLink,
  wsMove,
  wsNewList,
  wsNote,
  wsSetPhase,
  wsSetPrio,
  wsSetStatus,
} from "../commands";
import { plural, T } from "../dom";
import { IDEA_KINDS, WREL, WSTAT } from "../project-data";
import { rtBuildFilterPopover, rtGo, rtRenderWork } from "../runtime";
import { needCall, splitWsLists, wsList, wsLists } from "../selectors";
import { PM } from "../ui-state";
import { wsLayer, wsSelect, wsTargets } from "./actions";
import { listName, openWork } from "./marks";
import { workView } from "./panels";
import { WS, WSV } from "./session";

export function buildPopoverProps() {
  const tg = wsTargets();
  const m = WS.menu;
  const n = tg.length;
  if (!m) return null;
  const closeMenu = () => {
    WS.menu = "";
    rtRenderWork();
  };
  const pick = (fn: () => void) => () => {
    WS.menu = "";
    fn();
  };
  if (m === "lists") {
    return {
      kind: "lists",
      initQ: WS.listQuery || "",
      delId: WS.confirmDeleteList || "",
      onQ: (q: string) => {
        WS.listQuery = q;
      },
      onSelect: (id: string, additive: boolean) => {
        const L = wsList(id);
        if (!L) return;
        WS.peek = "";
        WS.list = L.id;
        WS.confirmDeleteList = "";
        WS.mark = "";
        wsSelect(L.ids, additive);
      },
      onArmDel: (id: string) => {
        WS.confirmDeleteList = id;
      },
      onDel: (id: string, title: string) => {
        WS.confirmDeleteList = "";
        wsDeleteList(id, title, () => {
          if (WS.list === id) WS.list = "";
        });
      },
      onClose: () => {
        WS.menu = "";
        WS.confirmDeleteList = "";
        rtRenderWork();
      },
      t: T,
      ...splitWsLists((L) => ({
        id: L.id,
        title: L.t,
        count: L.ids.length,
        mine: L.kind === "mine",
        deletable: L.kind === "mine" && !!PM.canWrite,
      })),
    };
  }
  const menuPop = (
    title: string,
    items: unknown[],
    extra?: Record<string, unknown>,
  ) => ({ kind: "menu", title, items, onClose: closeMenu, t: T, ...extra });
  if (m === "status") {
    return menuPop(`${T("Status of")} ${wsCount(n)}`, [
      ...WSTAT.filter((x) => x.k !== "out").map((x) => ({
        label: x.t,
        swatch: x.k,
        shortcut: x.k === "approved" ? "a" : undefined,
        onSelect: pick(() => wsSetStatus(tg, x.k)),
      })),
      {
        label: "As the map works it out",
        onSelect: pick(() => wsSetStatus(tg, "")),
      },
    ]);
  }
  if (m === "prio") {
    return menuPop(
      `${T("Priority of")} ${wsCount(n)}`,
      buildPrioMenuItems(tg, pick, wsSetPrio),
    );
  }
  if (m === "phase") {
    return menuPop(
      T("Move to phase"),
      buildPhaseMenuItems(tg, pick, wsSetPhase),
    );
  }
  if (m === "add") {
    const own = wsLists().filter(
      (l) => l.kind === "mine" || l.kind === "queue",
    );
    return {
      kind: "add",
      placeholder: `New list from the ${plural(n, "selected feature")}`,
      items: own.map((L) => ({
        label: L.t,
        raw: L.kind === "mine",
        count: L.ids.length,
        onSelect: pick(() => wsAddTo(L, tg)),
      })),
      onCreate: (title: string) => {
        WS.menu = "";
        wsNewList(title, tg);
      },
      onClose: closeMenu,
      t: T,
    };
  }
  if (m === "pos") {
    const L = wsList(WS.list) || wsList("smart:queue")!;
    const listLabel = listName(L);
    return {
      kind: "pos",
      title: `${T("Move to position in")} “${listLabel}”`,
      listTitle: listLabel,
      listLength: L.ids.length,
      onMove: (v: number) => {
        WS.menu = "";
        wsMove(tg, v);
      },
      onClose: closeMenu,
      t: T,
    };
  }
  if (m === "note" || m === "comment") {
    return {
      kind: m,
      title: `${m === "note" ? T("Note on") : T("Comment on")} ${wsCount(n)}`,
      kinds: m === "comment" ? IDEA_KINDS : undefined,
      onSave: (text: string, kind?: string) => {
        WS.menu = "";
        if (m === "note") wsNote(tg, text);
        else wsComment(tg, kind || "idea", text);
      },
      onClose: closeMenu,
      t: T,
    };
  }
  if (m === "link") {
    return menuPop(
      T("Link two features"),
      n === 2 ? buildPairLinkItems(tg, pick, wsLink) : [],
      {
        emptyText:
          n !== 2 ? "Select exactly two features, then press x." : undefined,
      },
    );
  }
  if (m === "links") {
    return {
      kind: "links",
      items: WREL.map((x) => ({
        key: x.k,
        label: T(x.t),
        summary: T(x.s),
        shortcut: x.key,
        on: !!WSV.links[x.k],
        onToggle: () => wsLayer(x.k),
      })),
      onClose: closeMenu,
      t: T,
    };
  }
  if (m === "open") {
    const work = openWork();
    return {
      kind: "open",
      items: work.map(workView),
      elsewhere: Math.max(0, needCall().all - work.length),
      onDecisions: () => rtGo("decisions"),
      onClose: closeMenu,
      t: T,
    };
  }
  if (m === "filters") return rtBuildFilterPopover(closeMenu);
  return null;
}

/** The button a menu belongs to; the menu opens under it. */
export function menuAnchor(): HTMLElement | null {
  const key: Record<string, string> = {
    lists: "wl-find",
    filters: "wt:filters",
    links: "wt:links",
    open: "wq:all",
    status: "wb:Status…",
    prio: "wb:Priority…",
    phase: "wb:Phase…",
    add: "wb:Add to list…",
    pos: "wb:Position…",
    note: "wb:Note",
    comment: "wb:Comment",
    link: "wb:Link",
  };
  const name = key[WS.menu];
  return name
    ? document.querySelector<HTMLElement>(`[data-fkey="${name}"]`)
    : null;
}
