/** What the mark of a feature shows. */
export interface TileLook {
  status: string;
  calls: number;
  size: 0 | 1 | 2;
  quality: boolean;
  isNew: boolean;
  outdated: boolean;
}

export const tileClass = (look: TileLook, extra = ""): string =>
  "tl s-" +
  look.status +
  (look.quality ? " q" : "") +
  (look.isNew ? " nw" : "") +
  (look.outdated ? " od" : "") +
  extra;

/** Shape says the status without color: a number to decide, a plus or lines for a suggestion, else a dot, or the count of links it stands for. */
export function TileMark({ look, count }: { look: TileLook; count?: string }) {
  if (look.status === "decision") return <>{(look.calls || "") + "?"}</>;
  if (look.status === "idea") return <>+</>;
  if (look.status === "update") return <i className="ln" />;
  return <i className={"td z" + look.size + (count ? " n" : "")}>{count}</i>;
}

export function MiniTile({ look }: { look: TileLook }) {
  return (
    <span className={tileClass(look, " mt")} aria-hidden="true">
      <TileMark look={look} />
    </span>
  );
}

export interface AreaPart {
  status: string;
  share: number;
}

/** How much of an area is ready, waits, or needs work. */
export function AreaBar({ parts }: { parts: readonly AreaPart[] }) {
  return (
    <span className="pb" aria-hidden="true">
      {parts.map((part) =>
        part.share ? (
          <i
            key={part.status}
            className={"b-" + part.status}
            style={{ width: part.share + "%" }}
          />
        ) : null,
      )}
    </span>
  );
}
