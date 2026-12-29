// Feature detail drawer, still preview slot, feature note drafts, variants block, and Claude/agent workspace tab.
import { answerStanding, earlierAnswer } from "./app-answer";
import { whereBuilt } from "./app-code";
import {
  acceptDesignMatch,
  addIdea,
  chooseVariant,
  clearVariantChoice,
  rejectVariant,
  removeIdea,
  saveVariantWhy,
  setCond,
  setIdeaDone,
  setSuggestionCall,
  unlinkPair,
  wsFeatureCommand,
} from "./commands";
import {
  byId,
  copyText,
  dict,
  el,
  fmtDate,
  plural,
  replaceHash,
  T,
  toast,
} from "./dom";
import { fmCore, fmState, panelWindow, type AppFeatureRow } from "./globals";
import { createBag } from "./islands";
import {
  agentTaskController,
  currentAvailabilityToken,
  nextAvailabilityToken,
} from "./pm-sync";
import {
  APPD,
  appRec,
  appShown,
  APPV,
  pageCode,
  progressOf,
  BMAP,
  boardName,
  boardTitleOf,
  BYID,
  CHECK_T,
  checkLine,
  checkOf,
  DRIFT,
  evBoardName,
  EVID,
  FB,
  FBD,
  FLOW_ST,
  flowsOf,
  GONE,
  hasFB,
  IDEA_KINDS,
  IK,
  ISSUES,
  P,
  PARITY,
  PH,
  PHASES,
  phCls,
  phShort,
  PLATS,
  PRESETS,
  PRI,
  PRIO,
  PROJECT,
  READY_TEXT,
  SELF_URL,
  STAT,
  SUG,
  VARIANT_PRESET,
  WORDS,
} from "./project-data";
import {
  rtRenderWork,
  rtShowDecision,
  rtShowFlow,
  rtShowSuggestion,
  rtViewHash,
} from "./runtime";
import {
  approvalOutdated,
  blockersOf,
  openWorkOf,
  choiceOf,
  connectionsOf,
  decisionReviewState,
  designChangedAt,
  effPhase,
  featureChips,
  featureContext,
  flowState,
  ideasOf,
  NEWS,
  panelQuerySource,
  phaseDisplay,
  pmF,
  prio,
  priorityLabel,
  projectHeals,
  roNoteText,
  statusTitle,
  suggStatus,
  variantsOf,
  vState,
  vTitle,
  settledLine,
  whoLineText,
  type HealProposalInput,
} from "./selectors";
import { panelAssistantState, panelDisclosureState, PM, st } from "./ui-state";
import { WS } from "./workspace/session";

const APPK: Record<string, string> = {
  code: "Code names it",
  test: "A test names it",
  label: "Shows its label",
  bound: "Shows the design's words",
  phrase: "Shows matching words",
  term: "Mentions",
  ui: "On a built-app screen",
};

interface NoteDraft {
  value: string;
  dirty: boolean;
  timer: ReturnType<typeof setTimeout> | undefined;
  save: (value: string) => void;
}

interface BindingRecord {
  canvas: string;
  board: string;
  order: number;
  step?: number | null;
  label?: string;
  tag?: string;
  variant?: string;
}

let drawer!: HTMLElement;
const drawerBag = createBag();
const decisionVariantBag = createBag();
const featureNoteDrafts = dict<NoteDraft>();
const workspaceDraftsByFeature = dict<{
  idea: string;
  ask: string;
  handoff: string;
}>();
const workspaceDeleteConfirmationsByFeature = dict<string>();

const PV: {
  el: HTMLDivElement | null;
  id: string;
  h: { destroy: () => void } | null;
  slot: HTMLElement | null;
} = { el: null, id: "", h: null, slot: null };

function featureNoteDraft(
  id: string,
  persistedValue: string | undefined,
  save: (value: string) => void,
): NoteDraft {
  let draft = featureNoteDrafts[id];
  if (!draft) {
    draft = {
      value: persistedValue || "",
      dirty: false,
      timer: undefined,
      save,
    };
    featureNoteDrafts[id] = draft;
  }
  if (!draft.dirty) draft.value = persistedValue || "";
  draft.save = save;
  return draft;
}

function flushFeatureNoteDraft(id: string) {
  const draft = featureNoteDrafts[id];
  if (!draft || !draft.dirty) return;
  draft.dirty = false;
  clearTimeout(draft.timer);
  draft.timer = undefined;
  draft.save(draft.value.trim());
}

function updateFeatureNoteDraft(
  id: string,
  value: string,
  save: (value: string) => void,
) {
  const draft = featureNoteDraft(id, "", save);
  draft.value = value;
  draft.dirty = true;
  clearTimeout(draft.timer);
  draft.timer = setTimeout(() => flushFeatureNoteDraft(id), 900);
}

function clearWorkspaceDeleteConfirmation(id: string) {
  if (id) delete workspaceDeleteConfirmationsByFeature[id];
}

function workspaceDraftsFor(id: string) {
  if (!workspaceDraftsByFeature[id]) {
    workspaceDraftsByFeature[id] = { idea: "", ask: "", handoff: "" };
  }
  return workspaceDraftsByFeature[id]!;
}

function setWorkspaceDraft(
  id: string,
  field: "idea" | "ask" | "handoff",
  value: string,
) {
  workspaceDraftsFor(id)[field] = value;
}

function placePreview() {
  if (!PV.el) {
    PV.el = el("div", { class: "dr-prev" });
    drawer.appendChild(PV.el);
  }
  const id = PV.slot && hasFB && FB?.preview ? st.drawer : "";
  if (id !== PV.id) {
    if (PV.h) PV.h.destroy();
    PV.h = null;
    PV.id = id;
    if (id && FB?.preview) {
      PV.h = FB.preview(id, PV.el, { height: 220 }) || null;
    }
  }
  PV.el.hidden = !PV.slot || !PV.h;
  if (PV.el.hidden || !PV.slot) return;
  const d = drawer.getBoundingClientRect();
  const q = PV.slot.getBoundingClientRect();
  PV.el.style.top = q.top - d.top + drawer.scrollTop - drawer.clientTop + "px";
  PV.el.style.left = q.left - d.left - drawer.clientLeft + "px";
  PV.el.style.width = q.width + "px";
}

function drawerSlot(parent: Element) {
  const slot = el("div", { "data-drawer-slot": "", "data-i18n-skip": "" });
  parent.appendChild(slot);
  return slot;
}

function drawerDetailsProps(r: AppFeatureRow) {
  const statusQuality = !!(r.quality && r.status === "none");
  const statusMeta = STAT[r.status]!;
  const rec = pmF(r.id);
  const parity = PARITY[r.id];
  const pv = prio(r);
  const platChecks = PLATS.map((platform) => {
    const check = checkOf(r.id, platform.k);
    return {
      platform: platform.t,
      state: check ? check.v : "none",
      marker: check ? CHECK_T[check.v]?.m || "—" : "—",
      line: checkLine(platform, check),
      run: check?.run,
    };
  });
  const setConfirmed = (confirmed: boolean) =>
    wsFeatureCommand(`${confirmed ? "Confirm" : "Unconfirm"} “${r.name}”`, {
      type: "feature.setConfirmation",
      featureIds: [r.id],
      confirmed,
      confirmedBy: confirmed ? PM.uid || null : null,
      confirmedAt: confirmed ? new Date().toISOString() : null,
    });
  return {
    featureId: r.id,
    featureName: r.name,
    phase: phaseDisplay(r),
    status: {
      className: statusQuality ? "quality" : r.status,
      label: statusQuality ? "Quality" : statusMeta.t,
      title: statusTitle(r),
      platforms: platChecks.map((c) => ({
        name: c.platform,
        state: c.state,
        marker: c.marker,
        title: c.line,
      })),
      gap: r.gap
        ? {
            title: (WORDS.liveNote || "") + r.pnote,
            label: "Gap: " + r.pnote,
          }
        : null,
    },
    priority: pv ? { className: pv, label: priorityLabel(pv) } : null,
    description: r.desc,
    provenance: {
      confirmed: !!rec.confirmed,
      source: r.statusFrom || "the feature list",
      draftSource: r.src || "the project's materials",
      confirmedBy:
        rec.confirmedBy && PM.names[rec.confirmedBy]
          ? PM.names[rec.confirmedBy]
          : "",
      confirmedAt: rec.confirmedAt ? fmtDate(rec.confirmedAt) : "",
    },
    checks: platChecks.map((c) => ({
      platform: c.platform,
      state: c.state,
      marker: c.marker,
      detail:
        c.line.slice(c.platform.length + 2) + (c.run ? ` (${c.run})` : ""),
    })),
    parity: parity
      ? {
          state: parity.state === "different" ? "different" : "same",
          note: parity.note || "",
          reference: parity.ref || "",
        }
      : null,
    issues: (ISSUES[r.id] || []).map((issue) => ({
      number: issue.number,
      title: issue.title,
      state: issue.state === "open" ? "open" : "closed",
      url: issue.url || null,
    })),
    canWrite: !!PM.canWrite,
    onConfirm: () => setConfirmed(true),
    onUndoConfirmation: () => setConfirmed(false),
    t: T,
  };
}

export function unmountDecisionVariantIslands(): void {
  decisionVariantBag.clear();
}

export function variantBlock(r: AppFeatureRow, ctx: "dr" | "dv"): HTMLElement {
  const vs = variantsOf(r.id);
  const c = choiceOf(r.id);
  const gone = GONE[r.id] || [];
  const variantHost = el("div", { "data-i18n-skip": "" });
  const block = el("div", { class: "vblock" }, [variantHost]);
  const gRej = gone.filter((n) => vState(r.id, n) === "rejected");
  const gOpen = gone.filter((n) => vState(r.id, n) !== "rejected");
  const bag = ctx === "dr" ? drawerBag : decisionVariantBag;
  bag.mount("mountFeatureVariants", variantHost, {
    featureId: r.id,
    context: ctx,
    rows: vs.map((v) => ({
      name: v.name,
      title: v.title,
      description:
        v.boards.map(boardTitleOf).join(", ") +
        " · " +
        T(plural(v.count, "element")) +
        (v.steps ? " · " + T(plural(v.steps, "step")) : "") +
        (gone.includes(v.name) ? " · " + T("no longer on the design") : ""),
      state: vState(r.id, v.name),
      explicitlyRejected: c.rejected.includes(v.name),
      hasSteps: !!v.steps,
    })),
    chosenVariantName: c.chosen || "",
    canClearChoice: !!(c.chosen || c.rejected.length),
    canWrite: !!PM.canWrite,
    whyNote: {
      value: c.why || "",
      open: !!st.openTA["vari:" + r.id],
      featureName: r.name,
      onOpen: () => panelDisclosureState.markTextAreaOpen("vari:" + r.id),
      onSave: (v: string) => {
        if (!PM.canWrite) return false;
        saveVariantWhy(r.id, v);
        return true;
      },
    },
    statusLine: c.file
      ? "Recorded in the bindings" +
        (c.chosen ? `: ${vTitle(r.id, c.chosen)} chosen.` : ".")
      : whoLineText(PM.vari[r.id], c.chosen ? "Chosen" : "Changed"),
    goneRejected: gRej.length
      ? `${gRej.map((n) => vTitle(r.id, n)).join(", ")} left the design, as decided; its rules can be cleared (bind.mjs variants --prune).`
      : null,
    goneOpen: gOpen.length
      ? `${gOpen.map((n) => vTitle(r.id, n)).join(", ")}. Choose another way, or ask Claude to bind it again.`
      : null,
    readOnlyMessage: roNoteText(),
    onOpenVariant: (name: string) => FB?.open(r.id, { variant: name }),
    onChooseVariant: (name: string) => {
      chooseVariant(r.id, name);
      toast(`${r.name}: ${vTitle(r.id, name)} chosen`);
    },
    onToggleRejection: (name: string) => rejectVariant(r.id, name),
    onCompare: () => FB?.open(r.id, { compare: true }),
    onClearChoice: () => clearVariantChoice(r.id),
    t: T,
  });
  return block;
}

function presetsFor(r: AppFeatureRow) {
  return variantsOf(r.id).length > 1
    ? [...PRESETS, VARIANT_PRESET]
    : [...PRESETS];
}

function assistantFeatureState(id: string) {
  return panelAssistantState.getFeature(id);
}

async function askClaude(
  r: AppFeatureRow,
  q: string,
  preset?: { t: string; kind: string },
) {
  const w = assistantFeatureState(r.id);
  if (!q || w.busy || !PM.sample) return;
  panelAssistantState.beginAnswer(
    r.id,
    preset ? preset.t : q,
    preset ? preset.kind : "idea",
  );
  renderDrawer();
  try {
    const prompt =
      featureContext(r) +
      "\n\nThe product manager asks: " +
      q +
      "\n\nAnswer for a product manager in plain text: short and concrete, a list where it helps, at most about 250 words. Keep to the product rules above." +
      (PROJECT.askRules ? " " + PROJECT.askRules : "");
    const messages = [{ role: "user" as const, content: prompt }];
    const onText = (u: { text: string }) =>
      panelAssistantState.setAnswer(r.id, u.text);
    const islands = panelWindow.FeatureMapIslands;
    let res: { text?: string } | undefined;
    if (islands && typeof islands.createPanelQueryTools === "function") {
      try {
        res = await PM.sample(messages, {
          onText,
          tools: islands.createPanelQueryTools(
            panelQuerySource as unknown as Parameters<
              typeof islands.createPanelQueryTools
            >[0],
          ),
        });
      } catch (toolError) {
        const code = (toolError as { code?: string } | null)?.code || "";
        if (
          !["invalid_request", "unsupported_tools", "unsupported"].includes(
            code,
          )
        ) {
          throw toolError;
        }
        res = await PM.sample(messages, { onText });
      }
    } else {
      res = await PM.sample(messages, { onText });
    }
    const answer = (res && res.text) || assistantFeatureState(r.id).answer;
    panelAssistantState.completeAnswer(r.id, answer);
  } catch (e) {
    const err = e as { code?: string; text?: string } | null;
    const error =
      err && err.code === "not_granted"
        ? "Asking Claude is turned off for this page."
        : err && err.code === "rate_limited"
          ? "Claude is busy. Try again in a minute."
          : "Claude did not answer. Try again.";
    panelAssistantState.failAnswer(
      r.id,
      error,
      err && err.text ? err.text : undefined,
    );
  }
  if (st.drawer === r.id) renderDrawer();
}

async function handToAgent(r: AppFeatureRow, draft: string) {
  const w = assistantFeatureState(r.id);
  const taskPort = PM.agentTasks;
  const text = draft.trim();
  if (!text || !taskPort || w.sending) return;
  panelAssistantState.beginSend(r.id);
  try {
    const submitted = await agentTaskController.submit(
      fmState().createFeatureTaskRequest(
        drawer.querySelector(".dr-title") || drawer,
        r,
        SELF_URL,
        text,
        featureContext(r),
        ideasOf(r.id),
      ),
    );
    setWorkspaceDraft(r.id, "handoff", "");
    panelAssistantState.completeSend(r.id, new Date().toISOString());
    panelAssistantState.setTaskNotice(r.id, `Task ${submitted.id} saved.`);
    addIdea(r.id, "sent", text);
  } catch (e) {
    const code = (e as { code?: string } | null)?.code;
    const error =
      code === "authorization_required"
        ? "Not sent: allow this page to submit tasks, then send again. Your text is kept."
        : code === "temporarily_unavailable"
          ? "Not sent: the task destination is temporarily unavailable. Your text is kept."
          : code === "permission_denied"
            ? "You can't submit tasks through this destination. Your text is kept."
            : "Not sent. Your text is kept; try again.";
    panelAssistantState.failSend(r.id, error);
  }
  if (st.drawer === r.id) renderDrawer();
}

async function cancelAgentTask(r: AppFeatureRow, id: string) {
  try {
    await agentTaskController.cancel(id);
    panelAssistantState.setTaskNotice(r.id, "Task marked as cancelled.");
  } catch {
    panelAssistantState.setTaskNotice(
      r.id,
      "The task could not be marked as cancelled. Try again.",
    );
  }
  if (st.drawer === r.id) renderDrawer();
}

function refreshAgentTaskAvailability(r: AppFeatureRow) {
  const taskPort = PM.agentTasks;
  if (!taskPort) return;
  const check = nextAvailabilityToken();
  const apply = (status: string) => {
    if (PM.agentTasks !== taskPort || currentAvailabilityToken() !== check) {
      return;
    }
    if (assistantFeatureState(r.id).can !== status) {
      panelAssistantState.setPermissionStatus(r.id, status);
      if (
        st.drawer === r.id &&
        st.drTab === "work" &&
        !drawer.querySelector("[data-feature-workspace]")
      ) {
        renderDrawer();
      }
    }
  };
  taskPort.availability().then(
    (availability) => {
      apply(
        !PM.canWrite
          ? "Task tracking requires edit access."
          : availability || "available",
      );
    },
    () => apply("Sending is not available in this view."),
  );
}

function renderWorkspace(r: AppFeatureRow) {
  const host = el("div", {
    "data-feature-workspace": "",
    "data-i18n-skip": "",
  });
  const drafts = workspaceDraftsFor(r.id);
  const kindLabels: Record<string, string> = {};
  for (const kind of Object.keys(IK)) kindLabels[kind] = IK[kind]!.t;
  drawer.appendChild(host);
  const proposalsById = dict<{
    id: string;
    kind: string;
    title: string;
    status: string;
    proposedBy?: string;
    taskId?: string;
  }>();
  for (const s of SUG) {
    proposalsById[s.id] = {
      id: s.id,
      kind: s.kind || "improve",
      title: s.title,
      status: suggStatus(s.id) || "pending",
      proposedBy: s.proposedBy,
      taskId: s.taskId,
    } as (typeof proposalsById)[string];
  }

  if (
    drawerBag.mount("mountFeatureWorkspace", host, {
      featureId: r.id,
      featureName: r.name,
      confirmDeleteIdeaId: workspaceDeleteConfirmationsByFeature[r.id] || "",
      ideas: ideasOf(r.id).map((idea) => ({
        id: idea.id,
        kind: idea.kind,
        text: idea.text,
        by: idea.by || null,
        created: idea.created || idea.at || null,
        at: idea.at || null,
        done: !!idea.done,
      })),
      tasks: fmState().featureTaskHistory(
        PM.task as unknown as Parameters<
          ReturnType<typeof fmState>["featureTaskHistory"]
        >[0],
        r.id,
      ),
      proposalsById,
      canWrite: !!PM.canWrite,
      readOnlyMessage: roNoteText(true),
      mode: PM.mode,
      canAskClaude: !!PM.sample,
      kindOptions: IDEA_KINDS,
      kindLabels,
      presets: presetsFor(r),
      names: PM.names || {},
      drafts: { idea: drafts.idea, ask: drafts.ask, handoff: drafts.handoff },
      assistantStore: panelAssistantState,
      taskDestination: PM.agentTasks
        ? {
            label: PM.agentTasks.label,
            description: PM.agentTasks.description,
          }
        : null,
      t: T,
      formatDate: fmtDate,
      onDraftChange: (field: "idea" | "ask" | "handoff", value: string) =>
        setWorkspaceDraft(r.id, field, value),
      onChangeKind: (kind: string) => panelAssistantState.setKind(r.id, kind),
      onAddIdea: (kind: string, text: string) => {
        addIdea(r.id, kind, text);
        renderDrawer();
      },
      onSetIdeaDone: (id: string, done: boolean) => {
        setIdeaDone(id, done);
        renderDrawer();
      },
      onArmDeleteIdea: (id: string) => {
        workspaceDeleteConfirmationsByFeature[r.id] = id;
      },
      onDeleteIdea: (id: string) => {
        clearWorkspaceDeleteConfirmation(r.id);
        removeIdea(id);
        renderDrawer();
      },
      onAsk: (question: string, preset?: { t: string; kind: string }) => {
        void askClaude(r, question, preset);
      },
      onSaveAnswer: () => {
        const current = assistantFeatureState(r.id);
        addIdea(
          r.id,
          current.saveKind,
          (current.title && current.title !== current.answer
            ? current.title + ":\n"
            : "") + current.answer,
        );
        panelAssistantState.clearAnswer(r.id);
        renderDrawer();
      },
      onClearAnswer: () => panelAssistantState.clearAnswer(r.id),
      onSendTask: (text: string) => {
        void handToAgent(r, text);
      },
      onCancelTask: (id: string) => {
        void cancelAgentTask(r, id);
      },
      onTriageProposal: (id: string, status: string) => {
        const s = SUG.find((item) => item.id === id);
        if (s) setSuggestionCall(s, status);
      },
      onOpenProposal: rtShowSuggestion,
    })
  ) {
    refreshAgentTaskAvailability(r);
  }
}

export function markSelection(): void {
  document.querySelectorAll<HTMLElement>("tr.fr").forEach((tr) => {
    tr.setAttribute("aria-selected", String(tr.dataset.id === st.sel));
  });
  document.querySelectorAll<HTMLElement>(".rc, .ot").forEach((c) => {
    if (c.dataset.id === st.sel) c.setAttribute("aria-current", "true");
    else c.removeAttribute("aria-current");
  });
}

export function rowFocus(id: string): HTMLElement | null {
  return (
    document.querySelector<HTMLElement>(`[data-fkey="n:${id}"]`) ||
    document.querySelector<HTMLElement>(`[data-fkey="r:${id}"]`) ||
    document.querySelector<HTMLElement>(`[data-fkey="o:${id}"]`)
  );
}

export function scrollToSel(): void {
  const n =
    document.querySelector(`tr.fr[data-id="${st.sel}"]`) ||
    document.querySelector(`.rc[data-id="${st.sel}"]`) ||
    document.querySelector(`#ovView:not([hidden]) .ot[data-id="${st.sel}"]`);
  if (n) n.scrollIntoView({ block: "nearest" });
}

/**
 * Remember what holds the keyboard inside the drawer before it is rebuilt.
 * The returned function gives it back to the same control, with the cursor where it was,
 * or to the heading when that control is gone.
 */
function holdDrawerFocus(): () => void {
  const held = document.activeElement as HTMLElement | null;
  if (!held || !drawer.contains(held)) return () => {};
  const key = held.dataset.fkey;
  const text = held instanceof HTMLTextAreaElement ? held : null;
  const start = text?.selectionStart ?? 0;
  const end = text?.selectionEnd ?? 0;
  const direction = text?.selectionDirection;
  const scrollTop = text?.scrollTop ?? 0;
  return () => {
    const active = document.activeElement;
    if (active && active !== document.body) return;
    const next = key
      ? drawer.querySelector<HTMLElement>(`[data-fkey="${CSS.escape(key)}"]`)
      : null;
    next?.focus({ preventScroll: true });
    if (!next || document.activeElement !== next) {
      drawer
        .querySelector<HTMLElement>(".dr-title")
        ?.focus({ preventScroll: true });
      return;
    }
    if (text && next instanceof HTMLTextAreaElement) {
      next.setSelectionRange(start, end, direction);
      next.scrollTop = scrollTop;
    }
  };
}

export function renderDrawer(): void {
  const r = BYID[st.drawer];
  if (!r) {
    drawerBag.clear();
    drawer.hidden = true;
    return;
  }
  if (st.drTab !== "work") clearWorkspaceDeleteConfirmation(r.id);
  const restoreFocus = holdDrawerFocus();
  drawerBag.clear();
  for (const child of Array.from(drawer.childNodes)) {
    if (child !== PV.el) drawer.removeChild(child);
  }
  drawer.hidden = false;
  drawer.setAttribute("aria-label", T("Details: " + r.name));
  PV.slot = null;
  const i = st.nav.indexOf(r.id);
  const top = el("div", { class: "dr-top", "data-i18n-skip": "" });
  drawer.appendChild(top);
  drawerBag.mount("mountFeatureDrawerHeader", top, {
    area: r.area,
    featureId: r.id,
    canPrevious: i > 0,
    canNext: i >= 0 && i < st.nav.length - 1,
    t: T,
    onCopyLink: () => copyText(`${SELF_URL}#f-${r.id}`, "Link copied"),
    onPrevious: () => stepDrawer(-1),
    onNext: () => stepDrawer(1),
    onClose: closeDrawer,
  });

  if (r.kind === "add" && r.s) {
    const s = r.s;
    const p = effPhase(r);
    const sp = PH[String(s.phase || "-")];
    drawerBag.mount("mountAddFeatureDrawer", drawerSlot(drawer), {
      name: r.name,
      phaseClass: phCls(p),
      phaseText: phShort(p),
      phaseTitle: PH[p] ? PH[p]!.t + (PH[p]!.s ? " · " + PH[p]!.s : "") : p,
      statusKey: "sugg",
      statusLabel: "Suggested",
      statusTitle: null,
      problem: s.problem,
      proposal: s.proposal,
      suggestionId: s.id,
      suggestionTitle: s.title,
      status: suggStatus(s.id),
      canWrite: !!PM.canWrite,
      whoLine: settledLine(s, PM.sugg[s.id], "Set"),
      readOnlyMessage: roNoteText(),
      proposedSummary:
        "Proposed" +
        (sp ? " for " + sp.t : "") +
        (s.area ? " in " + s.area : "") +
        ". An accepted addition joins the feature list when you ask Claude to update it.",
      onSetStatus: (status: string) => setSuggestionCall(s, status),
      t: T,
    });
    placePreview();
    restoreFocus();
    return;
  }

  const detailsHost = el("div", { class: "dr-head", "data-i18n-skip": "" });
  drawer.appendChild(detailsHost);
  drawerBag.mount("mountFeatureDetails", detailsHost, drawerDetailsProps(r));

  const nIdeas = ideasOf(r.id).length;
  drawerBag.mount("mountDrawerTabs", drawerSlot(drawer), {
    activeTab: st.drTab || "overview",
    ideaCount: nIdeas,
    onSelectTab: (k: string) => {
      if (st.drTab === "work" && k !== "work") {
        clearWorkspaceDeleteConfirmation(r.id);
      }
      st.drTab = k;
      renderDrawer();
    },
    t: T,
  });
  if (st.drTab === "work") {
    renderWorkspace(r);
    placePreview();
    restoreFocus();
    return;
  }

  const rawDrawerHeals = (
    (hasFB && (FBD?.heal as HealProposalInput[] | undefined)) ||
    []
  ).filter((x) => fmCore().featureIdsFromReference(x.feature).includes(r.id));
  const drawerHeals = projectHeals(rawDrawerHeals);
  const nwr = NEWS().ids[r.id];
  const driftDetails = DRIFT[r.id]
    ? DRIFT[r.id]!.map(
        (x) =>
          (x.kind === "broken" ? "Lost: " : "May point elsewhere: ") + x.detail,
      ).join("; ")
    : null;
  const outdated = approvalOutdated(r);
  const outdatedChangedAt = outdated ? designChangedAt(r.id) : null;
  if (drawerHeals.length || driftDetails || nwr || r.pnote || outdated) {
    drawerBag.mount("mountDrawerOverviewBanners", drawerSlot(drawer), {
      heals: drawerHeals,
      outdatedApproval: outdated
        ? {
            changedAt: outdatedChangedAt ? fmtDate(outdatedChangedAt) : null,
            canWrite: !!PM.canWrite,
            onReapprove: () => setCond([r.id], "approved"),
          }
        : null,
      driftDetails,
      newsWhat: nwr ? nwr.what.join("; ") : null,
      projectNote: r.pnote
        ? {
            isGap: !!r.gap,
            prefix: r.gap ? WORDS.liveNote || "" : WORDS.canvasNote || "",
            text: r.pnote,
          }
        : null,
      onAcceptHeal: (key: string) => {
        const item = drawerHeals.find((h) => h.key === key);
        if (item) acceptDesignMatch(item);
      },
      t: T,
    });
  }

  const rec = PM.feat[r.id];
  const priorityOptions = PRIO.filter((p) => p.k);
  const onChange = (field: string, value: string) => {
    if (field === "priority") {
      wsFeatureCommand(`Set priority for “${r.name}”`, {
        type: "feature.setPriority",
        featureIds: [r.id],
        priority: value,
      });
    } else {
      wsFeatureCommand(
        `Move “${r.name}” to ${PH[value] ? PH[value]!.t : "the original phase"}`,
        { type: "feature.moveToPhase", featureIds: [r.id], phaseId: value },
      );
    }
  };
  const planControls = el("div", { class: "pmgrid" });
  const noteKey = "feat:" + r.id;
  const noteSave = (v: string) => {
    wsFeatureCommand(`Note on “${r.name}”`, {
      type: "feature.setNote",
      featureIds: [r.id],
      note: v,
    });
  };
  const noteHost = el("div");
  const noteGrid = el("div", { class: "pmgrid" }, [
    el("span", { class: "l", text: T("Note") }),
    noteHost,
  ]);
  const plan = el(
    "section",
    { class: "dr-sec", "aria-labelledby": "dr-plan" },
    [
      el("h3", { class: "eyebrow", id: "dr-plan", text: T("Your plan") }),
      planControls,
      noteGrid,
    ],
  );
  drawer.appendChild(plan);
  noteHost.setAttribute("data-i18n-skip", "");
  const noteDraft = featureNoteDraft(r.id, pmF(r.id).note, noteSave);
  drawerBag.mount("mountFeatureNoteEditor", noteHost, {
    value: noteDraft.value,
    placeholder: T("Scope, open questions, links to issues"),
    label: T("Your note on " + r.name),
    dataFkey: "ta:" + noteKey,
    canWrite: PM.canWrite,
    onChange: (value: string) => updateFeatureNoteDraft(r.id, value, noteSave),
    onBlur: () => flushFeatureNoteDraft(r.id),
  });
  planControls.setAttribute("data-i18n-skip", "");
  drawerBag.mount("mountFeaturePlanControls", planControls, {
    featureName: r.name,
    priority: prio(r),
    priorityOptions,
    phase: effPhase(r),
    phaseOptions: PHASES,
    phaseSource: r.phase,
    phaseFrom: r.phaseFrom,
    phaseInferred: !!r.inf,
    canWrite: PM.canWrite,
    onChange,
    t: T,
  });
  const built = !!blockersOf(r)?.some(fmCore().isBuiltKey);
  const blockers = openWorkOf(r);
  const RT = READY_TEXT.charAt(0).toUpperCase() + READY_TEXT.slice(1);
  const inAppText =
    { found: "Found in the app's code", branch: "Only on a branch" }[
      progressOf(r)
    ] || "Already in the app";
  const checkItems: Array<[string, string]> = [
    ...(built
      ? []
      : ([
          ["unplaced", "In a phase"],
          ["noprio", "Has a priority"],
          [
            "undesigned",
            r.quality ? "Designed: a quality, not a screen" : "Designed",
          ],
        ] as Array<[string, string]>)),
    ...(PLATS.length
      ? ([
          ["unverified", "Works on " + PLATS.map((p) => p.t).join(", ")],
        ] as Array<[string, string]>)
      : []),
    ...(variantsOf(r.id).length > 1
      ? ([["variant", "One way chosen"]] as Array<[string, string]>)
      : []),
    ["open", "No open questions"],
    ["untriaged", "Suggestions triaged"],
  ];
  drawerBag.mount("mountDrawerReadinessChecklist", drawerSlot(plan), {
    excludedMessage:
      blockers == null
        ? r.kind === "feature"
          ? `${PRI[prio(r)] ? PRI[prio(r)]!.t : "Left out"}: left out of readiness.`
          : ""
        : null,
    ready: built || (blockers != null && blockers.length === 0),
    readyLabel: built ? inAppText : RT,
    notReadyLabel: "Not " + READY_TEXT,
    notReadyHeading: "Not " + READY_TEXT + " yet",
    items:
      blockers == null
        ? []
        : checkItems.map((x) => ({
            key: x[0],
            label: x[1],
            ok: !blockers.includes(x[0]),
          })),
    t: T,
  });
  const planWho = whoLineText(rec);
  if (planWho) plan.appendChild(el("span", { class: "who", text: T(planWho) }));
  const planRo = roNoteText();
  if (planRo) plan.appendChild(el("p", { class: "ro-note", text: T(planRo) }));

  const toggleExpand = (k: string) => () => {
    panelDisclosureState.toggleExpanded(k);
    renderDrawer();
  };
  const evid = EVID[r.id];
  if (
    evid &&
    (evid.d.length || evid.c.length || evid.b.length || evid.r.length)
  ) {
    const allEv = !!st.allEls["ev:" + r.id];
    drawerBag.mount("mountDrawerProjectEvidence", drawerSlot(drawer), {
      docs: evid.d.slice(0, allEv ? evid.d.length : 3).map((x, idx) => ({
        key: `${x[0]}:${x[1]}:${idx}`,
        summary: x[2],
        location: `${x[0]}:${x[1]}`,
      })),
      totalDocs: evid.d.length,
      expanded: allEv,
      boards: evid.b.map((x) => evBoardName(x[0], x[1])),
      codeFiles: evid.c.map((x, idx) => ({
        key: `${x[0]}:${x[1]}:${idx}`,
        fileName: x[0].split("/").pop() || x[0],
        title: `${x[0]}:${x[1]}${x[2] ? T(" (test)") : ""}`,
        isTest: !!x[2],
      })),
      hasTests: evid.c.some((x) => !!x[2]),
      related: featureChips(evid.r),
      onToggleExpand: toggleExpand("ev:" + r.id),
      t: T,
    });
  }

  if (APPD) {
    const appRecord = appRec(r);
    const shown = appShown(r);
    const places: Array<[string, string, number, string, number]> = appRecord
      ? (appRecord.h || [])
          .filter(
            (h) => !(appRecord.v && appRecord.v.s !== "in" && h[0] === "term"),
          )
          .map((h) => [h[0], h[1], h[2] || 0, h[3] || "", h[4] ? 1 : 0])
      : [];
    if (appRecord?.v?.f?.length) {
      for (const file of appRecord.v.f)
        places.unshift(["checked", file, 0, "", 0]);
    }
    const allApp = !!st.allEls["app:" + r.id];
    drawerBag.mount("mountDrawerAppEvidence", drawerSlot(drawer), {
      statusKey: appRecord?.o ? "branch" : shown.k,
      statusLabel: appRecord?.o ? "Only on a branch" : shown.t,
      where: whereBuilt(appRecord, pageCode()?.branch || "", T),
      screens: appRecord && Array.isArray(appRecord.w) ? appRecord.w : [],
      standing: answerStanding(appRecord?.v),
      // An answer says "in" where the check's states say where it was seen.
      earlier: earlierAnswer(appRecord?.e, (s) => {
        const state = s === "in" ? "code" : s;
        return APPV.find((x) => x.k === state)?.t || state;
      }),
      verdictPrefix: appRecord?.v
        ? "Checked by reading the code" +
          (appRecord.v.by ? ` (${appRecord.v.by})` : "") +
          (appRecord.v.at ? ` · ${appRecord.v.at}` : "") +
          (appRecord.v.n ? ": " : ".")
        : null,
      verdictNote: appRecord?.v?.n ? appRecord.v.n : null,
      unverifiedHint: ["none", "mention", "found"].includes(shown.k),
      places: places.slice(0, allApp ? places.length : 3).map((h, idx) => ({
        key: `${h[0]}:${h[1]}:${h[2]}:${idx}`,
        marker: h[0] === "checked" ? "✓" : h[4] ? "✗" : "·",
        negative: !!h[4],
        kindLabel: h[0] === "checked" ? "Read" : APPK[h[0]] || h[0],
        detail: h[3] || null,
        location: h[1] + (h[2] ? ":" + h[2] : ""),
      })),
      totalPlaces: places.length,
      expanded: allApp,
      related: featureChips(appRecord?.r),
      onToggleExpand: toggleExpand("app:" + r.id),
      t: T,
    });
  }

  const designBound = !!(r.bound && hasFB);
  const designElements: Array<{
    key: string;
    step: number | null;
    label: string;
    detail: string;
  }> = [];
  if (designBound && FBD) {
    const binds = (FBD.bindings?.[r.id] || []) as BindingRecord[];
    const canvases = FBD.canvases || [];
    const boardTitle = (b: BindingRecord) => {
      const c = canvases.find((x) => x.id === b.canvas);
      const bd = c?.boards.find((x) => x.file === b.board);
      return (bd ? bd.title : b.board) + (c ? " · " + c.title : "");
    };
    const seenEl = dict<number>();
    binds
      .slice()
      .sort((a, b) => (a.step ?? 99) - (b.step ?? 99))
      .forEach((b) => {
        const key = `${b.canvas}|${b.board}|${b.order}`;
        if (seenEl[key]) return;
        seenEl[key] = 1;
        const bt = boardTitle(b);
        designElements.push({
          key,
          step: b.step == null ? null : b.step,
          label: b.label || b.tag || "",
          detail:
            bt +
            (b.variant &&
            variantsOf(r.id).length > 1 &&
            !bt.includes(vTitle(r.id, b.variant))
              ? " · " + vTitle(r.id, b.variant)
              : ""),
        });
      });
  }
  const allEls = !!st.allEls[r.id];
  const drawnOn = r.boardIds.filter((b) => !!BMAP[b]).map(boardName);
  const designHost = drawerSlot(drawer);
  if (
    drawerBag.mount("mountDrawerDesignSection", designHost, {
      bound: designBound,
      steps: r.steps || 0,
      boundCountLabel: plural(r.bound || 0, "element"),
      elements: designElements.slice(0, allEls ? designElements.length : 5),
      totalElements: designElements.length,
      expanded: allEls,
      unboundText: designBound
        ? null
        : r.status === "none"
          ? "Not drawn yet. Only the spec describes it."
          : "Not bound to a design yet" +
            (drawnOn.length
              ? `. Drawn on ${drawnOn.join(", ")}; open it from Sources below.`
              : "."),
      onOpenDesign: () => FB?.open(r.id),
      onToggleExpand: toggleExpand(r.id),
      t: T,
    }) &&
    designBound
  ) {
    PV.slot = designHost.querySelector<HTMLElement>(".dr-prev-slot");
  }

  if (variantsOf(r.id).length > 1) {
    drawer.appendChild(
      el("section", { class: "dr-sec", "aria-labelledby": "dr-var" }, [
        el("h3", { class: "eyebrow", id: "dr-var" }, [
          T("Ways it is drawn") + " ",
          el("span", { class: "n", text: String(variantsOf(r.id).length) }),
        ]),
        el("p", {
          class: "who",
          text: T(
            choiceOf(r.id).chosen
              ? "Walkthroughs and user flows play the chosen way; the others stay here to compare."
              : "Choose the one to build. Until then, walkthroughs and flows play the first way not rejected.",
          ),
        }),
        variantBlock(r, "dr"),
      ]),
    );
  }

  const drawerSources = r.srcs.map((s, idx) => {
    if (s.board && BMAP[s.board]) {
      const b = BMAP[s.board]!;
      return {
        key: `b:${s.board}:${idx}`,
        title: (s.code ? s.code + " · " : "") + (s.label || b.title),
        detail:
          [s.label ? b.title : "", b.tier, b.use].filter(Boolean).join(" · ") ||
          null,
        monoDetail: false,
        raw: null,
        url: (b.url && P.links?.[b.url]) || null,
      };
    }
    if (s.doc && P.docs?.[s.doc]) {
      const d = P.docs[s.doc]!;
      return {
        key: `d:${s.doc}:${idx}`,
        title: d.title,
        detail: d.path || null,
        monoDetail: true,
        raw: null,
        url: (d.url && P.links?.[d.url]) || null,
      };
    }
    return {
      key: `r:${idx}`,
      title: null,
      detail: null,
      monoDetail: false,
      raw: s.raw || null,
      url: null,
    };
  });
  const drawerSuggMap = dict<(typeof r.sugg)[number]>();
  const drawerSuggestions = r.sugg.map((s) => {
    drawerSuggMap[s.id] = s;
    return {
      id: s.id,
      title: s.title,
      problem: s.problem,
      proposal: s.proposal,
      status: suggStatus(s.id),
      phaseClass:
        s.phase != null && s.phase !== "" ? phCls(String(s.phase)) : null,
      phaseText:
        s.phase != null && s.phase !== ""
          ? String(s.phase) === "-"
            ? "Later"
            : phShort(String(s.phase))
          : null,
      whoLine: settledLine(s, PM.sugg[s.id], "Set"),
    };
  });
  const drawerDecisions = [
    ...r.decs.map((d) => {
      const review = decisionReviewState(d.id, "question");
      return {
        id: d.id,
        title: d.question || "",
        kindLabel: "Question",
        done: review.status !== "open",
        statusLabel: review.status === "open" ? "Open" : "Decided",
      };
    }),
    ...r.confs.map((c) => {
      const review = decisionReviewState(c.id, "conflict");
      return {
        id: c.id,
        title: c.title || "",
        kindLabel: "Conflict · " + (c.where || ""),
        done: review.status !== "open",
        statusLabel: review.status === "open" ? "Open" : "Resolved",
      };
    }),
  ];
  const drawerFlows = flowsOf(r.id).map((fl) => {
    const at = fl.steps
      .filter((s) => s.features.includes(r.id))
      .map((s) => s.n);
    const fs = flowState(fl.id);
    return {
      id: fl.id,
      firstStep: at[0],
      title: fl.title,
      meta: fmCore().dotted(
        `${at.length > 1 ? "Steps " : "Step "}${at.join(", ")}`,
        fl.persona,
      ),
      stateClass:
        "sts" + (fs === "agreed" ? " done" : fs === "proposed" ? " off" : ""),
      stateLabel: FLOW_ST.find((x) => x.k === fs)?.t || fs,
    };
  });
  if (
    drawerSources.length ||
    drawerSuggestions.length ||
    drawerDecisions.length ||
    drawerFlows.length
  ) {
    drawerBag.mount("mountDrawerReferenceSections", drawerSlot(drawer), {
      sources: drawerSources,
      suggestions: drawerSuggestions,
      canWrite: !!PM.canWrite,
      decisions: drawerDecisions,
      flows: drawerFlows,
      onSetSuggestionStatus: (id: string, status: string) => {
        const item = drawerSuggMap[id];
        if (item) setSuggestionCall(item, status);
      },
      onShowDecision: rtShowDecision,
      onShowFlow: rtShowFlow,
      t: T,
    });
  }

  const rels = connectionsOf(r.id).filter((x) => x.layer !== "flows");
  if (rels.length) {
    const relationshipRows = rels.map((x, index) => ({
      key: `${x.layer}:${x.other || x.ids.join(",") || index}:${index}`,
      layer: x.layer,
      title: x.t,
      description:
        x.s +
        (x.ids.length && x.layer !== "links"
          ? " · with " +
            x.ids
              .slice(0, 4)
              .map((id) => BYID[id]!.name)
              .join(", ") +
            (x.ids.length > 4 ? ` and ${x.ids.length - 4} more` : "")
          : ""),
      onNavigate: x.go || null,
      onRemove: x.other ? () => unlinkPair(r.id, x.other!) : null,
    }));
    const relationshipSection = el("section", {
      class: "dr-sec",
      "data-i18n-skip": "",
    });
    drawer.appendChild(relationshipSection);
    drawerBag.mount("mountFeatureRelationships", relationshipSection, {
      rows: relationshipRows,
      t: T,
    });
  }
  drawerBag.mount("mountDrawerFooterNav", drawerSlot(drawer), {
    positionText:
      i >= 0
        ? `${i + 1} of ${st.nav.length} in this list`
        : "Not in the current list",
    t: T,
  });
  placePreview();
  restoreFocus();
}

export function openFeature(id: string): void {
  openDrawer(id, true);
}

export function openDrawer(id: string, focus?: boolean): void {
  if (!BYID[id]) return;
  if (st.drawer && st.drawer !== id)
    clearWorkspaceDeleteConfirmation(st.drawer);
  st.sel = id;
  st.drawer = id;
  replaceHash("f-" + id);
  renderDrawer();
  markSelection();
  const pk = document.querySelector<HTMLElement>(".g-peek");
  if (pk) pk.hidden = true;
  if (st.view === "features" && st.mode === "ws") {
    // The details take the place of the small card, and the map follows them.
    WS.peek = WS.focus = id;
    rtRenderWork();
  }
  if (focus) {
    const t = drawer.querySelector<HTMLElement>(".dr-title");
    if (t) t.focus({ preventScroll: true });
  }
}

export function closeDrawer(restoreHash?: boolean): void {
  if (!st.drawer) return;
  const id = st.drawer;
  clearWorkspaceDeleteConfirmation(id);
  drawerBag.clear();
  st.drawer = "";
  drawer.hidden = true;
  if (PV.h) {
    PV.h.destroy();
    PV.h = null;
    PV.id = "";
  }
  if (st.view === "features" && (st.mode === "graph" || st.mode === "ws")) {
    rtRenderWork();
  }
  if (restoreHash !== false) replaceHash(rtViewHash());
  const back = rowFocus(id);
  if (back) back.focus({ preventScroll: true });
}

function stepDrawer(d: number): void {
  const i = st.nav.indexOf(st.drawer);
  if (i < 0) return;
  const j = i + d;
  if (j < 0 || j >= st.nav.length) return;
  openDrawer(st.nav[j]!, false);
  scrollToSel();
}

export function initDrawerController(): void {
  drawer = byId("drawer")!;
  window.addEventListener("resize", () => {
    if (st.drawer) placePreview();
  });
}
