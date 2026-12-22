/** Packed circular positions for a workspace area's feature nodes. */
function ringSizes(count: number): number[] {
  if (count <= 4) return [count];
  if (count <= 9) return [1, count - 1];
  let rings = 2;
  while (3 * rings * (rings + 1) < count) rings++;
  const total = (ring: number) =>
    Math.round((count * ring * (ring + 1)) / (rings * (rings + 1)));
  return Array.from(
    { length: rings },
    (_, index) => total(index + 1) - total(index),
  );
}

export function workspaceCluster(
  nodes: ReadonlyArray<{ id: string }>,
  labelWidth: number,
): { w: number; h: number; points: Array<[string, number, number]> } {
  const rings = ringSizes(nodes.length);
  let points: Array<[number, number]> = [];
  let lastRadius = 0;

  rings.forEach((count) => {
    if (count === 1) {
      points.push([0, 0]);
      return;
    }
    let phase = count % 2 === 0 ? Math.PI / count : 0;
    if (count === 4 && rings.length === 1) phase = Math.PI / 6;
    const unit: Array<[number, number]> = Array.from(
      { length: count },
      (_, index) => {
        const angle = phase + (2 * Math.PI * index) / count;
        return [Math.sin(angle), -Math.cos(angle)];
      },
    );
    let gap = Infinity;
    unit.forEach((point, index) => {
      for (let other = 0; other < index; other++) {
        const prior = unit[other]!;
        gap = Math.min(
          gap,
          Math.max(
            Math.abs(point[0] - prior[0]),
            Math.abs(point[1] - prior[1]),
          ),
        );
      }
    });
    let radius = Math.max(lastRadius, 1 / gap);
    let ring: Array<[number, number]>;
    do {
      ring = unit.map((point) => [point[0] * radius, point[1] * radius]);
      lastRadius = radius;
      radius += 0.125;
    } while (
      ring.some((point) =>
        points.some(
          (other) =>
            Math.abs(point[0] - other[0]) < 0.999 &&
            Math.abs(point[1] - other[1]) < 0.999,
        ),
      )
    );
    points.push(...ring);
  });

  let left = Infinity;
  let right = -Infinity;
  let top = Infinity;
  let bottom = -Infinity;
  points = points.map((point) => {
    const x = Math.round(point[0] * (labelWidth + 12));
    const y = Math.round(point[1] * 78);
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
    return [x, y];
  });
  const centerX = (left + right) / 2;
  const centerY = (top + bottom) / 2 - 4;
  return {
    w: Math.max(140, right - left + labelWidth + 44),
    h: bottom - top + 128,
    points: points.map((point, index) => [
      nodes[index]!.id,
      point[0] - centerX,
      point[1] - centerY,
    ]),
  };
}
