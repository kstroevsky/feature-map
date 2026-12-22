import { minimumSpanningTree, type Point } from "./minimum-spanning-tree";

export interface LayoutFeature {
  id: string;
  area: string;
}

export interface LayoutConnection {
  a: string;
  b: string;
}

export interface LayoutGroup {
  ids: string[];
}

export interface LayoutArea<Row extends LayoutFeature> extends Point {
  a: string;
  i: number;
  rows: Row[];
  r: number;
  cr: number;
}

export interface LayoutGroupEdge<Group extends LayoutGroup>
  extends LayoutConnection {
  layer: "decisions" | "screens";
  group: Group;
}

export interface ForceLayout<
  Row extends LayoutFeature,
  Flow extends LayoutConnection,
  Decision extends LayoutGroup,
  Screen extends LayoutGroup,
> {
  areas: LayoutArea<Row>[];
  AI: Record<string, LayoutArea<Row>>;
  pos: Record<string, Point>;
  flows: Flow[];
  dgroups: Decision[];
  sgroups: Screen[];
  vb: [number, number, number, number];
  dEdges: LayoutGroupEdge<Decision>[];
  sEdges: LayoutGroupEdge<Screen>[];
}

/** Preserve the legacy graph's deterministic 500-step packing and dot placement. */
export function computeForceLayout<
  Row extends LayoutFeature,
  Flow extends LayoutConnection,
  Decision extends LayoutGroup,
  Screen extends LayoutGroup,
>(
  areaNames: string[],
  features: Row[],
  flows: Flow[],
  dgroups: Decision[],
  sgroups: Screen[],
): ForceLayout<Row, Flow, Decision, Screen> {
  const spiral = 0.62 * 21;
  const areas = areaNames
    .filter((name) => features.some((row) => row.area === name))
    .map((name, index) => {
      const rows = features.filter((row) => row.area === name);
      const r = Math.max(24, spiral * Math.sqrt(rows.length - 0.5) + 8 + 11);
      return {
        a: name,
        i: index,
        rows,
        r,
        cr: Math.max(r + 30, (name.length * 7.2 + 40) / 2 + 12),
        x: 0,
        y: 0,
      };
    });
  const AI: Record<string, LayoutArea<Row>> = {};
  areas.forEach((area) => {
    AI[area.a] = area;
  });

  const byId = new Map(features.map((row) => [row.id, row]));
  const weights: Record<string, number> = {};
  const addWeight = (left: string, right: string, weight: number) => {
    if (left === right) return;
    const key = left < right ? `${left}\n${right}` : `${right}\n${left}`;
    weights[key] = (weights[key] || 0) + weight;
  };
  flows.forEach((edge) => {
    addWeight(byId.get(edge.a)!.area, byId.get(edge.b)!.area, 1);
  });
  [...dgroups, ...sgroups].forEach((group) => {
    for (let i = 0; i < group.ids.length; i++) {
      for (let j = i + 1; j < group.ids.length; j++) {
        addWeight(
          byId.get(group.ids[i]!)!.area,
          byId.get(group.ids[j]!)!.area,
          2 / group.ids.length,
        );
      }
    }
  });
  let maxWeight = 0;
  Object.keys(weights).forEach((key) => {
    maxWeight = Math.max(maxWeight, weights[key]!);
  });
  const links = Object.keys(weights)
    .map((key) => {
      const [left, right] = key.split("\n");
      return {
        A: AI[left!]!,
        B: AI[right!]!,
        w: weights[key]! / (maxWeight || 1),
      };
    })
    .filter((link) => link.A && link.B);

  areas.forEach((area, index) => {
    const angle = index * 2.399963;
    const radius = 70 * Math.sqrt(index + 0.5);
    area.x = Math.cos(angle) * radius * 1.6;
    area.y = Math.sin(angle) * radius;
  });
  for (let iteration = 0; iteration < 500; iteration++) {
    const alpha = 1 - iteration / 500;
    areas.forEach((area) => {
      area.x -= area.x * 0.012 * alpha;
      area.y -= area.y * 0.03 * alpha;
    });
    links.forEach((link) => {
      const dx = link.B.x - link.A.x;
      const dy = link.B.y - link.A.y;
      const distance = Math.hypot(dx, dy) || 1;
      const gap = distance - (link.A.cr + link.B.cr + 18);
      if (gap <= 0) return;
      const movement = (gap * 0.03 * link.w * alpha) / distance;
      link.A.x += dx * movement;
      link.A.y += dy * movement;
      link.B.x -= dx * movement;
      link.B.y -= dy * movement;
    });
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < areas.length; i++) {
        for (let j = i + 1; j < areas.length; j++) {
          const a = areas[i]!;
          const b = areas[j]!;
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const distance = Math.hypot(dx, dy) || 0.01;
          const minDistance = a.cr + b.cr + 18;
          if (distance < minDistance) {
            const movement = (minDistance - distance) / distance / 2;
            a.x -= dx * movement;
            a.y -= dy * movement;
            b.x += dx * movement;
            b.y += dy * movement;
          }
        }
      }
    }
  }

  const pos: Record<string, Point> = {};
  let x1 = Infinity,
    y1 = Infinity,
    x2 = -Infinity,
    y2 = -Infinity;
  areas.forEach((area) => {
    area.rows.forEach((row, index) => {
      const angle = index * 2.399963 + area.i;
      const radius = spiral * Math.sqrt(index + 0.5);
      pos[row.id] = {
        x: area.x + Math.cos(angle) * radius,
        y: area.y + Math.sin(angle) * radius,
      };
    });
    const half = Math.max(area.r + 6, (area.a.length * 7.2 + 40) / 2);
    x1 = Math.min(x1, area.x - half);
    x2 = Math.max(x2, area.x + half);
    y1 = Math.min(y1, area.y - area.r - 10);
    y2 = Math.max(y2, area.y + area.r + 30);
  });
  if (!areas.length) {
    x1 = 0;
    y1 = 0;
    x2 = 100;
    y2 = 100;
  }
  const dEdges: LayoutGroupEdge<Decision>[] = [];
  const sEdges: LayoutGroupEdge<Screen>[] = [];
  dgroups.forEach((group) => {
    minimumSpanningTree(group.ids, pos).forEach(([a, b]) => {
      dEdges.push({ a, b, layer: "decisions", group });
    });
  });
  sgroups.forEach((group) => {
    minimumSpanningTree(group.ids, pos).forEach(([a, b]) => {
      sEdges.push({ a, b, layer: "screens", group });
    });
  });
  return {
    areas,
    AI,
    pos,
    flows,
    dgroups,
    sgroups,
    vb: [x1 - 24, y1 - 20, x2 - x1 + 48, y2 - y1 + 40],
    dEdges,
    sEdges,
  };
}
