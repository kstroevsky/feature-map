// One area opened as a list, with the other areas docked above it.
import { T } from "../dom";
import { feats } from "../project-data";
import { WSGROUPS } from "../project-data";
import { wsGroup } from "../selectors";
import { wsDetails, wsOpenArea, wsPick, wsPickArea } from "./actions";
import { openWork, TILE_WORDS, wsLit } from "./marks";
import { tieWords } from "./map/lines";
import { areaBoxes } from "./map/stage";
import { layoutFor } from "./map/places";
import { lookOf, tileLabel } from "./map/words";
import { tiesOf, wsTiles } from "./model";
import { WS } from "./session";
import { rtRenderWork } from "../runtime";

const ROW = 28;
const COLUMN = 300;

export function buildAreaProps(width: number, columns: 1 | 2) {
  const tiles = wsTiles();
  const lit = wsLit();
  const boxes = areaBoxes(layoutFor(width));
  const here = boxes.find((box) => box.area === WS.area)!;
  const all = feats.filter((r) => r.area === WS.area);
  const unbound = (r: (typeof feats)[number]) => !r.bound && !r.quality;
  const tabs = [
    { key: "", label: T("All"), count: all.length },
    ...WSGROUPS.map((x) => ({
      key: x.k,
      label: T(x.t),
      count: all.filter((r) => wsGroup(r) === x.k).length,
    })),
    {
      key: "unbound",
      label: T("Not on the design"),
      count: all.filter(unbound).length,
    },
  ].filter((tab) => !tab.key || tab.count || tab.key === WS.tab);
  const rows = all.filter(
    (r) =>
      !WS.tab || (WS.tab === "unbound" ? unbound(r) : wsGroup(r) === WS.tab),
  );
  const perColumn = Math.ceil(rows.length / columns);
  WS.pos = Object.fromEntries(
    rows.map((r, i) => [
      r.id,
      [Math.floor(i / perColumn) * COLUMN, (i % perColumn) * ROW],
    ]),
  );
  const focus = rows.some((r) => r.id === WS.focus) ? WS.focus : rows[0]?.id;
  const ids = new Set(all.map((r) => r.id));
  return {
    view: "area",
    title: here.title,
    ready: here.ready,
    total: here.total,
    dock: boxes.filter((box) => box !== here),
    tabs: tabs.map((tab) => ({ ...tab, on: tab.key === WS.tab })),
    perColumn,
    rows: rows.map((r) => {
      const tile = tiles[r.id]!;
      const quiet = tile.status === "ready";
      return {
        id: r.id,
        name: r.name,
        look: lookOf(tile),
        label: tileLabel(tile),
        word: quiet ? "" : T(TILE_WORDS[tile.status]),
        pressed: WS.peek === r.id || WS.sel.includes(r.id),
        selected: WS.sel.includes(r.id),
        opacity: lit.has(r.id) ? 1 : 0.35,
        current: r.id === focus,
      };
    }),
    summary: WS.peek
      ? null
      : {
          asks: openWork()
            .filter((item) => item.ids.some((id) => ids.has(id)))
            .map((item) => ({
              id: item.id,
              kind: item.kind,
              title: T(item.t),
              onOpen: item.open,
            })),
          ties: tiesOf(WS.area).ties.map((tie) => ({
            area: tie.area,
            title: T(tie.area),
            words: tieWords(tie.counts).join(", "),
          })),
        },
    onBack: () => void wsOpenArea(""),
    onArea: wsPickArea,
    onTab: (key: string) => {
      WS.tab = key;
      rtRenderWork();
    },
    onPick: wsPick,
    onDetails: wsDetails,
    onFocus: (id: string) => {
      WS.focus = id;
    },
    t: T,
  };
}
