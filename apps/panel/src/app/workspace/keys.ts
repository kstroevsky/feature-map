// Workspace keyboard shortcuts (C8).
import {
  handleShiftDigitPriority,
  needSelect,
  wsMove,
  wsNudge,
  wsRedo,
  wsSetPrio,
  wsSetStatus,
  wsUndo,
} from "../commands";
import { BYID, FB, hasFB, WREL } from "../project-data";
import { rtRenderWork } from "../runtime";
import { wsShown } from "../selectors";
import { st } from "../ui-state";
import {
  wsArrow,
  wsDetails,
  wsGo,
  wsLayer,
  wsMenu,
  wsOpenArea,
  wsPick,
  wsSelect,
  wsTargets,
} from "./actions";
import { wsLit } from "./marks";
import { WS } from "./session";

/** Esc closes one thing at a time, the topmost first. */
function stepBack(): boolean {
  const layer = (["menu", "peek", "sel", "mark", "list", "area"] as const).find(
    (key) => WS[key].length,
  );
  if (!layer) return false;
  if (layer === "sel") WS.sel = [];
  else WS[layer] = "";
  rtRenderWork();
  return true;
}

export function wsKey(e: KeyboardEvent): boolean {
  if (
    st.view !== "features" ||
    st.mode !== "ws" ||
    (hasFB && FB?.isOpen && FB.isOpen())
  ) {
    return false;
  }
  const k = e.key;
  const low = k.length === 1 ? k.toLowerCase() : k;
  const tg = wsTargets();
  if (e.metaKey || e.ctrlKey) {
    if (low === "z") {
      e.preventDefault();
      if (e.shiftKey) wsRedo();
      else wsUndo();
      return true;
    }
    if (low === "y") {
      e.preventDefault();
      wsRedo();
      return true;
    }
    if (low === "a") {
      e.preventDefault();
      wsSelect(
        wsShown()
          .map((r) => r.id)
          .filter((id) => wsLit().has(id)),
      );
      return true;
    }
    return false;
  }
  if (k === "Escape") return stepBack();
  if (e.altKey) {
    if ((k === "ArrowUp" || k === "ArrowDown") && tg.length === 1) {
      e.preventDefault();
      wsNudge(tg[0]!, k === "ArrowUp" ? -1 : 1);
      return true;
    }
    return false;
  }
  if (e.shiftKey && /^Digit[0-9]$/.test(e.code)) {
    return handleShiftDigitPriority(e, tg, wsSetPrio);
  }
  if (e.shiftKey) return false;
  if (/^[1-5]$/.test(k)) {
    e.preventDefault();
    wsLayer(WREL[Number(k) - 1]!.k);
    return true;
  }
  if (/^Arrow/.test(k)) {
    e.preventDefault();
    wsArrow(k);
    return true;
  }
  const target = e.target as Element | null;
  const onTile = !!target?.closest?.("[data-tile]");
  const inControl = !!target?.closest?.("button, a, input, select, textarea");
  if (k === " " && WS.focus && (onTile || !inControl)) {
    e.preventDefault();
    wsPick(WS.focus, true);
    return true;
  }
  if (k === "Enter" && (onTile || !inControl)) {
    const id = WS.focus || WS.peek;
    if (!id) return false;
    e.preventDefault();
    if (WS.peek === id) wsDetails(id);
    else wsGo(id);
    return true;
  }
  const acts: Record<string, () => void> = {
    e: () =>
      void wsOpenArea(
        WS.area
          ? ""
          : BYID[WS.peek || WS.focus || wsShown()[0]?.id || ""]?.area || "",
      ),
    a: () => wsSetStatus(tg, "approved"),
    m: () => wsMenu("status"),
    t: () => wsMove(tg, 1),
    p: () => wsMenu("pos"),
    l: () => wsMenu("add"),
    n: () => wsMenu("note"),
    c: () => wsMenu("comment"),
    x: () => wsMenu("link"),
    ".": () => wsMenu("filters"),
  };
  const act = acts[low];
  if (act) {
    e.preventDefault();
    if ("amtplncx".includes(low) && !tg.length) {
      needSelect();
      return true;
    }
    act();
    return true;
  }
  return false;
}
