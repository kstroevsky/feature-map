// The Roadmap: a column for every phase, with what is left in it first.
import { wsFeatureCommand } from "../commands";
import { byId, plural, T, toast } from "../dom";
import { openFeature } from "../drawer-controller";
import { fmCore, type AppFeatureRow } from "../globals";
import { mountSlot } from "../islands";
import {
  APPD,
  AREAS,
  BYID,
  checkOf,
  feats,
  openDesign,
  PH,
  PHASES,
  PLATS,
  progressOf,
  seqBound,
} from "../project-data";
import {
  effPhase,
  featureTableRow,
  filtersOn,
  moved,
  PRANK,
  prio,
  priorityLabel,
  sorted,
  visible,
} from "../selectors";
import { PM, st } from "../ui-state";

/** Someone saw it in the app or read its code: nothing of it is left to build. */
const isBuilt = (r: AppFeatureRow): boolean =>
  !!APPD && r.kind === "feature" && progressOf(r) === "built";

export function renderRoad(): void {
  const core = fmCore();
  const box = byId("rm")!;
  const list = core.sorted(
    sorted(visible()),
    (r) => [PRANK[prio(r)] ?? 99, AREAS.indexOf(r.area), r.i],
    1,
  );
  const nav = list.map((r) => r.id);
  const columns = core.groupRowsByOrder(
    list,
    PHASES.map((p) => p.k),
    effPhase,
    true,
  );

  mountSlot("mountFeatureRoadmap", box, {
    columns: PHASES.map((p, index) => {
      const rows = columns[index]!.rows;
      const statusCounts: Record<string, number> = {
        live: 0,
        clickable: 0,
        drawn: 0,
      };
      const projectedRows = rows.map((r) => {
        const row = featureTableRow(r);
        const built = isBuilt(r);
        const priorityValue = prio(r);
        // Platforms nobody checked say nothing about this feature, and a card has no room for that.
        if (PLATS.every((platform) => !checkOf(r.id, platform.k)))
          delete row.status.platforms;
        if (built) {
          statusCounts.live!++;
        } else if (
          !APPD &&
          Object.prototype.hasOwnProperty.call(statusCounts, r.status)
        ) {
          statusCounts[r.status] = (statusCounts[r.status] || 0) + 1;
        }
        return {
          id: row.id,
          built,
          kind: row.kind,
          name: row.name,
          area: row.area,
          inferredTitle: row.phase.inferredTitle,
          movedTitle: moved(r)
            ? `Moved by you from ${PH[r.phase] ? PH[r.phase]!.t : r.phase}`
            : undefined,
          status: row.status,
          // A card is narrow: the icon and the count, without the words.
          design:
            row.design.kind === "bound"
              ? { ...row.design, text: String(r.steps || r.bound) }
              : row.design,
          priority: priorityValue
            ? {
                className: "prio-t " + priorityValue,
                text: priorityLabel(priorityValue),
              }
            : undefined,
          flags: row.flags,
        };
      });
      return {
        id: p.k,
        title: p.t,
        summary: p.s,
        ariaLabel: `${p.t}, ${plural(rows.length, "feature")}`,
        emptyText: "Nothing here with these filters.",
        rows: projectedRows,
        count: APPD
          ? `${statusCounts.live} of ${rows.filter((r) => r.kind === "feature").length} built`
          : undefined,
        statusCounts,
      };
    }),
    selectedFeatureId: st.sel || null,
    canWrite: !!PM.canWrite,
    foldBuilt: !filtersOn(),
    onOpenFeature: openFeature,
    onOpenDesign: openDesign,
    onMoveFeature: (featureId: string, phaseId: string) => {
      const feature = BYID[featureId];
      const phase = PH[phaseId];
      if (!PM.canWrite || !feature || !phase || effPhase(feature) === phaseId) {
        return;
      }
      wsFeatureCommand(`Move “${feature.name}” to ${phase.t}`, {
        type: "feature.moveToPhase",
        featureIds: [featureId],
        phaseId,
      });
      toast(`${feature.name} → ${phase.t}`);
    },
    t: T,
  });
  st.nav = nav;
  const nf = list.filter((r) => r.kind === "feature").length;
  byId("count")!.textContent = T(`${nf} of ${feats.length} features`);
  byId("rmHint")!.textContent = T(
    PM.canWrite
      ? "Drag a card to another phase to move it. Moves are saved for everyone with edit access and shown with a dashed phase."
      : PM.mode === "local"
        ? "Open this page in Claude to move features between phases."
        : "Moving features between phases needs edit access to this page.",
  );
  seqBound(nav);
}
