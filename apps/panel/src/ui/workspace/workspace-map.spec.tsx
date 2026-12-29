import { renderToStaticMarkup } from "../../test/render-markup";
import { describe, expect, it } from "vitest";
import type { TileLook } from "./tile";
import type { MapBox, MapTile, WorkspaceMapProps } from "./workspace-map";
import { WorkspaceStage } from "./workspace-stage";

const look = (status: string, more: Partial<TileLook> = {}): TileLook => ({
  status,
  calls: 0,
  size: 0,
  quality: false,
  isNew: false,
  outdated: false,
  ...more,
});
const tile = (id: string, more: Partial<MapTile> = {}): MapTile => ({
  id,
  x: 20,
  y: 60,
  look: look("ready"),
  ring: "",
  pressed: false,
  label: id + ", ready",
  opacity: 1,
  current: false,
  ...more,
});
const box = (tiles: MapTile[], more: Partial<MapBox> = {}): MapBox => ({
  area: "Share",
  x: 10,
  y: 0,
  w: 200,
  h: 120,
  small: false,
  rowLines: 1,
  long: false,
  title: "Share",
  ready: 1,
  total: tiles.length,
  waiting: 0,
  note: "No decisions",
  label: "Share 1/2",
  parts: [{ status: "ready", share: 100 }],
  tiles,
  ...more,
});
const none = () => {};
const draw = (tiles: MapTile[], more: Partial<WorkspaceMapProps> = {}) =>
  renderToStaticMarkup(
    <WorkspaceStage
      view="map"
      width={400}
      height={300}
      boxes={[box(tiles)]}
      picked=""
      pin={null}
      path={null}
      pills={[]}
      preview={{ get: () => null, subscribe: () => none }}
      hover={() => null}
      ties={() => null}
      onPick={none}
      onDetails={none}
      onArea={none}
      onLasso={none}
      onEmpty={none}
      onFocus={none}
      t={(text) => text}
      {...more}
    />,
  );
/** The markup of one tile. */
const one = (html: string, id: string) =>
  html.match(new RegExp(`<button[^>]*data-tile="${id}".*?</button>`))![0];

describe("the tile map", () => {
  it("tells statuses apart by what is drawn in the tile, not only by its color", () => {
    const html = draw([
      tile("a", { look: look("decision", { calls: 3 }) }),
      tile("b", { look: look("idea") }),
      tile("c", { look: look("update") }),
      tile("d", { look: look("ready", { size: 2 }) }),
    ]);
    const marks = ["a", "b", "c", "d"].map((id) =>
      one(html, id).replace(/^<button[^>]*>|<\/button>$/g, ""),
    );
    expect(marks).toEqual([
      "3?",
      "+",
      '<i class="ln"></i>',
      '<i class="td z2"></i>',
    ]);
  });

  it("marks quality specs, new features and outdated approvals", () => {
    const html = draw([
      tile("a", { look: look("ready", { quality: true, isNew: true }) }),
      tile("b", { look: look("approved", { outdated: true }) }),
    ]);
    expect(one(html, "a")).toContain('class="tl s-ready q nw"');
    expect(one(html, "b")).toContain('class="tl s-approved od"');
  });

  it("lets Tab reach one tile, and names each for a screen reader", () => {
    const html = draw([tile("a"), tile("b", { current: true }), tile("c")]);
    expect(html.match(/data-tile="[^"]*"[^>]*tabindex="0"/g)).toHaveLength(1);
    expect(one(html, "b")).toContain('tabindex="0"');
    expect(one(html, "a")).toContain('aria-label="a, ready"');
  });

  it("draws no lines until a feature is opened or a user flow is picked", () => {
    const tiles = [tile("a"), tile("b")];
    expect(draw(tiles)).not.toContain("<path");
    const pinned = draw(tiles, { pin: { line: "M0 0L9 9", head: "M9 9z" } });
    expect(pinned).toContain('class="w-pin"');
    const flow = draw(tiles, {
      path: {
        line: "M0 0L9 9",
        head: "",
        stops: [
          { id: "a", n: 1, x: 0, y: 0 },
          { id: "b", n: 2, x: 9, y: 9 },
        ],
        tags: [{ x: 4, y: 4, text: "Share a link" }],
      },
    });
    expect(flow).toContain('class="w-path"');
    expect(flow.match(/class="step"/g)).toHaveLength(2);
    expect(flow).toContain("Share a link");
  });

  it("puts a user flow away as a whole while something else is previewed", () => {
    const path = {
      line: "M0 0L9 9",
      head: "",
      stops: [{ id: "a", n: 1, x: 0, y: 0 }],
      tags: [{ x: 4, y: 4, text: "Share a link" }],
    };
    const tiles = [tile("a", { ring: " sp" }), tile("b")];
    expect(draw(tiles, { path })).toContain('class="wm steps"');
    const other = draw(tiles, {
      path,
      preview: { get: () => ["b"], subscribe: () => none },
    });
    expect(other).toContain('class="wm"');
    expect(other).not.toContain('class="w-path"');
    expect(other).not.toContain('class="step"');
    expect(other).not.toContain("Share a link");
  });

  it("dims the rest while a list is pointed at, without moving a tile", () => {
    const tiles = [tile("a"), tile("b", { x: 60 })];
    const pills = [{ id: "a", n: 1, x: 5, y: 5, opacity: 1 }];
    const calm = draw(tiles, { pills });
    const lit = draw(tiles, {
      pills,
      preview: { get: () => ["b"], subscribe: () => none },
    });
    expect(one(lit, "a")).toContain("opacity:0.35");
    expect(one(lit, "b")).toContain("opacity:1");
    const places = (html: string) => html.match(/left:[\d.]+px;top:[\d.]+px/g);
    expect(places(one(lit, "b"))).toEqual(places(one(calm, "b")));
    expect(calm).toContain('class="pn"');
    expect(lit).not.toContain('class="pn"');
  });

  it("says so when the product has no features yet", () => {
    expect(draw([], { boxes: [] })).toBe(
      '<p class="g-empty">No features yet.</p>',
    );
  });

  it("gives an area its count, what waits there and room for a long title", () => {
    const html = draw([], {
      boxes: [
        box([tile("a")], { waiting: 2, note: "2 waiting" }),
        box([tile("b")], { area: "Long", long: true }),
        box([tile("c")], { area: "Small", small: true, long: true }),
      ],
    });
    expect(html).toContain('<span class="nt hot">2 waiting</span>');
    expect(html).toContain('<span class="nt">No decisions</span>');
    expect(html).toContain('class="bx lg"');
    expect(html).toContain('class="bx sm"');
  });
});
