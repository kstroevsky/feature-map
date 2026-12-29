// The card of one feature: its facts, what waits, what it is linked to, and every quick edit.
import {
  basePeekProps,
  unlinkPair,
  wsMove,
  wsNudge,
  wsRemoveFrom,
  wsSetPhase,
  wsSetStatus,
} from "../commands";
import { T } from "../dom";
import type { AppFeatureRow } from "../globals";
import { BYID, FLOWBY, FLOWS, PH, PHASES, WSTAT } from "../project-data";
import { rtRenderWork } from "../runtime";
import {
  approvalOutdated,
  effPhase,
  queuePos,
  wsList,
  wsSetBy,
  wsStatus,
  wsStatusAuto,
} from "../selectors";
import { wsFocusList, wsGo, wsMenu, wsOpenArea, wsSpotlight } from "./actions";
import { listName, openWork, TILE_WORDS } from "./marks";
import { lookOf } from "./map/words";
import { linksOf, screens, wsTiles } from "./model";
import { WS } from "./session";

type Reason = ReturnType<typeof linksOf>[number]["reasons"][number];

/** Why two features are linked, in words a reader can check: which flow and step, which decision, which screen. */
function reasonText(reason: Reason): string {
  if (reason.layer === "needs") {
    return T(reason.dir === "out" ? "Needed by this one" : "Needs this one");
  }
  if (reason.layer === "related") return T("Related by you");
  return reason.why
    .map((why) =>
      why.flow
        ? `${T("Flow")}: ${T(FLOWBY[why.flow]?.title || "")}`
        : why.g
          ? `${T("Decision")}: ${T(why.g.t)}`
          : `${T("Screen")}: ${T(why.board || "")}`,
    )
    .filter((text, i, all) => all.indexOf(text) === i)
    .join("; ");
}

function places(r: AppFeatureRow) {
  const flows = FLOWS.filter((flow) => flow.featureIds.includes(r.id));
  const on = screens().filter((g) => g.ids.includes(r.id));
  return [
    ...flows.map((flow) => ({
      key: "flow:" + flow.id,
      text: `${T("Flow")}: ${T(flow.title)}`,
      on: WS.list === "smart:flow:" + flow.id,
      onClick: () => wsFocusList("smart:flow:" + flow.id, false),
    })),
    ...on.map((screen) => ({
      key: "screen:" + screen.id,
      text: `${T("Screen")}: ${T(screen.t)}`,
      on: WS.mark === "screen:" + screen.id,
      onClick: () => wsSpotlight("screen:" + screen.id),
    })),
  ];
}

export function buildCardProps(r: AppFeatureRow) {
  const status = wsStatus(r);
  const outdated = approvalOutdated(r);
  const tiles = wsTiles();
  const L = WS.list ? wsList(WS.list) : null;
  const pos = L ? L.ids.indexOf(r.id) + 1 : 0;
  const more = (key: "desc" | "links") => () => {
    WS.more = { ...WS.more, [key]: !WS.more[key] };
    rtRenderWork();
  };
  return basePeekProps(r, "wpk", {
    code: r.codes?.[0] || "",
    kind: T(r.quality ? "Quality spec" : "Feature"),
    area: T(r.area),
    look: lookOf(tiles[r.id]!),
    stKey: status,
    stFace: T(TILE_WORDS[tiles[r.id]!.status]),
    setBy: wsSetBy(r),
    autoSt: T(WSTAT.find((x) => x.k === wsStatusAuto(r))?.t || ""),
    stOpts: WSTAT.filter((x) => x.k !== "out"),
    phase: effPhase(r),
    phases: PHASES.map((x) => ({ k: x.k, t: x.t })),
    phaseFace: T(PH[effPhase(r)]?.short || PH[effPhase(r)]?.t || effPhase(r)),
    list: L
      ? {
          title: listName(L),
          pos,
          total: L.ids.length,
        }
      : null,
    canLeaveList: !!L && !!pos && (L.kind === "mine" || L.kind === "queue"),
    queuePos: queuePos(r.id),
    asks: openWork()
      .filter((item) => item.ids.includes(r.id))
      .map((item) => ({
        id: item.id,
        kind: item.kind,
        title: T(item.t),
        waits: item.ids.length,
        onOpen: item.open,
      })),
    links: linksOf(r.id).map((link) => ({
      id: link.id,
      name: BYID[link.id]!.name,
      area: BYID[link.id]!.area === r.area ? "" : T(BYID[link.id]!.area),
      look: lookOf(tiles[link.id]!),
      why: link.reasons.map(reasonText).join("; "),
      own: link.reasons.some(
        (reason) => reason.layer === "needs" || reason.layer === "related",
      ),
    })),
    places: places(r),
    allDesc: !!WS.more.desc,
    allLinks: !!WS.more.links,
    onAllDesc: more("desc"),
    onAllLinks: more("links"),
    canApprove: status !== "approved" || !wsSetBy(r) || outdated,
    onClose: () => {
      WS.peek = "";
      rtRenderWork();
    },
    onArea: () => void wsOpenArea(WS.area === r.area ? "" : r.area),
    onSt: (value: string) => wsSetStatus([r.id], value),
    onPhase: (value: string) => wsSetPhase([r.id], value),
    onNudge: (delta: -1 | 1) => wsNudge(r.id, delta),
    onTop: () => wsMove([r.id], 1),
    onLeaveList: () => L && wsRemoveFrom(L, [r.id]),
    onPickPeer: wsGo,
    onUnlink: (other: string) => unlinkPair(r.id, other),
    onApprove: () => wsSetStatus([r.id], "approved"),
    onMenu: wsMenu,
  });
}
