export type FeatureGraphLayer = "flows" | "decisions" | "screens" | "links";

export interface FeatureGraphArea {
  id: string;
  name: string;
  x: number;
  y: number;
  radius: number;
  ringRadius: number;
  progressDashArray: string | null;
  progressTransform: string;
  countLabel: string;
  ariaLabel: string;
}

export interface FeatureGraphBundle {
  index: number;
  path: string;
  layer: FeatureGraphLayer;
  strokeWidth: string;
}

export interface FeatureGraphEdge {
  index: number;
  path: string;
  a: string;
  b: string;
  layer: FeatureGraphLayer;
  dim: boolean;
  dir: boolean;
}

export interface FeatureGraphNode {
  id: string;
  name: string;
  condition: string;
  x: number;
  y: number;
  dim: boolean;
  selected: boolean;
  peek: boolean;
  queuePosition: number | null;
  isNew: boolean;
  ariaLabel: string;
  tabIndex: number;
}

export interface FeatureGraphProps {
  areas: readonly FeatureGraphArea[];
  bundles: readonly (FeatureGraphBundle | null)[];
  edges: readonly (FeatureGraphEdge | null)[];
  nodes: readonly FeatureGraphNode[];
}

/** Render the graph SVG from a read-only projection prepared by the legacy host. */
export function FeatureGraph({
  areas,
  bundles,
  edges,
  nodes,
}: FeatureGraphProps) {
  return (
    <>
      <defs>
        {(["flows", "links"] as const).map((layer) => (
          <marker
            key={layer}
            id={`ga-${layer}`}
            viewBox="0 0 10 10"
            refX={8}
            refY={5}
            markerWidth={7}
            markerHeight={7}
            markerUnits="userSpaceOnUse"
            orient="auto"
          >
            <path d="M0 1L9 5L0 9z" className={`g-arrow l-${layer}`} />
          </marker>
        ))}
      </defs>

      <g className="g-areas">
        {areas.map((area) => (
          <g key={area.id} className="g-area">
            <circle className="bg" cx={area.x} cy={area.y} r={area.radius} />
            <circle
              className="trk"
              cx={area.x}
              cy={area.y}
              r={area.ringRadius}
            />
            {area.progressDashArray ? (
              <circle
                className="arc"
                cx={area.x}
                cy={area.y}
                r={area.ringRadius}
                stroke-dasharray={area.progressDashArray}
                transform={area.progressTransform}
              />
            ) : null}
            <g
              className="g-alab"
              tabindex={0}
              role="button"
              data-area={area.id}
              aria-label={area.ariaLabel}
            >
              <text
                x={area.x}
                y={area.y + area.radius + 22}
                text-anchor="middle"
              >
                <tspan className="an">{area.name}</tspan>
                <tspan className="ac" dx={6}>
                  {area.countLabel}
                </tspan>
              </text>
            </g>
          </g>
        ))}
      </g>

      <g className="g-bundles">
        {bundles.map((bundle) =>
          bundle ? (
            <path
              key={bundle.index}
              className={`g-b l-${bundle.layer}`}
              d={bundle.path}
              stroke-width={bundle.strokeWidth}
            />
          ) : null,
        )}
      </g>

      <g className="g-edges">
        {edges.map((edge) =>
          edge ? (
            <path
              key={edge.index}
              className={`g-e l-${edge.layer}${edge.dim ? " dim" : ""}`}
              d={edge.path}
              data-a={edge.a}
              data-b={edge.b}
              marker-end={edge.dir ? `url(#ga-${edge.layer})` : undefined}
            />
          ) : null,
        )}
      </g>

      <g className="g-hits">
        {bundles.map((bundle) =>
          bundle ? (
            <path
              key={`bundle-${bundle.index}`}
              className="g-bh"
              d={bundle.path}
              data-b={bundle.index}
            />
          ) : null,
        )}
        {edges.map((edge) =>
          edge ? (
            <path
              key={`edge-${edge.index}`}
              className="g-hit"
              d={edge.path}
              data-e={edge.index}
              data-a={edge.a}
              data-b={edge.b}
            />
          ) : null,
        )}
      </g>

      <g className="g-nodes">
        {nodes.map((node) => {
          const className =
            "g-n c-" +
            node.condition +
            (node.dim ? " dim" : "") +
            (node.selected ? " is-sel" : "") +
            (node.peek ? " is-peek" : "");
          const badgeWidth =
            node.queuePosition && node.queuePosition > 9 ? 17 : 12;

          return (
            <g
              key={node.id}
              className={className}
              tabindex={node.tabIndex}
              role="button"
              data-id={node.id}
              data-fkey={`g:${node.id}`}
              aria-pressed={node.selected}
              transform={`translate(${node.x.toFixed(1)} ${node.y.toFixed(1)})`}
              aria-label={node.ariaLabel}
            >
              <circle className="ring" r={12.5} />
              {node.condition === "experimental" ? (
                <rect
                  className="m"
                  x={-6.6}
                  y={-6.6}
                  width={13.2}
                  height={13.2}
                  rx={2}
                  transform="rotate(45)"
                />
              ) : (
                <circle className="m" r={8} />
              )}
              {node.isNew ? (
                <circle className="nw" cx={6.5} cy={-6.5} r={3} />
              ) : null}
              {node.queuePosition ? (
                <g className="rk" transform="translate(0 -16)">
                  <rect
                    x={-badgeWidth / 2}
                    y={-6.5}
                    width={badgeWidth}
                    height={13}
                    rx={3}
                  />
                  <text text-anchor="middle" y={3.3}>
                    {node.queuePosition}
                  </text>
                </g>
              ) : null}
            </g>
          );
        })}
      </g>
    </>
  );
}
