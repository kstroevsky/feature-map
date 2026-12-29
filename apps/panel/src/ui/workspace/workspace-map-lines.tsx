export interface WireView {
  line: string;
  head: string;
}

/** Lines with a dark casing, so they stay readable over tiles of any color. */
export function Wires({
  wire,
  kind,
}: {
  wire: WireView;
  kind: "near" | "pin" | "path";
}) {
  return (
    <g className={"w-" + kind}>
      <path className="case" d={wire.line + wire.head} />
      <path className="line" d={wire.line} />
      <path className="head" d={wire.head} />
    </g>
  );
}

export interface FlowPathView extends WireView {
  stops: readonly { id: string; n: number; x: number; y: number }[];
  tags: readonly { x: number; y: number; text: string }[];
}

export function FlowPath({ path }: { path: FlowPathView }) {
  return (
    <div aria-hidden="true">
      {path.stops.map((stop) => (
        <span
          key={stop.n}
          className="step"
          style={{ left: stop.x, top: stop.y }}
        >
          {stop.n}
        </span>
      ))}
      {path.tags.map((tag) => (
        <span
          key={tag.text}
          className="stag"
          style={{ left: tag.x, top: tag.y }}
        >
          {tag.text}
        </span>
      ))}
    </div>
  );
}

export interface TiesView {
  /** One path for areas with one tie, one for two, one for three and more. */
  bands: readonly string[];
  labels: readonly {
    area: string;
    x: number;
    y: number;
    words: readonly string[];
  }[];
  ids: readonly string[];
  areas: readonly string[];
}

export function TieBands({ ties }: { ties: TiesView }) {
  return (
    <g className="w-tie">
      {ties.bands.map((band, i) =>
        band ? <path key={i} className={"band b" + (i + 1)} d={band} /> : null,
      )}
    </g>
  );
}

export interface HoverView extends WireView {
  title: string;
  kind: string;
  steps: readonly string[];
  status: string;
  ask: string;
  links: string;
  /** For the dot: the number of linked features, empty while links are hidden, and what links them. */
  count: string;
  ties: string;
  note: string;
  ids: readonly string[];
}

const CARD_WIDTH = 290;
const CARD_ROOM = 180;

/** The few words under a tile the pointer rests on. A screen reader hears the tile's own label instead. */
export function HoverCard({
  info,
  dot,
  at,
  width,
  height,
}: {
  info: HoverView;
  dot: boolean;
  at: { x: number; y: number };
  width: number;
  height: number;
}) {
  const above = at.y + CARD_ROOM > height && at.y > CARD_ROOM;
  return (
    <div
      className="hv"
      aria-hidden="true"
      style={{
        left: Math.max(0, Math.min(at.x - 5, width - CARD_WIDTH)),
        ...(above ? { bottom: height - at.y + 13 } : { top: at.y + 43 }),
      }}
    >
      <b>{info.title}</b>
      <span>{info.kind}</span>
      {info.steps.map((step) => (
        <span key={step} className="hi">
          {step}
        </span>
      ))}
      <span className={"c-" + info.status}>{info.ask}</span>
      <span>{info.links}</span>
      {dot && info.ties ? <span className="hi">{info.ties}</span> : null}
      {info.note ? <span className="hi">{info.note}</span> : null}
    </div>
  );
}
