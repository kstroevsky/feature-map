// Draws the workspace: keeps its hosts in place and hands each island its new props.
import { byId, el, T } from "../dom";
import { AREAS, BYID, feats } from "../project-data";
import { isSlotMounted, mountSlot, unmountSlot } from "../islands";
import { rtRenderWork } from "../runtime";
import { filtersOn, match, wsShown } from "../selectors";
import { st } from "../ui-state";
import { buildAreaProps } from "./area";
import { buildCardProps } from "./card";
import { buildMapProps, cardSide } from "./map/stage";
import { forgetPlaces } from "./map/places";
import { buildRowProps, buildSideProps } from "./panels";
import { buildPopoverProps, menuAnchor } from "./popover";
import { WS, WSV } from "./session";

const SLOTS = {
  mountWorkspaceSide: "wsSide",
  mountWorkspaceRow: "wsRow",
  mountWorkspaceStage: "wsMap",
  mountWorkspaceCard: "wsCard",
  mountWorkspacePopover: "wsPop",
} as const;

const active = () => st.view === "features" && st.mode === "ws";

/** Wider than this, the eye loses the way from one end of a row to the other. */
const MAX_WIDTH = 1500;
const NARROW = 620;

function slot(method: keyof typeof SLOTS, props: unknown): void {
  const host = byId(SLOTS[method])!;
  if (props) mountSlot(method, host, props);
  else if (isSlotMounted(method)) unmountSlot(method, host);
}

export function unmountWorkspace(): void {
  for (const method of Object.keys(SLOTS) as (keyof typeof SLOTS)[]) {
    if (byId(SLOTS[method])) slot(method, null);
  }
}

function hosts(box: HTMLElement): HTMLElement {
  const known = byId("wsMain");
  if (known) return known;
  const skip = { "data-i18n-skip": "" };
  const main = el("div", { id: "wsMain", class: "ws-main" }, [
    el("div", { id: "wsRow", ...skip }),
    el("div", { id: "wsStage", class: "ws-stage" }, [
      el("div", { id: "wsMap", ...skip }),
      el("div", { id: "wsCard", class: "ws-card-at", ...skip }),
    ]),
    el("div", { id: "wsPop", ...skip }),
    el("p", { id: "wsLive", class: "sr", "aria-live": "polite", ...skip }),
  ]);
  box.textContent = "";
  box.append(
    el("aside", {
      id: "wsSide",
      class: "ws-side",
      "aria-label": T("Lists and key"),
      ...skip,
    }),
    main,
  );
  let width = main.clientWidth;
  new ResizeObserver(() => {
    if (!active() || !main.clientWidth || main.clientWidth === width) return;
    width = main.clientWidth;
    rtRenderWork();
  }).observe(main);
  // Titles are measured in the page's own font, which may arrive after the first draw.
  void document.fonts?.ready.then(() => {
    forgetPlaces();
    if (active()) rtRenderWork();
  });
  return main;
}

/** Put the menu under its button, inside the window. */
function placeMenu(main: HTMLElement): void {
  const pop = main.querySelector<HTMLElement>("#wsPop .g-pop");
  if (!pop) return;
  const frame = main.getBoundingClientRect();
  const at = (
    menuAnchor() || byId(WS.peek ? "wsCard" : "wsStage")!
  ).getBoundingClientRect();
  const left = Math.min(
    at.left - frame.left,
    window.innerWidth - frame.left - pop.offsetWidth - 16,
  );
  pop.style.left = Math.max(0, left) + "px";
  pop.style.top =
    (menuAnchor() ? at.bottom + 6 : at.top + 8) - frame.top + "px";
  if (WS.menuFocus) {
    WS.menuFocus = false;
    pop
      .querySelector<HTMLElement>(
        "textarea, input, .g-menu button:not([disabled]), li button",
      )
      ?.focus({ preventScroll: true });
  }
}

/** With the details open on the right, scroll the map just enough to keep the picked tile in sight. */
function keepInSight(stage: HTMLElement): void {
  const at = WS.pos?.[WS.peek || WS.focus];
  if (!st.drawer || !at || WS.area) return;
  const [x] = at;
  if (x - 40 < stage.scrollLeft) stage.scrollLeft = x - 40;
  else if (x + 40 > stage.scrollLeft + stage.clientWidth) {
    stage.scrollLeft = x + 40 - stage.clientWidth;
  }
}

export function renderWsView(): void {
  const box = byId("wsView")!;
  const main = hosts(box);
  const width = Math.max(280, Math.min(MAX_WIDTH, main.clientWidth));
  if (WS.peek && !BYID[WS.peek]) WS.peek = "";
  document.body.classList.toggle("ws-side-off", !WSV.rail);
  box.classList.toggle("docked", !!st.drawer);
  box.classList.toggle("in-area", !!WS.area);
  slot("mountWorkspaceSide", buildSideProps());
  slot("mountWorkspaceRow", buildRowProps());
  slot(
    "mountWorkspaceStage",
    WS.area
      ? buildAreaProps(width, width > NARROW ? 2 : 1)
      : buildMapProps(width),
  );
  const picked = !st.drawer && WS.peek ? BYID[WS.peek] : null;
  const card = byId("wsCard")!;
  card.dataset.side = cardSide(width);
  card.hidden = !picked;
  const list = main.querySelector<HTMLElement>(".wa-body");
  const top = list ? list.offsetTop : 0;
  card.style.setProperty("--row", top + "px");
  // Before any scrolling the whole card, its buttons included, is inside the window.
  const at =
    byId("wsStage")!.getBoundingClientRect().top + window.scrollY + top;
  card.style.setProperty("--at", Math.round(at) + "px");
  slot("mountWorkspaceCard", picked ? buildCardProps(picked) : null);
  slot("mountWorkspacePopover", buildPopoverProps());
  placeMenu(main);
  keepInSight(byId("wsStage")!);
  WS.drawn = true;
  const shown = wsShown();
  // With the details open, the next feature is the next tile of the same area.
  st.nav = AREAS.flatMap((area) =>
    shown.filter((r) => r.area === area).map((r) => r.id),
  );
  byId("count")!.textContent = T(
    `${filtersOn() ? shown.filter((r) => match(r)).length : shown.length} of ${feats.length} features`,
  );
}
