export interface GraphPoint {
  readonly x: number;
  readonly y: number;
}

export interface QuadraticCurveGeometry {
  readonly start: GraphPoint;
  readonly control: GraphPoint;
  readonly end: GraphPoint;
}

export interface QuadraticCurveOptions {
  readonly bend: number;
  readonly bendLimit: number;
  readonly bendRatio: number;
  /** Length the bend grows with, when it is not the distance between the two points. */
  readonly bendDistance?: number;
  readonly startInset?: number;
  readonly endInset?: number;
}

/** Calculate a quadratic curve and optionally inset its endpoints toward the control point. */
export function computeQuadraticCurveGeometry(
  source: GraphPoint,
  target: GraphPoint,
  options: QuadraticCurveOptions,
): QuadraticCurveGeometry {
  const dx = target.x - source.x;
  const dy = target.y - source.y;
  const distance = Math.hypot(dx, dy) || 1;
  const bend =
    options.bend *
    Math.min(
      options.bendLimit,
      (options.bendDistance ?? distance) * options.bendRatio,
    );
  const control = {
    x: (source.x + target.x) / 2 - (dy / distance) * bend,
    y: (source.y + target.y) / 2 + (dx / distance) * bend,
  };
  const inset = (point: GraphPoint, amount: number): GraphPoint => {
    const x = point.x - control.x;
    const y = point.y - control.y;
    const length = Math.hypot(x, y) || 1;
    return {
      x: point.x - (x / length) * amount,
      y: point.y - (y / length) * amount,
    };
  };

  return {
    start: inset(source, options.startInset ?? 0),
    control,
    end: inset(target, options.endInset ?? 0),
  };
}
