// Workspace undo/redo history and domain command helpers shared across all views.
import { newId, plural, T, toast } from "./dom";
import {
  fmCore,
  fmState,
  type AppFeatureRow,
  type PlanDecision,
  type PlanSuggestion,
} from "./globals";
import {
  BYID,
  COND,
  CONDK,
  CONF,
  DEC,
  FB,
  FLOWBY,
  hasFB,
  IK,
  PH,
  PHASES,
  PRI,
  PRIO,
  SUG,
  WSTK,
} from "./project-data";
import {
  rtGetWsActiveListId,
  rtOpenDrawer,
  rtRenderWork,
  rtSetWsActiveListId,
  rtWrite,
} from "./runtime";
import {
  approvalOutdated,
  blockersOf,
  choiceOf,
  effPhase,
  featureTableRow,
  formatWaitingOn,
  isFeat,
  myLists,
  pmF,
  prio,
  priorityLabel,
  queue,
  rankOf,
  variantsOf,
  vTitle,
  wsList,
  type WorkspaceListView,
} from "./selectors";
import { panelDisclosureState, PM, st } from "./ui-state";

const WS_COND: Record<string, string> = {
  approved: "approved",
  decision: "decision",
  refine: "develop",
  experimental: "experimental",
};

export let historyStore!: ReturnType<
  ReturnType<typeof fmState>["createWorkspaceHistory"]
>;
export let workspaceHistoryController!: ReturnType<
  ReturnType<typeof fmState>["createWorkspaceHistoryController"]
>;
export let workspaceCommandController!: ReturnType<
  ReturnType<typeof fmState>["createWorkspaceCommandController"]
>;
let workspaceListCommandController!: ReturnType<
  ReturnType<typeof fmState>["createWorkspaceListCommandController"]
>;

function canAct(): boolean {
  if (PM.canWrite) return true;
  toast(
    PM.mode === "local"
      ? "Open this page in Claude to record this."
      : "Recording this needs edit access to this page.",
  );
  return false;
}

export function wsCount(n: number): string {
  return T(plural(n, "feature"));
}

export function wsUndo(): void {
  workspaceHistoryController.replay("undo");
}

export function wsRedo(): void {
  workspaceHistoryController.replay("redo");
}

export function wsFeatureCommand(
  label: string,
  command: Parameters<typeof workspaceCommandController.applyFeatureCommand>[1],
): void {
  workspaceCommandController.applyFeatureCommand(label, command);
}

export function acceptDesignMatch(item: {
  key: string;
  feature: string;
  proposalHash?: string;
}): void {
  workspaceCommandController.applyReviewCommand("Accept design match", {
    type: "review.acceptDesignMatch",
    key: item.key,
    feature: item.feature,
    proposalHash: item.proposalHash || "",
  });
}

function wsVariantCommand(
  label: string,
  command: Parameters<typeof workspaceCommandController.applyVariantCommand>[1],
): void {
  workspaceCommandController.applyVariantCommand(label, command);
}

function wsListMembership(
  label: string,
  type: "list.addMembers" | "list.removeMembers",
  list: { id: string; kind: string; ids: string[] },
  featureIds: string[],
): void {
  workspaceListCommandController.applyMembershipCommand(label, {
    type,
    list: { id: list.id, kind: list.kind, ids: list.ids },
    featureIds,
  } as Parameters<
    typeof workspaceListCommandController.applyMembershipCommand
  >[1]);
}

function createSavedList(title: string, ids: string[]): string {
  const id =
    "l" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  workspaceListCommandController.applyCreateCommand(`New list “${title}”`, {
    type: "list.create",
    id,
    title,
    featureIds: ids,
  });
  return id;
}

export function wsDeleteList(
  id: string,
  title: string,
  afterDelete?: () => void,
): void {
  workspaceListCommandController.applyDeleteCommand(
    `Delete the list “${title}”`,
    { type: "list.delete", listId: id },
    afterDelete,
  );
}

export function wsMoveTo(
  label: string,
  list: WorkspaceListView,
  ids: string[],
  pos: number,
): void {
  if (!canAct()) return;
  workspaceListCommandController.applyMoveCommand(
    label,
    {
      type: "list.moveMembers",
      list: { id: list.id, kind: list.kind, ids: list.ids },
      featureIds: ids,
      position: pos,
    } as Parameters<typeof workspaceListCommandController.applyMoveCommand>[1],
    (didMove) => {
      if (!didMove) {
        toast(`Only features already in “${list.t}” can be ordered there.`);
      }
    },
  );
}

export function toTop(ids: string[]): void {
  if (!ids.length || !canAct()) return;
  const plan = workspaceCommandController.planQueueCommand({
    type: "moveToTop",
    featureIds: ids,
  });
  workspaceCommandController.applyQueuePlan(
    `Move ${wsCount(plan.featureIds.length)} to the top of the queue`,
    plan,
  );
  toast(
    plan.featureIds.length === 1
      ? `“${BYID[plan.featureIds[0]!]?.name || plan.featureIds[0]}” is first in your queue`
      : `${plural(plan.featureIds.length, "feature")} lead your queue`,
  );
}

export function toQueueEnd(ids: string[]): void {
  const plan = workspaceCommandController.planQueueCommand({
    type: "addToEnd",
    featureIds: ids,
  });
  if (!plan.featureIds.length || !canAct()) return;
  workspaceCommandController.applyQueuePlan(
    `Add ${wsCount(plan.featureIds.length)} to the end of the queue`,
    plan,
  );
}

export function moveInQueue(id: string, direction: -1 | 1): void {
  const plan = workspaceCommandController.planQueueCommand({
    type: "move",
    featureId: id,
    direction,
  });
  if (!plan.featureIds.length || !canAct()) return;
  workspaceCommandController.applyQueuePlan(
    `Move “${BYID[id]?.name || id}” ${direction < 0 ? "up" : "down"} in the queue`,
    plan,
  );
}

export function placeBefore(id: string, beforeId: string): void {
  if (!canAct() || id === beforeId) return;
  const plan = workspaceCommandController.planQueueCommand({
    type: "placeBefore",
    featureId: id,
    beforeId,
  });
  workspaceCommandController.applyQueuePlan(
    `Move “${BYID[id]?.name || id}” in the queue`,
    plan,
  );
}

export function dropFromQueue(ids: string[]): void {
  if (!canAct()) return;
  const plan = workspaceCommandController.planQueueCommand({
    type: "remove",
    featureIds: ids,
  });
  const count = Object.keys(plan.ranks).length;
  if (!count) return;
  workspaceCommandController.applyQueuePlan(
    `Remove ${wsCount(count)} from the queue`,
    plan,
  );
}

export function newList(title: string, ids: string[]): void {
  if (!title || !ids.length || !canAct()) return;
  createSavedList(title, ids);
  toast(`List “${title}” saved: ${plural(ids.length, "feature")}`);
}

export function addToList(listId: string, ids: string[]): void {
  if (!ids.length || !canAct()) return;
  const l = myLists().find((item) => item.id === listId);
  if (!l) return;
  wsListMembership(
    `Add ${wsCount(ids.length)} to “${l.title}”`,
    "list.addMembers",
    { id: l.id, kind: "mine", ids: l.ids || [] },
    ids,
  );
  toast(`${plural(ids.length, "feature")} added to “${l.title}”`);
}

export function setCond(ids: string[], v: string): void {
  if (!ids.length || !canAct()) return;
  wsFeatureCommand(T(`Set condition for ${wsCount(ids.length)}`), {
    type: "feature.setCondition",
    featureIds: ids,
    condition: v,
    ...(v === "approved" ? { approvedAt: new Date().toISOString() } : {}),
  });
  toast(
    v
      ? `${T(plural(ids.length, "feature"))}: ${T(CONDK[v]?.t || v)}`
      : `${T(plural(ids.length, "feature"))}: ${T("condition from the map again")}`,
  );
}

export function setPrio(ids: string[], v: string): void {
  if (!ids.length || !canAct()) return;
  wsFeatureCommand(T(`Set priority for ${wsCount(ids.length)}`), {
    type: "feature.setPriority",
    featureIds: ids,
    priority: v,
  });
  toast(
    `${T(plural(ids.length, "feature"))}: ${T(v ? PRI[v]?.t || v : "no priority")}`,
  );
}

export function setPhase(ids: string[], v: string): void {
  if (!ids.length || !canAct()) return;
  const target = PH[v];
  wsFeatureCommand(
    `Move ${wsCount(ids.length)} to ${target ? target.t : "the original phase"}`,
    { type: "feature.moveToPhase", featureIds: ids, phaseId: v },
  );
  toast(`${plural(ids.length, "feature")} → ${target ? target.t : v}`);
}

export function linkTo(a: string, b: string, kind: string): void {
  if (!a || !b || a === b || !canAct()) return;
  const an = BYID[a]?.name || a;
  const bn = BYID[b]?.name || b;
  wsFeatureCommand(`Link “${an}” and “${bn}”`, {
    type: "relationship.set",
    featureIds: [a],
    targetId: b,
    relationshipKind: kind,
  });
  toast(`“${an}” ${kind === "needs" ? "needs" : "is related to"} “${bn}”`);
}

export function unlinkPair(a: string, b: string): void {
  wsFeatureCommand("Remove a link", {
    type: "relationship.removePair",
    featureIds: [a, b],
  });
}

export function unlink(a: string, b: string): void {
  if (!canAct()) return;
  unlinkPair(a, b);
}

export function wsSetStatus(ids: string[], k: string): void {
  const condition = k ? WS_COND[k] || "" : "";
  wsFeatureCommand(
    `${k ? WSTK[k]?.t || k : "Status from the map"} · ${wsCount(ids.length)}`,
    {
      type: "feature.setCondition",
      featureIds: ids,
      condition,
      ...(condition === "approved"
        ? { approvedAt: new Date().toISOString() }
        : {}),
    },
  );
}

export function wsSetPrio(ids: string[], v: string): void {
  wsFeatureCommand(
    `${v ? PRI[v]?.t || v : "No priority"} · ${wsCount(ids.length)}`,
    { type: "feature.setPriority", featureIds: ids, priority: v },
  );
}

export function wsSetPhase(ids: string[], phase: string): void {
  wsFeatureCommand(`${PH[phase]?.t || phase} · ${wsCount(ids.length)}`, {
    type: "feature.moveToPhase",
    featureIds: ids,
    phaseId: phase,
  });
}

export function wsAddTo(list: WorkspaceListView, ids: string[]): void {
  wsListMembership(
    `Add ${wsCount(ids.length)} to “${list.t}”`,
    "list.addMembers",
    list,
    ids,
  );
}

export function wsRemoveFrom(list: WorkspaceListView, ids: string[]): void {
  wsListMembership(
    `Remove ${wsCount(ids.length)} from “${list.t}”`,
    "list.removeMembers",
    list,
    ids,
  );
}

function activeOrQueueList() {
  return wsList(rtGetWsActiveListId()) || wsList("smart:queue");
}

function createIdeas(
  label: string,
  ids: readonly string[],
  kind: string,
  text: string,
): void {
  const createdAt = new Date().toISOString();
  workspaceCommandController.applyIdeaCommand(label, {
    type: "idea.create",
    entries: ids.map((featureId) => ({
      id: newId(),
      featureId,
      kind,
      text,
      createdAt,
    })),
  });
}

export function wsMove(ids: string[], pos: number): void {
  const L = activeOrQueueList();
  if (L)
    wsMoveTo(`Move ${wsCount(ids.length)} to #${pos} in “${L.t}”`, L, ids, pos);
}

export function wsNudge(id: string, d: -1 | 1): void {
  const L = activeOrQueueList();
  if (!L) return;
  const i = L.ids.indexOf(id);
  if (i < 0) {
    wsMove([id], d < 0 ? 1 : L.ids.length + 1);
    return;
  }
  if (i + d < 0 || i + d >= L.ids.length) return;
  wsMoveTo(
    `Move “${BYID[id]?.name || id}” ${d < 0 ? "up" : "down"} in “${L.t}”`,
    L,
    [id],
    i + d + 1,
  );
}

export function wsNewList(title: string, ids: string[]): void {
  rtSetWsActiveListId(createSavedList(title, ids));
}

export function wsNote(ids: string[], text: string): void {
  wsFeatureCommand(`Note on ${wsCount(ids.length)}`, {
    type: "feature.appendNote",
    featureIds: ids,
    text,
  });
}

export function wsComment(ids: string[], kind: string, text: string): void {
  if (!canAct()) return;
  createIdeas(
    `${(IK[kind] || IK.idea!).t} on ${wsCount(ids.length)}`,
    ids,
    kind,
    text,
  );
}

export function wsLink(a: string, b: string, kind: string): void {
  const an = BYID[a]?.name || a;
  const bn = BYID[b]?.name || b;
  wsFeatureCommand(
    kind === "needs" ? `“${an}” needs “${bn}”` : `Link “${an}” and “${bn}”`,
    {
      type: "relationship.set",
      featureIds: [a],
      targetId: b,
      relationshipKind: kind,
    },
  );
}

export function addIdea(featureId: string, kind: string, text: string): void {
  if (text) createIdeas("Add idea", [featureId], kind, text);
}

export function removeIdea(id: string): void {
  workspaceCommandController.applyIdeaCommand("Delete idea", {
    type: "idea.delete",
    id,
  });
}

export function setIdeaDone(id: string, done: boolean): void {
  workspaceCommandController.applyIdeaCommand(
    done ? "Mark idea done" : "Reopen idea",
    { type: "idea.setDone", id, done },
  );
}

function forVariant(
  id: string,
  label: (r: AppFeatureRow) => string,
  command: Parameters<typeof workspaceCommandController.applyVariantCommand>[1],
): void {
  const r = BYID[id];
  if (r) wsVariantCommand(label(r), command);
}

export function chooseVariant(id: string, name: string): void {
  forVariant(id, (r) => `Choose ${vTitle(id, name)} for ${r.name}`, {
    type: "variant.choose",
    featureId: id,
    variantName: name,
  });
}

export function rejectVariant(id: string, name: string): void {
  forVariant(
    id,
    (r) =>
      `${choiceOf(id).rejected.includes(name) ? "Restore" : "Reject"} ${vTitle(id, name)} for ${r.name}`,
    {
      type: "variant.toggleRejection",
      featureId: id,
      variantName: name,
    },
  );
}

export function clearVariantChoice(id: string): void {
  forVariant(id, (r) => `Clear the choice for ${r.name}`, {
    type: "variant.clear",
    featureId: id,
  });
}

export function saveVariantWhy(id: string, why: string): void {
  forVariant(id, (r) => `Update the rationale for ${r.name}`, {
    type: "variant.setWhy",
    featureId: id,
    why,
  });
}

export function setDecisionStatus(
  item: PlanDecision,
  kind: "dec" | "conf",
  v: string,
): void {
  if (v && v !== "open")
    panelDisclosureState.markTextAreaOpen("dec:" + item.id);
  const status = v === "decided" || v === "resolved" ? v : "open";
  workspaceCommandController.applyReviewCommand(
    `Update status of “${item.question || item.title || item.id}”`,
    kind === "dec"
      ? {
          type: "review.setQuestionStatus",
          id: item.id,
          status: status === "decided" ? "decided" : "open",
        }
      : {
          type: "review.setConflictStatus",
          id: item.id,
          status: status === "resolved" ? "resolved" : "open",
        },
  );
}

/** Answers with what the plan recommends; an answer already written is never replaced. */
export function acceptRecommendation(
  item: PlanDecision,
  kind: "dec" | "conf",
): void {
  const text = item.default || item.resolution;
  if (!text || PM.dec[item.id]?.text) return;
  panelDisclosureState.markTextAreaOpen("dec:" + item.id);
  workspaceCommandController.applyReviewCommand(
    `Update status of “${item.question || item.title || item.id}”`,
    {
      type: "review.setDecisionText",
      id: item.id,
      status: kind === "dec" ? "decided" : "resolved",
      text,
    },
  );
}

export function saveDecisionNote(item: PlanDecision, text: string): boolean {
  if (!PM.canWrite) return false;
  workspaceCommandController.applyReviewCommand(
    `Update note on “${item.question || item.title || item.id}”`,
    { type: "review.setDecisionText", id: item.id, text },
  );
  return true;
}

export function setSuggestionCall(item: PlanSuggestion, v: string): void {
  const status: "" | "accepted" | "later" | "rejected" =
    v === "accepted" || v === "later" || v === "rejected" ? v : "";
  workspaceCommandController.applyReviewCommand(
    `Set suggestion “${item.title}” to ${status || "waiting"}`,
    { type: "review.setSuggestionStatus", id: item.id, status },
  );
}

export function needSelect(): void {
  toast("Select a feature first: click it, or Shift-click several.");
}

export function handleShiftDigitPriority(
  e: KeyboardEvent,
  tg: string[],
  applyPriority: (ids: string[], priority: string) => void,
): boolean {
  const real = PRIO.filter((p) => p.k);
  const d = Number(e.code.slice(5));
  if (d > real.length) return false;
  e.preventDefault();
  if (!tg.length) {
    needSelect();
    return true;
  }
  applyPriority(tg, d ? real[d - 1]!.k : "");
  return true;
}

export function buildPrioMenuItems(
  tg: string[],
  pick: (fn: () => void) => () => void,
  apply: (ids: string[], priority: string) => void,
) {
  return PRIO.map((p, i) => ({
    label: p.k ? p.t : "No priority",
    shortcut: "⇧" + (p.k ? i + 1 : 0),
    onSelect: pick(() => apply(tg, p.k)),
  }));
}

export function buildPhaseMenuItems(
  tg: string[],
  pick: (fn: () => void) => () => void,
  apply: (ids: string[], phase: string) => void,
) {
  return PHASES.map((p) => ({
    label: p.t + (p.s ? " · " + p.s : ""),
    onSelect: pick(() => apply(tg, p.k)),
  }));
}

export function buildPairLinkItems(
  tg: string[],
  pick: (fn: () => void) => () => void,
  apply: (a: string, b: string, kind: string) => void,
) {
  const a = BYID[tg[0]!]?.name || tg[0]!;
  const b = BYID[tg[1]!]?.name || tg[1]!;
  return [
    {
      label: `${a} needs ${b}`,
      onSelect: pick(() => apply(tg[0]!, tg[1]!, "needs")),
    },
    {
      label: `${b} needs ${a}`,
      onSelect: pick(() => apply(tg[1]!, tg[0]!, "needs")),
    },
    {
      label: "They are related",
      onSelect: pick(() => apply(tg[0]!, tg[1]!, "related")),
    },
  ];
}

export function basePeekProps(
  r: AppFeatureRow,
  prefix: string,
  extra: Record<string, unknown>,
) {
  const p = effPhase(r);
  const b = blockersOf(r) || [];
  const row = featureTableRow(r);
  const pv = prio(r);
  return {
    id: r.id,
    name: r.name,
    crumb: `${T(r.area)} · ${T(PH[p] ? PH[p]!.t : p)}`,
    desc: r.desc || "",
    prio: pv,
    prioLabel: priorityLabel(pv),
    prios: PRIO,
    status: row.status,
    design: row.design,
    bound: !!(r.bound && hasFB),
    outdatedApproval: approvalOutdated(r),
    waitingOn: formatWaitingOn(b) || null,
    note: pmF(r.id).note || "",
    noteOpen: !!st.openTA[prefix + ":" + r.id],
    canWrite: !!PM.canWrite,
    onPrio: (value: string) => {
      wsFeatureCommand(`Set priority for “${r.name}”`, {
        type: "feature.setPriority",
        featureIds: [r.id],
        priority: value,
      });
    },
    onDesign: () => FB?.open(r.id),
    onNoteOpen: () => {
      panelDisclosureState.markTextAreaOpen(`${prefix}:${r.id}`);
    },
    onNoteSave: (text: string) => {
      if (!PM.canWrite) return false;
      wsFeatureCommand(`Note on “${r.name}”`, {
        type: "feature.setNote",
        featureIds: [r.id],
        note: text,
      });
      return true;
    },
    onDetails: () => rtOpenDrawer(r.id, true),
    t: T,
    ...extra,
  };
}

export function initCommands(): void {
  const FMS = fmState();
  historyStore = FMS.createWorkspaceHistory();
  workspaceHistoryController = FMS.createWorkspaceHistoryController({
    history: historyStore,
    canAct,
    isWorkspaceActive: () => st.view === "features" && st.mode === "ws",
    getDocument: (kind, id) => {
      const bucket = PM[kind as keyof typeof PM] as
        | Record<string, unknown>
        | undefined;
      return bucket?.[id] as ReturnType<
        Parameters<
          typeof FMS.createWorkspaceHistoryController
        >[0]["getDocument"]
      >;
    },
    write: (change) => {
      rtWrite(
        change.kind,
        change.id,
        change.patch as Record<string, unknown>,
        change.remove,
      );
    },
    onConflict: (conflict, direction, label) => {
      const name = BYID[conflict.id]?.name || conflict.id;
      toast(`Can't ${direction} “${label}”: “${name}” has changed since then.`);
    },
    notify: (direction, label) => {
      toast((direction === "undo" ? "Undone: " : "Redone: ") + label);
    },
    render: rtRenderWork,
  });

  workspaceCommandController = FMS.createWorkspaceCommandController({
    history: workspaceHistoryController,
    getFeature: (id) => {
      const r = BYID[id];
      if (!r) return undefined;
      const pm = pmF(id);
      return {
        kind: r.kind,
        phase: r.phase,
        note: pm.note,
        links: pm.links,
      } as ReturnType<
        Parameters<typeof FMS.createWorkspaceCommandController>[0]["getFeature"]
      >;
    },
    getVariantFeature: (id) => {
      const r = BYID[id];
      return r
        ? { kind: r.kind, variants: variantsOf(id), choice: choiceOf(id) }
        : undefined;
    },
    isFeature: isFeat,
    isSuggestion: (id) => SUG.some((s) => s.id === id),
    isDecision: (id) =>
      DEC.some((d) => d.id === id) || CONF.some((c) => c.id === id),
    isFlow: (id) => !!FLOWBY[id],
    getIdea: (id) =>
      PM.idea[id] as ReturnType<
        Parameters<typeof FMS.createWorkspaceCommandController>[0]["getIdea"]
      >,
    getQueueContext: (command) => ({
      queueIds: command.type === "remove" ? [] : queue().map((r) => r.id),
      navigationIds: st.nav,
      rankOf,
    }),
    planQueueRankChanges: (...args) => fmCore().planQueueRankChanges(...args),
  });

  workspaceListCommandController = FMS.createWorkspaceListCommandController({
    history: workspaceHistoryController,
    getList: (id) =>
      PM.list[id] as ReturnType<
        Parameters<
          typeof FMS.createWorkspaceListCommandController
        >[0]["getList"]
      >,
    getMoveContext: () => ({
      navigationIds: st.nav,
      featureRank: (id) => (isFeat(id) ? rankOf(id) : undefined),
    }),
    getMembershipContext: () => ({
      queueIds: queue().map((r) => r.id),
      navigationIds: st.nav,
      featureRank: (id) => (isFeat(id) ? rankOf(id) : undefined),
    }),
  });
}

// Keep COND referenced cleanly via re-export consumers if needed.
export { COND };
