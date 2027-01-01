// Decisions: what waits for a call comes first, and what is settled is folded away.
import {
  acceptRecommendation,
  saveDecisionNote,
  setDecisionStatus,
  setSuggestionCall,
} from "../commands";
import {
  byId,
  dict,
  el,
  fmtDate,
  focusKey,
  ownProp,
  restoreFocus,
  T,
} from "../dom";
import {
  closeDrawer,
  openDrawer,
  openFeature,
  unmountDecisionVariantIslands,
  variantBlock,
} from "../drawer-controller";
import { type PlanDecision } from "../globals";
import { mountSlot } from "../islands";
import {
  CONF,
  DEC,
  feats,
  PH,
  phCls,
  phShort,
  SUG,
  WORDS,
} from "../project-data";
import { rtGo } from "../runtime";
import {
  activity,
  choiceOf,
  decisionReviewState,
  decState,
  effPhase,
  featureChips,
  needCall,
  roNoteText,
  settledLine,
  suggStatus,
  variantsOf,
  vTitle,
} from "../selectors";
import {
  featureFilters,
  getSeen,
  panelDisclosureState,
  persist,
  PM,
  st,
} from "../ui-state";

function jumpToSuggestionRow(id: string) {
  featureFilters.setSuggestionFilter("all");
  renderDecisions();
  const n = byId("s-" + id);
  if (n) n.scrollIntoView({ block: "center" });
}

/** The question that most features wait for comes first. */
const byWaiting = (items: PlanDecision[]): PlanDecision[] =>
  items
    .slice()
    .sort((a, b) => (b.features?.length || 0) - (a.features?.length || 0));

function projectDecisionCard(x: PlanDecision, kind: "dec" | "conf") {
  const review = decisionReviewState(
    x.id,
    kind === "dec" ? "question" : "conflict",
  );
  const stt = decState(x.id);
  const dq = x.decision ? DEC.find((d) => d.id === x.decision) || null : null;
  const sq = x.suggestion
    ? SUG.find((s) => s.id === x.suggestion) || null
    : null;
  return {
    id: x.id,
    kind,
    heading: kind === "dec" ? x.question : x.title,
    isOpen: review.status === "open",
    status: stt,
    statusBadge:
      review.status === "open"
        ? "Open"
        : kind === "dec"
          ? "Decided"
          : "Resolved",
    assumption: x.assumption,
    why: x.why,
    quote: x.quote,
    where: x.where,
    recommendation: x.default || x.resolution,
    dependsOn: dq ? { id: dq.id, question: dq.question } : null,
    suggestion: sq ? { id: sq.id, title: sq.title } : null,
    features: featureChips(x.features),
    whoLine: settledLine(
      x,
      PM.dec[x.id],
      review.status === "open"
        ? "Changed"
        : kind === "dec"
          ? "Decided"
          : "Resolved",
    ),
    noteText: PM.dec[x.id]?.text ?? x.answer ?? "",
    noteOpen: !!st.openTA["dec:" + x.id],
  };
}

export function renderDecisions() {
  const f = focusKey();
  const nc = needCall();
  const tiles = byId("dtiles")!;
  const vfeats = feats.filter((r) => variantsOf(r.id).length > 1);
  const tile = (id: string, title: string, count: number, total: number) => ({
    id,
    title,
    count,
    summary: `${total} in all`,
    targetId: id,
  });
  const tileItems = [
    ...(vfeats.length
      ? [tile("sec-variants", "Ways to choose", nc.variants, vfeats.length)]
      : []),
    tile("sec-decisions", "Open questions", nc.decisions, DEC.length),
    tile("sec-conflicts", "Open conflicts", nc.conflicts, CONF.length),
    tile(
      "sec-suggestions",
      "Suggestions to triage",
      nc.suggestions,
      SUG.length,
    ),
  ];
  const readOnly = byId("decRo")!;
  readOnly.textContent = T(roNoteText());
  readOnly.hidden = !readOnly.textContent;
  const act = byId("activity")!;
  mountSlot("mountDecisionsOverview", [tiles, act], {
    tiles: tileItems,
    activity: activity(),
    names: PM.names,
    uid: PM.uid,
    seenBase: getSeen().base,
    formatDate: fmtDate,
    localMode: PM.mode === "local",
    expanded: !!st.actAll,
    onToggleActivityExpanded: () => {
      panelDisclosureState.toggleActivityExpanded();
      renderDecisions();
    },
    t: T,
  });
  const vl = byId("varList")!;
  unmountDecisionVariantIslands();
  vl.textContent = "";
  byId("sec-variants")!.hidden = !vfeats.length;
  for (const r of vfeats) {
    const c = choiceOf(r.id);
    const ph = effPhase(r);
    vl.appendChild(
      el("article", { class: "card dcard", id: "v-" + r.id }, [
        el("div", { class: "dcard-h" }, [
          el("h3", null, [
            el("button", {
              type: "button",
              class: "linkbtn tt",
              text: r.name,
              onclick: () => openFeature(r.id),
            }),
          ]),
          el("span", {
            class: "sts" + (c.chosen ? " done" : ""),
            text: c.chosen
              ? `${T("Chosen")}: ${vTitle(r.id, c.chosen)}`
              : T("Open"),
          }),
        ]),
        el("p", {
          class: "who",
          text: `${r.area} · ${PH[ph] ? T(PH[ph]!.t) : ph}`,
        }),
        variantBlock(r, "dv"),
      ]),
    );
  }
  const cardSource = dict<PlanDecision>();
  mountSlot("mountDecisionsCards", [byId("decList")!, byId("confList")!], {
    questions: byWaiting(DEC).map((d) => {
      cardSource["dec:" + d.id] = d;
      return projectDecisionCard(d, "dec");
    }),
    conflicts: byWaiting(CONF).map((c) => {
      cardSource["conf:" + c.id] = c;
      return projectDecisionCard(c, "conf");
    }),
    designsAssumeLabel: WORDS.designsAssume,
    canWrite: !!PM.canWrite,
    onOpenFeature: openFeature,
    onShowDecision: showDecision,
    onShowSuggestion: jumpToSuggestionRow,
    onSetStatus: (id: string, kind: "dec" | "conf", status: string) => {
      const item = cardSource[`${kind}:${id}`];
      if (item) setDecisionStatus(item, kind, status);
    },
    onAccept: ({ id, kind }: { id: string; kind: "dec" | "conf" }) => {
      const item = cardSource[`${kind}:${id}`];
      if (item) acceptRecommendation(item, kind);
    },
    onOpenNote: (id: string) =>
      panelDisclosureState.markTextAreaOpen("dec:" + id),
    onSaveNote: (id: string, kind: "dec" | "conf", text: string) => {
      const item = cardSource[`${kind}:${id}`];
      return item ? saveDecisionNote(item, text) : false;
    },
    t: T,
  });

  const sugCounts = dict<number>();
  for (const s of SUG) {
    const k = suggStatus(s.id) || "untriaged";
    sugCounts[k] = (sugCounts[k] || 0) + 1;
  }
  const filterOptions = (
    [
      ["untriaged", "Waiting for you"],
      ["accepted", "Accepted"],
      ["later", "Later"],
      ["rejected", "Rejected"],
      ["all", "All"],
    ] as const
  ).map(([key, label]) => ({
    key,
    label,
    count: key === "all" ? SUG.length : sugCounts[key] || 0,
  }));
  const list = SUG.filter(
    (s) =>
      st.sugFilter === "all" ||
      (suggStatus(s.id) || "untriaged") === st.sugFilter,
  );
  const SUG_KIND: Record<string, string> = {
    improve: "Improves",
    "feature-change": "Feature change",
    relationship: "Relationship",
    decision: "Decision proposal",
  };
  const sugById = dict<(typeof SUG)[number]>();
  const suggestionRows = list.map((s) => {
    sugById[s.id] = s;
    const by = s.proposedBy ? " · " + s.proposedBy : "";
    return {
      id: s.id,
      kind: s.kind,
      title: s.title,
      subtext:
        s.kind === "add"
          ? `New feature${s.area ? " · " + s.area : ""}${by}`
          : `${ownProp(SUG_KIND, s.kind) || s.kind || "Proposal"}${by}`,
      features: featureChips(s.features),
      problem: s.problem,
      proposal: s.proposal,
      phaseBadge:
        s.phase != null && s.phase !== ""
          ? {
              className: phCls(String(s.phase)),
              text:
                String(s.phase) === "-" ? "Later" : phShort(String(s.phase)),
            }
          : null,
      status: suggStatus(s.id),
      whoLine: settledLine(s, PM.sugg[s.id], "Set"),
    };
  });
  mountSlot(
    "mountDecisionsSuggestions",
    [byId("sugFilter")!, document.querySelector("#sugTable tbody")!],
    {
      options: filterOptions,
      activeFilter: st.sugFilter,
      onSelectFilter: (k: string) => {
        featureFilters.setSuggestionFilter(k);
        persist();
        renderDecisions();
      },
      rows: suggestionRows,
      canWrite: !!PM.canWrite,
      onSelectAddFeature: (id: string) => {
        if (!st.sugg) {
          featureFilters.setSuggestionsIncluded(true);
          const sw = byId<HTMLInputElement>("showSugg");
          if (sw) sw.checked = true;
          persist();
        }
        openDrawer(id, true);
      },
      onOpenFeature: (id: string) => openDrawer(id, true),
      onSetStatus: (id: string, status: string) => {
        const s = sugById[id];
        if (s) setSuggestionCall(s, status);
      },
      t: T,
    },
  );
  restoreFocus(f);
}

function flashRow(id: string, focus: boolean) {
  requestAnimationFrame(() => {
    const n = byId(id);
    if (!n) return;
    n.scrollIntoView({ block: "center" });
    n.classList.remove("flash");
    void n.offsetWidth;
    n.classList.add("flash");
    if (focus) {
      const t = n.querySelector<HTMLTextAreaElement>("textarea");
      if (t && !t.disabled) t.focus({ preventScroll: true });
    }
  });
}

function goDecisionsAndFlash(id: string, focus: boolean) {
  const same = location.hash.slice(1) === "decisions";
  rtGo("decisions");
  closeDrawer(false);
  if (same) flashRow(id, focus);
  else {
    window.addEventListener("hashchange", () => flashRow(id, focus), {
      once: true,
    });
  }
}

export function showDecision(id: string): void {
  // A settled one is folded away: with its note open it stands among the others.
  if (byId("d-" + id) == null && DEC.concat(CONF).some((x) => x.id === id))
    panelDisclosureState.markTextAreaOpen("dec:" + id);
  goDecisionsAndFlash("d-" + id, true);
}

export function showSuggestion(id: string): void {
  featureFilters.setSuggestionFilter("all");
  persist();
  goDecisionsAndFlash("s-" + id, false);
}
