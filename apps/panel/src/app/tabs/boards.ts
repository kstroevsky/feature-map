// Boards: the designs this map mirrors, the screens that open here, and the boards of the project.
import { acceptDesignMatch } from "../commands";
import { T, byId, clearSearch, dict, fmtWhen } from "../dom";
import { openFeature } from "../drawer-controller";
import { fmCore, type AppFeatureRow } from "../globals";
import { mountSlot } from "../islands";
import {
  BOARDS,
  BYID,
  FBD,
  LINKS,
  TIERS,
  feats,
  hasFB,
  openDesign,
  boardsOf,
} from "../project-data";
import {
  projectHeals,
  type HealProposalInput,
  vState,
  vTitle,
} from "../selectors";
import { featureFilters, st } from "../ui-state";
import { rtGo } from "../runtime";

interface SyncData {
  syncedAt?: string;
  checkedAt?: string;
  canvases?: Array<{
    id?: string;
    title: string;
    url?: string;
    files?: Record<string, unknown>;
    version?: string;
    changedInLastSync?: string[];
  }>;
}

interface BoardChangeRecord {
  canvas: string;
  board: string;
  added?: string[];
  removed?: string[];
  at?: string;
}

interface BoardUnboundRecord {
  canvas: string;
  board: string;
  items: unknown[];
}

function showBoardFeatures(id: string) {
  featureFilters.clearFacets();
  st.source = id;
  st.q = "";
  featureFilters.clearOnlyFilter();
  clearSearch();
  rtGo("table");
}

function renderMirror() {
  const box = byId("mirror")!;
  const dl = byId("driftList")!;
  const sy = (hasFB ? FBD?.sync : undefined) as SyncData | undefined;
  const canvases = sy
    ? (sy.canvases || []).map((c, idx) => ({
        id: c.id || c.title || String(idx),
        title: c.title,
        url: c.url,
        fileCount: Object.keys(c.files || {}).length,
        version: c.version || "unknown",
        changedFiles: c.changedInLastSync || [],
      }))
    : [];
  const unboundList =
    (hasFB && (FBD?.unbound as BoardUnboundRecord[] | undefined)) || [];
  const unboundControlCount = sy
    ? unboundList.reduce((n, u) => n + u.items.length, 0)
    : 0;
  const variantsGoneRaw =
    (hasFB &&
      (FBD?.variantsGone as
        | Array<{ id: string; variant: string }>
        | undefined)) ||
    [];
  const variantsGone = sy
    ? variantsGoneRaw
        .filter((x) => !!BYID[x.id])
        .map((x) => ({
          featureId: x.id,
          featureName: BYID[x.id]!.name,
          variantTitle: vTitle(x.id, x.variant),
          rejected: vState(x.id, x.variant) === "rejected",
        }))
    : [];
  const problemsRaw =
    (hasFB &&
      (FBD?.problems as
        | Array<{ id: string; kind: string; detail: string }>
        | undefined)) ||
    [];
  const probs = sy
    ? problemsRaw
        .filter((x) => x.kind === "broken" || x.kind === "shifted")
        .map((x) => {
          const ids = fmCore()
            .featureIdsFromReference(x.id)
            .filter((id) => !!BYID[id]);
          return {
            id: x.id,
            firstFeatureId: ids[0] || null,
            label: ids.map((id) => BYID[id]!.name).join(", ") || x.id,
            detail: x.detail,
            kind: x.kind,
          };
        })
    : [];
  const rawHeals = sy
    ? (hasFB && (FBD?.heal as HealProposalInput[] | undefined)) || []
    : [];
  const heals = projectHeals(rawHeals);
  mountSlot("mountBoardsSync", [box, dl], {
    synced: !!sy,
    canvases,
    unboundControlCount,
    variantsGone,
    problems: probs,
    ruleCount: (hasFB && (FBD?.rules as number)) || 0,
    syncedWhen: sy ? fmtWhen(sy.syncedAt) : "",
    heals,
    onOpenFeatureDrawer: openFeature,
    onAcceptHeal: acceptDesignMatch,
    t: T,
  });
}

export function renderBoards() {
  renderMirror();
  const cov = document.querySelector("#covTable tbody")!;
  const covRows: Array<Record<string, unknown>> = [];
  if (hasFB && FBD) {
    const unboundList = (FBD.unbound || []) as BoardUnboundRecord[];
    const changesList = (FBD.changes || []) as BoardChangeRecord[];
    for (const c of FBD.canvases || []) {
      for (const b of c.boards) {
        const here: AppFeatureRow[] = [];
        const seen = dict<number>();
        let els = 0;
        for (const r of feats) {
          const recs = (
            (FBD.bindings?.[r.id] || []) as Array<{
              canvas: string;
              board: string;
              order: number;
            }>
          ).filter((x) => x.canvas === c.id && x.board === b.file);
          if (recs.length) here.push(r);
          for (const x of recs) {
            if (!seen[x.order]) {
              seen[x.order] = 1;
              els += 1;
            }
          }
        }
        const ub = (
          unboundList.find((u) => u.canvas === c.id && u.board === b.file) || {
            items: [],
          }
        ).items;
        const chg = changesList.find(
          (u) => u.canvas === c.id && u.board === b.file,
        );
        covRows.push({
          key: `${c.id}\n${b.file}`,
          boardTitle: b.title,
          canvasTitle: c.title,
          standing: b.standing || null,
          features: here.map((r) => ({
            id: r.id,
            name: r.name,
            steps: r.steps || 0,
          })),
          elementCount: els,
          unbound: ub,
          changed: chg
            ? {
                added: chg.added || [],
                removed: chg.removed || [],
                when: chg.at ? fmtWhen(chg.at) : "",
              }
            : null,
        });
      }
    }
  }
  mountSlot("mountBoardsCoverage", cov, {
    rows: covRows,
    onOpenDesign: openDesign,
    t: T,
  });
  const bt = document.querySelector("#boardTable tbody")!;
  const core = fmCore();
  const boardRows = core.projectBoardSummaries({
    boards: BOARDS as unknown as Parameters<
      typeof core.projectBoardSummaries
    >[0]["boards"],
    features: feats as unknown as Parameters<
      typeof core.projectBoardSummaries
    >[0]["features"],
    bindings: ((hasFB && FBD?.bindings) || {}) as unknown as Parameters<
      typeof core.projectBoardSummaries
    >[0]["bindings"],
    boardsOf,
    links: LINKS,
    primaryTier: TIERS[0],
  } as Parameters<typeof core.projectBoardSummaries>[0]);
  mountSlot("mountBoardTable", bt, {
    rows: boardRows,
    onSelectBoard: showBoardFeatures,
    t: T,
  });
}
