import type {
  BindingRecord,
  BoardDef,
  BoardRef,
  CanvasDef,
  FeatureBindData,
  FeatureBindOptions,
  VariantChoice,
  VariantDef,
  ViewerItem,
} from "./types";

export function canvasDef(
  data: FeatureBindData | null,
  cid: string,
): CanvasDef | undefined {
  return data ? data.canvases.find((c) => c.id === cid) : undefined;
}

export function boardDef(
  data: FeatureBindData | null,
  cid: string,
  file: string,
): BoardDef | undefined {
  const c = canvasDef(data, cid);
  return c ? c.boards.find((b) => b.file === file) : undefined;
}

export function boardRank(
  data: FeatureBindData | null,
  cid: string,
  file: string,
): number {
  const c = canvasDef(data, cid);
  if (!data || !c) return -1;
  const b = boardDef(data, cid, file);
  return data.canvases.indexOf(c) * 1000 + (b ? c.boards.indexOf(b) : -1);
}

export function shortTitle(
  data: FeatureBindData | null,
  cid: string,
  file: string,
): string {
  const b = boardDef(data, cid, file);
  return b ? b.title : file;
}

export function countBindings(
  data: FeatureBindData | null,
  id: string,
): number {
  return data && data.bindings[id] ? data.bindings[id]!.length : 0;
}

export function countSteps(data: FeatureBindData | null, id: string): number {
  const b = data && data.bindings[id];
  if (!b) return 0;
  const set: Record<number, number> = {};
  b.forEach((r) => {
    if (r.step != null) set[r.step] = 1;
  });
  return Object.keys(set).length;
}

export function variantsOf(
  data: FeatureBindData | null,
  id: string,
): VariantDef[] {
  return (
    (data &&
      data.variants &&
      data.variants[id] &&
      data.variants[id]!.variants) ||
    []
  );
}

export function choiceOf(
  data: FeatureBindData | null,
  opts: FeatureBindOptions,
  id: string,
): VariantChoice {
  if (opts.variantOf) return opts.variantOf(id) || {};
  return (
    (data && data.variants && data.variants[id] && data.variants[id]!.chosen) ||
    {}
  );
}

export function variantState(
  data: FeatureBindData | null,
  opts: FeatureBindOptions,
  id: string,
  name: string,
): "" | "chosen" | "rejected" {
  const c = choiceOf(data, opts, id);
  if (c.chosen === name) return "chosen";
  if ((c.rejected || []).includes(name) || (c.chosen && c.chosen !== name)) {
    return "rejected";
  }
  return "";
}

/** The way of drawing a feature to show first: the chosen one, else the first not rejected. */
export function defaultVariant(
  data: FeatureBindData | null,
  opts: FeatureBindOptions,
  id: string,
): string {
  const vs = variantsOf(data, id);
  if (!vs.length) return "";
  const c = choiceOf(data, opts, id);
  if (c.chosen && vs.some((v) => v.name === c.chosen)) return c.chosen;
  const open = vs.filter((v) => !(c.rejected || []).includes(v.name));
  return (open[0] || vs[0])!.name;
}

export function variantTitle(
  data: FeatureBindData | null,
  id: string,
  name: string,
): string {
  const v = variantsOf(data, id).find((x) => x.name === name);
  return v ? v.title : name;
}

/** Records of one way of drawing the feature, plus the elements every way shares. */
export function recsFor(
  data: FeatureBindData | null,
  id: string,
  variant?: string,
): BindingRecord[] {
  return ((data && data.bindings[id]) || []).filter(
    (r) => !variant || !r.variant || r.variant === variant,
  );
}

export function boardsFor(
  data: FeatureBindData | null,
  id: string,
  variant?: string,
): BoardRef[] {
  const seen: Record<string, number> = {};
  const out: BoardRef[] = [];
  recsFor(data, id, variant).forEach((r) => {
    const k = r.canvas + "/" + r.board;
    if (!seen[k]) {
      seen[k] = 1;
      out.push({ canvas: r.canvas, board: r.board });
    }
  });
  return out.sort(
    (a, b) =>
      boardRank(data, a.canvas, a.board) - boardRank(data, b.canvas, b.board),
  );
}

/** Records grouped into what the rail lists: one item per step on a board, one per unstepped element. */
export function itemsFor(
  data: FeatureBindData | null,
  id: string,
  variant?: string,
): ViewerItem[] {
  const recs = recsFor(data, id, variant);
  const groups: Record<string, ViewerItem> = {};
  const items: ViewerItem[] = [];
  recs.forEach((r) => {
    if (r.step == null) {
      items.push({
        i: 0,
        step: null,
        canvas: r.canvas,
        board: r.board,
        variant: r.variant || "",
        recs: [r],
        prefix: "",
        label: "",
        note: "",
      });
      return;
    }
    const k = r.step + "|" + r.canvas + "|" + r.board + "|" + (r.variant || "");
    if (!groups[k]) {
      groups[k] = {
        i: 0,
        step: r.step,
        canvas: r.canvas,
        board: r.board,
        variant: r.variant || "",
        recs: [],
        prefix: "",
        label: "",
        note: "",
      };
      items.push(groups[k]!);
    }
    groups[k]!.recs.push(r);
  });
  items.sort((a, b) => {
    const sa = a.step == null ? 1e6 : a.step;
    const sb = b.step == null ? 1e6 : b.step;
    if (sa !== sb) return sa - sb;
    const ra = boardRank(data, a.canvas, a.board);
    const rb = boardRank(data, b.canvas, b.board);
    return ra !== rb ? ra - rb : a.recs[0]!.order - b.recs[0]!.order;
  });
  items.forEach((it, i) => {
    it.i = i;
    it.prefix = it.recs[0]!.prefix || "";
    it.label = it.recs[0]!.label;
    const noted = it.recs.find((r) => r.note);
    it.note = noted && noted.note ? noted.note : "";
  });
  return items;
}
