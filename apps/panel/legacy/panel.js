(function () {
  "use strict";
  var PROJECT = window.PROJECT || {},
    D = window.FEATURE_ROWS || [],
    P = window.PM_DATA || {},
    FB = window.FeatureBind,
    FBD = window.FEATURE_BIND;
  (function () {
    var n = document.getElementById("sugNote");
    if (n && PROJECT.suggestionsNote)
      n.textContent = " " + PROJECT.suggestionsNote;
  })();
  var hasFB = !!(FB && FBD);
  if (hasFB) FB.init(FBD);
  // What the app itself has (the app check): per feature its state, screens, best places and related features.
  var APPD = FBD && FBD.app && FBD.app.by ? FBD.app : null;
  var APPV = [
    { k: "ui", t: "Seen in the built app" },
    { k: "code", t: "In the app's code" },
    { k: "partial", t: "Partly in the app" },
    { k: "mention", t: "Possibly in the code" },
    { k: "missing", t: "Not in the app" },
    { k: "removed", t: "Removed from the app" },
    { k: "none", t: "Not found in the app" },
  ];
  function appRec(r) {
    return APPD ? APPD.by[r.id] || null : null;
  }
  function appState(r) {
    return window.FMCore.resolveAppFeatureState(appRec(r), !!APPD);
  }
  var SELF_URL = PROJECT.url || "";
  var LINKS = P.links || {};
  var NS = "http://www.w3.org/2000/svg";
  var STORE_KEY =
    PROJECT.storeKey || "fmap-ui-" + slug(PROJECT.name || "project") + "-v2";

  // ---------- helpers ----------
  function slug(n) {
    return String(n)
      .replace(/\s*\([^)]*\)/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");
  }
  function el(tag, a, kids) {
    var e = document.createElement(tag);
    if (a)
      Object.keys(a).forEach(function (k) {
        var v = a[k];
        if (v == null || v === false) return;
        if (k === "text") e.textContent = v;
        else if (k === "class") e.className = v;
        else if (k.slice(0, 2) === "on" && typeof v === "function")
          e.addEventListener(k.slice(2), v);
        else e.setAttribute(k, v === true ? "" : String(v));
      });
    add(e, kids);
    return e;
  }
  function add(e, kids) {
    if (kids == null) return e;
    (Array.isArray(kids) ? kids : [kids]).forEach(function (c) {
      if (c == null || c === false) return;
      e.appendChild(
        typeof c === "string" || typeof c === "number"
          ? document.createTextNode(String(c))
          : c,
      );
    });
    return e;
  }
  function icon(id, cls) {
    var s = document.createElementNS(NS, "svg");
    s.setAttribute("class", "icon" + (cls ? " " + cls : ""));
    s.setAttribute("aria-hidden", "true");
    var u = document.createElementNS(NS, "use");
    u.setAttribute("href", "#" + id);
    s.appendChild(u);
    return s;
  }
  function plural(n, one, many) {
    return n + " " + (n === 1 ? one : many || one + "s");
  }
  function uniq(a) {
    return a.filter(function (x, i) {
      return a.indexOf(x) === i;
    });
  }
  function fmtDate(iso) {
    try {
      return new Date(iso).toLocaleDateString(undefined, {
        day: "numeric",
        month: "short",
        year: "numeric",
      });
    } catch (e) {
      return "";
    }
  }
  function store(k, v) {
    try {
      if (v === undefined) return JSON.parse(localStorage.getItem(k) || "null");
      localStorage.setItem(k, JSON.stringify(v));
    } catch (e) {
      return null;
    }
  }
  function toast(msg) {
    var t = el("div", { class: "toast", role: "status", text: msg });
    document.body.appendChild(t);
    setTimeout(function () {
      t.remove();
    }, 2200);
  }
  function copyText(text, label) {
    var done = function () {
      toast(label || "Copied");
    };
    var fallback = function () {
      var ta = el("textarea", {
        readonly: true,
        style: "position:fixed;left:-9999px;top:0",
      });
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand("copy");
        done();
      } catch (e) {
        toast("Copy failed: select the text and copy it by hand");
      }
      ta.remove();
    };
    try {
      navigator.clipboard.writeText(text).then(done, fallback);
    } catch (e) {
      fallback();
    }
  }

  // ---------- vocabularies ----------
  var VOCAB = window.FMCore.resolveProjectVocabularies(PROJECT);
  var PHASES = VOCAB.phases,
    PH = VOCAB.phaseByKey;
  // The phase being built now: highlighted, and where the readiness strip opens. Phases keep the list's order; keys can be any word.
  var CURRENT = VOCAB.currentPhase,
    PHORD = VOCAB.phaseOrder;
  function phShort(k) {
    var p = PH[k];
    if (k === "-") return "—";
    if (!p) return k;
    return p.short || (/^\d+$/.test(k) ? "P" + k : p.t);
  }
  function phCls(k) {
    return "ph" + (k === CURRENT ? " p1" : "");
  }
  // The panel's wording about designs: neutral defaults; a project sets its own in project.json "words".
  var WORDS = VOCAB.words;
  document.querySelectorAll("[data-word]").forEach(function (n) {
    if (WORDS[n.dataset.word]) n.textContent = WORDS[n.dataset.word];
  });
  var STATUS = VOCAB.statuses,
    STAT = VOCAB.statusByKey;
  // Priorities in order (project.js `priorities`); one marked exclude (Won't, by default) leaves a feature out of readiness.
  var PRIO = VOCAB.priorities,
    PRI = VOCAB.priorityByKey;
  function excluded(r) {
    return window.FMCore.isExcluded(r, pmF(r.id), PRI);
  }
  // Platforms a feature must work on (project.js platforms), and what the test runs found (log/checks.json).
  var PLATS = VOCAB.platforms,
    CHECKS = (hasFB && FBD.checks && FBD.checks.status) || {};
  var READY_TEXT = VOCAB.readyText;
  var CHECK_T = {
    works: { t: "works", m: "✓" },
    differs: { t: "differs", m: "≈" },
    fails: { t: "does not work", m: "✗" },
  };
  function checkOf(id, k) {
    return (CHECKS[id] || {})[k] || null;
  }
  // Issues matched to features (log/issues.json) and parity with an original (log/parity.json), when a project has them.
  var ISSUES = (hasFB && FBD.issues) || {},
    PARITY = (hasFB && FBD.parity) || {};
  function checkLine(p, c) {
    return (
      p.t +
      ": " +
      (c
        ? CHECK_T[c.v].t +
          (c.build ? " · build " + c.build : "") +
          (c.date ? " · " + c.date : "") +
          (c.note ? " · " + c.note : "")
        : "not checked yet")
    );
  }
  // Board tiers in order of authority (project.js `tiers`); the first is highlighted.
  var TIERS = VOCAB.tiers;
  function tierTop(t) {
    return !!t && !!TIERS.length && t === TIERS[0];
  }
  var DESIGN = [
    { k: "walk", t: "Walkthrough" },
    { k: "outlined", t: "Outlined only" },
    { k: "unbound", t: "Not on the design" },
    { k: "quality", t: "A quality, not a screen" },
  ];
  var FLAGS = [
    { k: "new", t: "New since your last visit" },
    { k: "draft", t: "Drafted by Claude, not confirmed" },
    { k: "fails", t: "Does not work on a platform" },
    { k: "issues", t: "Has open issues" },
    { k: "different", t: "Intentionally different from the original" },
    { k: "retired", t: "No longer in the checklist" },
    { k: "inferred", t: "Inferred phase" },
    { k: "gap", t: WORDS.gap },
    { k: "note", t: "Your note" },
    { k: "moved", t: "Moved by you" },
    { k: "drift", t: "Design changed" },
    { k: "variants", t: "Drawn more than one way" },
  ];
  // Ready to build: placed in a phase, prioritised, designed, and nothing waiting for a call. Won't-do features are left out.
  var READY = [
    {
      k: "ready",
      t: READY_TEXT.charAt(0).toUpperCase() + READY_TEXT.slice(1),
      s:
        "Has a phase and a priority, is designed" +
        (PLATS.length ? ", works on every platform" : "") +
        ", and nothing waits for a call",
    },
    { k: "noprio", t: "No priority" },
    { k: "undesigned", t: "Not designed" },
    { k: "open", t: "Open question" },
    { k: "variant", t: "Way to choose" },
    { k: "untriaged", t: "Suggestion to triage" },
    { k: "unplaced", t: "No phase" },
  ].concat(
    PLATS.length ? [{ k: "unverified", t: "Not working everywhere yet" }] : [],
  );

  // ---------- data ----------
  // Drafts may leave out "features" (the schemas allow it): readers get an empty list.
  var SUG = window.FMCore.withFeatureLists(P.suggestions),
    DEC = window.FMCore.withFeatureLists(P.decisions),
    CONF = window.FMCore.withFeatureLists(P.conflicts);
  var DESIGN_CATALOGUE = window.FMCore.buildDesignCatalogue({
      projectBoards: P.boards || [],
      canvases: hasFB ? FBD.canvases : [],
      designScreens: (hasFB && FBD.screens) || [],
      projectScreens: P.screens || {},
      slug: slug,
    }),
    BOARDS = DESIGN_CATALOGUE.boards,
    BMAP = DESIGN_CATALOGUE.boardById,
    SCREENS = DESIGN_CATALOGUE.screens;
  var resolveSources = window.FMCore.createFeatureSourceResolver({
    boards: BOARDS,
    screens: SCREENS,
    sourceAliases: PROJECT.sourceAliases,
    sourcePatterns: PROJECT.sourcePatterns,
    docs: P.docs,
  });
  var AREAS = uniq(
    D.map(function (r) {
      return r.area;
    }),
  );
  var CLICKABLE = PROJECT.clickablePattern
    ? new RegExp(PROJECT.clickablePattern, "i")
    : null;
  // Design status: the feature list's word, raised to what the bindings show (project.js designStatus "bindings", the default;
  // "list" keeps the list's word). A walkthrough on a board marked live is Live; any walkthrough is Clickable; outlined is Drawn.
  var DESIGN_FROM = VOCAB.designStatus,
    SORDER = VOCAB.statusOrder;
  var DERIVE_DESIGN_FROM_BINDINGS = DESIGN_FROM === "bindings" && hasFB;
  // Where a status shown from the designs comes from: the board that carries the walkthrough or the outlines.
  function statusSource(id, st) {
    var where = window.FMCore.bindingStatusSource(
      FBD.bindings[id] || [],
      FBD.canvases,
      st,
    );
    return st === "live"
      ? WORDS.liveSource + " (" + where + ")"
      : st === "clickable"
        ? "a walkthrough on " + where
        : "elements outlined on " + where;
  }
  function liveBound(id) {
    return window.FMCore.hasLiveBinding(FBD.bindings[id] || [], FBD.canvases);
  }
  var bindingsByFeature = Object.create(null);
  D.forEach(function (r) {
    var id = r.id || slug(r.name);
    bindingsByFeature[id] = {
      bound: hasFB ? FB.count(id) : 0,
      steps: hasFB ? FB.steps(id) : 0,
      bindings: hasFB && FBD.bindings ? FBD.bindings[id] || [] : [],
    };
  });
  var feats = window.FMCore.buildFeatureRows({
    rows: D,
    slug: slug,
    resolveSources: resolveSources,
    boards: BOARDS,
    bindingsByFeature: bindingsByFeature,
    suggestions: SUG,
    decisions: DEC,
    conflicts: CONF,
  });
  feats.forEach(function (f) {
    var resolvedStatus = window.FMCore.resolveFeatureDesignStatus({
      listedStatus: f.status,
      clickableNote: !!(
        f.status === "drawn" &&
        CLICKABLE &&
        CLICKABLE.test(f.pnote)
      ),
      deriveFromBindings: DERIVE_DESIGN_FROM_BINDINGS,
      bindingFacts: {
        steps: f.steps,
        bound: f.bound,
        liveBound: !!(
          DERIVE_DESIGN_FROM_BINDINGS &&
          f.steps &&
          STAT.live &&
          liveBound(f.id)
        ),
      },
      statusOrder: SORDER,
      gapFromNotes: !!PROJECT.gapFromNotes,
      hasNote: !!f.pnote,
    });
    f.status = resolvedStatus.status;
    f.gap = resolvedStatus.gap;
    if (resolvedStatus.provenance) {
      var source = statusSource(f.id, resolvedStatus.provenance.status);
      f.statusFrom =
        resolvedStatus.provenance.kind === "derived"
          ? source
          : "the feature list, and the designs agree (" + source + ")";
    }
  });
  var FEAT_IDS = {};
  feats.forEach(function (f) {
    FEAT_IDS[f.id] = 1;
  });
  // An addition already folded into the feature list shows once, as the feature.
  var adds = SUG.filter(function (s) {
    return s.kind === "add" && !FEAT_IDS[slug(s.title)];
  }).map(function (s, k) {
    if (AREAS.indexOf(s.area) < 0) AREAS.push(s.area);
    return {
      kind: "add",
      i: 1000 + k,
      id: s.id,
      area: s.area,
      name: s.title,
      desc: s.proposal,
      phase: s.phase,
      inf: false,
      proto: "none",
      pnote: "",
      src: "",
      status: "none",
      gap: false,
      srcs: [],
      boardIds: [],
      bound: 0,
      steps: 0,
      design: "unbound",
      sugg: [s],
      decs: [],
      confs: [],
      s: s,
    };
  });
  var ALL = feats.concat(adds);
  var BYID = {};
  ALL.forEach(function (r) {
    BYID[r.id] = r;
  });
  // Bindings the last rebuild could not find in the design (or found in more places than before), by feature.
  var DRIFT = {};
  ((hasFB && FBD.problems) || []).forEach(function (pr) {
    if (pr.kind !== "broken" && pr.kind !== "shifted") return;
    window.FMCore.featureIdsFromReference(String(pr.id)).forEach(function (id) {
      if (id) (DRIFT[id] = DRIFT[id] || []).push(pr);
    });
  });
  var GONE = {};
  ((hasFB && FBD.variantsGone) || []).forEach(function (x) {
    (GONE[x.id] = GONE[x.id] || []).push(x.variant);
  });

  // ---------- user flows ----------
  // A step plays when its references resolve to bound elements; otherwise it is drawn on a board this page
  // does not open yet, or not drawn at all.
  var FLOWS = window.FMCore.resolveFlows(
    window.FMCore.withStepFeatureLists(P.flows),
    SCREENS,
    function (id) {
      return !!BYID[id];
    },
    hasFB ? FBD.bindings : null,
    function (board) {
      return !!BMAP[board];
    },
  );
  var FLOWBY = {};
  FLOWS.forEach(function (fl) {
    FLOWBY[fl.id] = fl;
  });
  function flowsOf(id) {
    return window.FMCore.flowsOf(FLOWS, id);
  }
  // Each flow also plays as one walkthrough in the design view, stitched from the feature walkthroughs it reuses.
  // A feature drawn more than one way plays its chosen way (or the first not rejected) inside a flow.
  function registerFlows() {
    if (!hasFB || !FB.register) return;
    FLOWS.forEach(function (fl) {
      var recs = window.FMCore.buildFlowPlaybackRecords(fl.steps, playVariant);
      fl.playable = FB.register(
        fl.id,
        { name: fl.title, area: "User flow · " + fl.persona, phase: "" },
        recs,
      );
    });
  }

  // ---------- saved decisions (artifact database) ----------
  var COL = {
    feat: "pmFeatures",
    sugg: "pmSuggestions",
    dec: "pmDecisions",
    flow: "pmFlows",
    idea: "pmIdeas",
    heal: "pmHeal",
    vari: "pmVariants",
    list: "pmLists",
  };
  var KINDS = Object.keys(COL);
  var PM = {
    mode: "local",
    canWrite: false,
    uid: null,
    db: null,
    user: null,
    feat: {},
    sugg: {},
    dec: {},
    flow: {},
    idea: {},
    heal: {},
    vari: {},
    list: {},
    sample: null,
    comments: null,
    agentTasks: null,
    names: {},
    loaded: {},
    pending: 0,
    ver: 0,
  };
  var agentTaskAvailabilitySequence = 0;
  var pmDatabase = window.FMState.createPmDatabaseState(PM);
  function pmF(id) {
    return PM.feat[id] || {};
  }
  // Variants: several ways one feature is drawn (from the bindings), and the choice: the map's own record, else the one in bindings.json.
  var VAR = (hasFB && FBD.variants) || {};
  function variantsOf(id) {
    return VAR[id] ? VAR[id].variants : [];
  }
  function choiceOf(id) {
    return window.FMCore.resolveVariantChoice(
      PM.vari[id],
      VAR[id] && VAR[id].chosen,
    );
  }
  function vState(id, name) {
    return window.FMCore.variantState(choiceOf(id), name);
  }
  function openVariants(id) {
    return window.FMCore.openVariants(variantsOf(id), choiceOf(id));
  }
  function needsVariant(r) {
    return window.FMCore.needsVariant(r.kind, variantsOf(r.id), choiceOf(r.id));
  }
  function playVariant(id) {
    return window.FMCore.playVariant(variantsOf(id), choiceOf(id));
  }
  function vTitle(id, name) {
    return window.FMCore.variantTitle(variantsOf(id), name);
  }
  registerFlows();
  (function () {
    var dh = location.hash.slice(1);
    if (dh.indexOf("design-flow-") === 0 && FLOWBY[dh.slice(7)])
      FB.open(dh.slice(7));
  })();
  if (hasFB && FB.configure)
    FB.configure({
      phaseName: function (k) {
        return k === "-"
          ? "not phased"
          : PH[k]
            ? PH[k].t
            : k
              ? "Phase " + k
              : "";
      },
      variantOf: function (id) {
        var c = choiceOf(id);
        return { chosen: c.chosen, rejected: c.rejected };
      },
    });
  function effPhase(r) {
    return window.FMCore.effectivePhase(r, pmF(r.id));
  }
  function moved(r) {
    return window.FMCore.hasMoved(r, pmF(r.id));
  }
  function prio(r) {
    return window.FMCore.priority(r, pmF(r.id));
  }
  function priorityLabel(value, emptyLabel) {
    if (!value) return emptyLabel || "—";
    return PRI[value] ? PRI[value].t : value;
  }
  function suggStatus(id) {
    return (PM.sugg[id] && PM.sugg[id].status) || "";
  }
  function decState(id) {
    return (PM.dec[id] && PM.dec[id].status) || "open";
  }
  function decisionReviewState(id, kind) {
    return window.FMCore.resolveDecisionReviewState(kind, decState(id));
  }
  function openCount(r) {
    return window.FMCore.countOpenAssessmentItems(
      r.decs.concat(r.confs),
      PM.dec,
    );
  }
  function pendingSugg(r) {
    return window.FMCore.countPendingAssessmentSuggestions(r.sugg, PM.sugg);
  }
  function flagsOf(r) {
    var hasMoved = moved(r);
    return window.FMCore.projectFeatureFlags({
      isNew: !!NEWS().ids[r.id],
      isDraft: r.kind === "feature" && !pmF(r.id).confirmed,
      hasPlatformFailure: !!(
        PLATS.length &&
        r.kind === "feature" &&
        window.FMCore.hasPlatformFailure(PLATS, CHECKS[r.id] || {})
      ),
      isRetired: !!r.retired,
      hasOpenIssues: window.FMCore.countOpenFeatureIssues(ISSUES[r.id]) > 0,
      isDifferent: !!(PARITY[r.id] && PARITY[r.id].state === "different"),
      isInferred: !!(r.inf && !hasMoved),
      hasGap: !!r.gap,
      hasNote: !!pmF(r.id).note,
      isMoved: hasMoved,
      hasDrift: !!DRIFT[r.id],
      hasMultipleVariants: variantsOf(r.id).length > 1,
    });
  }
  function assessmentFacts(r) {
    var state = appState(r);
    return {
      excluded: window.FMCore.isAssessmentExcluded(excluded(r), state),
      phase: effPhase(r),
      openCount: openCount(r),
      needsVariant: needsVariant(r),
      pendingSuggestions: pendingSugg(r),
      inApp: window.FMCore.isAppFeaturePresent(state),
    };
  }
  function blockersOf(r) {
    return window.FMCore.blockersOf(
      r,
      Object.assign(assessmentFacts(r), {
        priority: prio(r),
        hasPlatforms: !!PLATS.length,
        fullyChecked: window.FMCore.allPlatformsWork(PLATS, CHECKS[r.id] || {}),
      }),
    );
  }
  function readyKeys(r) {
    return window.FMCore.readyKeys(blockersOf(r));
  }

  // ---------- UI state ----------
  var saved = store(STORE_KEY) || {};
  var st = {
    view: "features",
    mode: saved.mode || "ws",
    ovColor: saved.ovColor || "design",
    ovNames: !!saved.ovNames,
    ovPick: null,
    only: null,
    layers: saved.layers || {
      flows: true,
      decisions: false,
      screens: false,
      links: true,
    },
    flowsOff: saved.flowsOff || {},
    qOpen: saved.qOpen !== false,
    gsel: [],
    peek: "",
    gpop: "",
    listNew: false,
    popFocus: "",
    listDel: "",
    qDrag: "",
    linkKind: "needs",
    f: {
      cond: [],
      phase: [],
      ready: [],
      area: [],
      status: [],
      design: [],
      app: [],
      prio: [],
      flags: [],
      flow: [],
      list: [],
    },
    source: "",
    q: "",
    sugg: !!saved.sugg,
    group: saved.group || "area",
    sort: saved.sort || "",
    dir: saved.dir || 1,
    collapsed: saved.collapsed || {},
    sel: "",
    drawer: "",
    drTab: "",
    flow: "",
    flowStep: 0,
    nav: [],
    sugFilter: saved.sugFilter || "untriaged",
    rphase: saved.rphase && PH[saved.rphase] ? saved.rphase : CURRENT,
    fold: saved.fold || { flow: 1, area: 1 },
    openTA: {},
    allEls: {},
    actAll: false,
    ws: {},
  };
  if (saved.f)
    Object.keys(st.f).forEach(function (k) {
      if (Array.isArray(saved.f[k])) st.f[k] = saved.f[k].slice();
    });
  var featureFilters = window.FMState.bindFeatureFilters(st);
  var panelViewState = window.FMState.bindPanelViewState(st);
  var panelGraphInteraction = window.FMState.bindPanelGraphInteraction(st);
  var panelDisclosureState = window.FMState.bindPanelDisclosureState(st);
  var panelAssistantState = window.FMState.bindPanelAssistantState(st);
  var stores = [
    window.FMState.bindPanelNavigation(st),
    featureFilters,
    panelViewState,
    panelGraphInteraction,
    panelDisclosureState,
  ];
  function persist() {
    store(STORE_KEY, {
      f: st.f,
      sugg: st.sugg,
      group: st.group,
      sort: st.sort,
      dir: st.dir,
      collapsed: st.collapsed,
      sugFilter: st.sugFilter,
      rphase: st.rphase,
      fold: st.fold,
      ovColor: st.ovColor,
      ovNames: st.ovNames,
      mode: st.mode,
      layers: st.layers,
      flowsOff: st.flowsOff,
      qOpen: st.qOpen,
    });
  }

  // ---------- new since this viewer's last visit ----------
  // Kept in this browser only. A visit ends after 30 minutes away from the page. Design and list changes come from the
  // build's change log and count from the newest entry this viewer's page already held, so a change built before the
  // last visit but published after it still shows. Calls other people recorded count from the last moment here.
  var SEEN_KEY = STORE_KEY + "-seen",
    VISIT_GAP = 30 * 60000,
    SEEN_PREV_ACTIVE = 0,
    SEEN_MARK_REVISION = 0;
  var NEWS_LOG = (hasFB && FBD.news) || [];
  var NEWEST = NEWS_LOG.length ? NEWS_LOG[NEWS_LOG.length - 1].at : "";
  var SEEN = store(SEEN_KEY),
    SEEN_HAD_LOCAL = !!(SEEN && typeof SEEN.active === "number");
  if (SEEN_HAD_LOCAL) SEEN_PREV_ACTIVE = SEEN.active;
  if (!SEEN || typeof SEEN.active !== "number")
    SEEN = {
      base: new Date().toISOString(),
      entryBase: NEWEST,
      shown: NEWEST,
      active: Date.now(),
    };
  var newsMemo = { key: null, val: null },
    newsIsland = null,
    newsIslandUnmount = null;
  // Returns true when this call starts a new visit.
  function visit() {
    var update = window.FMCore.advanceSeenVisit(
      SEEN,
      NEWEST,
      Date.now(),
      VISIT_GAP,
    );
    SEEN = update.seen;
    if (update.fresh) newsMemo.key = null;
    store(SEEN_KEY, SEEN);
    return update.fresh;
  }
  visit();
  // The same, kept for the person in the map's database (data/users/<id>, private to them), so another device or browser
  // starts from their real last visit. Written when a visit starts, on Mark as seen, and when the page is hidden.
  function seenDoc() {
    return PM.db && PM.uid
      ? PM.db.collection("data/users/" + PM.uid).doc("seen")
      : null;
  }
  function saveSeen() {
    var d = seenDoc();
    if (!d) return;
    try {
      Promise.resolve(
        d.set({
          base: SEEN.base,
          entryBase: SEEN.entryBase || "",
          shown: SEEN.shown || "",
          active: SEEN.active,
        }),
      ).catch(function () {});
    } catch (e) {
      /* optional */
    }
  }
  async function loadSeen(isCurrentConnection) {
    var d = seenDoc();
    if (!d || typeof d.get !== "function") return;
    // A delayed cross-device read must not undo an explicit local Mark as seen action.
    var revision = SEEN_MARK_REVISION;
    var snap = null;
    try {
      snap = await d.get();
    } catch (e) {
      return;
    }
    if (!isCurrentConnection()) return;
    var r = snap && snap.exists ? snap.data() : null;
    if (
      revision === SEEN_MARK_REVISION &&
      r &&
      typeof r.active === "number" &&
      (!SEEN_HAD_LOCAL || r.active > SEEN_PREV_ACTIVE)
    ) {
      // Elsewhere was more recent: start from there, as visit() would have.
      var fresh = Date.now() - r.active > VISIT_GAP;
      SEEN.base = fresh ? new Date(r.active).toISOString() : r.base;
      SEEN.entryBase = fresh ? r.shown || r.entryBase || "" : r.entryBase || "";
      SEEN.shown = NEWEST > (r.shown || "") ? NEWEST : r.shown;
      store(SEEN_KEY, SEEN);
      newsMemo.key = null;
      scheduleRender();
    }
    saveSeen();
  }
  function stillHere() {
    if (document.visibilityState === "visible" && visit()) {
      saveSeen();
      scheduleRender();
    } else if (document.visibilityState === "hidden") saveSeen();
  }
  setInterval(stillHere, 60000);
  document.addEventListener("visibilitychange", stillHere);
  function markSeen() {
    SEEN_MARK_REVISION++;
    SEEN = window.FMCore.markSeenState(SEEN, NEWEST, Date.now());
    SEEN_HAD_LOCAL = true;
    SEEN_PREV_ACTIVE = SEEN.active;
    store(SEEN_KEY, SEEN);
    newsMemo.key = null;
    saveSeen();
    if (st.f.flags.indexOf("new") >= 0) {
      featureFilters.setFacet(
        "flags",
        st.f.flags.filter(function (x) {
          return x !== "new";
        }),
      );
      persist();
    }
    scheduleRender();
  }
  function phaseTitle(k) {
    return k === "-" ? "not phased" : PH[k] ? PH[k].t : "phase " + k;
  }
  // What is new for this viewer: features with the reasons, boards that changed, features removed, other people's calls.
  function NEWS() {
    var key = SEEN.base + "|" + SEEN.entryBase + "|" + PM.ver + "|" + PM.uid;
    if (newsMemo.key === key) return newsMemo.val;
    newsMemo = {
      key: key,
      val: window.FMCore.newsSince(
        NEWS_LOG,
        SEEN,
        function (id) {
          return !!BYID[id] && BYID[id].kind === "feature";
        },
        PM.mode === "local" ? [] : activity(),
        PM.uid,
        PM.names,
        phaseTitle,
      ),
    };
    return newsMemo.val;
  }
  function renderNews() {
    var box = document.getElementById("news"),
      n = NEWS();
    var badge = document.getElementById("nb-features");
    var islands = window.FeatureMapIslands;
    if (islands && typeof islands.mountFeatureNews === "function") {
      if (newsIsland && newsIsland !== islands && newsIslandUnmount) {
        newsIslandUnmount();
        newsIslandUnmount = null;
        newsIsland = null;
      }
      var parts = [];
      if (n.order.length)
        parts.push(plural(n.order.length, "feature") + " changed");
      if (n.removed.length) parts.push(n.removed.length + " removed");
      if (n.boards.length)
        parts.push(plural(n.boards.length, "board") + " updated");
      if (n.calls.length)
        parts.push(plural(n.calls.length, "call") + " by others");
      var showOn = presetEq({ flags: ["new"] });
      var featureItems = n.order.map(function (id) {
        var r = BYID[id];
        return {
          id: id,
          name: r.name,
          what: newsWhat(n, id),
          when: fmtWhen(n.ids[id].at),
        };
      });
      var callItems = n.calls
        .filter(function (a) {
          return !a.fid;
        })
        .slice(0, 8)
        .map(function (a, index) {
          return {
            id: [a.at, a.by || "", a.t || "", a.s || "", index].join("|"),
            title: a.t,
            summary: a.s,
            byline:
              (PM.names[a.by] ? PM.names[a.by] + " · " : "") + fmtWhen(a.at),
            onActivate: a.go,
          };
        });
      var boardsSummary = n.boards.length
        ? "Boards updated: " +
          n.boards
            .map(function (b) {
              return (
                b.title +
                (b.new
                  ? " (new)"
                  : b.added != null
                    ? " (+" + b.added + " / −" + b.removed + ")"
                    : "")
              );
            })
            .join(", ") +
          "."
        : null;
      var removedSummary = n.removed.length
        ? "Removed from the list: " + n.removed.join(", ") + "."
        : null;
      box.hidden = !n.any;
      badge.hidden = !n.order.length;
      newsIsland = islands;
      newsIslandUnmount = islands.mountFeatureNews(box, badge, {
        title: T("New since your last visit"),
        seenAt: fmtWhen(SEEN.base),
        summary: parts.join(" · "),
        featureCount: n.order.length,
        features: featureItems,
        calls: callItems,
        boardsSummary: boardsSummary,
        removedSummary: removedSummary,
        showFeatures: showOn,
        showFeaturesLabel: T(
          showOn ? "Show all features" : "Show these features",
        ),
        markSeenLabel: T("Mark as seen"),
        whatChangedLabel: T("What changed"),
        moreFeaturesLabel: T(
          "and " +
            (n.order.length - 12) +
            " more: Show these features lists them all.",
        ),
        onOpenFeature: function (id) {
          openDrawer(id, true);
        },
        onShowFeatures: function () {
          applyPreset(showOn ? {} : { flags: ["new"] });
        },
        onMarkSeen: markSeen,
      });
      return;
    }
    if (newsIslandUnmount) {
      newsIslandUnmount();
      newsIslandUnmount = null;
      newsIsland = null;
    }
    badge.textContent = n.order.length ? String(n.order.length) : "";
    badge.hidden = !n.order.length;
    box.textContent = "";
    box.hidden = !n.any;
    if (!n.any) return;
    var parts = [];
    if (n.order.length)
      parts.push(plural(n.order.length, "feature") + " changed");
    if (n.removed.length) parts.push(n.removed.length + " removed");
    if (n.boards.length)
      parts.push(plural(n.boards.length, "board") + " updated");
    if (n.calls.length)
      parts.push(plural(n.calls.length, "call") + " by others");
    var showOn = presetEq({ flags: ["new"] });
    var list = el("ul", { class: "qlist" });
    n.order.slice(0, 12).forEach(function (id) {
      var r = BYID[id];
      list.appendChild(
        el("li", null, [
          el(
            "button",
            {
              type: "button",
              onclick: function () {
                openDrawer(id, true);
              },
            },
            [
              el("span", null, [
                r.name,
                el("small", { text: newsWhat(n, id) }),
              ]),
              el("span", { class: "who", text: fmtWhen(n.ids[id].at) }),
            ],
          ),
        ]),
      );
    });
    if (n.order.length > 12)
      list.appendChild(
        el("li", {
          class: "who",
          text:
            "and " +
            (n.order.length - 12) +
            " more: Show these features lists them all.",
        }),
      );
    n.calls
      .filter(function (a) {
        return !a.fid;
      })
      .slice(0, 8)
      .forEach(function (a) {
        list.appendChild(
          el("li", null, [
            el("button", { type: "button", onclick: a.go }, [
              el("span", null, [a.t, el("small", { text: a.s })]),
              el("span", {
                class: "who",
                text:
                  (PM.names[a.by] ? PM.names[a.by] + " · " : "") +
                  fmtWhen(a.at),
              }),
            ]),
          ]),
        );
      });
    if (n.boards.length)
      list.appendChild(
        el("li", {
          class: "who",
          text:
            "Boards updated: " +
            n.boards
              .map(function (b) {
                return (
                  b.title +
                  (b.new
                    ? " (new)"
                    : b.added != null
                      ? " (+" + b.added + " / −" + b.removed + ")"
                      : "")
                );
              })
              .join(", ") +
            ".",
        }),
      );
    if (n.removed.length)
      list.appendChild(
        el("li", {
          class: "who",
          text: "Removed from the list: " + n.removed.join(", ") + ".",
        }),
      );
    add(box, [
      el("span", { class: "news-h" }, [
        "New since your last visit",
        el("small", { text: fmtWhen(SEEN.base) }),
      ]),
      el("span", { class: "news-n", text: parts.join(" · ") }),
      el("span", { class: "news-acts" }, [
        n.order.length
          ? el("button", {
              type: "button",
              class: "linkbtn",
              "aria-pressed": String(showOn),
              "data-fkey": "news-show",
              text: showOn ? "Show all features" : "Show these features",
              onclick: function () {
                applyPreset(showOn ? {} : { flags: ["new"] });
              },
            })
          : null,
        el("button", {
          type: "button",
          class: "linkbtn",
          "data-fkey": "news-seen",
          text: "Mark as seen",
          onclick: markSeen,
        }),
      ]),
      el("details", { class: "news-more" }, [
        el("summary", { text: "What changed" }),
        list,
      ]),
    ]);
  }
  function newsWhat(n, id) {
    return n.ids[id].what.join("; ");
  }

  var FACETS = [
    {
      k: "cond",
      t: "Workspace status",
      get vals() {
        return typeof WSTAT === "undefined" ? [] : WSTAT;
      },
      get: function (r) {
        return [wsStatus(r)];
      },
    },
    {
      k: "phase",
      t: "Phase",
      vals: PHASES,
      get: function (r) {
        return [effPhase(r)];
      },
    },
    { k: "ready", t: "Ready to build", vals: READY, get: readyKeys },
    {
      k: "prio",
      t: "Priority",
      vals: PRIO,
      get: function (r) {
        return [prio(r)];
      },
    },
    {
      k: "status",
      t: "Status",
      vals: STATUS,
      get: function (r) {
        return [r.status];
      },
      dot: true,
    },
    {
      k: "design",
      t: "On the design",
      vals: DESIGN,
      get: function (r) {
        return [r.design];
      },
    },
    APPD
      ? {
          k: "app",
          t: "In the app",
          vals: APPV,
          get: function (r) {
            return [appState(r)];
          },
        }
      : null,
    { k: "flags", t: "Flags", vals: FLAGS, get: flagsOf },
    {
      k: "flow",
      t: "User flow",
      vals: FLOWS.map(function (fl) {
        return { k: fl.id, t: fl.title };
      }),
      get: function (r) {
        return flowsOf(r.id).map(function (fl) {
          return fl.id;
        });
      },
    },
    {
      k: "area",
      t: "Area",
      vals: AREAS.map(function (a) {
        return { k: a, t: a };
      }),
      get: function (r) {
        return [r.area];
      },
    },
    {
      k: "list",
      t: "In a list",
      get vals() {
        return typeof WSTAT === "undefined"
          ? []
          : wsLists().map(function (L) {
              return { k: L.id, t: L.t };
            });
      },
      get: function (r) {
        return wsMember(r.id);
      },
    },
  ].filter(Boolean);
  var FAC = {};
  FACETS.forEach(function (f) {
    FAC[f.k] = f;
  });
  // Saved filters that no longer exist are dropped; status and list values are checked once the workspace's data is known.
  var validatedFacets = {};
  Object.keys(st.f).forEach(function (k) {
    validatedFacets[k] =
      k === "cond" || k === "list"
        ? st.f[k]
        : st.f[k].filter(function (v) {
            return (
              FAC[k] &&
              FAC[k].vals.some(function (x) {
                return x.k === v;
              })
            );
          });
  });
  featureFilters.setFacets(validatedFacets);

  function match(r, skip) {
    return window.FMCore.matchesRow(
      r,
      FACETS,
      {
        includeSuggestions: st.sugg,
        selected: st.f,
        source: st.source,
        onlyIds: st.only ? st.only.ids : null,
        query: st.q,
        note: pmF(r.id).note || "",
      },
      skip,
    );
  }

  var PRANK = {};
  PRIO.forEach(function (p, i) {
    PRANK[p.k] = p.k ? i : 99;
  });
  var SORTS = {
    name: function (r) {
      return [r.name.toLowerCase()];
    },
    area: function (r) {
      return [AREAS.indexOf(r.area), r.i];
    },
    phase: function (r) {
      return [PHORD[effPhase(r)] == null ? 998 : PHORD[effPhase(r)], r.i];
    },
    status: function (r) {
      return [SORDER[r.status] == null ? 99 : SORDER[r.status], r.i];
    },
    design: function (r) {
      return [r.steps ? 0 : r.bound ? 1 : 2, -r.steps, -r.bound, r.i];
    },
    prio: function (r) {
      return [PRANK[prio(r)], r.i];
    },
  };
  function sorted(list) {
    var key = st.sort
      ? SORTS[st.sort]
      : function (r) {
          return [r.i];
        };
    var dir = st.sort ? st.dir : 1;
    return window.FMCore.sorted(list, key, dir);
  }
  var GROUPS = {
    area: {
      of: function (r) {
        return r.area;
      },
      order: function () {
        return AREAS;
      },
      name: function (k) {
        return k;
      },
      sub: function () {
        return "";
      },
    },
    phase: {
      of: effPhase,
      order: function () {
        return PHASES.map(function (p) {
          return p.k;
        });
      },
      name: function (k) {
        return PH[k].t;
      },
      sub: function (k) {
        return PH[k].s;
      },
    },
    status: {
      of: function (r) {
        return r.status;
      },
      order: function () {
        return STATUS.map(function (s) {
          return s.k;
        });
      },
      name: function (k) {
        return STAT[k].t;
      },
      sub: function (k) {
        return STAT[k].s;
      },
    },
    prio: {
      of: prio,
      order: function () {
        return PRIO.map(function (p) {
          return p.k;
        });
      },
      name: function (k) {
        return priorityLabel(k, "Not set");
      },
      sub: function () {
        return "";
      },
    },
  };
  function visible() {
    return ALL.filter(function (r) {
      return match(r);
    });
  }
  function grouped(list) {
    var s = sorted(list);
    if (st.group === "none" || !GROUPS[st.group]) return [{ key: "", rows: s }];
    var g = GROUPS[st.group];
    return window.FMCore.groupRowsByOrder(s, g.order(), g.of);
  }

  // ---------- small renderers ----------
  function phasePill(r) {
    var p = effPhase(r);
    var mv = moved(r);
    var pill = el("span", {
      class: phCls(p) + (mv ? " moved" : ""),
      title: mv
        ? "Moved by you from " + (PH[r.phase] ? PH[r.phase].t : r.phase)
        : PH[p]
          ? PH[p].t + (PH[p].s ? " · " + PH[p].s : "")
          : p,
      text: phShort(p),
    });
    var wrap = el("span", { class: "cellrow" }, [pill]);
    if (r.inf && !mv)
      wrap.appendChild(
        el("span", {
          class: "mk",
          title:
            r.phaseFrom === "app"
              ? "Placed here because the app already has it; the roadmap does not name it"
              : "Phase inferred by Claude; the roadmap does not name it",
          "aria-label": "inferred",
        }),
      );
    return wrap;
  }
  function statusEl(r) {
    if (r.kind === "add")
      return el("span", { class: "st sugg", text: "Suggested" });
    if (r.quality && r.status === "none")
      return el("span", {
        class: "st quality",
        title:
          "A quality of the product, not a screen: it is checked in the build, not on the design",
        text: "Quality",
      });
    var s = el("span", {
      class: "st " + r.status,
      title: STAT[r.status].s + (r.statusFrom ? " · from " + r.statusFrom : ""),
      text: STAT[r.status].t,
    });
    var wrap = el("span", { class: "cellrow" }, [s]);
    PLATS.forEach(function (p) {
      var c = checkOf(r.id, p.k);
      wrap.appendChild(
        el(
          "span",
          {
            class: "plat " + (c ? c.v : "none"),
            title: checkLine(p, c),
            "aria-label": checkLine(p, c),
          },
          [p.t + " " + (c ? CHECK_T[c.v].m : "—")],
        ),
      );
    });
    if (r.gap)
      wrap.appendChild(
        el(
          "span",
          {
            class: "gap",
            title: WORDS.liveNote + r.pnote,
            "aria-label": "Gap: " + r.pnote,
          },
          [icon("i-gap")],
        ),
      );
    return wrap;
  }
  function sbar(rows) {
    var n = rows.length || 1,
      bar = el("span", { class: "sbar", "aria-hidden": "true" });
    ["live", "clickable", "drawn"].forEach(function (k) {
      var c = rows.filter(function (r) {
        return r.status === k;
      }).length;
      if (c) {
        var i = el("i", { class: k });
        i.style.width = (c / n) * 100 + "%";
        bar.appendChild(i);
      }
    });
    return bar;
  }
  function designBtn(r, compact) {
    if (r.quality && !r.bound)
      return el("span", {
        class: "muted",
        text: "Not a screen",
        title: "A quality: nothing on the design to outline",
      });
    if (!r.bound || !hasFB)
      return el("span", {
        class: "muted",
        text: "—",
        "aria-label": "Not on the design",
      });
    var b = el(
      "button",
      {
        type: "button",
        class: "dbtn" + (r.steps ? "" : " outl"),
        "data-fkey": "d:" + r.id,
        "aria-label":
          "Show " +
          r.name +
          " on the design: " +
          plural(r.bound, "element") +
          (r.steps ? ", " + r.steps + "-step walkthrough" : ""),
        onclick: function (e) {
          e.stopPropagation();
          FB.open(r.id);
        },
      },
      [
        icon(r.steps ? "i-play" : "i-frame"),
        r.steps
          ? compact
            ? String(r.steps)
            : plural(r.steps, "step")
          : compact
            ? String(r.bound)
            : r.bound + " outlined",
      ],
    );
    return b;
  }
  function prioCtl(r, ctx) {
    var v = prio(r);
    if (r.kind !== "feature") return el("span", { class: "muted", text: "—" });
    if (!PM.canWrite)
      return el("span", {
        class: "prio-t " + v,
        text: priorityLabel(v),
        title: v ? "" : "No priority set",
      });
    var s = el("select", {
      "aria-label": "Priority for " + r.name,
      "data-v": v,
      "data-fkey": ctx + ":" + r.id,
      onclick: function (e) {
        e.stopPropagation();
      },
      onchange: function (e) {
        wsFeatureCommand("Set priority for “" + r.name + "”", {
          type: "feature.setPriority",
          featureIds: [r.id],
          priority: e.target.value,
        });
      },
    });
    PRIO.forEach(function (p) {
      var o = el("option", { value: p.k, text: p.k ? p.t : "—" });
      if (p.k === v) o.selected = true;
      s.appendChild(o);
    });
    return el("span", { class: "psel" }, [s]);
  }
  function flagsEl(r) {
    var w = el("span", { class: "flags" });
    var nw = NEWS().ids[r.id];
    if (nw)
      w.appendChild(
        el(
          "span",
          {
            class: "flag new",
            title: "Since your last visit: " + nw.what.join("; "),
            "aria-label": "New since your last visit: " + nw.what.join("; "),
          },
          ["New"],
        ),
      );
    if (readyKeys(r)[0] === "ready")
      w.appendChild(
        el("span", { class: "flag ok", title: "Ready to build" }, [
          icon("i-check"),
        ]),
      );
    var ps = r.kind === "feature" ? r.sugg.length : 0;
    if (ps)
      w.appendChild(
        el(
          "span",
          {
            class: "flag" + (pendingSugg(r) ? " hot" : ""),
            title:
              plural(ps, "suggestion") +
              (pendingSugg(r)
                ? ", " + pendingSugg(r) + " waiting for your call"
                : ""),
          },
          [icon("i-bulb"), String(ps)],
        ),
      );
    var oi =
      r.kind === "feature"
        ? window.FMCore.countOpenFeatureIssues(ISSUES[r.id])
        : 0;
    if (oi)
      w.appendChild(
        el(
          "span",
          {
            class: "flag hot",
            title: plural(oi, "open issue"),
            "aria-label": plural(oi, "open issue"),
          },
          [icon("i-link"), String(oi)],
        ),
      );
    var oc = openCount(r);
    if (oc)
      w.appendChild(
        el("span", { class: "flag hot", title: plural(oc, "open question") }, [
          icon("i-help"),
          String(oc),
        ]),
      );
    if (pmF(r.id).note)
      w.appendChild(
        el("span", { class: "flag", title: "Your note: " + pmF(r.id).note }, [
          icon("i-note"),
        ]),
      );
    if (r.kind === "add") {
      var ss = suggStatus(r.id);
      w.appendChild(
        el("span", {
          class: "sts" + (ss === "accepted" ? " done" : ss ? " off" : ""),
          text: ss ? ss[0].toUpperCase() + ss.slice(1) : "Untriaged",
        }),
      );
    }
    return w;
  }

  // ---------- KPI strip ----------
  function presetEq(p) {
    var keys = Object.keys(st.f);
    for (var i = 0; i < keys.length; i++) {
      var a = st.f[keys[i]].slice().sort().join("|"),
        b = (p[keys[i]] || []).slice().sort().join("|");
      if (a !== b) return false;
    }
    return !st.source && !st.q && !st.only;
  }
  function applyPreset(p) {
    featureFilters.setFacets(p);
    st.source = "";
    st.q = "";
    featureFilters.clearOnlyFilter();
    document.getElementById("q").value = "";
    if (st.view !== "features" && st.view !== "roadmap") go("table");
    renderWork();
    persist();
  }
  function needCall() {
    return window.FMCore.summarizePendingAssessmentWork({
      suggestions: SUG,
      suggestionRecords: PM.sugg,
      decisions: DEC,
      conflicts: CONF,
      reviewRecords: PM.dec,
      variantFeatures: feats.map(function (r) {
        return {
          kind: r.kind,
          variants: variantsOf(r.id),
          choice: choiceOf(r.id),
        };
      }),
    });
  }
  // Readiness of one phase: how many of its features could go to build today, and what blocks the rest.
  var featureKpisIsland = null;
  function renderKpis() {
    var box = document.getElementById("kpis");
    var k = PH[st.rphase] && st.rphase !== "-" ? st.rphase : CURRENT;
    var scope = feats.filter(function (r) {
      return effPhase(r) === k;
    });
    var readiness = window.FMCore.summarizeReadiness(scope.map(blockersOf));
    var islands = window.FeatureMapIslands;
    if (islands && typeof islands.mountFeatureKpis === "function") {
      if (
        featureKpisIsland &&
        featureKpisIsland !== islands &&
        typeof featureKpisIsland.unmountIsland === "function"
      ) {
        featureKpisIsland.unmountIsland(box);
      }
      if (featureKpisIsland !== islands) box.textContent = "";
      featureKpisIsland = islands;
      var preset = function (keys) {
        return { phase: [k], ready: keys };
      };
      var mainP = preset(["ready"]),
        mainOn = presetEq(mainP);
      var blockers = [
        ["noprio", "without a priority"],
        ["undesigned", "not designed"],
        ["variant", "with a way to choose"],
        ["open", "with an open question"],
        ["untriaged", "with a suggestion to triage"],
      ]
        .concat(
          PLATS.length ? [["unverified", "not working everywhere yet"]] : [],
        )
        .filter(function (x) {
          return x[0] !== "variant" || readiness.blockerCounts.variant;
        })
        .map(function (x) {
          var count = readiness.blockerCounts[x[0]] || 0,
            p = preset([x[0]]);
          return {
            key: x[0],
            label: x[1],
            count: count,
            active: presetEq(p),
            disabled: !count && !presetEq(p),
          };
        });
      var flows = FLOWS.filter(function (x) {
        return flowPhase(x).phase === k;
      });
      var agreed = flows.filter(function (x) {
        return flowState(x.id) === "agreed";
      }).length;
      islands.mountFeatureKpis(box, {
        phaseOptions: PHASES.filter(function (p) {
          return p.k !== "-";
        }).map(function (p) {
          return {
            id: p.k,
            label: phShort(p.k),
            title: p.t + (p.s ? " · " + p.s : ""),
          };
        }),
        selectedPhase: k,
        phaseTitle: PH[k].t + (PH[k].s ? " · " + PH[k].s : ""),
        ready: readiness.ready,
        total: readiness.total,
        readyText: READY_TEXT,
        readyActive: mainOn,
        blockers: blockers,
        flowSummary: flows.length ? { agreed: agreed, total: flows.length } : null,
        onSelectPhase: function (phase) {
          st.rphase = phase;
          persist();
          var f = focusKey();
          renderKpis();
          restoreFocus(f);
        },
        onToggleReady: function () {
          applyPreset(mainOn ? {} : mainP);
        },
        onToggleBlocker: function (key) {
          var p = preset([key]);
          applyPreset(presetEq(p) ? {} : p);
        },
        onOpenFlows: function () {
          go("flows");
        },
      });
      renderReadinessSignals();
      return;
    }
    if (
      featureKpisIsland &&
      typeof featureKpisIsland.unmountIsland === "function"
    ) {
      featureKpisIsland.unmountIsland(box);
    }
    featureKpisIsland = null;
    box.textContent = "";
    var cnt = function (x) {
      return readiness.blockerCounts[x] || 0;
    };
    var phaseSeg = el("div", {
      class: "seg rd-seg",
      role: "group",
      "aria-label": "Phase to check",
    });
    PHASES.filter(function (p) {
      return p.k !== "-";
    }).forEach(function (p) {
      phaseSeg.appendChild(
        el("button", {
          type: "button",
          "aria-pressed": String(p.k === k),
          "data-fkey": "rp:" + p.k,
          text: phShort(p.k),
          title: p.t + (p.s ? " · " + p.s : ""),
          onclick: function () {
            st.rphase = p.k;
            persist();
            var f = focusKey();
            renderKpis();
            restoreFocus(f);
          },
        }),
      );
    });
    var bar = el("span", { class: "rd-bar", "aria-hidden": "true" }, [el("i")]);
    bar.firstChild.style.width =
      (readiness.total ? (readiness.ready / readiness.total) * 100 : 0) + "%";
    var preset = function (keys) {
      return { phase: [k], ready: keys };
    };
    var mainP = preset(["ready"]),
      mainOn = presetEq(mainP);
    var main = el(
      "button",
      {
        type: "button",
        class: "rd-main",
        "aria-pressed": String(mainOn),
        "data-fkey": "rd-main",
        onclick: function () {
          applyPreset(mainOn ? {} : mainP);
        },
      },
      [
        el("span", {
          class: "k",
          text: PH[k].t + (PH[k].s ? " · " + PH[k].s : ""),
        }),
        el("span", { class: "rd-num" }, [
          el("b", { text: String(readiness.ready) }),
          " of " + readiness.total + " " + READY_TEXT,
        ]),
        bar,
      ],
    );
    var chips = el("div", {
      class: "rd-chips",
      role: "group",
      "aria-label": "What blocks the rest",
    });
    [
      ["noprio", "without a priority"],
      ["undesigned", "not designed"],
      ["variant", "with a way to choose"],
      ["open", "with an open question"],
      ["untriaged", "with a suggestion to triage"],
    ]
      .concat(
        PLATS.length ? [["unverified", "not working everywhere yet"]] : [],
      )
      .forEach(function (x) {
        if (x[0] === "variant" && !cnt("variant")) return;
        var n = cnt(x[0]),
          p = preset([x[0]]),
          on = presetEq(p);
        chips.appendChild(
          el(
            "button",
            {
              type: "button",
              class: "rd-chip" + (n ? "" : " zero"),
              "aria-pressed": String(on),
              disabled: !n && !on,
              "data-fkey": "rc:" + x[0],
              onclick: function () {
                applyPreset(on ? {} : p);
              },
            },
            [el("b", { text: String(n) }), " " + x[1]],
          ),
        );
      });
    var fl = FLOWS.filter(function (x) {
      return flowPhase(x).phase === k;
    });
    var agreed = fl.filter(function (x) {
      return flowState(x.id) === "agreed";
    }).length;
    var flowsBtn = fl.length
      ? el(
          "button",
          {
            type: "button",
            class: "rd-chip",
            onclick: function () {
              go("flows");
            },
          },
          [
            el("b", { text: agreed + " of " + fl.length }),
            (fl.length === 1 ? " flow" : " flows") + " agreed",
          ],
        )
      : null;
    add(box, [phaseSeg, main, chips, flowsBtn]);
    renderReadinessSignals();
  }
  function renderReadinessSignals() {
    var nc = needCall();
    var nb = document.getElementById("nb-decisions");
    nb.textContent = nc.all ? String(nc.all) : "";
    nb.hidden = !nc.all;
    renderNews();
  }
  function readyList(r) {
    var b = blockersOf(r);
    if (b == null)
      return r.kind === "feature"
        ? el("p", {
            class: "who",
            text:
              (PRI[prio(r)] ? PRI[prio(r)].t : "Left out") +
              ": left out of readiness.",
          })
        : null;
    var items = [
      ["unplaced", "In a phase"],
      ["noprio", "Has a priority"],
      [
        "undesigned",
        r.quality ? "Designed: a quality, not a screen" : "Designed",
      ],
    ]
      .concat(
        PLATS.length
          ? [
              [
                "unverified",
                "Works on " +
                  PLATS.map(function (p) {
                    return p.t;
                  }).join(", "),
              ],
            ]
          : [],
      )
      .concat(
        variantsOf(r.id).length > 1 ? [["variant", "One way chosen"]] : [],
        [
          ["open", "No open questions"],
          ["untriaged", "Suggestions triaged"],
        ],
      );
    var RT = READY_TEXT.charAt(0).toUpperCase() + READY_TEXT.slice(1);
    return el(
      "div",
      {
        class: "checks",
        role: "group",
        "aria-label": b.length ? "Not " + READY_TEXT : RT,
      },
      [
        el("span", { class: "checks-h" }, [
          b.length ? "Not " + READY_TEXT + " yet" : RT,
        ]),
      ].concat(
        items.map(function (x) {
          var ok = b.indexOf(x[0]) < 0;
          return el("span", { class: "chk" + (ok ? " ok" : "") }, [
            icon(ok ? "i-check" : "i-dash"),
            x[1],
          ]);
        }),
      ),
    );
  }
  // A note box shows when it has text, when the person opens it, or while typing; otherwise a one-line link.
  function noteSlot(key, value, placeholder, label, save, cta) {
    var t = TA[key];
    if (
      value ||
      st.openTA[key] ||
      (t && (t.dirty || document.activeElement === t.el))
    )
      return noteArea(key, value, placeholder, label, save);
    if (!PM.canWrite) return null;
    var btn = el("button", {
      type: "button",
      class: "linkbtn addnote",
      "data-fkey": "an:" + key,
      text: cta || "Add a note",
    });
    btn.addEventListener("click", function () {
      panelDisclosureState.markTextAreaOpen(key);
      var ta = noteArea(key, value, placeholder, label, save);
      btn.replaceWith(ta);
      ta.focus();
    });
    return btn;
  }
  function activity() {
    var entries = window.FMCore.projectActivityFeed({
      ideas: PM.idea,
      features: PM.feat,
      suggestions: PM.sugg,
      decisions: PM.dec,
      variants: PM.vari,
      flows: PM.flow,
      featureSources: BYID,
      suggestionSources: SUG,
      decisionSources: DEC.concat(CONF),
      flowSources: FLOWBY,
      ideaKinds: IK,
      priorities: PRI,
      phases: PH,
      suggestionStatuses: {
        accepted: "accepted",
        later: "later",
        rejected: "rejected",
      },
      flowStatuses: FLOW_ST,
      variantTitle: vTitle,
    });
    return entries.map(function (item) {
      var action = item.action,
        go;
      if (action.type === "idea")
        go = function () {
          st.drTab = "work";
          openDrawer(action.featureId, true);
        };
      else if (action.type === "feature" || action.type === "variant")
        go = function () {
          openDrawer(action.featureId, true);
        };
      else if (action.type === "suggestion")
        go = function () {
          featureFilters.setSuggestionFilter("all");
          persist();
          renderDecisions();
          var n = document.getElementById("s-" + action.id);
          if (n) n.scrollIntoView({ block: "center" });
        };
      else if (action.type === "decision")
        go = function () {
          showDecision(action.id);
        };
      else
        go = function () {
          showFlow(action.id);
        };
      return Object.assign({}, item, { go: go });
    });
  }
  function toggleKeys(show) {
    var pop = document.getElementById("keysPop");
    pop.hidden = show === undefined ? !pop.hidden : !show;
    if (!pop.hidden) pop.focus();
  }

  // ---------- facets ----------
  var featureFacetsIslandsByHost = new WeakMap();
  function renderFacets(into) {
    var box = into || document.getElementById("facets");
    var fs =
      Object.keys(st.f).reduce(function (n, k) {
        return n + st.f[k].length;
      }, 0) + (st.source ? 1 : 0);
    document.getElementById("clearAll").hidden = !fs && !st.q;
    document.getElementById("fsum").textContent = fs ? fs + " on" : "";
    var filters = {
      includeSuggestions: st.sugg,
      selected: st.f,
      source: st.source,
      onlyIds: st.only ? st.only.ids : null,
      query: st.q,
      note: "",
    };
    var islands = window.FeatureMapIslands;
    if (islands && typeof islands.mountFeatureFacets === "function") {
      var previousIsland = featureFacetsIslandsByHost.get(box);
      if (
        previousIsland &&
        previousIsland !== islands &&
        typeof previousIsland.unmountIsland === "function"
      ) {
        previousIsland.unmountIsland(box);
      }
      featureFacetsIslandsByHost.set(box, islands);
      var groups = FACETS.map(function (fc) {
        var folded = !!st.fold[fc.k],
          nOn = st.f[fc.k].length,
          options = [];
        if (!folded) {
          var counts = window.FMCore.countFacetValues(
            ALL,
            FACETS,
            fc,
            filters,
            function (r) {
              return pmF(r.id).note || "";
            },
          );
          fc.vals.forEach(function (v) {
            var n = counts[v.k] || 0,
              on = st.f[fc.k].indexOf(v.k) >= 0;
            if (
              fc.k === "area" &&
              !n &&
              !on &&
              !ALL.some(function (r) {
                return r.area === v.k && (r.kind === "feature" || st.sugg);
              })
            )
              return;
            options.push({
              id: v.k,
              label: v.t,
              count: n,
              selected: on,
              title: v.s || null,
              dot: !!fc.dot,
            });
          });
        }
        return {
          id: fc.k,
          label: fc.t,
          selectedCount: nOn,
          collapsed: folded,
          options: options,
        };
      });
      islands.mountFeatureFacets(box, {
        groups: groups,
        onToggleGroup: function (groupId) {
          var k = focusKey();
          panelViewState.toggleFacetSection(groupId);
          persist();
          renderFacets(box);
          restoreFocus(k);
        },
        onToggleOption: function (groupId, optionId, checked) {
          var a = st.f[groupId],
            i = a.indexOf(optionId),
            next = a;
          if (checked && i < 0) next = a.concat(optionId);
          else if (!checked && i >= 0)
            next = a.filter(function (value) {
              return value !== optionId;
            });
          if (next !== a) featureFilters.setFacet(groupId, next);
          persist();
          renderWork();
        },
      });
      return;
    }
    var previousIsland = featureFacetsIslandsByHost.get(box);
    if (previousIsland && typeof previousIsland.unmountIsland === "function")
      previousIsland.unmountIsland(box);
    featureFacetsIslandsByHost.delete(box);
    box.textContent = "";
    FACETS.forEach(function (fc) {
      var folded = !!st.fold[fc.k],
        nOn = st.f[fc.k].length;
      var head = el("h3", { class: "eyebrow fh" }, [
        el(
          "button",
          {
            type: "button",
            class: "fh-btn",
            id: "fh-" + fc.k,
            "aria-expanded": String(!folded),
            "data-fkey": "fh:" + fc.k,
            onclick: function () {
              var k = focusKey();
              panelViewState.toggleFacetSection(fc.k);
              persist();
              renderFacets();
              restoreFocus(k);
            },
          },
          [
            icon("i-chev", "chev"),
            fc.t,
            nOn ? el("span", { class: "fh-n", text: String(nOn) }) : null,
          ],
        ),
      ]);
      var sec = el(
        "div",
        { class: "facet", role: "group", "aria-labelledby": "fh-" + fc.k },
        [head],
      );
      if (folded) {
        box.appendChild(sec);
        return;
      }
      var counts = window.FMCore.countFacetValues(
        ALL,
        FACETS,
        fc,
        filters,
        function (r) {
          return pmF(r.id).note || "";
        },
      );
      fc.vals.forEach(function (v) {
        var n = counts[v.k] || 0;
        var on = st.f[fc.k].indexOf(v.k) >= 0;
        if (
          fc.k === "area" &&
          !n &&
          !on &&
          !ALL.some(function (r) {
            return r.area === v.k && (r.kind === "feature" || st.sugg);
          })
        )
          return;
        var cb = el("input", {
          type: "checkbox",
          "data-fkey": "f:" + fc.k + ":" + v.k,
        });
        cb.checked = on;
        cb.addEventListener("change", function () {
          var a = st.f[fc.k],
            i = a.indexOf(v.k),
            next = a;
          if (cb.checked && i < 0) next = a.concat(v.k);
          else if (!cb.checked && i >= 0)
            next = a.filter(function (x) {
              return x !== v.k;
            });
          if (next !== a) featureFilters.setFacet(fc.k, next);
          persist();
          renderWork();
        });
        var lab = el(
          "span",
          { class: "lab" },
          fc.dot ? [el("span", { class: "st " + v.k }), v.t] : [v.t],
        );
        if (fc.dot)
          lab = el("span", { class: "lab" }, [
            el("span", { class: "st " + v.k, text: v.t }),
          ]);
        sec.appendChild(
          el(
            "label",
            { class: "fc" + (n || on ? "" : " zero"), title: v.s || null },
            [cb, lab, el("span", { class: "n", text: String(n) })],
          ),
        );
      });
      box.appendChild(sec);
    });
  }
  function renderActive() {
    var box = document.getElementById("active");
    box.textContent = "";
    var chip = function (label, onrm) {
      return el(
        "button",
        {
          type: "button",
          class: "achip",
          "aria-label": "Remove filter " + label,
          onclick: onrm,
        },
        [label, icon("i-x")],
      );
    };
    FACETS.forEach(function (fc) {
      st.f[fc.k].forEach(function (v) {
        var val = fc.vals.filter(function (x) {
          return x.k === v;
        })[0];
        var label =
          fc.k === "phase" || fc.k === "area"
            ? val
              ? val.t
              : v
            : fc.t + ": " + (val ? val.t : v);
        box.appendChild(
          chip(label, function () {
            featureFilters.setFacet(
              fc.k,
              st.f[fc.k].filter(function (x) {
                return x !== v;
              }),
            );
            persist();
            renderWork();
          }),
        );
      });
    });
    if (st.only)
      box.appendChild(
        chip(
          "Picked on the overview: " +
            st.only.t +
            " (" +
            st.only.ids.length +
            ")",
          function () {
            featureFilters.clearOnlyFilter();
            renderWork();
          },
        ),
      );
    if (st.source)
      box.appendChild(
        chip(
          "Drawn on " + (BMAP[st.source] ? BMAP[st.source].title : st.source),
          function () {
            st.source = "";
            renderWork();
          },
        ),
      );
    if (st.q)
      box.appendChild(
        chip("“" + st.q + "”", function () {
          st.q = "";
          document.getElementById("q").value = "";
          renderWork();
        }),
      );
  }
  function clearAll() {
    featureFilters.clearFacets();
    st.source = "";
    st.q = "";
    featureFilters.clearOnlyFilter();
    document.getElementById("q").value = "";
    persist();
    renderWork();
  }

  // ---------- feature table ----------
  function rowEl(r) {
    var tr = el("tr", {
      class: "fr",
      "data-id": r.id,
      "aria-selected": String(st.sel === r.id),
    });
    tr.addEventListener("click", function (e) {
      if (e.target.closest("select,a,button.dbtn")) return;
      openDrawer(r.id, true);
    });
    var nameBtn = el("button", {
      type: "button",
      class: "fname",
      "data-fkey": "n:" + r.id,
      text: r.name,
      title: r.name,
      onclick: function (e) {
        e.stopPropagation();
        openDrawer(r.id, true);
      },
    });
    var top = el("div", { class: "nm-top" }, [nameBtn]);
    if (r.kind === "add")
      top.appendChild(el("span", { class: "tag", text: "Suggested" }));
    if (r.retired)
      top.appendChild(
        el("span", {
          class: "tag",
          title:
            "Removed from the checklist on " +
            r.retired +
            "; kept with what was decided about it",
          text: "Not in the checklist",
        }),
      );
    add(tr, [
      el("td", { class: "c-name-td" }, [
        el("div", { class: "nm" }, [
          top,
          el("span", { class: "fdesc", text: r.desc, title: r.desc }),
        ]),
      ]),
      el("td", { class: "c-area c-area-td", text: r.area }),
      el("td", null, [phasePill(r)]),
      el("td", null, [statusEl(r)]),
      el("td", null, [designBtn(r)]),
      el("td", null, [prioCtl(r, "p")]),
      el("td", { class: "c-flags-td" }, [flagsEl(r)]),
    ]);
    return tr;
  }
  function featureTableRow(r) {
    var phaseKey = effPhase(r),
      hasMoved = moved(r),
      phase = {
        className: phCls(phaseKey) + (hasMoved ? " moved" : ""),
        title: hasMoved
          ? "Moved by you from " + (PH[r.phase] ? PH[r.phase].t : r.phase)
          : PH[phaseKey]
            ? PH[phaseKey].t + (PH[phaseKey].s ? " · " + PH[phaseKey].s : "")
            : phaseKey,
        text: phShort(phaseKey),
      },
      status,
      design,
      priority,
      flags = [];

    if (r.inf && !hasMoved) {
      phase.inferredTitle =
        r.phaseFrom === "app"
          ? "Placed here because the app already has it; the roadmap does not name it"
          : "Phase inferred by Claude; the roadmap does not name it";
    }

    if (r.kind === "add") {
      status = { kind: "suggested", className: "st sugg", text: "Suggested" };
    } else if (r.quality && r.status === "none") {
      status = {
        kind: "quality",
        className: "st quality",
        title:
          "A quality of the product, not a screen: it is checked in the build, not on the design",
        text: "Quality",
      };
    } else {
      status = {
        kind: "status",
        className: "st " + r.status,
        title:
          STAT[r.status].s + (r.statusFrom ? " · from " + r.statusFrom : ""),
        text: STAT[r.status].t,
        platforms: PLATS.map(function (p) {
          var check = checkOf(r.id, p.k),
            description = checkLine(p, check);
          return {
            id: p.k,
            className: "plat " + (check ? check.v : "none"),
            title: description,
            ariaLabel: description,
            text: p.t + " " + (check ? CHECK_T[check.v].m : "—"),
          };
        }),
      };
      if (r.gap) {
        status.gap = {
          title: WORDS.liveNote + r.pnote,
          ariaLabel: "Gap: " + r.pnote,
        };
      }
    }

    if (r.quality && !r.bound) {
      design = {
        kind: "not-screen",
        text: "Not a screen",
        title: "A quality: nothing on the design to outline",
      };
    } else if (!r.bound || !hasFB) {
      design = {
        kind: "unbound",
        text: "—",
        ariaLabel: "Not on the design",
      };
    } else {
      design = {
        kind: "bound",
        className: "dbtn" + (r.steps ? "" : " outl"),
        dataFkey: "d:" + r.id,
        ariaLabel:
          "Show " +
          r.name +
          " on the design: " +
          plural(r.bound, "element") +
          (r.steps ? ", " + r.steps + "-step walkthrough" : ""),
        icon: r.steps ? "i-play" : "i-frame",
        text: r.steps ? plural(r.steps, "step") : r.bound + " outlined",
      };
    }

    var priorityValue = prio(r);
    if (r.kind !== "feature") {
      priority = { kind: "muted", value: "", text: "—" };
    } else if (!PM.canWrite) {
      priority = {
        kind: "text",
        value: priorityValue,
        className: "prio-t " + priorityValue,
        text: priorityLabel(priorityValue),
        title: priorityValue ? "" : "No priority set",
      };
    } else {
      priority = {
        kind: "select",
        value: priorityValue,
        text: "",
        ariaLabel: "Priority for " + r.name,
        dataFkey: "p:" + r.id,
        options: PRIO.map(function (p) {
          return { value: p.k, label: p.k ? p.t : "—" };
        }),
      };
    }

    var news = NEWS().ids[r.id];
    if (news) {
      flags.push({
        id: "new",
        className: "flag new",
        title: "Since your last visit: " + news.what.join("; "),
        ariaLabel: "New since your last visit: " + news.what.join("; "),
        text: "New",
      });
    }
    if (readyKeys(r)[0] === "ready") {
      flags.push({
        id: "ready",
        className: "flag ok",
        title: "Ready to build",
        icon: "i-check",
      });
    }
    var suggestionCount = r.kind === "feature" ? r.sugg.length : 0,
      pendingSuggestions = suggestionCount ? pendingSugg(r) : 0;
    if (suggestionCount) {
      flags.push({
        id: "suggestions",
        className: "flag" + (pendingSuggestions ? " hot" : ""),
        title:
          plural(suggestionCount, "suggestion") +
          (pendingSuggestions
            ? ", " + pendingSuggestions + " waiting for your call"
            : ""),
        icon: "i-bulb",
        text: String(suggestionCount),
      });
    }
    var issueCount =
      r.kind === "feature"
        ? window.FMCore.countOpenFeatureIssues(ISSUES[r.id])
        : 0;
    if (issueCount) {
      flags.push({
        id: "issues",
        className: "flag hot",
        title: plural(issueCount, "open issue"),
        ariaLabel: plural(issueCount, "open issue"),
        icon: "i-link",
        text: String(issueCount),
      });
    }
    var questionCount = openCount(r);
    if (questionCount) {
      flags.push({
        id: "questions",
        className: "flag hot",
        title: plural(questionCount, "open question"),
        icon: "i-help",
        text: String(questionCount),
      });
    }
    if (pmF(r.id).note) {
      flags.push({
        id: "note",
        className: "flag",
        title: "Your note: " + pmF(r.id).note,
        icon: "i-note",
      });
    }
    if (r.kind === "add") {
      var suggestionStatus = suggStatus(r.id);
      flags.push({
        id: "suggestion-status",
        className:
          "sts" +
          (suggestionStatus === "accepted"
            ? " done"
            : suggestionStatus
              ? " off"
              : ""),
        text: suggestionStatus
          ? suggestionStatus[0].toUpperCase() + suggestionStatus.slice(1)
          : "Untriaged",
      });
    }

    return {
      id: r.id,
      kind: r.kind,
      name: r.name,
      desc: r.desc,
      area: r.area,
      suggestedLabel: "Suggested",
      retiredTitle: r.retired
        ? "Removed from the checklist on " +
          r.retired +
          "; kept with what was decided about it"
        : undefined,
      phase: phase,
      status: status,
      design: design,
      priority: priority,
      flags: flags,
    };
  }
  function featureTableGroup(g) {
    var collapsed = !!(g.key && st.collapsed[st.group + ":" + g.key]),
      G = g.key ? GROUPS[st.group] : null,
      statusCounts = { live: 0, clickable: 0, drawn: 0 };
    g.rows.forEach(function (r) {
      if (Object.prototype.hasOwnProperty.call(statusCounts, r.status)) {
        statusCounts[r.status] += 1;
      }
    });
    return {
      key: g.key,
      label: G ? G.name(g.key) : "",
      subtitle: G ? G.sub(g.key) : "",
      collapsed: collapsed,
      rows: g.rows.map(featureTableRow),
      statusCounts: statusCounts,
    };
  }
  var featureTableIsland = null,
    featureTableCopyMenuIsland = null;
  function renderList() {
    var table = document.getElementById("ft");
    table.classList.toggle("by-area", st.group === "area");
    table.querySelectorAll("thead th").forEach(function (th) {
      var b = th.querySelector("button[data-s]");
      if (!b) return;
      if (st.sort === b.dataset.s)
        th.setAttribute("aria-sort", st.dir === 1 ? "ascending" : "descending");
      else th.removeAttribute("aria-sort");
    });
    var list = visible();
    var groups = grouped(list);
    var nav = [];
    var islands = window.FeatureMapIslands;
    var copyMenu = document.getElementById("copyMenu"),
      copyMenuHost =
        copyMenu && copyMenu.querySelector("[data-react-copy-menu-host]"),
      legacyCopyMenu =
        copyMenu && copyMenu.querySelector("[data-legacy-copy-menu]");
    if (copyMenuHost && legacyCopyMenu) {
      if (
        featureTableCopyMenuIsland &&
        featureTableCopyMenuIsland !== islands
      ) {
        featureTableCopyMenuIsland.unmountIsland(copyMenuHost);
        featureTableCopyMenuIsland = null;
      }
      if (islands && typeof islands.mountFeatureTableCopyMenu === "function") {
        copyMenuHost.hidden = false;
        legacyCopyMenu.hidden = true;
        featureTableCopyMenuIsland = islands;
        islands.mountFeatureTableCopyMenu(copyMenuHost, {
          t: T,
          onCopy: copyList,
        });
      } else {
        if (featureTableCopyMenuIsland) {
          featureTableCopyMenuIsland.unmountIsland(copyMenuHost);
          featureTableCopyMenuIsland = null;
        }
        copyMenuHost.hidden = true;
        legacyCopyMenu.hidden = false;
      }
    }
    if (islands && typeof islands.mountFeatureTable === "function") {
      var tableGroups = groups.map(featureTableGroup),
        body = table.querySelector("tbody[data-react-feature-table]");
      if (featureTableIsland && featureTableIsland !== islands) {
        if (body && typeof featureTableIsland.unmountIsland === "function")
          featureTableIsland.unmountIsland(body);
        featureTableIsland = null;
      }
      tableGroups.forEach(function (g) {
        if (!g.collapsed) {
          g.rows.forEach(function (r) {
            nav.push(r.id);
          });
        }
      });
      if (!body) {
        Array.prototype.slice.call(table.tBodies).forEach(function (b) {
          b.remove();
        });
        body = document.createElement("tbody");
        body.setAttribute("data-react-feature-table", "");
        table.appendChild(body);
      } else {
        Array.prototype.slice.call(table.tBodies).forEach(function (b) {
          if (b !== body) b.remove();
        });
      }
      featureTableIsland = islands;
      islands.mountFeatureTable(body, {
        groups: tableGroups,
        groupBy: st.group,
        selectedFeatureId: st.sel || null,
        t: T,
        onOpenFeature: function (featureId) {
          openDrawer(featureId, true);
        },
        onOpenDesign: function (featureId) {
          FB.open(featureId);
        },
        onSetPriority: function (featureId, priority) {
          var feature = BYID[featureId];
          if (!feature) return;
          wsFeatureCommand("Set priority for “" + feature.name + "”", {
            type: "feature.setPriority",
            featureIds: [featureId],
            priority: priority,
          });
        },
        onToggleGroup: function (groupKey) {
          panelViewState.toggleFeatureGroup(st.group + ":" + groupKey);
          persist();
          renderList();
        },
      });
    } else {
      if (featureTableIsland) {
        var reactBody = table.querySelector("tbody[data-react-feature-table]");
        if (
          reactBody &&
          typeof featureTableIsland.unmountIsland === "function"
        ) {
          featureTableIsland.unmountIsland(reactBody);
        }
        featureTableIsland = null;
      }
      Array.prototype.slice.call(table.tBodies).forEach(function (b) {
        b.remove();
      });
      groups.forEach(function (g) {
        var tb = el("tbody"),
          collapsed = !!(g.key && st.collapsed[st.group + ":" + g.key]);
        if (g.key) {
          var G = GROUPS[st.group];
          var btn = el(
            "button",
            {
              type: "button",
              class: "gbtn",
              "aria-expanded": String(!collapsed),
              "data-fkey": "g:" + st.group + ":" + g.key,
              onclick: function () {
                var k = st.group + ":" + g.key;
                panelViewState.toggleFeatureGroup(k);
                persist();
                renderList();
              },
            },
            [
              icon("i-chev", "chev"),
              G.name(g.key),
              el("span", { class: "n", text: String(g.rows.length) }),
              G.sub(g.key)
                ? el("span", { class: "gsub", text: G.sub(g.key) })
                : null,
              sbar(g.rows),
            ],
          );
          tb.appendChild(
            el("tr", { class: "gh" }, [
              el("th", { colspan: "7", scope: "rowgroup" }, [btn]),
            ]),
          );
        }
        if (!collapsed)
          g.rows.forEach(function (r) {
            tb.appendChild(rowEl(r));
            nav.push(r.id);
          });
        table.appendChild(tb);
      });
    }
    st.nav = nav;
    var nf = list.filter(function (r) {
        return r.kind === "feature";
      }).length,
      na = list.length - nf;
    document.getElementById("count").textContent =
      nf +
      " of " +
      feats.length +
      " features" +
      (na ? " · " + na + " suggested" : "");
    document.getElementById("empty").hidden = list.length > 0;
    if (hasFB)
      FB.sequence(
        nav.filter(function (id) {
          return BYID[id].bound;
        }),
      );
  }

  // ---------- roadmap ----------
  var dragId = "";
  var featureRoadmapIsland = null;
  function renderRoad() {
    var box = document.getElementById("rm");
    var list = window.FMCore.sorted(
      sorted(visible()),
      function (r) {
        return [PRANK[prio(r)], AREAS.indexOf(r.area), r.i];
      },
      1,
    );
    var nav = list.map(function (r) {
      return r.id;
    });
    var columns = window.FMCore.groupRowsByOrder(
      list,
      PHASES.map(function (p) {
        return p.k;
      }),
      effPhase,
      true,
    );

    var islands = window.FeatureMapIslands;
    if (islands && typeof islands.mountFeatureRoadmap === "function") {
      if (featureRoadmapIsland && featureRoadmapIsland !== islands) {
        if (typeof featureRoadmapIsland.unmountIsland === "function")
          featureRoadmapIsland.unmountIsland(box);
        featureRoadmapIsland = null;
      }
      if (!featureRoadmapIsland) box.textContent = "";

      var roadmapColumns = PHASES.map(function (p, index) {
        var rows = columns[index].rows;
        var statusCounts = { live: 0, clickable: 0, drawn: 0 };
        var projectedRows = rows.map(function (r) {
          var row = featureTableRow(r);
          var priorityValue = prio(r);
          if (Object.prototype.hasOwnProperty.call(statusCounts, r.status))
            statusCounts[r.status] += 1;
          return {
            id: row.id,
            kind: row.kind,
            name: row.name,
            area: row.area,
            inferredTitle: row.phase.inferredTitle,
            movedTitle: moved(r)
              ? "Moved by you from " + (PH[r.phase] ? PH[r.phase].t : r.phase)
              : undefined,
            status: row.status,
            design: row.design,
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
          ariaLabel: p.t + ", " + plural(rows.length, "feature"),
          emptyText: "Nothing here with these filters.",
          rows: projectedRows,
          statusCounts: statusCounts,
        };
      });

      featureRoadmapIsland = islands;
      islands.mountFeatureRoadmap(box, {
        columns: roadmapColumns,
        selectedFeatureId: st.sel || null,
        canWrite: !!PM.canWrite,
        onOpenFeature: function (featureId) {
          openDrawer(featureId, true);
        },
        onOpenDesign: function (featureId) {
          FB.open(featureId);
        },
        onMoveFeature: function (featureId, phaseId) {
          var feature = BYID[featureId];
          var phase = PH[phaseId];
          if (
            !PM.canWrite ||
            !feature ||
            !phase ||
            effPhase(feature) === phaseId
          )
            return;
          wsFeatureCommand("Move “" + feature.name + "” to " + phase.t, {
            type: "feature.moveToPhase",
            featureIds: [featureId],
            phaseId: phaseId,
          });
          toast(feature.name + " → " + phase.t);
        },
      });
    } else {
      if (featureRoadmapIsland) {
        if (typeof featureRoadmapIsland.unmountIsland === "function")
          featureRoadmapIsland.unmountIsland(box);
        featureRoadmapIsland = null;
      }
      box.textContent = "";

      PHASES.forEach(function (p, index) {
        var rows = columns[index].rows;
        var col = el("section", {
          class: "col",
          "aria-label": p.t + ", " + plural(rows.length, "feature"),
        });
        col.appendChild(
          el("div", { class: "colh" }, [
            el("div", { class: "colh-top" }, [
              el("b", { text: p.t }),
              el("span", { class: "cnt", text: String(rows.length) }),
            ]),
            el("span", { class: "s", text: p.s }),
            sbar(rows),
          ]),
        );
        rows.forEach(function (r) {
          var canDrag = PM.canWrite && r.kind === "feature";
          var card = el("article", {
            class: "rc" + (r.kind === "add" ? " sugg" : ""),
            "aria-current": st.sel === r.id ? "true" : null,
            draggable: canDrag ? "true" : null,
            "data-id": r.id,
          });
          var meta = el("div", { class: "rmeta" }, [
            el("span", { text: r.area }),
            r.inf && !moved(r)
              ? el("span", {
                  class: "mk",
                  title:
                    r.phaseFrom === "app"
                      ? "Placed here because the app already has it"
                      : "Phase inferred by Claude",
                })
              : null,
            moved(r)
              ? el("span", {
                  title: "Moved by you from " + PH[r.phase].t,
                  text: "moved",
                })
              : null,
            statusEl(r),
          ]);
          if (r.bound && hasFB) meta.appendChild(designBtn(r, true));
          var pv = prio(r);
          if (pv)
            meta.appendChild(
              el("span", { class: "prio-t " + pv, text: priorityLabel(pv) }),
            );
          var fl = flagsEl(r);
          if (fl.childNodes.length) meta.appendChild(fl);
          add(card, [
            el("button", {
              type: "button",
              class: "rname",
              "data-fkey": "r:" + r.id,
              text: r.name,
              onclick: function () {
                openDrawer(r.id, true);
              },
            }),
            meta,
          ]);
          if (canDrag) {
            card.addEventListener("dragstart", function (e) {
              dragId = r.id;
              card.classList.add("dragging");
              try {
                e.dataTransfer.setData("text/plain", r.id);
                e.dataTransfer.effectAllowed = "move";
              } catch (x) {
                /* ignore */
              }
            });
            card.addEventListener("dragend", function () {
              dragId = "";
              card.classList.remove("dragging");
              document.querySelectorAll(".col.drop").forEach(function (c) {
                c.classList.remove("drop");
              });
            });
          }
          col.appendChild(card);
        });
        if (!rows.length)
          col.appendChild(
            el("p", {
              class: "col-empty",
              text: "Nothing here with these filters.",
            }),
          );
        col.addEventListener("dragover", function (e) {
          if (!dragId) return;
          e.preventDefault();
          col.classList.add("drop");
        });
        col.addEventListener("dragleave", function (e) {
          if (!col.contains(e.relatedTarget)) col.classList.remove("drop");
        });
        col.addEventListener("drop", function (e) {
          e.preventDefault();
          col.classList.remove("drop");
          var id = dragId;
          dragId = "";
          var r = BYID[id];
          if (!r || effPhase(r) === p.k) return;
          wsFeatureCommand("Move “" + r.name + "” to " + p.t, {
            type: "feature.moveToPhase",
            featureIds: [id],
            phaseId: p.k,
          });
          toast(r.name + " → " + p.t);
        });
        box.appendChild(col);
      });
    }
    st.nav = nav;
    var nf = list.filter(function (r) {
      return r.kind === "feature";
    }).length;
    document.getElementById("count").textContent =
      nf + " of " + feats.length + " features";
    document.getElementById("rmHint").textContent = PM.canWrite
      ? "Drag a card to another phase to move it. Moves are saved for everyone with edit access and shown with a dashed phase."
      : PM.mode === "local"
        ? "Open this page in Claude to move features between phases."
        : "Moving features between phases needs edit access to this page.";
    if (hasFB)
      FB.sequence(
        nav.filter(function (id) {
          return BYID[id].bound;
        }),
      );
  }

  // ---------- overview: the whole product on one screen ----------
  // Overview first, details on demand. One square per feature (countable; nothing hidden in an area or a bubble's
  // size), areas as rows and phases as columns, colored by one question at a time. The bar above is the legend and
  // the totals at once; pressing a key, a filter or a search lights up what matches and dims the rest.
  function T(s) {
    return window.FeatureMapI18n ? window.FeatureMapI18n.tr(s) : s;
  }
  function statusSw(k, i) {
    var known = {
      live: "good",
      clickable: "accent",
      drawn: "gray",
      none: "hollow",
    };
    return (
      known[k] ||
      (i === STATUS.length - 1
        ? "hollow"
        : ["good", "accent", "gray"][Math.min(i, 2)])
    );
  }
  function readyBucket(r) {
    return window.FMCore.readyBucket(blockersOf(r));
  }
  function checkBucket(r) {
    return window.FMCore.checkBucket(
      PLATS.map(function (p) {
        return checkOf(r.id, p.k);
      }),
    );
  }
  var OVC = {
    design: {
      t: "Design",
      of: function (r) {
        return r.quality && r.status === "none" ? "quality" : r.status;
      },
      cats: function () {
        var c = STATUS.map(function (s, i) {
          return { k: s.k, t: s.t, s: s.s, sw: statusSw(s.k, i) };
        });
        if (
          feats.some(function (r) {
            return r.quality && r.status === "none";
          })
        )
          c.push({
            k: "quality",
            t: "A quality, not a screen",
            s: "Checked in the build, not on the design",
            sw: "quality",
          });
        return c;
      },
    },
    ready: {
      t: READY[0].t,
      of: readyBucket,
      cats: function () {
        return [{ k: "ready", t: READY[0].t, s: READY[0].s, sw: "good" }]
          .concat(
            PLATS.length
              ? [
                  {
                    k: "verify",
                    t: "Not working everywhere yet",
                    s: "Planned, designed and decided; not yet working on every platform",
                    sw: "warn",
                  },
                ]
              : [],
          )
          .concat([
            {
              k: "plan",
              t: "Needs a phase or a priority",
              s: "Decided and designed; not placed in a phase, or no priority yet",
              sw: "gray",
            },
            {
              k: "call",
              t: "Waiting for a call",
              s: "An open question, a way to choose or a suggestion to triage",
              sw: "accent",
            },
            {
              k: "design",
              t: "Not designed",
              s: "Nothing drawn for it yet",
              sw: "hollow",
            },
            {
              k: "out",
              t: "Left out",
              s: "Won't do, removed from the app, or no longer in the checklist",
              sw: "faint",
            },
          ]);
      },
    },
    prio: {
      t: "Priority",
      of: function (r) {
        return prio(r);
      },
      cats: function () {
        var n = 0;
        return PRIO.map(function (p) {
          return {
            k: p.k,
            t: p.t,
            sw: !p.k
              ? "hollow"
              : p.exclude
                ? "faint"
                : ["ink", "ink3", "gray"][Math.min(n++, 2)],
          };
        });
      },
    },
  };
  if (PLATS.length)
    OVC.checks = {
      t: "Test runs",
      of: checkBucket,
      cats: function () {
        return [
          { k: "works", t: "Works everywhere", sw: "good" },
          { k: "partly", t: "Checked on some platforms", sw: "gray" },
          { k: "differs", t: "Differs somewhere", sw: "warn" },
          { k: "fails", t: "Does not work somewhere", sw: "bad" },
          { k: "unchecked", t: "Not checked yet", sw: "hollow" },
        ];
      },
    };
  function ovEnc() {
    return OVC[st.ovColor] ? st.ovColor : "design";
  }
  function filtersOn() {
    return (
      Object.keys(st.f).some(function (k) {
        return st.f[k].length;
      }) ||
      !!st.source ||
      !!st.q ||
      !!st.only
    );
  }
  function miniBar(counts, cats) {
    var b = el("span", { class: "ov-mb", "aria-hidden": "true" });
    cats.forEach(function (c) {
      var n = counts.get(c.k) || 0;
      if (n) {
        var i = el("i", { class: "sw-" + c.sw });
        i.style.flex = n + " 1 0";
        b.appendChild(i);
      }
    });
    return b;
  }
  var overviewIsland = null;
  function unmountOverviewIsland() {
    if (!overviewIsland) return;
    overviewIsland.unmountIsland(document.getElementById("ovView"));
    overviewIsland = null;
  }
  function renderOvCtl() {
    var box = document.getElementById("ovCtl");
    box.textContent = "";
    if (st.mode === "table") return;
    if (st.mode === "ws") {
      var nfw =
        Object.keys(st.f).reduce(function (n, k) {
          return n + st.f[k].length;
        }, 0) +
        (st.source ? 1 : 0) +
        (st.q ? 1 : 0) +
        (st.only ? 1 : 0);
      var u = WS.undo[WS.undo.length - 1],
        rd = WS.redo[WS.redo.length - 1];
      add(box, [
        el(
          "button",
          {
            type: "button",
            class: "btn",
            "aria-expanded": String(WS.menu === "lists"),
            "data-fkey": "wt:lists",
            onclick: function () {
              WS.menu = WS.menu === "lists" ? "" : "lists";
              WS.listQuery = "";
              WS.confirmDeleteList = "";
              renderWork();
              var q = document.querySelector('[data-fkey="wl-query"]');
              if (q) q.focus({ preventScroll: true });
            },
          },
          [icon("i-list"), "Lists"],
        ),
        el(
          "button",
          {
            type: "button",
            class: "btn",
            "aria-pressed": String(!!WSV.rail),
            "data-fkey": "wt:rail",
            title: "Show or hide the list order",
            onclick: function () {
              WSV.rail = !WSV.rail;
              wsSave();
              renderWork();
            },
          },
          ["Order"],
        ),
        el(
          "button",
          {
            type: "button",
            class: "btn",
            "data-pop": "1",
            "aria-expanded": String(WS.menu === "filters"),
            "data-fkey": "wt:filters",
            onclick: function () {
              WS.menu = WS.menu === "filters" ? "" : "filters";
              renderWork();
            },
          },
          [
            icon("i-filter"),
            "Filters",
            nfw ? el("span", { class: "n mono", text: String(nfw) }) : null,
            el("kbd", { text: "." }),
          ],
        ),
        el(
          "button",
          {
            type: "button",
            class: "btn",
            disabled: !u,
            "data-fkey": "wt:undo",
            title: u ? "Undo: " + u.label + " (⌘Z)" : "Nothing to undo",
            onclick: wsUndo,
          },
          ["Undo", el("kbd", { text: "⌘Z" })],
        ),
        el(
          "button",
          {
            type: "button",
            class: "btn",
            disabled: !rd,
            "data-fkey": "wt:redo",
            title: rd ? "Redo: " + rd.label + " (⇧⌘Z)" : "Nothing to redo",
            onclick: wsRedo,
          },
          ["Redo"],
        ),
      ]);
      return;
    }
    if (st.mode === "graph") {
      var nf =
        Object.keys(st.f).reduce(function (n, k) {
          return n + st.f[k].length;
        }, 0) +
        (st.source ? 1 : 0) +
        (st.q ? 1 : 0) +
        (st.only ? 1 : 0);
      var tool = function (ic, label, n, key, fn, o) {
        return el(
          "button",
          {
            type: "button",
            class: "btn",
            "data-pop": o.pop ? "1" : null,
            "aria-expanded": o.pop ? String(st.gpop === o.pop) : null,
            "aria-pressed": o.pressed != null ? String(o.pressed) : null,
            "data-fkey": "gt:" + key,
            onclick: fn,
          },
          [
            icon(ic),
            label,
            n ? el("span", { class: "n mono", text: String(n) }) : null,
            el("kbd", { text: key }),
          ],
        );
      };
      add(box, [
        tool(
          "i-filter",
          "Filters",
          nf,
          ".",
          function () {
            togglePop("filters");
          },
          { pop: "filters" },
        ),
        tool(
          "i-list",
          "Lists",
          myLists().length,
          "l",
          function () {
            togglePop("lists");
          },
          { pop: "lists" },
        ),
        tool(
          "i-queue",
          "Queue",
          queue().length,
          "q",
          function () {
            panelViewState.toggleQueue();
            persist();
            renderWork();
          },
          { pressed: !!st.qOpen },
        ),
      ]);
      return;
    }
    var g = el("div", {
      class: "seg",
      role: "group",
      "aria-label": "Color by",
    });
    Object.keys(OVC).forEach(function (k) {
      g.appendChild(
        el("button", {
          type: "button",
          "aria-pressed": String(ovEnc() === k),
          "data-fkey": "ovc:" + k,
          text: OVC[k].t,
          onclick: function () {
            panelViewState.setOverviewColor(k);
            featureFilters.setOverviewPick(null);
            persist();
            renderWork();
          },
        }),
      );
    });
    var names = el("input", { type: "checkbox", "data-fkey": "ov-names" });
    names.checked = !!st.ovNames;
    names.addEventListener("change", function () {
      panelViewState.setOverviewNames(names.checked);
      persist();
      renderWork();
    });
    add(box, [
      el("span", { class: "ctl-l" }, ["Color by", g]),
      el("label", { class: "switch" }, [names, el("span", { text: "Names" })]),
    ]);
  }
  function renderOverview() {
    var box = document.getElementById("ovView");
    box.classList.toggle("names", !!st.ovNames);
    var ek = ovEnc(),
      enc = OVC[ek],
      cats = enc.cats();
    var CAT = {};
    cats.forEach(function (c) {
      CAT[c.k] = c;
    });
    var on = filtersOn();
    var picked = st.ovPick != null;
    var news = NEWS();
    var overview = window.FMCore.projectFeatureOverview({
      rows: feats,
      areaOrder: AREAS,
      phases: PHASES,
      currentPhase: CURRENT,
      categories: cats,
      selectedCategory: st.ovPick,
      filtersActive: on,
      matchesFilters: match,
      categoryOf: enc.of,
      phaseOf: effPhase,
      isExcluded: excluded,
      blockersOf: blockersOf,
      isNew: function (r) {
        return !!news.ids[r.id];
      },
    });
    var islands = window.FeatureMapIslands;
    if (islands && typeof islands.mountFeatureOverview === "function") {
      if (overviewIsland && overviewIsland !== islands) {
        overviewIsland.unmountIsland(box);
      }
      if (overviewIsland !== islands) box.textContent = "";
      overviewIsland = islands;

      var islandNav = [];
      overview.areas.forEach(function (area) {
        area.cells.forEach(function (cell) {
          cell.features.forEach(function (feature) {
            islandNav.push(feature.row.id);
          });
        });
      });
      var currentPhase = PH[CURRENT];
      var islandCalls = needCall();
      islands.mountFeatureOverview(box, {
        projection: overview,
        currentPhase: CURRENT,
        currentPhaseTitle: currentPhase ? currentPhase.t : "",
        currentPhaseSummary: currentPhase ? currentPhase.s || "" : "",
        selectedCategory: st.ovPick == null ? null : st.ovPick,
        selectedFeatureId: st.sel || null,
        showNames: !!st.ovNames,
        filtersActive: on,
        readyText: READY_TEXT,
        waitingCallsCount: islandCalls.all,
        t: T,
        plural: plural,
        tooltipFor: function (feature) {
          var r = feature.row;
          var p = effPhase(r);
          var priority = prio(r);
          var newsForFeature = news.ids[r.id];
          return window.FMCore.projectFeatureOverviewTooltip({
            row: r,
            encodingKey: ek,
            categoryKey: feature.categoryKey,
            categories: cats,
            designCategoryKey: OVC.design.of(r),
            designCategories: OVC.design.cats(),
            phaseLabel: PH[p] ? PH[p].t : p,
            priorityLabel: priority ? priorityLabel(priority) : undefined,
            blockers: blockersOf(r),
            blockerLabels: READY.map(function (item) {
              return { k: item.k, t: T(item.t) };
            }),
            newReasons: newsForFeature ? newsForFeature.what : [],
          });
        },
        onReadyClick: function () {
          panelViewState.setOverviewColor("ready");
          featureFilters.setOverviewPick("ready");
          persist();
          renderWork();
        },
        onCallsClick: function () {
          go("decisions");
        },
        onToggleCategory: function (categoryKey) {
          featureFilters.setOverviewPick(
            st.ovPick === categoryKey ? null : categoryKey,
          );
          renderWork();
        },
        onShowHighlighted: function () {
          if (picked)
            featureFilters.setOnlyFilter({
              t: CAT[st.ovPick] ? CAT[st.ovPick].t : st.ovPick,
              ids: overview.highlightedRows.map(function (r) {
                return r.id;
              }),
            });
          featureFilters.setOverviewPick(null);
          go("table");
        },
        onClear: function () {
          featureFilters.setOverviewPick(null);
          clearAll();
        },
        onSelectPhase: function (phaseKey) {
          applyPreset({ phase: [phaseKey] });
          go("table");
        },
        onSelectArea: function (area) {
          applyPreset({ area: [area] });
          go("table");
        },
        onOpenFeature: function (featureId) {
          openDrawer(featureId, true);
        },
        onSelectFeature: function (featureId) {
          st.sel = featureId;
        },
      });

      st.nav = islandNav;
      document.getElementById("count").textContent =
        (on || picked ? overview.highlightedCount : feats.length) +
        " of " +
        feats.length +
        " features";
      if (hasFB)
        FB.sequence(
          islandNav.filter(function (id) {
            return BYID[id].bound;
          }),
        );
      return;
    }
    unmountOverviewIsland();
    box.textContent = "";
    var nLit = overview.highlightedCount;
    var areas = overview.areas;
    var planned = overview.plannedPhaseCount;

    // Headline: the size of the product, and where the current phase stands.
    var cur = overview.currentPhaseCount;
    var curReady = overview.currentPhaseReadyCount;
    var nc = needCall();
    var sub = el("p", { class: "ov-sub" }, [
      el("span", { class: "ov-now", text: "Now" }),
      el("span", null, [
        PH[CURRENT]
          ? PH[CURRENT].t + (PH[CURRENT].s ? " · " + PH[CURRENT].s : "")
          : "",
      ]),
      el("span", { text: plural(cur, "feature") }),
      el(
        "button",
        {
          type: "button",
          class: "ov-calls",
          "data-fkey": "ov-ready",
          onclick: function () {
            panelViewState.setOverviewColor("ready");
            featureFilters.setOverviewPick("ready");
            persist();
            renderWork();
          },
        },
        [el("b", { text: String(curReady) }), " " + READY_TEXT],
      ),
      nc.all
        ? el("button", {
            type: "button",
            class: "ov-calls",
            "data-fkey": "ov-calls",
            text: plural(nc.all, "call") + " waiting",
            onclick: function () {
              go("decisions");
            },
          })
        : null,
    ]);
    add(
      box,
      el("div", { class: "ov-top" }, [
        el("div", null, [
          el("h2", {
            class: "ov-title",
            text:
              plural(feats.length, "feature") +
              " in " +
              plural(areas.length, "area") +
              ", across " +
              plural(planned, "phase"),
          }),
          sub,
        ]),
      ]),
    );

    // The legend is the summary: one bar of every feature, and a key per answer with its count.
    var total = overview.totalCount || 1;
    var sum = el("div", { class: "ov-sum", "aria-hidden": "true" }),
      keys = el("div", {
        class: "ov-keys",
        role: "group",
        "aria-label":
          "What the colors mean. Press one to light up those features.",
      });
    overview.categories.forEach(function (summary) {
      var c = summary.category;
      var n = summary.count;
      if (n) {
        var i = el("i", { class: "sw-" + c.sw });
        i.style.flex = n + " 1 0";
        sum.appendChild(i);
      }
      if (!n && c.k === "") return;
      var pressed = picked && st.ovPick === c.k;
      keys.appendChild(
        el(
          "button",
          {
            type: "button",
            class: "ov-key" + (n ? "" : " zero"),
            "aria-pressed": String(pressed),
            disabled: !n && !pressed,
            "data-fkey": "ovk:" + c.k,
            title: c.s || null,
            onclick: function () {
              featureFilters.setOverviewPick(pressed ? null : c.k);
              renderWork();
            },
          },
          [
            el("span", { class: "ov-sw sw-" + c.sw }),
            c.t,
            el("b", { text: String(n) }),
            el("span", {
              class: "pc",
              text: Math.round((n / total) * 100) + "%",
            }),
          ],
        ),
      );
    });
    var nNew = overview.newCount;
    if (nNew)
      keys.appendChild(
        el("span", { class: "ov-key mark" }, [
          el("span", { class: "ov-dot", "aria-hidden": "true" }),
          "New since your last visit",
          el("b", { text: String(nNew) }),
        ]),
      );
    add(box, el("div", { class: "ov-legend" }, [sum, keys]));

    // What is lit, and how to see it as a list.
    if (on || picked) {
      add(
        box,
        el("div", { class: "ov-note", role: "status" }, [
          el("span", {
            text: nLit + " of " + overview.totalCount + " match",
          }),
          el("button", {
            type: "button",
            class: "linkbtn",
            "data-fkey": "ov-totable",
            text: "Show them in the table",
            onclick: function () {
              if (picked)
                featureFilters.setOnlyFilter({
                  t: CAT[st.ovPick] ? CAT[st.ovPick].t : st.ovPick,
                  ids: overview.highlightedRows.map(function (r) {
                    return r.id;
                  }),
                });
              featureFilters.setOverviewPick(null);
              go("table");
            },
          }),
          el("button", {
            type: "button",
            class: "linkbtn",
            "data-fkey": "ov-clear",
            text: "Clear",
            onclick: function () {
              featureFilters.setOverviewPick(null);
              clearAll();
            },
          }),
        ]),
      );
    }

    // The matrix.
    var nav = [];
    var cols = overview.phaseSummaries.map(function (summary) {
      var w = st.ovNames
        ? 190
        : Math.max(104, Math.min(300, summary.maxAreaCount * 20 + 26));
      return "minmax(" + w + "px, " + w + "fr)";
    });
    var grid = el("div", { class: "ov-grid", id: "ovGrid" });
    grid.style.gridTemplateColumns = "minmax(150px, 210px) " + cols.join(" ");
    var hr = el("div", { class: "ov-row ov-hr" }, [
      el("div", { class: "ov-corner eyebrow", text: "Area" }),
    ]);
    overview.phaseSummaries.forEach(function (summary) {
      var p = summary.phase;
      hr.appendChild(
        el(
          "button",
          {
            type: "button",
            class: "ov-ch" + (p.k === CURRENT ? " now" : ""),
            "data-fkey": "ovp:" + p.k,
            "aria-label":
              T(p.t) +
              ": " +
              T(plural(summary.count, "feature")) +
              " · " +
              T("Show in the table"),
            onclick: function () {
              applyPreset({ phase: [p.k] });
              go("table");
            },
          },
          [
            el("span", { class: "ov-pn" }, [
              p.t,
              p.k === CURRENT
                ? el("span", { class: "ov-now", text: "Now" })
                : null,
            ]),
            p.s ? el("span", { class: "ov-ps", text: p.s }) : null,
            el("span", { class: "ov-m" }, [
              miniBar(summary.categoryCounts, cats),
              el("span", { class: "n", text: String(summary.count) }),
            ]),
          ],
        ),
      );
    });
    grid.appendChild(hr);
    areas.forEach(function (areaSummary) {
      var a = areaSummary.area;
      var row = el("div", { class: "ov-row", role: "group", "aria-label": a });
      row.appendChild(
        el(
          "button",
          {
            type: "button",
            class: "ov-rh",
            "data-fkey": "ova:" + a,
            "aria-label":
              a +
              ": " +
              T(plural(areaSummary.count, "feature")) +
              " · " +
              T("Show in the table"),
            onclick: function () {
              applyPreset({ area: [a] });
              go("table");
            },
          },
          [
            el("span", { class: "ov-an", text: a }),
            el("span", { class: "ov-m" }, [
              miniBar(areaSummary.categoryCounts, cats),
              el("span", { class: "n", text: String(areaSummary.count) }),
            ]),
          ],
        ),
      );
      areaSummary.cells.forEach(function (areaCell) {
        var k = areaCell.phase.k;
        var rows = areaCell.features;
        var cell = el("div", {
          class: "ov-cell" + (k === CURRENT ? " now" : ""),
          role: "group",
          "aria-label":
            a +
            " · " +
            T(areaCell.phase.t) +
            ": " +
            T(plural(rows.length, "feature")),
        });
        rows.forEach(function (feature) {
          var r = feature.row;
          var c = CAT[feature.categoryKey] || { t: "", sw: "gray" };
          var t = el(
            "button",
            {
              type: "button",
              class:
                "ot sw-" +
                c.sw +
                (feature.highlighted ? "" : " dim") +
                (feature.isNew ? " new" : "") +
                (r.retired ? " retired" : ""),
              "data-id": r.id,
              "data-fkey": "o:" + r.id,
              tabindex: "-1",
              "aria-current": st.sel === r.id ? "true" : null,
              "aria-label":
                r.name +
                " · " +
                T(c.t) +
                (feature.isNew ? " · " + T("New since your last visit") : ""),
            },
            st.ovNames ? [el("span", { text: r.name })] : null,
          );
          cell.appendChild(t);
          nav.push(r.id);
        });
        row.appendChild(cell);
      });
      grid.appendChild(row);
    });
    var tiles = grid.querySelectorAll(".ot");
    var first =
      grid.querySelector(
        '.ot[data-id="' + (st.sel || "").replace(/"/g, "") + '"]',
      ) ||
      grid.querySelector(".ot:not(.dim)") ||
      tiles[0];
    if (first) first.tabIndex = 0;
    box.appendChild(el("div", { class: "ov-scroll" }, [grid]));
    box.appendChild(
      el("p", {
        class: "ov-hint",
        text: st.ovNames
          ? "Point at a feature to read about it, click it to open it. Click an area or a phase to list it in the table."
          : "Each square is one feature. Point at it to read it, click it to open it. Click an area or a phase to list it in the table.",
      }),
    );
    wireOverview(grid);
    st.nav = nav;
    document.getElementById("count").textContent =
      (on || picked ? nLit : feats.length) +
      " of " +
      feats.length +
      " features";
    if (hasFB)
      FB.sequence(
        nav.filter(function (id) {
          return BYID[id].bound;
        }),
      );
  }

  // A card beside the square under the pointer or the keyboard: what the feature is, and its answer to each question.
  var ovTip = null;
  function tipFor(r) {
    var ek = ovEnc();
    var p = effPhase(r);
    var priority = prio(r);
    var news = NEWS().ids[r.id];
    var tip = window.FMCore.projectFeatureOverviewTooltip({
      row: r,
      encodingKey: ek,
      categoryKey: OVC[ek].of(r),
      categories: OVC[ek].cats(),
      designCategoryKey: OVC.design.of(r),
      designCategories: OVC.design.cats(),
      phaseLabel: PH[p] ? PH[p].t : p,
      priorityLabel: priority ? priorityLabel(priority) : undefined,
      blockers: blockersOf(r),
      blockerLabels: READY.map(function (item) {
        return { k: item.k, t: T(item.t) };
      }),
      newReasons: news ? news.what : [],
    });
    return [
      el("b", { text: tip.name }),
      el("span", { class: "m", text: tip.meta }),
      tip.description
        ? el("span", { class: "d", text: tip.description })
        : null,
      el("span", { class: "k" }, [
        el("span", { class: "ov-sw sw-" + tip.category.swatch }),
        tip.category.title,
      ]),
      tip.designCategory
        ? el("span", { class: "k" }, [
            el("span", { class: "ov-sw sw-" + tip.designCategory.swatch }),
            tip.designCategory.title,
          ])
        : null,
      el("span", { class: "m", text: tip.designDescription }),
      tip.priorityLabel
        ? el("span", { class: "m" }, ["Priority", ": ", tip.priorityLabel])
        : null,
      tip.blockers.length
        ? el("span", { class: "m" }, ["Waiting on: ", tip.blockers.join(", ")])
        : null,
      tip.newReasons.length
        ? el("span", { class: "m" }, [
            "New since your last visit",
            ": ",
            tip.newReasons.join("; "),
          ])
        : null,
    ];
  }
  function showTip(t, content) {
    var r = BYID[t.dataset ? t.dataset.id : t.getAttribute("data-id")];
    if (!r && !content) return;
    tipAt(t.getBoundingClientRect(), content || tipFor(r));
  }
  function tipAt(b, content) {
    if (!ovTip) {
      ovTip = el("div", { class: "ov-tip", "aria-hidden": "true" });
      document.body.appendChild(ovTip);
    }
    ovTip.textContent = "";
    add(ovTip, content);
    ovTip.hidden = false;
    var w = ovTip.offsetWidth,
      h = ovTip.offsetHeight,
      vw = window.innerWidth,
      vh = window.innerHeight;
    var x = Math.min(Math.max(12, b.left + b.width / 2 - w / 2), vw - w - 12),
      y = b.top - h - 10;
    if (y < 12 + (document.querySelector(".top").offsetHeight || 0))
      y = Math.min(b.bottom + 10, vh - h - 12);
    ovTip.style.left = x + "px";
    ovTip.style.top = y + "px";
  }
  function hideTip() {
    if (ovTip) ovTip.hidden = true;
  }
  window.addEventListener("scroll", hideTip, { passive: true });
  function wireOverview(grid) {
    grid.addEventListener("mouseover", function (e) {
      var t = e.target.closest(".ot");
      if (t) showTip(t);
    });
    grid.addEventListener("mouseout", function (e) {
      var t = e.target.closest(".ot");
      if (t && !t.contains(e.relatedTarget)) hideTip();
    });
    grid.addEventListener("focusin", function (e) {
      var t = e.target.closest(".ot");
      if (t) showTip(t);
    });
    grid.addEventListener("focusout", hideTip);
    grid.addEventListener("click", function (e) {
      var t = e.target.closest(".ot");
      if (!t) return;
      hideTip();
      openDrawer(t.dataset.id, true);
    });
    // One stop in the tab order; the arrows move between squares (up and down to the nearest square in the next row).
    grid.addEventListener("keydown", function (e) {
      var t = e.target.closest(".ot");
      if (!t) return;
      var all = Array.prototype.slice.call(grid.querySelectorAll(".ot")),
        i = all.indexOf(t),
        to = null;
      if (e.key === "ArrowRight") to = all[i + 1];
      else if (e.key === "ArrowLeft") to = all[i - 1];
      else if (e.key === "Home") to = all[0];
      else if (e.key === "End") to = all[all.length - 1];
      else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        var rows = Array.prototype.slice.call(
            grid.querySelectorAll(".ov-row:not(.ov-hr)"),
          ),
          ri = rows.indexOf(t.closest(".ov-row")),
          d = e.key === "ArrowDown" ? 1 : -1;
        var bx = t.getBoundingClientRect(),
          cx = bx.left + bx.width / 2;
        for (var j = ri + d; j >= 0 && j < rows.length && !to; j += d) {
          var best = null,
            bd = Infinity;
          rows[j].querySelectorAll(".ot").forEach(function (o) {
            var r2 = o.getBoundingClientRect(),
              dx = Math.abs(r2.left + r2.width / 2 - cx);
            if (dx < bd) {
              bd = dx;
              best = o;
            }
          });
          to = best;
        }
      } else return;
      e.preventDefault();
      if (!to) return;
      t.tabIndex = -1;
      to.tabIndex = 0;
      to.focus();
      st.sel = to.dataset.id;
    });
  }

  // ---------- graph: areas as bubbles, features as dots, connections as layers ----------
  // The product at a glance: each area is a bubble whose ring fills with the share of its features designed and
  // decided; each feature is a dot colored by its condition; connections (user flows, shared decisions, the same
  // screen, links the PM draws) are layers switched on and off. A click opens a card beside the dot; Enter, the drawer.
  var NSV = "http://www.w3.org/2000/svg";
  function sv(tag, a) {
    var e = document.createElementNS(NSV, tag);
    Object.keys(a || {}).forEach(function (k) {
      if (a[k] != null) e.setAttribute(k, String(a[k]));
    });
    return e;
  }
  var COND = [
    {
      k: "approved",
      t: "Approved",
      s: "You approved it: designed, decided and ready to hand over",
    },
    {
      k: "review",
      t: "Ready for approval",
      s: "Designed and decided, with nothing open: waiting for your approval",
    },
    {
      k: "decision",
      t: "Needs a decision",
      s: "An open question, a way to choose, a conflict or a suggestion waits for a call",
    },
    {
      k: "develop",
      t: "Needs more work",
      s: "Not designed yet: only described",
    },
    {
      k: "experimental",
      t: "Experimental",
      s: "Not in the plan yet: no phase and not found in the app, or marked experimental",
    },
    {
      k: "out",
      t: "Left out",
      s: "Won't do, removed from the app, or no longer in the checklist",
    },
  ];
  var CONDK = {};
  COND.forEach(function (c) {
    CONDK[c.k] = c;
  });
  function condAuto(r) {
    return window.FMCore.automaticCondition(r, assessmentFacts(r));
  }
  function condOf(r) {
    return window.FMCore.conditionOf(
      r,
      assessmentFacts(r),
      pmF(r.id).cond,
      CONDK,
    );
  }
  function doneDesign(r) {
    return window.FMCore.isDesignDone(condOf(r));
  }
  function canAct() {
    if (PM.canWrite) return true;
    toast(
      PM.mode === "local"
        ? "Open this page in Claude to record this."
        : "Recording this needs edit access to this page.",
    );
    return false;
  }

  // Your queue: the exact order to work through, as a rank per feature (lower first). Moving one writes one record.
  function rankOf(id) {
    return window.FMCore.rankOf(pmF(id));
  }
  function queue() {
    return window.FMCore.queue(feats, PM.feat);
  }
  function queuePos(id) {
    return window.FMCore.queuePos(id, queue());
  }
  function toTop(ids) {
    if (!ids.length || !canAct()) return;
    var plan = workspaceCommandController.planQueueCommand({
      type: "moveToTop",
      featureIds: ids,
    });
    workspaceCommandController.applyQueuePlan(
      "Move " + wsCount(plan.featureIds.length) + " to the top of the queue",
      plan,
    );
    toast(
      plan.featureIds.length === 1
        ? "“" + BYID[plan.featureIds[0]].name + "” is first in your queue"
        : plural(plan.featureIds.length, "feature") + " lead your queue",
    );
  }
  function toQueueEnd(ids) {
    var plan = workspaceCommandController.planQueueCommand({
      type: "addToEnd",
      featureIds: ids,
    });
    if (!plan.featureIds.length || !canAct()) return;
    workspaceCommandController.applyQueuePlan(
      "Add " + wsCount(plan.featureIds.length) + " to the end of the queue",
      plan,
    );
  }
  function moveInQueue(id, d) {
    var plan = workspaceCommandController.planQueueCommand({
      type: "move",
      featureId: id,
      direction: d,
    });
    if (!plan.featureIds.length || !canAct()) return;
    workspaceCommandController.applyQueuePlan(
      "Move “" +
        BYID[id].name +
        "” " +
        (d < 0 ? "up" : "down") +
        " in the queue",
      plan,
    );
  }
  function placeBefore(id, beforeId) {
    if (!canAct() || id === beforeId) return;
    var plan = workspaceCommandController.planQueueCommand({
      type: "placeBefore",
      featureId: id,
      beforeId: beforeId,
    });
    workspaceCommandController.applyQueuePlan(
      "Move “" + BYID[id].name + "” in the queue",
      plan,
    );
  }
  function dropFromQueue(ids) {
    if (!canAct()) return;
    var plan = workspaceCommandController.planQueueCommand({
      type: "remove",
      featureIds: ids,
    });
    if (!Object.keys(plan.ranks).length) return;
    workspaceCommandController.applyQueuePlan(
      "Remove " + wsCount(Object.keys(plan.ranks).length) + " from the queue",
      plan,
    );
  }

  // Lists: the PM's own (saved for everyone with edit access), and ones the map builds.
  function myLists() {
    return window.FMCore.projectSavedLists(PM.list);
  }
  function newList(title, ids) {
    if (!title || !ids.length || !canAct()) return;
    createSavedList(title, ids);
    toast("List “" + title + "” saved: " + plural(ids.length, "feature"));
  }
  function addToList(lid, ids) {
    if (!ids.length || !canAct()) return;
    var l = myLists().find(function (list) {
      return list.id === lid;
    });
    if (!l) return;
    wsListMembership(
      "Add " + wsCount(ids.length) + " to “" + l.title + "”",
      "list.addMembers",
      { id: l.id, kind: "mine", ids: l.ids || [] },
      ids,
    );
    toast(plural(ids.length, "feature") + " added to “" + l.title + "”");
  }
  function createSavedList(title, ids) {
    var id =
      "l" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    workspaceListCommandController.applyCreateCommand(
      "New list “" + title + "”",
      { type: "list.create", id: id, title: title, featureIds: ids },
    );
    return id;
  }
  function wsDeleteList(id, title, afterDelete) {
    workspaceListCommandController.applyDeleteCommand(
      "Delete the list “" + title + "”",
      { type: "list.delete", listId: id },
      afterDelete,
    );
  }

  // Selection: what bulk actions and keys act on. One click reads a feature (the card); Shift-click, a drag or a list
  // selects several.
  function targets() {
    return st.gsel.length ? st.gsel.slice() : st.peek ? [st.peek] : [];
  }
  function selectIds(ids, addTo) {
    var base = addTo ? st.gsel.slice() : [];
    ids.forEach(function (id) {
      if (BYID[id] && base.indexOf(id) < 0) base.push(id);
    });
    panelGraphInteraction.setGraphSelection(base);
    panelGraphInteraction.setPeek("");
    panelGraphInteraction.setGraphPopup("");
    panelGraphInteraction.setListCreationOpen(false);
    renderWork();
  }
  function setCond(ids, v) {
    if (!ids.length || !canAct()) return;
    wsFeatureCommand(T("Set condition for " + wsCount(ids.length)), {
      type: "feature.setCondition",
      featureIds: ids,
      condition: v,
    });
    toast(
      v
        ? T(plural(ids.length, "feature")) + ": " + T(CONDK[v].t)
        : T(plural(ids.length, "feature")) +
            ": " +
            T("condition from the map again"),
    );
  }
  function setPrio(ids, v) {
    if (!ids.length || !canAct()) return;
    wsFeatureCommand(T("Set priority for " + wsCount(ids.length)), {
      type: "feature.setPriority",
      featureIds: ids,
      priority: v,
    });
    toast(
      T(plural(ids.length, "feature")) + ": " + T(v ? PRI[v].t : "no priority"),
    );
  }
  function setPhase(ids, v) {
    if (!ids.length || !canAct()) return;
    wsFeatureCommand(
      "Move " +
        wsCount(ids.length) +
        " to " +
        (PH[v] ? PH[v].t : "the original phase"),
      {
        type: "feature.moveToPhase",
        featureIds: ids,
        phaseId: v,
      },
    );
    toast(plural(ids.length, "feature") + " → " + PH[v].t);
  }
  function linkTo(a, b, kind) {
    if (!a || !b || a === b || !canAct()) return;
    wsFeatureCommand("Link “" + BYID[a].name + "” and “" + BYID[b].name + "”", {
      type: "relationship.set",
      featureIds: [a],
      targetId: b,
      relationshipKind: kind,
    });
    toast(
      "“" +
        BYID[a].name +
        "” " +
        (kind === "needs" ? "needs" : "is related to") +
        " “" +
        BYID[b].name +
        "”",
    );
  }
  function unlink(a, b) {
    if (!canAct()) return;
    unlinkPair(a, b);
  }

  // ---------- layers: what connects features ----------
  var LAYERS = [
    {
      k: "flows",
      t: "User flows",
      key: "f",
      s: "Consecutive steps of a user flow",
    },
    {
      k: "decisions",
      t: "Shared decisions",
      key: "d",
      s: "Features one open question, conflict or suggestion touches",
    },
    {
      k: "screens",
      t: "Same screen",
      key: "w",
      s: "Features bound on the same board",
    },
    {
      k: "links",
      t: "Your links",
      key: "y",
      s: "Links you drew: one needs the other, or they are related",
    },
  ];
  function isFeat(id) {
    return !!BYID[id] && BYID[id].kind === "feature";
  }
  function flowEdges() {
    return window.FMCore.flowEdges(FLOWS, isFeat);
  }
  function decisionGroups() {
    return window.FMCore.decisionGroups(DEC, CONF, SUG, isFeat);
  }
  function groupState(g) {
    if (g.kind === "q")
      return decisionReviewState(g.id, "question").status === "open"
        ? "Open question"
        : "Decided question";
    if (g.kind === "c")
      return decisionReviewState(g.id, "conflict").status === "open"
        ? "Conflict between boards"
        : "Resolved conflict";
    var s = suggStatus(g.id);
    return s ? "Suggestion · " + s : "Suggestion to triage";
  }
  function groupGo(g) {
    return g.kind === "s"
      ? function () {
          go("decisions");
        }
      : function () {
          showDecision(g.id);
        };
  }
  function screenGroups() {
    if (!hasFB) return [];
    return window.FMCore.screenGroups(feats, FBD.bindings, FBD.canvases);
  }
  function linkEdges() {
    return window.FMCore.linkEdges(feats, PM.feat, isFeat);
  }
  // The shortest tree through a group's dots: a group reads as connected without a line between every pair.
  function mst(ids, pos) {
    return window.FMCore.minimumSpanningTree(ids, pos);
  }

  // ---------- layout: computed once, so every dot keeps its place ----------
  // Areas are packed by a small deterministic force layout: pulled to the middle (wider than tall), pushed apart, and
  // drawn together by how much connects them. Inside an area the dots follow a sunflower spiral in the list's order.
  var GL = null,
    DOT = 8;
  function gLayout() {
    if (!GL)
      GL = window.FMCore.computeForceLayout(
        AREAS,
        feats,
        flowEdges(),
        decisionGroups(),
        screenGroups(),
      );
    return GL;
  }
  function activeEdges() {
    var L = gLayout(),
      out = [];
    if (st.layers.flows)
      L.flows.forEach(function (e) {
        if (!st.flowsOff[e.group]) out.push(e);
      });
    if (st.layers.decisions) out = out.concat(L.dEdges);
    if (st.layers.screens) out = out.concat(L.sEdges);
    if (st.layers.links) out = out.concat(linkEdges());
    return out;
  }
  var BEND = { flows: 1, decisions: -1, screens: 0.45, links: 1.6 };
  function quadraticPath(curve) {
    var s = curve.start,
      c = curve.control,
      e = curve.end;
    return (
      "M" +
      s.x.toFixed(1) +
      " " +
      s.y.toFixed(1) +
      "Q" +
      c.x.toFixed(1) +
      " " +
      c.y.toFixed(1) +
      " " +
      e.x.toFixed(1) +
      " " +
      e.y.toFixed(1)
    );
  }
  function graphSvgProjection(L, on, lit, conds, selMap) {
    var edges = activeEdges(),
      bund = {},
      bl = [],
      maxB = 1;
    edges.forEach(function (e) {
      var A = BYID[e.a].area,
        B = BYID[e.b].area;
      if (A === B) return;
      var k = (A < B ? A + "\n" + B : B + "\n" + A) + "\n" + e.layer;
      if (!bund[k]) {
        bund[k] = { A: A < B ? A : B, B: A < B ? B : A, layer: e.layer, n: 0 };
        bl.push(bund[k]);
      }
      maxB = Math.max(maxB, ++bund[k].n);
    });

    var areas = L.areas.map(function (A) {
      var n = A.rows.length,
        done = A.rows.filter(doneDesign).length,
        ringRadius = A.r + 4,
        circumference = 2 * Math.PI * ringRadius;
      return {
        id: A.a,
        name: A.a,
        x: A.x,
        y: A.y,
        radius: A.r,
        ringRadius: ringRadius,
        progressDashArray: done
          ? ((circumference * done) / n).toFixed(1) + " " + circumference.toFixed(1)
          : null,
        progressTransform:
          "rotate(-90 " + A.x.toFixed(1) + " " + A.y.toFixed(1) + ")",
        countLabel: done + "/" + n,
        ariaLabel:
          A.a +
          ": " +
          T(done + " of " + n + " designed and decided") +
          ". " +
          T("Select its features") +
          ".",
      };
    });

    var bundles = bl.map(function (b, i) {
      var A = L.AI[b.A],
        C = L.AI[b.B];
      if (!A || !C) return null;
      var dx = C.x - A.x,
        dy = C.y - A.y,
        d = Math.hypot(dx, dy) || 1;
      var p = {
          x: A.x + (dx / d) * (A.r + 7),
          y: A.y + (dy / d) * (A.r + 7),
        },
        q = {
          x: C.x - (dx / d) * (C.r + 7),
          y: C.y - (dy / d) * (C.r + 7),
        };
      var curve = window.FMCore.computeQuadraticCurveGeometry(p, q, {
          bend: BEND[b.layer],
          bendLimit: 50,
          bendRatio: 0.12,
        });
      return {
        index: i,
        path: quadraticPath(curve),
        layer: b.layer,
        strokeWidth: (1.5 + 6 * Math.sqrt(b.n / maxB)).toFixed(1),
      };
    });

    var edgeViews = edges.map(function (e, i) {
      var p = L.pos[e.a],
        q = L.pos[e.b];
      if (!p || !q) return null;
      var curve = window.FMCore.computeQuadraticCurveGeometry(p, q, {
          bend: BEND[e.layer],
          bendLimit: 70,
          bendRatio: 0.2,
          startInset: DOT + 1,
          endInset: DOT + 3,
        });
      return {
        index: i,
        path: quadraticPath(curve),
        a: e.a,
        b: e.b,
        layer: e.layer,
        dim: on && !(lit(BYID[e.a]) && lit(BYID[e.b])),
        dir: !!e.dir,
      };
    });

    var qpos = {},
      nodes = [],
      newsIds = NEWS().ids;
    queue().forEach(function (r, i) {
      qpos[r.id] = i + 1;
    });
    L.areas.forEach(function (A) {
      A.rows.forEach(function (r) {
        var p = L.pos[r.id],
          c = conds[r.id];
        nodes.push({
          id: r.id,
          name: r.name,
          condition: c,
          x: p.x,
          y: p.y,
          dim: !lit(r),
          selected: !!selMap[r.id],
          peek: st.peek === r.id,
          queuePosition: qpos[r.id] || null,
          isNew: !!newsIds[r.id],
          ariaLabel:
            r.name +
            " · " +
            T(CONDK[c].t) +
            (qpos[r.id] ? " · " + T("#" + qpos[r.id] + " in your queue") : ""),
          tabIndex: -1,
        });
      });
    });
    var preferred = st.peek || st.gsel[0] || st.sel || "",
      roving = nodes.some(function (node) {
        return node.id === preferred;
      })
        ? preferred
        : ((nodes.find(function (node) {
            return !node.dim;
          }) || nodes[0] || {}).id || "");
    nodes.forEach(function (node) {
      node.tabIndex = node.id === roving ? 0 : -1;
    });

    return {
      viewBox: L.vb
        .map(function (v) {
          return v.toFixed(1);
        })
        .join(" "),
      ariaLabel: T("Features by area, with their connections"),
      areas: areas,
      bundles: bundles,
      edges: edgeViews,
      nodes: nodes,
      nav: nodes.map(function (node) {
        return node.id;
      }),
      sourceEdges: edges,
      sourceBundles: bl,
    };
  }
  function renderGraphSvgLegacy(graph) {
    var svg = sv("svg", {
      class: "g-svg",
      viewBox: graph.viewBox,
      role: "group",
      "aria-label": graph.ariaLabel,
    });
    var defs = sv("defs");
    ["flows", "links"].forEach(function (k) {
      var m = sv("marker", {
        id: "ga-" + k,
        viewBox: "0 0 10 10",
        refX: 8,
        refY: 5,
        markerWidth: 7,
        markerHeight: 7,
        markerUnits: "userSpaceOnUse",
        orient: "auto",
      });
      m.appendChild(
        sv("path", { d: "M0 1L9 5L0 9z", class: "g-arrow l-" + k }),
      );
      defs.appendChild(m);
    });
    svg.appendChild(defs);

    var gA = sv("g", { class: "g-areas" });
    graph.areas.forEach(function (A) {
      var g = sv("g", { class: "g-area" });
      g.appendChild(sv("circle", { class: "bg", cx: A.x, cy: A.y, r: A.radius }));
      g.appendChild(
        sv("circle", { class: "trk", cx: A.x, cy: A.y, r: A.ringRadius }),
      );
      if (A.progressDashArray)
        g.appendChild(
          sv("circle", {
            class: "arc",
            cx: A.x,
            cy: A.y,
            r: A.ringRadius,
            "stroke-dasharray": A.progressDashArray,
            transform: A.progressTransform,
          }),
        );
      var lab = sv("g", {
        class: "g-alab",
        tabindex: "0",
        role: "button",
        "data-area": A.id,
        "aria-label": A.ariaLabel,
      });
      var t = sv("text", {
          x: A.x,
          y: A.y + A.radius + 22,
          "text-anchor": "middle",
        }),
        t1 = sv("tspan", { class: "an" }),
        t2 = sv("tspan", { class: "ac", dx: 6 });
      t1.textContent = A.name;
      t2.textContent = A.countLabel;
      t.appendChild(t1);
      t.appendChild(t2);
      lab.appendChild(t);
      g.appendChild(lab);
      gA.appendChild(g);
    });
    svg.appendChild(gA);

    var gB = sv("g", { class: "g-bundles" }),
      gE = sv("g", { class: "g-edges" }),
      gH = sv("g", { class: "g-hits" });
    graph.bundles.forEach(function (bundle) {
      if (!bundle) return;
      gB.appendChild(
        sv("path", {
          class: "g-b l-" + bundle.layer,
          d: bundle.path,
          "stroke-width": bundle.strokeWidth,
        }),
      );
      gH.appendChild(
        sv("path", {
          class: "g-bh",
          d: bundle.path,
          "data-b": String(bundle.index),
        }),
      );
    });
    graph.edges.forEach(function (edge) {
      if (!edge) return;
      gE.appendChild(
        sv("path", {
          class: "g-e l-" + edge.layer + (edge.dim ? " dim" : ""),
          d: edge.path,
          "data-a": edge.a,
          "data-b": edge.b,
          "marker-end": edge.dir ? "url(#ga-" + edge.layer + ")" : null,
        }),
      );
      gH.appendChild(
        sv("path", {
          class: "g-hit",
          d: edge.path,
          "data-e": String(edge.index),
          "data-a": edge.a,
          "data-b": edge.b,
        }),
      );
    });
    svg.appendChild(gB);
    svg.appendChild(gE);
    svg.appendChild(gH);

    var gN = sv("g", { class: "g-nodes" });
    graph.nodes.forEach(function (node) {
      var g = sv("g", {
        class:
          "g-n c-" +
          node.condition +
          (node.dim ? " dim" : "") +
          (node.selected ? " is-sel" : "") +
          (node.peek ? " is-peek" : ""),
        tabindex: String(node.tabIndex),
        role: "button",
        "data-id": node.id,
        "data-fkey": "g:" + node.id,
        "aria-pressed": String(node.selected),
        transform: "translate(" + node.x.toFixed(1) + " " + node.y.toFixed(1) + ")",
        "aria-label": node.ariaLabel,
      });
      g.appendChild(sv("circle", { class: "ring", r: 12.5 }));
      g.appendChild(
        node.condition === "experimental"
          ? sv("rect", {
              class: "m",
              x: -6.6,
              y: -6.6,
              width: 13.2,
              height: 13.2,
              rx: 2,
              transform: "rotate(45)",
            })
          : sv("circle", { class: "m", r: DOT }),
      );
      if (node.isNew)
        g.appendChild(sv("circle", { class: "nw", cx: 6.5, cy: -6.5, r: 3 }));
      if (node.queuePosition) {
        var w = node.queuePosition > 9 ? 17 : 12,
          rk = sv("g", { class: "rk", transform: "translate(0 -16)" }),
          tt = sv("text", { "text-anchor": "middle", y: 3.3 });
        rk.appendChild(
          sv("rect", { x: -w / 2, y: -6.5, width: w, height: 13, rx: 3 }),
        );
        tt.textContent = String(node.queuePosition);
        rk.appendChild(tt);
        g.appendChild(rk);
      }
      gN.appendChild(g);
    });
    svg.appendChild(gN);
    return svg;
  }
  function edgeTip(e) {
    var a = BYID[e.a].name,
      b = BYID[e.b].name;
    if (e.layer === "flows")
      return [
        el("b", { text: FLOWBY[e.group].title }),
        el("span", { class: "m", text: e.s }),
        el("span", { class: "d", text: a + " → " + b }),
      ];
    if (e.layer === "decisions")
      return [
        el("b", { text: e.group.t }),
        el("span", { class: "m", text: groupState(e.group) }),
        el("span", { class: "d", text: plural(e.group.ids.length, "feature") }),
      ];
    if (e.layer === "screens")
      return [
        el("b", { text: e.group.t }),
        el("span", {
          class: "m",
          text: plural(e.group.ids.length, "feature") + " bound on this board",
        }),
      ];
    return [
      el("b", {
        text: a + (e.kind === "needs" ? " needs " : " is related to ") + b,
      }),
      el("span", { class: "m", text: "Your link" }),
    ];
  }
  function gTip(r) {
    var c = condOf(r),
      p = effPhase(r),
      pos = queuePos(r.id);
    return [
      el("b", { text: r.name }),
      el("span", { class: "m", text: r.area + " · " + (PH[p] ? PH[p].t : p) }),
      el("span", { class: "k" }, [
        el("span", { class: "g-sw c-" + c }),
        CONDK[c].t,
        pmF(r.id).cond
          ? el("span", { class: "m", text: " (set by you)" })
          : null,
      ]),
      pos
        ? el("span", { class: "m", text: "#" + pos + " in your queue" })
        : null,
      el("span", { class: "m", text: "Click to read it · Enter for details" }),
    ];
  }
  // What connects one feature, on every layer (the card lists them all, whatever is drawn).
  function connectionsOf(id) {
    var L = gLayout();
    return window.FMCore.featureConnections({
      featureId: id,
      flows: FLOWS,
      decisionGroups: L.dgroups,
      screenGroups: L.sgroups,
      features: feats,
      linksByFeature: PM.feat,
      isFeature: isFeat,
    }).map(function (connection) {
      if (connection.layer === "flows")
        return {
          layer: "flows",
          t: connection.title,
          s:
            (connection.stepNumbers.length > 1 ? "Steps " : "Step ") +
            connection.stepNumbers.join(", ") +
            " of " +
            connection.totalSteps,
          ids: connection.relatedFeatureIds,
          go: function () {
            showFlow(connection.flowId, connection.firstStepNumber);
          },
        };
      if (connection.layer === "decisions")
        return {
          layer: "decisions",
          t: connection.group.t,
          s: groupState(connection.group),
          ids: connection.relatedFeatureIds,
          go: groupGo(connection.group),
        };
      if (connection.layer === "screens")
        return {
          layer: "screens",
          t: connection.group.t,
          s: "Bound on the same board",
          ids: connection.relatedFeatureIds,
        };
      var other = connection.otherFeatureId;
      var name =
        connection.direction === "incoming"
          ? connection.otherFeatureName
          : BYID[other].name;
      var relation =
        connection.kind === "needs"
          ? connection.direction === "incoming"
            ? "Needed by "
            : "Needs "
          : "Related to ";
      return {
        layer: "links",
        t: relation + name,
        s: "Your link",
        ids: [other],
        other: other,
      };
    });
  }

  // ---------- the card beside a feature ----------
  function mini(label, key, fn, o) {
    o = o || {};
    return el(
      "button",
      {
        type: "button",
        class: "g-mini" + (o.primary ? " primary" : ""),
        disabled: !!o.disabled,
        "data-fkey": o.fkey || null,
        title: o.title || null,
        "aria-label": o.aria || null,
        onclick: fn,
      },
      [
        o.icon ? icon(o.icon) : null,
        label,
        key ? el("kbd", { text: key }) : null,
      ],
    );
  }
  function peekCard(r) {
    var c = condOf(r),
      p = effPhase(r),
      pos = queuePos(r.id),
      b = blockersOf(r) || [];
    var card = el("section", {
      class: "g-peek",
      role: "dialog",
      "aria-label": r.name,
      "data-id": r.id,
    });
    card.appendChild(
      el("div", { class: "g-pk-h" }, [
        el("div", null, [
          el("span", {
            class: "g-pk-crumb",
            text: r.area + " · " + (PH[p] ? PH[p].t : p),
          }),
          el("h3", { class: "g-pk-t", tabindex: "-1", text: r.name }),
        ]),
        el(
          "button",
          {
            type: "button",
            class: "ib",
            "aria-label": "Close (Esc)",
            title: "Close (Esc)",
            "data-fkey": "pk-close",
            onclick: function () {
              panelGraphInteraction.setPeek("");
              renderWork();
            },
          },
          [icon("i-x")],
        ),
      ]),
    );
    if (r.desc) card.appendChild(el("p", { class: "g-pk-d", text: r.desc }));
    var cs = el("select", {
      class: "g-cond",
      "aria-label": "Condition of " + r.name,
      "data-fkey": "pk-cond",
      disabled: !PM.canWrite,
      onchange: function (e) {
        setCond([r.id], e.target.value);
      },
    });
    cs.appendChild(
      el("option", {
        value: "",
        text: T("From the map") + ": " + T(CONDK[condAuto(r)].t),
      }),
    );
    COND.forEach(function (x) {
      var o = el("option", { value: x.k, text: x.t });
      if (pmF(r.id).cond === x.k) o.selected = true;
      cs.appendChild(o);
    });
    var qrow = pos
      ? el("div", { class: "g-pk-q" }, [
          el("span", null, [el("b", { text: "#" + pos }), " in your queue"]),
          mini(
            "",
            "",
            function () {
              toTop([r.id]);
            },
            {
              icon: "i-top",
              disabled: pos === 1,
              aria: "Move to the top (t)",
              title: "Move to the top (t)",
              fkey: "pk-top",
            },
          ),
          mini(
            "",
            "",
            function () {
              moveInQueue(r.id, -1);
            },
            {
              icon: "i-up",
              disabled: pos === 1,
              aria: "Up (Alt ↑)",
              title: "Up (Alt ↑)",
              fkey: "pk-up",
            },
          ),
          mini(
            "",
            "",
            function () {
              moveInQueue(r.id, 1);
            },
            {
              icon: "i-down",
              disabled: pos === queue().length,
              aria: "Down (Alt ↓)",
              title: "Down (Alt ↓)",
              fkey: "pk-down",
            },
          ),
          mini(
            "",
            "",
            function () {
              dropFromQueue([r.id]);
            },
            {
              icon: "i-x",
              aria: "Take it out of your queue",
              title: "Take it out of your queue",
              fkey: "pk-drop",
            },
          ),
        ])
      : el("div", { class: "g-pk-q" }, [
          mini(
            "Make it first",
            "t",
            function () {
              toTop([r.id]);
            },
            { fkey: "pk-first" },
          ),
          mini(
            "Add to the end",
            "",
            function () {
              toQueueEnd([r.id]);
            },
            { fkey: "pk-end" },
          ),
        ]);
    card.appendChild(
      el("div", { class: "g-pk-grid" }, [
        el("span", { class: "l", text: "Condition" }),
        el("span", { class: "cellrow nw" }, [
          el("span", { class: "g-sw c-" + c }),
          cs,
        ]),
        el("span", { class: "l", text: "Order" }),
        qrow,
        el("span", { class: "l", text: "Priority" }),
        prioCtl(r, "pk"),
        el("span", { class: "l", text: "Design" }),
        el("span", { class: "cellrow" }, [statusEl(r), designBtn(r)]),
        b.length ? el("span", { class: "l", text: "Waiting on" }) : null,
        b.length
          ? el("span", {
              text: b
                .map(function (k) {
                  var x = READY.filter(function (y) {
                    return y.k === k;
                  })[0];
                  return x ? T(x.t) : k;
                })
                .join(", "),
            })
          : null,
      ]),
    );
    var conns = connectionsOf(r.id);
    if (conns.length) {
      var ul = el("ul", { class: "g-conn" });
      conns.forEach(function (x) {
        var names = x.ids.slice(0, 3).map(function (id, k) {
          return [
            k ? ", " : "",
            el("button", {
              type: "button",
              class: "who-l",
              text: BYID[id].name,
              onclick: function () {
                panelGraphInteraction.setPeek(id);
                st.sel = id;
                renderWork();
              },
            }),
          ];
        });
        ul.appendChild(
          el("li", null, [
            el("span", { class: "g-ln l-" + x.layer }),
            el("span", null, [
              x.go
                ? el(
                    "button",
                    { type: "button", class: "who-l", onclick: x.go },
                    [el("b", { text: x.t })],
                  )
                : el("b", { text: x.t }),
              el(
                "small",
                null,
                [x.s].concat(
                  x.ids.length && x.layer !== "links"
                    ? [" · with "].concat(
                        [].concat.apply([], names),
                        x.ids.length > 3
                          ? [" and " + (x.ids.length - 3) + " more"]
                          : [],
                      )
                    : [],
                ),
              ),
            ]),
            x.other
              ? el(
                  "button",
                  {
                    type: "button",
                    class: "ib",
                    "aria-label": "Remove this link",
                    title: "Remove this link",
                    onclick: function () {
                      unlink(r.id, x.other);
                    },
                  },
                  [icon("i-x")],
                )
              : el("span"),
          ]),
        );
      });
      card.appendChild(
        el("div", { class: "g-pk-sec" }, [
          el("h4", { class: "eyebrow", text: "Connected" }),
          ul,
        ]),
      );
    }
    var note = noteSlot(
      "pk:" + r.id,
      pmF(r.id).note,
      "Scope, open questions, links to issues",
      "Your note on " + r.name,
      function (v) {
        wsFeatureCommand("Note on “" + r.name + "”", {
          type: "feature.setNote",
          featureIds: [r.id],
          note: v,
        });
      },
    );
    if (note)
      card.appendChild(
        el("div", { class: "g-pk-sec" }, [
          el("h4", { class: "eyebrow", text: "Note" }),
          note,
        ]),
      );
    card.appendChild(
      el("div", { class: "g-pk-foot" }, [
        mini(
          "Details",
          "↵",
          function () {
            openDrawer(r.id, true);
          },
          { primary: true, fkey: "pk-details" },
        ),
        r.bound && hasFB
          ? mini(
              "Show on the design",
              "s",
              function () {
                FB.open(r.id);
              },
              { fkey: "pk-show" },
            )
          : null,
        mini(
          "Link to…",
          "c",
          function () {
            togglePop("link");
          },
          { fkey: "pk-link" },
        ),
        doneDesign(r) && c !== "approved"
          ? mini(
              "Approve",
              "a",
              function () {
                setCond([r.id], "approved");
              },
              { fkey: "pk-approve" },
            )
          : null,
      ]),
    );
    return card;
  }
  function placePeek(card, wrap) {
    var n = wrap.querySelector('.g-n[data-id="' + st.peek + '"]');
    if (!n) return;
    var w = wrap.getBoundingClientRect(),
      b = n.getBoundingClientRect(),
      cw = card.offsetWidth,
      ch = card.offsetHeight;
    var right = b.right - w.left + 16,
      left = b.left - w.left - cw - 16;
    var x =
      right + cw <= w.width - 8
        ? right
        : left >= 8
          ? left
          : Math.max(8, w.width - cw - 8);
    var y = Math.min(
      Math.max(8, b.top - w.top - 48),
      Math.max(8, w.height - ch - 8),
    );
    card.style.left = x + "px";
    card.style.top = y + "px";
  }

  // ---------- menus and panels ----------
  function togglePop(name) {
    panelGraphInteraction.toggleGraphPopup(name);
    renderWork();
  }
  function popHead(title, extra) {
    return el("div", { class: "g-pop-h" }, [
      el("h3", { text: title }),
      el("span", { class: "cellrow" }, [
        extra || null,
        el(
          "button",
          {
            type: "button",
            class: "ib",
            "aria-label": "Close (Esc)",
            title: "Close (Esc)",
            onclick: function () {
              panelGraphInteraction.setGraphPopup("");
              panelGraphInteraction.setListCreationOpen(false);
              renderWork();
            },
          },
          [icon("i-x")],
        ),
      ]),
    ]);
  }
  function filterRows(input, list) {
    input.addEventListener("input", function () {
      var q = input.value.trim().toLowerCase();
      list.querySelectorAll("li").forEach(function (li) {
        li.hidden = !!q && (li.dataset.q || "").indexOf(q) < 0;
      });
    });
  }
  function listsPop() {
    var tg = targets();
    var mine = myLists();
    var news = NEWS().ids;
    var projectedLists = window.FMCore.projectWorkspaceLists({
      savedLists: [],
      queueIds: queue().map(function (r) {
        return r.id;
      }),
      statusDefinitions: COND,
      currentPhase: PH[CURRENT]
        ? { id: CURRENT, title: PH[CURRENT].t, subtitle: PH[CURRENT].s }
        : null,
      features: feats.map(function (r) {
        return {
          id: r.id,
          status: condOf(r),
          phase: effPhase(r),
          isNew: !!news[r.id],
          hasNote: !!pmF(r.id).note,
          unbound: !r.bound && !r.quality,
        };
      }),
      flows: FLOWS,
      savedOrders: {},
      isFeature: isFeat,
      includeOut: true,
    });
    var asLegacyList = function (list) {
      return { id: list.id.replace(/^smart:/, "c:"), t: list.t, ids: list.ids };
    };
    var built = projectedLists
      .filter(function (list) {
        return list.kind === "queue" || list.kind === "smart";
      })
      .map(asLegacyList);
    var flows = projectedLists
      .filter(function (list) {
        return list.kind === "flow";
      })
      .map(asLegacyList);
    var pop = el(
      "div",
      { class: "g-pop at-right", role: "dialog", "aria-label": "Lists" },
      [popHead("Lists")],
    );
    if (st.listNew || tg.length) {
      var name = el("input", {
        type: "text",
        placeholder:
          "Name a list of the " + plural(tg.length, "selected feature"),
        "aria-label": "Name of the new list",
        "data-fkey": "gl-new",
        disabled: !tg.length,
      });
      var save = function () {
        var v = name.value.trim();
        if (!v) {
          name.focus();
          return;
        }
        newList(v, tg);
        panelGraphInteraction.setGraphPopup("");
        panelGraphInteraction.setListCreationOpen(false);
        renderWork();
      };
      name.addEventListener("keydown", function (e) {
        if (e.key === "Enter") {
          e.preventDefault();
          save();
        }
      });
      pop.appendChild(
        el("div", { class: "g-new" }, [
          name,
          el("button", {
            type: "button",
            class: "btn",
            disabled: !tg.length,
            onclick: save,
            text: "Save",
          }),
        ]),
      );
    }
    var q = el("input", {
      type: "search",
      placeholder: "Find a list",
      "aria-label": "Find a list",
      "data-fkey": "gl-q",
    });
    pop.appendChild(q);
    var all = el("div", { class: "g-pop-lists" });
    var section = function (title, lists, mine) {
      if (!lists.length) return;
      all.appendChild(el("h4", { class: "eyebrow", text: title }));
      var ul = el("ul", { class: "g-lists" });
      lists.forEach(function (l) {
        var ids = (l.ids || []).filter(isFeat);
        ul.appendChild(
          el("li", { "data-q": String(l.title || l.t).toLowerCase() }, [
            el(
              "button",
              {
                type: "button",
                class: "pick",
                "data-fkey": "gl:" + l.id,
                disabled: !ids.length,
                title:
                  "Select these features (Shift adds them to the selection)",
                onclick: function (e) {
                  selectIds(ids, e.shiftKey);
                  toast(
                    "Selected " +
                      plural(ids.length, "feature") +
                      ": " +
                      (l.title || l.t),
                  );
                },
              },
              [
                el("span", { text: l.title || l.t }),
                el("small", { text: String(ids.length) }),
              ],
            ),
            mine && tg.length
              ? el(
                  "button",
                  {
                    type: "button",
                    class: "ib",
                    "aria-label":
                      "Add the " +
                      plural(tg.length, "selected feature") +
                      " to " +
                      l.title,
                    title: "Add the selected",
                    onclick: function () {
                      addToList(l.id, tg);
                    },
                  },
                  [icon("i-check")],
                )
              : null,
            mine
              ? el(
                  "button",
                  {
                    type: "button",
                    class: "ib",
                    "aria-label":
                      (st.listDel === l.id
                        ? "Press again to delete "
                        : "Delete ") + l.title,
                    title:
                      st.listDel === l.id
                        ? "Press again to delete"
                        : "Delete the list",
                    onclick: function () {
                      if (st.listDel === l.id) {
                        wsDeleteList(l.id, l.title);
                        panelGraphInteraction.setListDeleteConfirmation("");
                      } else
                        panelGraphInteraction.setListDeleteConfirmation(l.id);
                      renderWork();
                    },
                  },
                  [icon(st.listDel === l.id ? "i-check" : "i-x")],
                )
              : null,
          ]),
        );
      });
      all.appendChild(ul);
    };
    section("Your lists", mine, true);
    section("Built from the map", built, false);
    section("User flows", flows, false);
    if (!mine.length)
      all.insertBefore(
        el("p", {
          class: "who",
          text: tg.length
            ? "Name the selection above to keep it as a list."
            : "Select features (Shift-click or drag), then press n to keep them as a list.",
        }),
        all.firstChild,
      );
    pop.appendChild(all);
    filterRows(q, all);
    return pop;
  }
  function filtersPop() {
    var pop = el(
      "div",
      {
        class: "g-pop at-left",
        role: "dialog",
        "aria-label": "Filter features",
      },
      [
        popHead(
          "Filter features",
          filtersOn()
            ? el("button", {
                type: "button",
                class: "linkbtn",
                text: "Clear all",
                onclick: function () {
                  clearAll();
                },
              })
            : null,
        ),
      ],
    );
    pop.appendChild(
      el("p", {
        class: "who",
        text: "Features that do not match stay on the graph, dimmed.",
      }),
    );
    var box = el("div", { class: "side-in" });
    box.style.padding = "0";
    renderFacets(box);
    pop.appendChild(box);
    return pop;
  }
  function flowsPop() {
    var pop = el(
      "div",
      {
        class: "g-pop at-right",
        role: "dialog",
        "aria-label": "User flows to show",
      },
      [
        popHead(
          "User flows to show",
          el("span", { class: "cellrow" }, [
            el("button", {
              type: "button",
              class: "linkbtn",
              text: "All",
              onclick: function () {
                panelViewState.setAllFlowsEnabled(
                  FLOWS.map(function (flow) {
                    return flow.id;
                  }),
                  true,
                );
                panelViewState.setLayerEnabled("flows", true);
                persist();
                renderWork();
              },
            }),
            el("button", {
              type: "button",
              class: "linkbtn",
              text: "None",
              onclick: function () {
                panelViewState.setAllFlowsEnabled(
                  FLOWS.map(function (flow) {
                    return flow.id;
                  }),
                  false,
                );
                persist();
                renderWork();
              },
            }),
          ]),
        ),
      ],
    );
    var ul = el("ul", { class: "g-lists" });
    FLOWS.forEach(function (fl) {
      var cb = el("input", { type: "checkbox", "data-fkey": "gf:" + fl.id });
      cb.checked = !st.flowsOff[fl.id];
      cb.addEventListener("change", function () {
        panelViewState.setFlowEnabled(fl.id, cb.checked);
        panelViewState.setLayerEnabled("flows", true);
        persist();
        renderWork();
      });
      ul.appendChild(
        el("li", null, [
          el("label", { class: "pick" }, [
            cb,
            el("span", { text: fl.title }),
            el("small", { text: String(fl.featureIds.filter(isFeat).length) }),
          ]),
        ]),
      );
    });
    pop.appendChild(ul);
    return pop;
  }
  function menuPop(title, items) {
    var pop = el(
      "div",
      {
        class: "g-pop " + (st.gsel.length ? "at-bar" : "at-right"),
        role: "dialog",
        "aria-label": title,
      },
      [popHead(title)],
    );
    var ul = el("ul", { class: "g-menu" });
    items.forEach(function (it, i) {
      ul.appendChild(
        el("li", null, [
          el(
            "button",
            {
              type: "button",
              "data-fkey": "gm:" + i,
              onclick: function () {
                panelGraphInteraction.setGraphPopup("");
                it.fn();
                renderWork();
              },
            },
            [
              it.sw ? el("span", { class: "g-sw c-" + it.sw }) : null,
              it.t,
              it.key ? el("kbd", { text: it.key }) : null,
            ],
          ),
        ]),
      );
    });
    pop.appendChild(ul);
    return pop;
  }
  function linkPop() {
    var tg = targets();
    if (tg.length === 2) {
      var a = BYID[tg[0]].name,
        b = BYID[tg[1]].name;
      return menuPop("Link two features", [
        {
          t: a + " needs " + b,
          fn: function () {
            linkTo(tg[0], tg[1], "needs");
          },
        },
        {
          t: b + " needs " + a,
          fn: function () {
            linkTo(tg[1], tg[0], "needs");
          },
        },
        {
          t: "They are related",
          fn: function () {
            linkTo(tg[0], tg[1], "related");
          },
        },
      ]);
    }
    var src = tg[0];
    var pop = el(
      "div",
      {
        class: "g-pop " + (st.gsel.length ? "at-bar" : "at-right"),
        role: "dialog",
        "aria-label": "Link to another feature",
      },
      [
        popHead(
          src ? "Link “" + BYID[src].name + "” to…" : "Select a feature first",
        ),
      ],
    );
    if (!src) return pop;
    var kinds = el("div", {
      class: "seg",
      role: "group",
      "aria-label": "Kind of link",
    });
    [
      ["needs", "It needs…"],
      ["related", "Related to…"],
    ].forEach(function (k) {
      kinds.appendChild(
        el("button", {
          type: "button",
          "aria-pressed": String(st.linkKind === k[0]),
          text: k[1],
          onclick: function () {
            panelGraphInteraction.setLinkKind(k[0]);
            renderWork();
          },
        }),
      );
    });
    var q = el("input", {
      type: "search",
      placeholder: "Find the other feature",
      "aria-label": "Find the other feature",
      "data-fkey": "gk-q",
    });
    var ul = el("ul", { class: "g-lists" });
    feats.forEach(function (r) {
      if (r.id === src) return;
      ul.appendChild(
        el("li", { "data-q": (r.name + " " + r.area).toLowerCase() }, [
          el(
            "button",
            {
              type: "button",
              class: "pick",
              onclick: function () {
                linkTo(src, r.id, st.linkKind);
                panelGraphInteraction.setGraphPopup("");
                renderWork();
              },
            },
            [el("span", { text: r.name }), el("small", { text: r.area })],
          ),
        ]),
      );
    });
    add(pop, [kinds, q, ul]);
    filterRows(q, ul);
    return pop;
  }
  function queuePanel() {
    var q = queue();
    var box = el("aside", { class: "g-q", "aria-label": "Your queue" }, [
      el("div", { class: "g-q-h" }, [
        el("h3", null, [
          icon("i-queue"),
          "Your queue",
          el("span", { class: "mono muted", text: String(q.length) }),
        ]),
        el("p", {
          text: "The exact order to work through. Drag to reorder; t puts the selection first.",
        }),
      ]),
    ]);
    var islands = window.FeatureMapIslands;
    if (islands && typeof islands.mountFeatureQueue === "function") {
      box.setAttribute("data-react-feature-queue", "");
      featureQueueIsland = islands;
      featureQueueHost = box;
      islands.mountFeatureQueue(box, {
        items: q.map(function (r) {
          var condition = condOf(r);
          return {
            id: r.id,
            name: r.name,
            area: r.area,
            condition: condition,
            conditionLabel: T(CONDK[condition].t),
          };
        }),
        canWrite: PM.canWrite,
        peekedId: st.peek,
        onOpen: function (id) {
          panelGraphInteraction.setPeek(id);
          st.sel = id;
          panelGraphInteraction.setGraphSelection([]);
          renderWork();
        },
        onMove: moveInQueue,
        onRemove: function (id) {
          dropFromQueue([id]);
        },
        onDragStart: function (id) {
          panelGraphInteraction.setQueueDrag(id);
        },
        onDragEnd: function () {
          panelGraphInteraction.setQueueDrag("");
        },
        onDropBefore: function (id, beforeId) {
          panelGraphInteraction.setQueueDrag("");
          if (id) placeBefore(id, beforeId);
        },
      });
      return box;
    }
    if (!q.length) {
      box.appendChild(
        el("p", {
          class: "g-q-empty",
          text: "Nothing here yet. Select features and press t to put them first, or use Make it first on a feature's card.",
        }),
      );
      return box;
    }
    var ol = el("ol");
    q.forEach(function (r, i) {
      var c = condOf(r);
      var li = el(
        "li",
        {
          draggable: PM.canWrite ? "true" : null,
          "data-id": r.id,
          class: st.peek === r.id ? "is-peek" : null,
        },
        [
          el("span", { class: "pos", text: String(i + 1) }),
          el("span", { class: "g-sw c-" + c }),
          el(
            "button",
            {
              type: "button",
              class: "nm",
              "data-fkey": "q:" + r.id,
              onclick: function () {
                panelGraphInteraction.setPeek(r.id);
                st.sel = r.id;
                panelGraphInteraction.setGraphSelection([]);
                renderWork();
              },
            },
            [
              el("span", { text: r.name }),
              el("small", { text: r.area + " · " + T(CONDK[c].t) }),
            ],
          ),
          el("span", { class: "acts" }, [
            el(
              "button",
              {
                type: "button",
                class: "ib",
                "aria-label": "Up: " + r.name,
                title: "Up",
                disabled: i === 0,
                onclick: function () {
                  moveInQueue(r.id, -1);
                },
              },
              [icon("i-up")],
            ),
            el(
              "button",
              {
                type: "button",
                class: "ib",
                "aria-label": "Down: " + r.name,
                title: "Down",
                disabled: i === q.length - 1,
                onclick: function () {
                  moveInQueue(r.id, 1);
                },
              },
              [icon("i-down")],
            ),
            el(
              "button",
              {
                type: "button",
                class: "ib",
                "aria-label": "Take out of your queue: " + r.name,
                title: "Take it out",
                onclick: function () {
                  dropFromQueue([r.id]);
                },
              },
              [icon("i-x")],
            ),
          ]),
        ],
      );
      li.addEventListener("dragstart", function (e) {
        panelGraphInteraction.setQueueDrag(r.id);
        li.classList.add("dragging");
        try {
          e.dataTransfer.setData("text/plain", r.id);
          e.dataTransfer.effectAllowed = "move";
        } catch (x) {
          /* ignore */
        }
      });
      li.addEventListener("dragend", function () {
        panelGraphInteraction.setQueueDrag("");
        li.classList.remove("dragging");
        ol.querySelectorAll(".drop").forEach(function (x) {
          x.classList.remove("drop");
        });
      });
      li.addEventListener("dragover", function (e) {
        if (!st.qDrag) return;
        e.preventDefault();
        li.classList.add("drop");
      });
      li.addEventListener("dragleave", function () {
        li.classList.remove("drop");
      });
      li.addEventListener("drop", function (e) {
        e.preventDefault();
        e.stopPropagation();
        li.classList.remove("drop");
        var id = st.qDrag;
        panelGraphInteraction.setQueueDrag("");
        if (id) placeBefore(id, r.id);
      });
      ol.appendChild(li);
    });
    ol.addEventListener("dragover", function (e) {
      if (st.qDrag) e.preventDefault();
    });
    ol.addEventListener("drop", function (e) {
      e.preventDefault();
      var id = st.qDrag;
      panelGraphInteraction.setQueueDrag("");
      if (id) placeBefore(id, "");
    });
    box.appendChild(ol);
    return box;
  }
  function actionBar() {
    var ids = st.gsel;
    if (!ids.length) return null;
    var b = function (label, key, fn, o) {
      o = o || {};
      return el(
        "button",
        {
          type: "button",
          "data-fkey": "gb:" + label,
          "data-pop": o.pop ? "1" : null,
          "aria-expanded": o.pop ? String(st.gpop === o.pop) : null,
          disabled: !!o.disabled,
          onclick: fn,
        },
        [label, key ? el("kbd", { text: key }) : null],
      );
    };
    return el(
      "div",
      {
        class: "g-bar",
        role: "toolbar",
        "aria-label": "Actions for the selected features",
      },
      [
        el("b", { text: ids.length + " selected" }),
        b("Approve", "a", function () {
          setCond(ids, "approved");
        }),
        b(
          "Mark as…",
          "m",
          function () {
            togglePop("mark");
          },
          { pop: "mark" },
        ),
        b(
          "Priority…",
          "⇧1–4",
          function () {
            togglePop("prio");
          },
          { pop: "prio" },
        ),
        b(
          "Phase…",
          "",
          function () {
            togglePop("phase");
          },
          { pop: "phase" },
        ),
        el("span", { class: "sep" }),
        b("To the top", "t", function () {
          toTop(ids);
        }),
        b(
          "Lists…",
          "l",
          function () {
            togglePop("lists");
          },
          { pop: "lists" },
        ),
        b(
          "New list",
          "n",
          function () {
            panelGraphInteraction.openListCreation();
            renderWork();
          },
          { pop: "lists" },
        ),
        b(
          "Link",
          "c",
          function () {
            togglePop("link");
          },
          { pop: "link", disabled: ids.length !== 2 },
        ),
        b("Show in the table", "", function () {
          featureFilters.setOnlyFilter({
            t: "Selected on the graph",
            ids: ids.slice(),
          });
          go("table");
        }),
        el("span", { class: "sep" }),
        el(
          "button",
          {
            type: "button",
            "aria-label": "Clear the selection (Esc)",
            title: "Clear (Esc)",
            "data-fkey": "gb-clear",
            onclick: function () {
              panelGraphInteraction.setGraphSelection([]);
              panelGraphInteraction.setGraphPopup("");
              renderWork();
            },
          },
          [icon("i-x")],
        ),
      ],
    );
  }
  function currentPop() {
    var tg = targets();
    if (st.gpop === "lists") return listsPop();
    if (st.gpop === "filters") return filtersPop();
    if (st.gpop === "flows") return flowsPop();
    if (st.gpop === "link") return linkPop();
    if (st.gpop === "mark")
      return menuPop(
        "Mark " + plural(tg.length, "feature") + " as",
        COND.map(function (c) {
          return {
            t: c.t,
            sw: c.k,
            key: c.k === "approved" ? "a" : "",
            fn: function () {
              setCond(tg, c.k);
            },
          };
        }).concat([
          {
            t: "As the map works it out",
            fn: function () {
              setCond(tg, "");
            },
          },
        ]),
      );
    if (st.gpop === "prio")
      return menuPop(
        "Priority of " + plural(tg.length, "feature"),
        PRIO.map(function (p, i) {
          return {
            t: p.k ? p.t : "No priority",
            key: "⇧" + (p.k ? i + 1 : 0),
            fn: function () {
              setPrio(tg, p.k);
            },
          };
        }),
      );
    if (st.gpop === "phase")
      return menuPop(
        "Move " + plural(tg.length, "feature") + " to",
        PHASES.map(function (p) {
          return {
            t: p.t + (p.s ? " · " + p.s : ""),
            fn: function () {
              setPhase(tg, p.k);
            },
          };
        }),
      );
    return null;
  }
  function toggleLayer(k) {
    panelViewState.toggleLayer(k);
    persist();
    renderWork();
  }

  // ---------- drawing ----------
  var featureGraphIsland = null;
  var featureGraphHost = null;
  var featureQueueIsland = null;
  var featureQueueHost = null;
  function renderGraph() {
    var box = document.getElementById("gView"),
      L = gLayout();
    var old = box.querySelector(".g-scroll"),
      sx = old ? old.scrollLeft : 0,
      sy = old ? old.scrollTop : 0;
    if (
      featureGraphHost &&
      featureGraphIsland &&
      typeof featureGraphIsland.unmountIsland === "function"
    ) {
      featureGraphIsland.unmountIsland(featureGraphHost);
    }
    featureGraphIsland = null;
    featureGraphHost = null;
    if (
      featureQueueHost &&
      featureQueueIsland &&
      typeof featureQueueIsland.unmountIsland === "function"
    ) {
      featureQueueIsland.unmountIsland(featureQueueHost);
    }
    featureQueueIsland = null;
    featureQueueHost = null;
    box.textContent = "";
    if (!feats.length) {
      box.appendChild(el("p", { class: "g-empty", text: "No features yet." }));
      return;
    }
    if (st.peek && !BYID[st.peek]) panelGraphInteraction.setPeek("");
    panelGraphInteraction.setGraphSelection(
      st.gsel.filter(function (id) {
        return BYID[id];
      }),
    );
    var on = filtersOn(),
      lit = function (r) {
        return !on || match(r);
      };
    var conds = {};
    feats.forEach(function (r) {
      conds[r.id] = condOf(r);
    });
    var selMap = {};
    st.gsel.forEach(function (id) {
      selMap[id] = 1;
    });

    // Conditions (each key selects its features) and the layers.
    var leg = el("div", {
      class: "g-legend",
      role: "group",
      "aria-label": "Conditions. Press one to select those features.",
    });
    COND.forEach(function (c) {
      var ids = feats
        .filter(function (r) {
          return conds[r.id] === c.k;
        })
        .map(function (r) {
          return r.id;
        });
      if (!ids.length && c.k === "out") return;
      leg.appendChild(
        el(
          "button",
          {
            type: "button",
            class: "ov-key" + (ids.length ? "" : " zero"),
            disabled: !ids.length,
            "data-fkey": "gk:" + c.k,
            title: c.s,
            onclick: function (e) {
              selectIds(
                ids.filter(function (id) {
                  return lit(BYID[id]);
                }),
                e.shiftKey,
              );
            },
          },
          [
            el("span", { class: "g-sw c-" + c.k }),
            c.t,
            el("b", { text: String(ids.length) }),
          ],
        ),
      );
    });
    var done = feats.filter(doneDesign).length;
    var lay = el(
      "div",
      { class: "g-layers", role: "group", "aria-label": "Connections to show" },
      [el("span", { class: "eyebrow", text: "Connections" })],
    );
    LAYERS.forEach(function (ly) {
      var n =
        ly.k === "flows"
          ? FLOWS.length
          : ly.k === "decisions"
            ? L.dgroups.length
            : ly.k === "screens"
              ? L.sgroups.length
              : linkEdges().length;
      lay.appendChild(
        el(
          "button",
          {
            type: "button",
            class: "g-layer",
            "aria-pressed": String(!!st.layers[ly.k]),
            "data-fkey": "gl:" + ly.k,
            title: ly.s,
            onclick: function () {
              toggleLayer(ly.k);
            },
          },
          [
            el("span", { class: "g-ln l-" + ly.k }),
            ly.t,
            el("span", { class: "n", text: String(n) }),
            el("kbd", { text: ly.key }),
          ],
        ),
      );
      if (ly.k === "flows" && FLOWS.length)
        lay.appendChild(
          el(
            "button",
            {
              type: "button",
              class: "g-more",
              "data-pop": "1",
              "aria-label": "Choose the user flows to show",
              title: "Choose the flows",
              "aria-expanded": String(st.gpop === "flows"),
              "data-fkey": "gl-flows",
              onclick: function () {
                togglePop("flows");
              },
            },
            [icon("i-chev")],
          ),
        );
    });
    add(
      box,
      el("div", { class: "g-head" }, [
        el("div", null, [
          leg,
          el("p", { class: "g-sum" }, [
            el("b", { text: String(done) }),
            " of " + feats.length + " designed and decided",
          ]),
        ]),
        lay,
      ]),
    );

    // Project the existing graph state once, then render it through React when
    // that island is enabled. The legacy SVG renderer remains the fallback.
    var graph = graphSvgProjection(L, on, lit, conds, selMap),
      islands = window.FeatureMapIslands,
      useReactGraph = islands && typeof islands.mountFeatureGraph === "function",
      svg = useReactGraph
        ? sv("svg", {
            class: "g-svg",
            viewBox: graph.viewBox,
            role: "group",
            "aria-label": graph.ariaLabel,
          })
        : renderGraphSvgLegacy(graph),
      edges = graph.sourceEdges,
      bl = graph.sourceBundles,
      nav = graph.nav;
    if (useReactGraph) {
      featureGraphIsland = islands;
      featureGraphHost = svg;
    }
    var scroll = el("div", { class: "g-scroll" });
    scroll.appendChild(svg);
    var wrap = el("div", { class: "g-wrap" }, [scroll]);
    var main = el("div", { class: "g-main" + (st.qOpen ? " with-q" : "") }, [
      wrap,
      st.qOpen ? queuePanel() : null,
    ]);
    box.appendChild(main);
    if (useReactGraph) {
      islands.mountFeatureGraph(svg, graph);
      svg.setAttribute("data-react-feature-graph", "");
    }
    box.appendChild(
      el("p", {
        class: "g-hint",
        text: "Click a feature to read it, Enter for its details. Shift-click or drag to select several; click an area to select it. ? lists every key.",
      }),
    );
    var bar = actionBar();
    if (bar) box.appendChild(bar);
    var pop = currentPop();
    if (pop) box.appendChild(pop);
    if (st.peek && !st.drawer) {
      var card = peekCard(BYID[st.peek]);
      wrap.appendChild(card);
      placePeek(card, wrap);
    }
    scroll.scrollLeft = sx;
    scroll.scrollTop = sy;
    wireGraph(svg, edges, lit, bl);
    unfocus(svg);
    if (pop && st.popFocus) {
      panelGraphInteraction.setPopupFocus("");
      var first = pop.querySelector(
        "input:not([disabled]), button.pick, .g-menu button",
      );
      if (first) first.focus({ preventScroll: true });
    }
    st.nav = nav;
    document.getElementById("count").textContent =
      (on ? feats.filter(lit).length : feats.length) +
      " of " +
      feats.length +
      " features";
    if (hasFB)
      FB.sequence(
        nav.filter(function (id) {
          return BYID[id].bound;
        }),
      );
  }
  // Light up a feature and what connects it on the layers drawn; the rest steps back.
  function focusOn(svg, ids) {
    var mine = {},
      near = {};
    [].concat(ids).forEach(function (id) {
      mine[id] = 1;
      near[id] = 1;
    });
    svg.querySelectorAll(".g-e, .g-hit").forEach(function (p) {
      var a = p.getAttribute("data-a"),
        b = p.getAttribute("data-b"),
        hit = !!(mine[a] || mine[b]);
      p.classList.toggle("on", hit);
      if (hit) {
        near[a] = 1;
        near[b] = 1;
      }
    });
    svg.querySelectorAll(".g-n").forEach(function (n) {
      n.classList.toggle("on", !!near[n.getAttribute("data-id")]);
    });
    svg.classList.add("is-focus");
  }
  // What stays in focus with nothing pointed at: the open card's feature, else the selection.
  function unfocus(svg) {
    var keep = st.peek ? [st.peek] : st.gsel;
    if (keep.length) {
      focusOn(svg, keep);
      return;
    }
    svg.classList.remove("is-focus");
    svg.querySelectorAll(".on").forEach(function (n) {
      n.classList.remove("on");
    });
  }
  function nodeClick(id, addTo) {
    hideTip();
    if (addTo) {
      var s = st.gsel.slice();
      if (!s.length && st.peek && st.peek !== id) s.push(st.peek);
      var i = s.indexOf(id);
      if (i >= 0) s.splice(i, 1);
      else s.push(id);
      panelGraphInteraction.setGraphSelection(s);
      panelGraphInteraction.setPeek("");
    } else {
      panelGraphInteraction.setGraphSelection([]);
      panelGraphInteraction.setPeek(st.peek === id ? "" : id);
    }
    st.sel = id;
    panelGraphInteraction.setGraphPopup("");
    renderWork();
  }
  function nearestInDir(id, key) {
    var P = gLayout().pos,
      p = P[id];
    return window.FMCore.findDirectionalTarget(
      { id: id, x: p.x, y: p.y },
      feats.map(function (r) {
        var q = P[r.id];
        return { id: r.id, x: q.x, y: q.y };
      }),
      key,
    );
  }
  var BUNDLE_T = {
    flows: "in user flows",
    decisions: "through shared decisions",
    screens: "on the same screen",
    links: "your links",
  };
  function wireGraph(svg, edges, lit, bl) {
    var drag = null;
    var pt = function (e) {
      var m = svg.getScreenCTM();
      if (!m) return { x: 0, y: 0 };
      var p = svg.createSVGPoint();
      p.x = e.clientX;
      p.y = e.clientY;
      p = p.matrixTransform(m.inverse());
      return { x: p.x, y: p.y };
    };
    var areaIds = function (a) {
      return feats
        .filter(function (r) {
          return r.area === a && lit(r);
        })
        .map(function (r) {
          return r.id;
        });
    };
    svg.addEventListener("pointerdown", function (e) {
      if (e.button !== 0) return;
      var n = e.target.closest(".g-n"),
        a = e.target.closest(".g-alab");
      drag = {
        x0: e.clientX,
        y0: e.clientY,
        p0: pt(e),
        node: n ? n.getAttribute("data-id") : "",
        area: a ? a.getAttribute("data-area") : "",
        moved: false,
        add: e.shiftKey || e.metaKey || e.ctrlKey,
      };
      if (!n && !a) {
        e.preventDefault();
        try {
          svg.setPointerCapture(e.pointerId);
        } catch (x) {
          /* older engines */
        }
      }
    });
    svg.addEventListener("pointermove", function (e) {
      if (!drag || drag.node || drag.area) return;
      if (
        !drag.moved &&
        Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 5
      )
        return;
      drag.moved = true;
      var p = pt(e),
        r = svg.querySelector(".g-lasso");
      if (!r) {
        r = sv("rect", { class: "g-lasso" });
        svg.appendChild(r);
      }
      r.setAttribute("x", Math.min(p.x, drag.p0.x));
      r.setAttribute("y", Math.min(p.y, drag.p0.y));
      r.setAttribute("width", Math.abs(p.x - drag.p0.x));
      r.setAttribute("height", Math.abs(p.y - drag.p0.y));
    });
    svg.addEventListener("pointerup", function () {
      var d = drag;
      drag = null;
      if (!d) return;
      if (d.node) {
        nodeClick(d.node, d.add);
        return;
      }
      if (d.area) {
        selectIds(areaIds(d.area), d.add);
        return;
      }
      var lasso = svg.querySelector(".g-lasso");
      if (d.moved && lasso) {
        var x = +lasso.getAttribute("x"),
          y = +lasso.getAttribute("y"),
          w = +lasso.getAttribute("width"),
          h = +lasso.getAttribute("height"),
          P = gLayout().pos;
        lasso.remove();
        selectIds(
          feats
            .filter(function (r) {
              var p = P[r.id];
              return (
                lit(r) && p.x >= x && p.x <= x + w && p.y >= y && p.y <= y + h
              );
            })
            .map(function (r) {
              return r.id;
            }),
          d.add,
        );
        return;
      }
      if (!d.add && (st.peek || st.gsel.length || st.gpop)) {
        panelGraphInteraction.setPeek("");
        panelGraphInteraction.setGraphSelection([]);
        panelGraphInteraction.setGraphPopup("");
        renderWork();
      }
    });
    svg.addEventListener("pointercancel", function () {
      drag = null;
      var l = svg.querySelector(".g-lasso");
      if (l) l.remove();
    });
    svg.addEventListener("pointerover", function (e) {
      if (drag && drag.moved) return;
      var n = e.target.closest(".g-n");
      if (n) {
        var id = n.getAttribute("data-id");
        focusOn(svg, id);
        if (st.peek !== id) showTip(n, gTip(BYID[id]));
        return;
      }
      var at = {
        left: e.clientX - 1,
        top: e.clientY - 1,
        width: 2,
        height: 2,
        bottom: e.clientY + 1,
      };
      var h = e.target.closest(".g-hit");
      if (h) {
        var ed = edges[+h.getAttribute("data-e")];
        if (ed) tipAt(at, edgeTip(ed));
        return;
      }
      var bh = e.target.closest(".g-bh");
      if (bh) {
        var b = bl[+bh.getAttribute("data-b")];
        if (b)
          tipAt(at, [
            el("b", { text: b.A + " — " + b.B }),
            el("span", {
              class: "m",
              text: plural(b.n, "connection") + " " + BUNDLE_T[b.layer],
            }),
            el("span", {
              class: "m",
              text: "Point at a feature to see its own",
            }),
          ]);
      }
    });
    svg.addEventListener("pointerout", function (e) {
      var n = e.target.closest(".g-n, .g-hit, .g-bh");
      if (n && !n.contains(e.relatedTarget)) {
        hideTip();
        unfocus(svg);
      }
    });
    svg.addEventListener("focusin", function (e) {
      var n = e.target.closest(".g-n");
      if (n) {
        var id = n.getAttribute("data-id");
        focusOn(svg, id);
        if (st.peek !== id) showTip(n, gTip(BYID[id]));
      }
    });
    svg.addEventListener("focusout", function () {
      hideTip();
      unfocus(svg);
    });
    svg.addEventListener("keydown", function (e) {
      var a = e.target.closest(".g-alab"),
        n = e.target.closest(".g-n");
      if (a && (e.key === "Enter" || e.key === " ")) {
        e.preventDefault();
        selectIds(areaIds(a.getAttribute("data-area")), e.shiftKey);
        return;
      }
      if (!n) return;
      var id = n.getAttribute("data-id");
      if (e.key === "Enter") {
        e.preventDefault();
        e.stopPropagation();
        if (st.peek === id) openDrawer(id, true);
        else {
          panelGraphInteraction.setPeek(id);
          st.sel = id;
          panelGraphInteraction.setGraphSelection([]);
          renderWork();
        }
        return;
      }
      if (e.key === " ") {
        e.preventDefault();
        nodeClick(id, true);
        return;
      }
      if (/^Arrow/.test(e.key) && !e.altKey) {
        e.preventDefault();
        var to = nearestInDir(id, e.key),
          t = to && svg.querySelector('.g-n[data-id="' + to + '"]');
        if (!t) return;
        n.setAttribute("tabindex", "-1");
        t.setAttribute("tabindex", "0");
        t.focus();
        st.sel = to;
      }
    });
  }
  // Keys on the graph, before the page's own. Returns true when the key was used here.
  function graphKey(e) {
    if (
      st.view !== "features" ||
      st.mode !== "graph" ||
      (hasFB && FB.isOpen && FB.isOpen())
    )
      return false;
    var k = e.key,
      low = k.length === 1 ? k.toLowerCase() : k,
      tg = targets();
    if (e.metaKey || e.ctrlKey) {
      if (low !== "a") return false;
      e.preventDefault();
      selectIds(
        feats
          .filter(function (r) {
            return !filtersOn() || match(r);
          })
          .map(function (r) {
            return r.id;
          }),
      );
      return true;
    }
    if (k === "Escape") {
      if (st.gpop) {
        panelGraphInteraction.setGraphPopup("");
        panelGraphInteraction.setListCreationOpen(false);
        renderWork();
        return true;
      }
      if (st.peek) {
        var was = st.peek;
        panelGraphInteraction.setPeek("");
        renderWork();
        var nd = document.querySelector('.g-n[data-id="' + was + '"]');
        if (nd) nd.focus({ preventScroll: true });
        return true;
      }
      if (st.gsel.length) {
        panelGraphInteraction.setGraphSelection([]);
        renderWork();
        return true;
      }
      return false;
    }
    if (e.altKey) {
      if ((k === "ArrowUp" || k === "ArrowDown") && tg.length === 1) {
        e.preventDefault();
        if (rankOf(tg[0]) == null) toQueueEnd(tg);
        else moveInQueue(tg[0], k === "ArrowUp" ? -1 : 1);
        return true;
      }
      return false;
    }
    if (e.shiftKey && /^Digit[0-9]$/.test(e.code)) {
      var real = PRIO.filter(function (p) {
          return p.k;
        }),
        d = +e.code.slice(5);
      if (d > real.length) return false;
      e.preventDefault();
      if (!tg.length) {
        toast("Select a feature first: click it, or Shift-click several.");
        return true;
      }
      setPrio(tg, d ? real[d - 1].k : "");
      return true;
    }
    if (e.shiftKey) return false;
    var acts = {
      t: function () {
        toTop(tg);
      },
      a: function () {
        setCond(tg, "approved");
      },
      m: function () {
        togglePop("mark");
      },
      c: function () {
        togglePop("link");
      },
      l: function () {
        togglePop("lists");
      },
      n: function () {
        panelGraphInteraction.openListCreation();
        renderWork();
      },
      q: function () {
        panelViewState.toggleQueue();
        persist();
        renderWork();
      },
      ".": function () {
        togglePop("filters");
      },
      f: function () {
        toggleLayer("flows");
      },
      d: function () {
        toggleLayer("decisions");
      },
      w: function () {
        toggleLayer("screens");
      },
      y: function () {
        toggleLayer("links");
      },
    };
    if (acts[low]) {
      e.preventDefault();
      if ("tamcn".indexOf(low) >= 0 && !tg.length) {
        toast("Select a feature first: click it, or Shift-click several.");
        return true;
      }
      acts[low]();
      return true;
    }
    if ((low === "j" || low === "k") && st.peek && !st.drawer) {
      e.preventDefault();
      var i = st.nav.indexOf(st.peek),
        to = st.nav[i + (low === "j" ? 1 : -1)];
      if (to) {
        panelGraphInteraction.setPeek(to);
        st.sel = to;
        renderWork();
      }
      return true;
    }
    if (
      k === "Enter" &&
      st.peek &&
      !(
        e.target &&
        e.target.closest &&
        e.target.closest("button, a, input, select, textarea, .g-n, .g-alab")
      )
    ) {
      e.preventDefault();
      openDrawer(st.peek, true);
      return true;
    }
    return false;
  }
  document.addEventListener(
    "pointerdown",
    function (e) {
      if (!st.gpop || st.view !== "features" || st.mode !== "graph") return;
      if (e.target.closest && e.target.closest(".g-pop, [data-pop], .g-bar"))
        return;
      panelGraphInteraction.setGraphPopup("");
      panelGraphInteraction.setListCreationOpen(false);
      renderWork();
    },
    true,
  );
  window.addEventListener("resize", function () {
    if (st.view === "features" && st.mode === "graph" && st.peek) {
      var w = document.querySelector(".g-wrap"),
        c = w && w.querySelector(".g-peek");
      if (c) placePeek(c, w);
    }
  });

  // ---------- workspace: relationships and decisions, on AntV G6 (docs/workspace.md) ----------
  // Areas open as clusters (a donut of their statuses); features appear inside an area when it is expanded, or when a
  // list, search or selection points into it. Relationships are typed feature-to-feature layers; shared decisions
  // connect every affected feature pair, while shared screens outline board mates and optionally draw sparse paths.
  // One store (WS for the session, WSV for this viewer's view) feeds the graph, lists, filters and panels; changes are
  // commands with undo.
  var G6_URL = "https://cdn.jsdelivr.net/npm/@antv/g6@5.1.1/dist/g6.min.js";
  // 5.1.1, reviewed before use; 5.2.1 and 5.3.1 are malicious (MAL-2026-3982). The hash makes the browser refuse any other file.
  var G6_SRI =
    "sha384-UD8c5szelcdeclSWhUiFuz1tiZeIweaJygrWmWcSllSAfocHUyRyQZ5iiQ0J1MGm";
  var g6Load = null;
  function loadG6() {
    if (window.G6 && window.G6.Graph) return Promise.resolve(window.G6);
    if (g6Load) return g6Load;
    g6Load = new Promise(function (res, rej) {
      var s = document.createElement("script");
      s.src = /[?&]g6=local\b/.test(location.search) ? "g6.min.js" : G6_URL;
      s.integrity = G6_SRI;
      s.crossOrigin = "anonymous";
      s.async = true;
      s.onload = function () {
        if (window.G6 && window.G6.Graph) res(window.G6);
        else {
          g6Load = null;
          rej(new Error("G6 missing"));
        }
      };
      s.onerror = function () {
        g6Load = null;
        rej(new Error("G6 did not load"));
      };
      document.head.appendChild(s);
    });
    return g6Load;
  }

  // ---- the store ----
  var WSK = STORE_KEY + "-ws";
  var WSV = Object.assign(
    {
      layout: "force",
      expanded: {},
      layers: {
        flow: true,
        decision: false,
        screen: false,
        needs: true,
        related: true,
      },
      rail: true,
      lines: false,
      areaLinks: false,
      screenLines: false,
      key: true,
      apos: {},
      mpos: {},
    },
    store(WSK) || {},
  );
  ["apos", "mpos"].forEach(function (k) {
    if (!WSV[k] || typeof WSV[k] !== "object") WSV[k] = {};
  });
  if (WSV.lines == null) WSV.lines = false;
  if (WSV.areaLinks == null) WSV.areaLinks = false;
  if (WSV.screenLines == null) WSV.screenLines = false;
  if (WSV.key == null) WSV.key = true;
  if (!store(WSK) && window.innerWidth < 900) WSV.rail = false;
  var workspacePositions = window.FMState.createWorkspacePositions({
    apos: WSV.apos,
    mpos: WSV.mpos,
  });
  Object.defineProperties(WSV, {
    apos: {
      configurable: true,
      enumerable: true,
      get: function () {
        return workspacePositions.getState().apos;
      },
      set: function (positions) {
        workspacePositions.getState().replaceAreaPositions(positions);
      },
    },
    mpos: {
      configurable: true,
      enumerable: true,
      get: function () {
        return workspacePositions.getState().mpos;
      },
      set: function (positions) {
        workspacePositions.getState().replaceManualPositions(positions);
      },
    },
  });
  var wsViewer = window.FMState.createWorkspaceViewer({
    layout: WSV.layout,
    layers: WSV.layers,
    rail: WSV.rail,
    flow: WSV.flow,
    lines: WSV.lines,
    areaLinks: WSV.areaLinks,
    screenLines: WSV.screenLines,
    key: WSV.key,
  });
  // The legacy WSV object is a facade over the canonical viewer preferences.
  // Mutable graph positions and live interactions retain their own lifecycle.
  var viewerSetters = {
    layout: "setLayout",
    layers: "setLayers",
    rail: "setRail",
    flow: "setFlow",
    lines: "setLines",
    areaLinks: "setAreaLinks",
    screenLines: "setScreenLines",
    key: "setKey",
  };
  Object.keys(viewerSetters).forEach(function (key) {
    Object.defineProperty(WSV, key, {
      configurable: true,
      enumerable: true,
      get: function () {
        return wsViewer.getState()[key];
      },
      set: function (value) {
        wsViewer.getState()[viewerSetters[key]](value);
      },
    });
  });
  function wsSave() {
    store(WSK, {
      layout: WSV.layout,
      layers: WSV.layers,
      rail: WSV.rail,
      apos: WSV.apos,
      mpos: WSV.mpos,
      lines: WSV.lines,
      areaLinks: WSV.areaLinks,
      key: WSV.key,
      flow: WSV.flow,
      screenLines: WSV.screenLines,
    });
  }
  var WS = {
    sel: [],
    peek: "",
    focus: "",
    list: "",
    menu: "",
    confirmDeleteList: "",
    graph: null,
    undo: [],
    redo: [],
  };
  // Hit targets are derived from the current overview SVG and rebuilt on each render.
  var wsOverviewHits = [];
  var workspaceGraphRuntime = window.FMState.createWorkspaceGraphRuntime();
  var workspaceForceLayoutCache =
    window.FMState.createWorkspaceForceLayoutCache();
  var workspaceGraphLibrary = window.FMState.createWorkspaceGraphLibrary();
  var workspaceGraphLibraryController =
    window.FMState.createWorkspaceGraphLibraryController({
      library: workspaceGraphLibrary,
      load: loadG6,
    });
  Object.defineProperties(WS, {
    forceLayout: {
      configurable: true,
      enumerable: true,
      get: function () {
        return workspaceForceLayoutCache.getState().getEntry();
      },
      set: function (entry) {
        if (entry == null) {
          workspaceForceLayoutCache.getState().clear();
        } else {
          workspaceForceLayoutCache.getState().replace(entry);
        }
      },
    },
    lib: {
      configurable: true,
      enumerable: true,
      get: function () {
        return workspaceGraphLibrary.getState().status;
      },
      set: function (status) {
        workspaceGraphLibrary.getState().setStatus(status);
      },
    },
    edge: {
      configurable: true,
      enumerable: true,
      get: function () {
        return workspaceGraphRuntime.getState().edge;
      },
      set: function (edge) {
        workspaceGraphRuntime.getState().setEdge(edge);
      },
    },
    hover: {
      configurable: true,
      enumerable: true,
      get: function () {
        return workspaceGraphRuntime.getState().hover;
      },
      set: function (id) {
        workspaceGraphRuntime.getState().setHover(id);
      },
    },
    lasso: {
      configurable: true,
      enumerable: true,
      get: function () {
        return workspaceGraphRuntime.getState().lasso;
      },
      set: function (active) {
        workspaceGraphRuntime.getState().setLasso(!!active);
      },
    },
  });
  var workspaceScene = window.FMState.createWorkspaceSceneController({
    getGraph: function () {
      return WS.graph;
    },
    getSceneKey: wsSceneKey,
    buildScene: wsBuild,
    placeScene: wsPlace,
    fit: wsFit,
    isActive: function () {
      return st.view === "features" && st.mode === "ws";
    },
    nodeStateStyles: wsNodeStateStyles,
    afterDraw: function (phase) {
      if (phase === "unchanged") {
        wsStates();
        return;
      }
      wsTerr();
      wsLevelCheck();
      wsStates();
      wsPlaceCards();
      if (phase === "scene") wsZoomLabel();
    },
    onError: function (error, phase) {
      console.warn(phase === "theme" ? "workspace theme" : "workspace", error);
    },
  });
  Object.defineProperties(WS, {
    busy: {
      enumerable: true,
      get: function () {
        return workspaceScene.getState().busy;
      },
    },
    again: {
      enumerable: true,
      get: function () {
        return workspaceScene.getState().again;
      },
    },
    drawn: {
      enumerable: true,
      get: function () {
        return workspaceScene.getState().drawn;
      },
    },
    sig: {
      enumerable: true,
      get: function () {
        return workspaceScene.getState().signature;
      },
    },
    fitted: {
      enumerable: true,
      get: function () {
        return workspaceScene.getState().fitted;
      },
    },
    themeDirty: {
      enumerable: true,
      get: function () {
        return workspaceScene.getState().themeDirty;
      },
    },
  });
  stores.push(window.FMState.bindWorkspaceSession(WS));
  stores.push(workspaceGraphRuntime);
  stores.push(workspaceGraphLibrary);
  stores.push(panelAssistantState);
  // Keep the historical WS.sel interface while Zustand owns selection.
  // The legacy event handlers remain responsible for their existing rerenders.
  var wsSelection = window.FMState.createWorkspaceSelection();
  Object.defineProperty(WS, "sel", {
    configurable: true,
    enumerable: true,
    get: function () {
      return wsSelection.getState().selectedIds;
    },
    set: function (ids) {
      wsSelection.getState().setSelectedIds(ids);
    },
  });
  var historyStore = window.FMState.createWorkspaceHistory();
  var workspaceHistoryController =
    window.FMState.createWorkspaceHistoryController({
      history: historyStore,
      canAct: canAct,
      isWorkspaceActive: function () {
        return st.view === "features" && st.mode === "ws";
      },
      getDocument: function (kind, id) {
        return PM[kind] && PM[kind][id];
      },
      write: function (change) {
        write(change.kind, change.id, change.patch, change.remove);
      },
      onConflict: function (conflict, direction, label) {
        var name = BYID[conflict.id] ? BYID[conflict.id].name : conflict.id;
        toast(
          "Can't " +
            direction +
            " “" +
            label +
            "”: “" +
            name +
            "” has changed since then.",
        );
      },
      notify: function (direction, label) {
        toast((direction === "undo" ? "Undone: " : "Redone: ") + label);
      },
      render: renderWork,
    });
  var workspaceCommandController =
    window.FMState.createWorkspaceCommandController({
      history: workspaceHistoryController,
      getFeature: function (id) {
        var r = BYID[id];
        return r
          ? {
              kind: r.kind,
              phase: r.phase,
              note: pmF(id).note,
              links: pmF(id).links,
            }
          : undefined;
      },
      getVariantFeature: function (id) {
        var r = BYID[id];
        return r
          ? { kind: r.kind, variants: variantsOf(id), choice: choiceOf(id) }
          : undefined;
      },
      isFeature: isFeat,
      isSuggestion: function (id) {
        return SUG.some(function (suggestion) {
          return suggestion.id === id;
        });
      },
      isDecision: function (id) {
        return (
          DEC.some(function (decision) {
            return decision.id === id;
          }) ||
          CONF.some(function (conflict) {
            return conflict.id === id;
          })
        );
      },
      isFlow: function (id) {
        return !!FLOWBY[id];
      },
      getIdea: function (id) {
        return PM.idea[id];
      },
      getQueueContext: function (command) {
        return {
          queueIds:
            command.type === "remove"
              ? []
              : queue().map(function (r) {
                  return r.id;
                }),
          navigationIds: st.nav,
          rankOf: rankOf,
        };
      },
      planQueueRankChanges: window.FMCore.planQueueRankChanges,
    });
  var workspaceListCommandController =
    window.FMState.createWorkspaceListCommandController({
      history: workspaceHistoryController,
      getList: function (id) {
        return PM.list[id];
      },
      getMoveContext: function () {
        return {
          navigationIds: st.nav,
          featureRank: function (id) {
            return isFeat(id) ? rankOf(id) : undefined;
          },
        };
      },
      getMembershipContext: function () {
        return {
          queueIds: queue().map(function (r) {
            return r.id;
          }),
          navigationIds: st.nav,
          featureRank: function (id) {
            return isFeat(id) ? rankOf(id) : undefined;
          },
        };
      },
    });
  ["undo", "redo"].forEach(function (key) {
    Object.defineProperty(WS, key, {
      configurable: true,
      enumerable: true,
      get: function () {
        return historyStore.getState()[key];
      },
      set: function (commands) {
        var current = historyStore.getState();
        historyStore.getState().replaceHistory({
          undo: key === "undo" ? commands : current.undo,
          redo: key === "redo" ? commands : current.redo,
        });
      },
    });
  });

  // ---- statuses: design and decision maturity ----
  var WSTAT = [
    {
      k: "approved",
      t: "Approved",
      s: "Implementation-ready: designed, decided and in a phase",
    },
    {
      k: "decision",
      t: "Needs decision",
      s: "An open question, a conflict, a way to choose or a suggestion waits for a call",
    },
    {
      k: "refine",
      t: "Needs refinement",
      s: "Not designed yet, or its design changed under it",
    },
    {
      k: "experimental",
      t: "Experimental",
      s: "Not in a phase yet, or marked experimental",
    },
    {
      k: "out",
      t: "Left out",
      s: "Won't do, removed from the app, or no longer in the checklist",
    },
  ];
  var WSTK = {};
  WSTAT.forEach(function (x) {
    WSTK[x.k] = x;
  });
  var WS_COND = {
    approved: "approved",
    decision: "decision",
    refine: "develop",
    experimental: "experimental",
  };
  function wsStatus(r) {
    return wsStatusWithCondition(r, pmF(r.id).cond);
  }
  function wsStatusWithCondition(r, condition) {
    return window.FMCore.workspaceStatus(
      r,
      {
        excluded: excluded(r),
        openCount: openCount(r),
        needsVariant: needsVariant(r),
        pendingSuggestions: pendingSugg(r),
        drifted: !!DRIFT[r.id],
        phase: effPhase(r),
      },
      condition,
    );
  }
  function wsSetBy(r) {
    return !!pmF(r.id).cond;
  }
  function wsShown() {
    var f = st.f.cond || [];
    return feats.filter(function (r) {
      return wsStatus(r) !== "out" || f.indexOf("out") >= 0;
    });
  }

  // ---- lists, each with its exact order ----
  var LMEMO = { k: "", v: null, m: null };
  function wsLists() {
    var key =
      PM.ver +
      "|" +
      documentOperationClock.currentSequence() +
      "|" +
      (st.f.cond || []).join(",") +
      "|" +
      SEEN.entryBase;
    if (LMEMO.k === key) return LMEMO.v;
    var v = wsListsRaw();
    LMEMO = { k: key, v: v, m: window.FMCore.membersByFeature(v) };
    return v;
  }
  function wsMember(id) {
    wsLists();
    return LMEMO.m[id] || [];
  }
  function wsListsRaw() {
    var phase = PH[CURRENT],
      news = NEWS().ids;
    return window.FMCore.projectWorkspaceLists({
      savedLists: myLists(),
      queueIds: queue().map(function (r) {
        return r.id;
      }),
      statusDefinitions: WSTAT,
      currentPhase: phase
        ? { id: CURRENT, title: phase.t, subtitle: phase.s }
        : null,
      features: wsShown().map(function (r) {
        return {
          id: r.id,
          status: wsStatus(r),
          phase: phase ? effPhase(r) : "",
          isNew: !!news[r.id],
          hasNote: !!pmF(r.id).note,
          unbound: !r.bound && !r.quality,
        };
      }),
      flows: FLOWS,
      savedOrders: PM.list,
      isFeature: isFeat,
    });
  }
  function wsList(id) {
    return (
      wsLists().filter(function (l) {
        return l.id === id;
      })[0] || null
    );
  }
  // Moves `ids` (in their current order) to `pos` (1-based) in the list; members only, except the queue and own lists, which take them in.
  function wsMoveTo(label, L, ids, pos) {
    if (!canAct()) return;
    workspaceListCommandController.applyMoveCommand(
      label,
      {
        type: "list.moveMembers",
        list: { id: L.id, kind: L.kind, ids: L.ids },
        featureIds: ids,
        position: pos,
      },
      function (moved) {
        if (!moved)
          toast("Only features already in “" + L.t + "” can be ordered there.");
      },
    );
  }

  // ---- commands: every change of calls from the workspace can be undone ----
  function wsHistory(direction) {
    workspaceHistoryController.replay(direction);
  }
  function wsUndo() {
    wsHistory("undo");
  }
  function wsRedo() {
    wsHistory("redo");
  }
  function wsCount(n) {
    return T(plural(n, "feature"));
  }
  function wsVariantCommand(label, command) {
    workspaceCommandController.applyVariantCommand(label, command);
  }
  function wsFeatureCommand(label, command) {
    workspaceCommandController.applyFeatureCommand(label, command);
  }
  function wsSetStatus(ids, k) {
    wsFeatureCommand(
      (k ? WSTK[k].t : "Status from the map") + " · " + wsCount(ids.length),
      {
        type: "feature.setCondition",
        featureIds: ids,
        condition: k ? WS_COND[k] : "",
      },
    );
  }
  function wsSetPrio(ids, v) {
    wsFeatureCommand(
      (v ? PRI[v].t : "No priority") + " · " + wsCount(ids.length),
      { type: "feature.setPriority", featureIds: ids, priority: v },
    );
  }
  function wsSetPhase(ids, phase) {
    wsFeatureCommand(PH[phase].t + " · " + wsCount(ids.length), {
      type: "feature.moveToPhase",
      featureIds: ids,
      phaseId: phase,
    });
  }
  function wsAddTo(L, ids) {
    wsListMembership(
      "Add " + wsCount(ids.length) + " to “" + L.t + "”",
      "list.addMembers",
      L,
      ids,
    );
  }
  function wsRemoveFrom(L, ids) {
    wsListMembership(
      "Remove " + wsCount(ids.length) + " from “" + L.t + "”",
      "list.removeMembers",
      L,
      ids,
    );
  }
  function wsListMembership(label, type, list, featureIds) {
    workspaceListCommandController.applyMembershipCommand(label, {
      type: type,
      list: { id: list.id, kind: list.kind, ids: list.ids },
      featureIds: featureIds,
    });
  }
  function wsMove(ids, pos) {
    var L = wsList(WS.list) || wsList("smart:queue");
    wsMoveTo(
      "Move " + wsCount(ids.length) + " to #" + pos + " in “" + L.t + "”",
      L,
      ids,
      pos,
    );
  }
  function wsNudge(id, d) {
    var L = wsList(WS.list) || wsList("smart:queue"),
      i = L.ids.indexOf(id);
    if (i < 0) {
      wsMove([id], d < 0 ? 1 : L.ids.length + 1);
      return;
    }
    if (i + d < 0 || i + d >= L.ids.length) return;
    wsMoveTo(
      "Move “" +
        BYID[id].name +
        "” " +
        (d < 0 ? "up" : "down") +
        " in “" +
        L.t +
        "”",
      L,
      [id],
      i + d + 1,
    );
  }
  function wsNewList(title, ids) {
    WS.list = createSavedList(title, ids);
  }
  function wsNote(ids, text) {
    wsFeatureCommand("Note on " + wsCount(ids.length), {
      type: "feature.appendNote",
      featureIds: ids,
      text: text,
    });
  }
  function wsComment(ids, kind, text) {
    if (!canAct()) return;
    var entries = ids.map(function (id) {
      return {
        id: newId(),
        featureId: id,
        kind: kind,
        text: text,
        createdAt: new Date().toISOString(),
      };
    });
    workspaceCommandController.applyIdeaCommand(
      (IK[kind] || IK.idea).t + " on " + wsCount(ids.length),
      { type: "idea.create", entries: entries },
    );
  }
  function wsLink(a, b, kind) {
    wsFeatureCommand(
      kind === "needs"
        ? "“" + BYID[a].name + "” needs “" + BYID[b].name + "”"
        : "Link “" + BYID[a].name + "” and “" + BYID[b].name + "”",
      {
        type: "relationship.set",
        featureIds: [a],
        targetId: b,
        relationshipKind: kind,
      },
    );
  }

  // ---- relationships: typed layers ----
  // Feature-to-feature relationships are what matter: drawn for the feature in focus (pointed at, opened or
  // selected), each line labelled with what it is. Every line at once is an option, not the default. Between areas
  // there are optional summaries per pair and layer, labelled with what they carry.
  var WREL = [
    { k: "flow", t: "Flow", s: "Consecutive steps of a user flow", key: "1" },
    {
      k: "decision",
      t: "Decision",
      s: "Touched by the same open question, conflict or suggestion",
      key: "2",
    },
    { k: "screen", t: "Screen", s: "Bound on the same board", key: "3" },
    { k: "needs", t: "Needs", s: "Your link: one needs the other", key: "4" },
    { k: "related", t: "Related", s: "Your link: related", key: "5" },
  ];
  function featOf(gid) {
    return gid && gid.slice(0, 2) === "f:" ? gid.slice(2) : "";
  }
  function wsRelsAll(rows) {
    var L = gLayout();
    return window.FMCore.projectWorkspaceRelationships(
      rows || wsShown(),
      L.flows,
      L.dgroups,
      feats,
      function (id) {
        return pmF(id).links || [];
      },
    );
  }
  function wsActiveFlow() {
    return (WSV.layers.flow && FLOWBY[WSV.flow]) || null;
  }
  function wsVisibleRelationships(shown, relationships) {
    var flow = wsActiveFlow(),
      all = relationships || wsRelsAll(shown);
    var layout = WSV.layers.screen && WSV.screenLines ? gLayout() : null;
    return window.FMCore.visibleWorkspaceRelationships(
      all,
      shown,
      WSV.layers,
      flow && flow.id,
      !!WSV.screenLines,
      layout ? layout.sgroups : [],
      layout ? layout.pos : {},
    );
  }
  function wsEdgeLabel(e, flow) {
    return window.FMCore.workspaceRelationshipLabel(e, {
      activeFlow: !!flow,
      flowTitleFor: function (id) {
        return FLOWBY[id] && FLOWBY[id].title;
      },
      translate: T,
    });
  }

  function wsAreaEdges(links, flow) {
    return window.FMCore.workspaceAreaEdges(
      links,
      function (id) {
        return BYID[id].area;
      },
      !!WSV.areaLinks,
      !!flow,
      T,
    );
  }

  // The graph's data: every area is a territory holding its features, plus one glyph per area for the zoomed-out view.
  function wsBuild() {
    var shown = wsShown(),
      relationships = wsRelsAll(shown),
      flow = wsActiveFlow();
    var listL = WS.list ? wsList(WS.list) : null,
      filtered = filtersOn();
    var projection = window.FMCore.projectWorkspaceGraphNodes({
      areas: AREAS,
      features: shown.map(function (r) {
        return {
          id: r.id,
          name: r.name,
          area: r.area,
          status: wsStatus(r),
          setBy: wsSetBy(r),
          calls: openCount(r) + (needsVariant(r) ? 1 : 0) + pendingSugg(r),
          quality: !!r.quality,
          isNew: !!NEWS().ids[r.id],
        };
      }),
      relationships: relationships,
      activeFlowSteps: flow ? flow.steps : null,
      listActive: !!listL,
      listIds: listL ? listL.ids : [],
      hasFilters: filtered,
      matchingFeatureIds: filtered
        ? shown.filter(match).map(function (r) {
            return r.id;
          })
        : [],
      selectedFeatureAreas: WS.sel.map(function (id) {
        return BYID[id].area;
      }),
    });
    var nodes = [],
      combos = [],
      areas = [];
    projection.areas.forEach(function (area) {
      nodes.push({
        id: "a:" + area.area,
        data: {
          kind: "glyph",
          area: area.area,
          n: area.count,
          mix: area.statusCounts,
          ok: area.approvedCount,
          lit: area.highlightedCount,
          on: projection.highlighting,
          size: 80,
          sel: area.selectedCount,
        },
      });
      var A = { area: area.area, feats: [] };
      area.features.forEach(function (feature) {
        var n = {
          id: "f:" + feature.id,
          data: {
            kind: "feat",
            fid: feature.id,
            st: feature.status,
            by: feature.setBy,
            name: feature.name,
            deg: feature.degree,
            calls: feature.calls,
            q: feature.quality,
            pos: feature.listPosition,
            lit: feature.highlighted,
            nw: feature.isNew,
            flowSteps: feature.flowSteps,
          },
        };
        nodes.push(n);
        A.feats.push(n);
      });
      areas.push(A);
    });
    var links = wsVisibleRelationships(shown, relationships);
    var edges = links
      .map(function (e) {
        return {
          id: "e:" + e.layer + ":" + e.a + ">" + e.b,
          source: "f:" + e.a,
          target: "f:" + e.b,
          data: {
            kind: "rel",
            layer: e.layer,
            dir: e.dir,
            why: e.why,
            label: wsEdgeLabel(e, flow),
          },
        };
      })
      .concat(wsAreaEdges(links, flow));
    return { nodes: nodes, edges: edges, combos: combos, areas: areas };
  }

  // ---- layout: territories, worked out here and drawn by G6 ----
  // Force packs compact feature clusters by a small simulation that starts where each area was last;
  // Hierarchy gives each area a lane and ranks its features top-down by user-flow order and "needs" links.
  // A feature the PM drags keeps its place until Re-arrange. Positions are view state, never feature data.
  var WS_LABEL_WIDTH = 84,
    WS_LABEL_LINES = 3;
  function wsRanks(ids) {
    var edges = window.FMCore.buildWorkspaceRankEdges(
      gLayout().flows,
      feats.map(function (r) {
        return { id: r.id, links: pmF(r.id).links || [] };
      }),
    );
    return window.FMCore.workspaceRanks(ids, edges);
  }
  function wsPlace(D) {
    var lay = WSV.layout,
      positionState = workspacePositions.getState(),
      man = positionState.manualPositionsFor(lay),
      apos = positionState.areaPositionsFor(lay),
      layout;
    var forceKey =
      lay !== "hierarchy" &&
      JSON.stringify(
        D.areas.map(function (A) {
          return [
            A.area,
            A.feats.map(function (n) {
              return n.id;
            }),
          ];
        }),
      );
    var cached =
      forceKey && workspaceForceLayoutCache.getState().getForKey(forceKey);
    if (cached) {
      layout = {
        boxes: cached.boxes.map(function (b) {
          return { area: b.a, x: b.x, y: b.y, width: b.w, height: b.h };
        }),
        positions: Object.fromEntries(Object.entries(cached.positions)),
      };
    } else {
      var ids = [].concat.apply(
        [],
        D.areas.map(function (A) {
          return A.feats.map(function (n) {
            return n.data.fid;
          });
        }),
      );
      var ranks = lay === "hierarchy" ? wsRanks(ids) : {};
      var stage = lay === "hierarchy" ? wsStage() : null;
      layout = window.FMCore.computeWorkspaceLayout({
        mode: lay === "hierarchy" ? "hierarchy" : "force",
        areas: D.areas.map(function (A) {
          return {
            area: A.area,
            features: A.feats.map(function (n) {
              return { id: n.id, rank: ranks[n.data.fid] || 0 };
            }),
          };
        }),
        flowEdges:
          lay === "hierarchy"
            ? []
            : gLayout().flows.map(function (e) {
                return { a: BYID[e.a].area, b: BYID[e.b].area };
              }),
        savedAreaPositions: apos,
        aspectRatio: stage
          ? Math.max(1, stage.clientWidth / Math.max(1, stage.clientHeight))
          : 1.6,
        labelWidth: WS_LABEL_WIDTH,
      });
      if (forceKey) {
        var savedPositions = Object.assign({}, apos);
        layout.boxes.forEach(function (b) {
          savedPositions[b.area] = [Math.round(b.x), Math.round(b.y)];
        });
        workspacePositions
          .getState()
          .setAreaPositionsForLayout(lay, savedPositions);
        // List and layer changes leave feature membership unchanged, so reuse these positions.
        workspaceForceLayoutCache.getState().replace({
          key: forceKey,
          positions: layout.positions,
          boxes: layout.boxes.map(function (b) {
            return { a: b.area, x: b.x, y: b.y, w: b.width, h: b.height };
          }),
        });
      }
    }
    var placement = window.FMCore.projectWorkspacePlacement({
      layout: layout,
      areas: D.areas.map(function (A) {
        return {
          area: A.area,
          features: A.feats.map(function (n) {
            return { status: n.data.st };
          }),
        };
      }),
      manualPositions: man,
      nodes: D.nodes
        .filter(function (n) {
          return n.data.kind === "glyph" || n.data.kind === "terr";
        })
        .map(function (n) {
          return {
            id: n.id,
            area: n.data.area,
            kind: n.data.kind === "terr" ? "territory" : "glyph",
          };
        }),
    });
    var nodePlacements = new Map(
      placement.nodes.map(function (node) {
        return [node.id, node];
      }),
    );
    D.nodes.forEach(function (n) {
      var geometry = nodePlacements.get(n.id);
      if (geometry && geometry.kind === "glyph") {
        n.data.size = geometry.size;
      }
      if (geometry && geometry.kind === "territory") {
        n.data.w = geometry.width;
        n.data.h = geometry.height;
      }
      var p = placement.positions[n.id];
      if (p) n.style = Object.assign({}, n.style, { x: p[0], y: p[1] });
    });
    WS.pos = placement.positions;
    WS.territoryBounds = placement.boxes;
    WS.boxes = placement.boxes.map(function (b) {
      var A = D.areas.find(function (x) {
        return x.area === b.area;
      });
      return {
        a: b.area,
        x1: b.x1,
        y1: b.y1,
        x2: b.x2,
        y2: b.y2,
        n: b.featureCount,
        ok: b.approvedCount,
        features: A.feats,
      };
    });
    if (!cached) wsSave();
  }

  // ---- how things look ----
  // Colour is spent on what needs attention: a decision is warm; what is approved stays quiet (a green ring, filled
  // only once you approved it); what needs refinement is a dashed outline; an experiment is the accent. Size is how
  // connected a feature is. A square is a quality of the product rather than a screen. Areas, zoomed out, show their
  // progress (the green arc), their size, and how many features wait for a decision.
  function tok(name) {
    return (
      getComputedStyle(document.documentElement)
        .getPropertyValue(name)
        .trim() || "#888"
    );
  }
  function wsNodeType(d) {
    return d.data.kind === "terr" || d.data.q ? "rect" : "circle";
  }
  function wsNodeStyle(d) {
    var k = d.data.kind,
      ink = tok("--ink"),
      s1 = tok("--s1");
    if (k === "terr") {
      var micro = WS.level === "micro";
      return {
        zIndex: -10,
        size: [d.data.w, d.data.h],
        radius: 22,
        fill: tok("--s2"),
        fillOpacity: micro ? 0.75 : 0.4,
        stroke: tok("--line"),
        lineWidth: 1,
        pointerEvents: "none",
        labelText: micro
          ? d.data.area + "   " + d.data.ok + "/" + d.data.n
          : "",
        labelPlacement: "top",
        labelOffsetY: 40,
        labelFontSize: 15,
        labelFontWeight: 600,
        labelFill: tok("--ink-3"),
      };
    }
    if (k === "glyph") {
      var dec = d.data.mix.decision || 0,
        ref = d.data.mix.refine || 0,
        sz = d.data.size;
      return {
        zIndex: 5,
        visibility: WS.level === "micro" ? "hidden" : "visible",
        size: sz,
        fill: "transparent",
        cursor: "pointer",
        opacity: d.data.on && !d.data.lit ? 0.35 : 1,
        labelText: d.data.area + " · " + d.data.ok + "/" + d.data.n,
        labelPlacement: "bottom",
        labelFontSize: Math.round(sz * 0.13 + 12),
        labelFontWeight: 600,
        labelFill: ink,
        labelOffsetY: 8,
        badges: [].concat(
          dec
            ? [
                {
                  text: T(dec + " to decide"),
                  placement: "top",
                  fill: tok("--on-ink"),
                  backgroundFill: tok("--warn"),
                  fontSize: 24,
                  fontWeight: 600,
                  padding: [4, 12],
                },
              ]
            : [],
          ref
            ? [
                {
                  text: T(ref + " to refine"),
                  placement: "bottom",
                  offsetY: -Math.round(sz * 0.2),
                  fill: ink,
                  backgroundFill: tok("--s3"),
                  fontSize: 20,
                  padding: [3, 10],
                },
              ]
            : [],
          d.data.on
            ? [
                {
                  text: T(d.data.lit + " match"),
                  placement: "right-top",
                  fill: tok("--on-ink"),
                  backgroundFill: d.data.lit ? tok("--accent") : tok("--ink-4"),
                  fontSize: 22,
                  padding: [3, 10],
                },
              ]
            : [],
          d.data.sel
            ? [
                {
                  text: T(d.data.sel + " selected"),
                  placement: "left-top",
                  fill: tok("--on-ink"),
                  backgroundFill: ink,
                  fontSize: 22,
                  padding: [3, 10],
                },
              ]
            : [],
        ),
      };
    }
    var st0 = d.data.st,
      by = d.data.by,
      sz2 = Math.round(Math.min(32, 13 + 3.4 * Math.sqrt(d.data.deg)));
    var fill =
      st0 === "approved"
        ? by
          ? tok("--good")
          : s1
        : st0 === "decision"
          ? tok("--warn")
          : st0 === "experimental"
            ? tok("--accent")
            : st0 === "out"
              ? tok("--s3")
              : s1;
    var stroke =
      st0 === "approved"
        ? tok("--good")
        : st0 === "refine"
          ? tok("--ink-3")
          : st0 === "out"
            ? tok("--line-strong")
            : s1;
    var o = {
      zIndex: 10,
      visibility: WS.level === "micro" ? "visible" : "hidden",
      size: d.data.q ? [sz2, sz2] : sz2,
      radius: 4,
      fill: fill,
      stroke: stroke,
      lineWidth: st0 === "approved" ? 2 : st0 === "refine" ? 1.6 : 1.5,
      lineDash: st0 === "refine" ? [3, 2] : 0,
      cursor: "pointer",
      opacity: d.data.lit ? 1 : 0.22,
      labelText: d.data.name,
      labelFontSize: 11.5,
      labelFontWeight: 400,
      labelFill: tok("--ink-2"),
      labelPlacement: "bottom",
      labelMaxWidth: WS_LABEL_WIDTH,
      labelWordWrap: true,
      labelMaxLines: WS_LABEL_LINES,
      labelOffsetY: 2,
    };
    if (st0 === "decision" && d.data.calls > 1) {
      o.iconText = String(d.data.calls);
      o.iconFontSize = Math.max(9, sz2 * 0.5);
      o.iconFill = tok("--on-ink");
      o.iconFontWeight = 600;
    }
    var b = [];
    if (d.data.pos)
      b.push({
        text: "#" + d.data.pos,
        placement: "right-top",
        fill: tok("--on-ink"),
        backgroundFill: ink,
        fontSize: 9,
      });
    if (d.data.flowSteps.length)
      b.push({
        text:
          d.data.flowSteps.slice(0, 3).join("/") +
          (d.data.flowSteps.length > 3 ? "+" : ""),
        placement: "left-top",
        fill: tok("--on-ink"),
        backgroundFill: tok("--accent-text"),
        fontSize: 9,
      });
    if (d.data.nw)
      b.push({
        text: "new",
        placement: d.data.flowSteps.length ? "bottom-left" : "left-top",
        fill: tok("--on-ink"),
        backgroundFill: tok("--ink-3"),
        fontSize: 8.5,
      });
    if (b.length) o.badges = b;
    return o;
  }
  var CURVE = { flow: 26, decision: -18, screen: 5, needs: 12, related: -12 };
  function wsEdgeStyle(d) {
    var l = d.data.layer,
      area = d.data.kind === "area";
    var stroke = tok(
      { flow: "--ink-2", decision: "--warn", screen: "--ink-4" }[l] || "--ink",
    );
    var o = {
      lineWidth: area
        ? 1 + 4 * Math.sqrt(d.data.w)
        : l === "needs" || l === "related"
          ? 2.2
          : 1.6,
      stroke: stroke,
      opacity: area ? 0.65 : 0.85,
      endArrow: !!d.data.dir,
      endArrowSize: area ? 9 : 7,
      curveOffset: area
        ? CURVE[l] * (d.source < d.target ? 1.6 : -1.6)
        : CURVE[l],
      cursor: "pointer",
      visibility: "hidden",
      increasedLineWidthForHitTesting: area ? 28 : 12,
      labelText: d.data.label,
      labelFontSize: 12,
      labelFill: tok("--ink-2"),
      labelBackground: true,
      labelBackgroundFill: tok("--s1"),
      labelBackgroundRadius: 4,
      labelPadding: [1, 5],
      labelAutoRotate: false,
      labelOpacity: 0,
    };
    if (l === "decision") o.lineDash = [5, 4];
    if (l === "screen") o.lineDash = [2, 4];
    if (l === "related") o.lineDash = [8, 3];
    return o;
  }
  function wsNodeStateStyles() {
    return {
      selected: {
        halo: true,
        haloStroke: tok("--ink"),
        haloLineWidth: 7,
        haloStrokeOpacity: 0.3,
        labelFontWeight: 500,
      },
      peek: {
        halo: true,
        haloStroke: tok("--accent"),
        haloLineWidth: 12,
        haloStrokeOpacity: 0.4,
        labelFontWeight: 600,
        labelFill: tok("--ink"),
      },
      kfocus: {
        halo: true,
        haloStroke: tok("--accent"),
        haloLineWidth: 4,
        haloStrokeOpacity: 0.9,
      },
      near: { labelFill: tok("--ink") },
      mate: {
        halo: true,
        haloStroke: tok("--ink-4"),
        haloLineWidth: 5,
        haloStrokeOpacity: 0.35,
        haloLineDash: [2, 2],
      },
      dim: { opacity: 0.42 },
      ghost: { opacity: 0.1 },
      "hover-off": { cursor: "default" },
    };
  }
  function wsStage() {
    return document.getElementById("wsStage");
  }
  function wsCreate(G) {
    var host = document.getElementById("wsCanvas"),
      r = host.getBoundingClientRect();
    var g = new G.Graph({
      container: host,
      width: Math.max(320, r.width),
      height: Math.max(320, r.height),
      animation: false,
      data: { nodes: [], edges: [], combos: [] },
      node: {
        type: wsNodeType,
        style: wsNodeStyle,
        state: wsNodeStateStyles(),
      },
      edge: {
        type: "quadratic",
        style: wsEdgeStyle,
        state: {
          shown: { visibility: "visible", labelOpacity: 1 },
          preview: { visibility: "visible", opacity: 0.6, labelOpacity: 1 },
          trail: { visibility: "visible", opacity: 0.65 },
          faint: { visibility: "visible", opacity: 0.16, labelOpacity: 0 },
          lod: { visibility: "visible" },
        },
      },
      behaviors: [
        {
          type: "drag-canvas",
          key: "pan",
          enable: function (e) {
            return !(e && e.shiftKey) && !WS.lasso;
          },
        },
        { type: "zoom-canvas", key: "zoom", sensitivity: 1.1 },
        { type: "auto-adapt-label", key: "labels", padding: 2, throttle: 120 },
      ],
      // Inside a frame pinned by CSS: G6 places a minimap once, from the canvas size at creation, so it stayed behind
      // when the stage widened (the lists hidden, the drawer closed). The renderer makes its own container relative.
      plugins: [
        {
          type: "minimap",
          key: "minimap",
          size: [150, 96],
          container: document.getElementById("wsMini"),
          filter: function (id, type) {
            return type === "node" && !!featOf(id);
          },
          maskStyle: {
            border: "1.5px solid " + tok("--accent"),
            background: "transparent",
            borderRadius: "3px",
          },
        },
      ],
    });
    g.on("node:click", function (e) {
      wsClick(wsOverviewHit(e) || e.target.id, e);
    });
    g.on("node:dblclick", function (e) {
      var id = featOf(e.target.id);
      if (id) openDrawer(id, true);
    });
    // Zoomed out, the whole territory is the area: a click anywhere on it flies in (a large target). Territories take no
    // pointer events, so dragging on them pans and the features above them get every click.
    var terrAt = function (e) {
      if (!WS.territoryBounds || !e.canvas) return "";
      return (
        window.FMCore.findWorkspaceTerritoryAtPoint(
          e.canvas.x,
          e.canvas.y,
          WS.territoryBounds,
        ) || ""
      );
    };
    g.on("canvas:click", function (e) {
      var hit = wsOverviewHit(e);
      if (hit) {
        wsClick(hit, e);
        return;
      }
      var a = WS.level !== "micro" ? terrAt(e) : "";
      if (a && (e.shiftKey || e.metaKey || e.ctrlKey)) {
        wsSelect(
          wsShown()
            .filter(function (r) {
              return r.area === a && (!filtersOn() || match(r));
            })
            .map(function (r) {
              return r.id;
            }),
          true,
        );
        return;
      }
      if (a) {
        hideTip();
        wsFlyArea(a);
        return;
      }
      wsCanvasClick();
    });
    var lastTerr = "";
    var overviewTip = function (e, area) {
      var id = wsOverviewHit(e) || area;
      if (id === lastTerr) return;
      lastTerr = id;
      hideTip();
      if (id) wsTipNode(id, e);
    };
    g.on("canvas:pointermove", function (e) {
      if (WS.level === "macro") {
        var a = terrAt(e);
        overviewTip(e, a ? "a:" + a : "");
      } else if (lastTerr) {
        lastTerr = "";
        hideTip();
      }
    });
    g.on("canvas:pointerleave", function () {
      lastTerr = "";
      hideTip();
    });
    g.on("node:pointerenter", function (e) {
      var id = e.target.id;
      if (WS.level === "macro") {
        overviewTip(e, id);
        return;
      }
      if (!wsCanHover(id)) {
        wsHover("");
        hideTip();
        return;
      }
      wsHover(id);
      wsTipNode(id, e);
    });
    g.on("node:pointermove", function (e) {
      if (WS.level === "macro") overviewTip(e, e.target.id);
    });
    g.on("node:pointerleave", function () {
      lastTerr = "";
      wsHover("");
      hideTip();
    });
    var edgeTip = function (e) {
      var hit = wsOverviewHit(e);
      if (hit) {
        overviewTip(e, "");
        return;
      }
      lastTerr = "";
      var d = g.getEdgeData(e.target.id);
      if (d) {
        clearTimeout(hoverT);
        tipAt(wsAt(e), wsEdgeTip(d));
      }
    };
    g.on("edge:pointerenter", edgeTip);
    g.on("edge:pointermove", function (e) {
      if (WS.level === "macro" && (lastTerr || wsOverviewHit(e))) edgeTip(e);
    });
    g.on("edge:pointerleave", function () {
      lastTerr = "";
      wsHover("");
      hideTip();
    });
    g.on("edge:click", function (e) {
      var hit = wsOverviewHit(e);
      if (hit) {
        wsClick(hit, e);
        return;
      }
      var d = g.getEdgeData(e.target.id);
      if (d) {
        WS.edge = d;
        hideTip();
        wsChrome();
      }
    });
    g.on("canvas:pointerdown", function (e) {
      if (e.shiftKey) wsLassoStart(e);
    });
    // G6 5.1.1's drag-element behavior relies on DOM drag events. With the Canvas
    // renderer, the DOM target is the shared canvas, so node drag events never fire.
    // Move feature nodes from G6's hit-tested pointer events instead.
    var featureDrag = null;
    g.on("node:pointerdown", function (e) {
      var native = e.nativeEvent || {},
        id = e.target && e.target.id;
      if (
        WS.level !== "micro" ||
        WS.lasso ||
        e.shiftKey ||
        native.shiftKey ||
        e.targetType !== "node" ||
        !featOf(id) ||
        (native.button != null && native.button !== 0) ||
        native.clientX == null ||
        native.clientY == null
      ) {
        featureDrag = null;
        return;
      }
      var point = g.getCanvasByClient([native.clientX, native.clientY]);
      if (!point) {
        featureDrag = null;
        return;
      }
      featureDrag = {
        id: id,
        pointerId: native.pointerId,
        startX: native.clientX,
        startY: native.clientY,
        x: point[0],
        y: point[1],
        moved: false,
      };
    });
    g.on("pointermove", function (e) {
      if (!featureDrag) return;
      var native = e.nativeEvent || {};
      if (
        featureDrag.pointerId != null &&
        native.pointerId != null &&
        native.pointerId !== featureDrag.pointerId
      ) {
        return;
      }
      if (
        !(native.buttons & 1) ||
        native.clientX == null ||
        native.clientY == null
      ) {
        return;
      }
      var point = g.getCanvasByClient([native.clientX, native.clientY]);
      if (!point) return;
      var clientX = native.clientX,
        clientY = native.clientY;
      if (clientX == null || clientY == null) return;
      if (
        !featureDrag.moved &&
        Math.hypot(clientX - featureDrag.startX, clientY - featureDrag.startY) <
          4
      ) {
        return;
      }
      featureDrag.moved = true;
      var dx = point[0] - featureDrag.x,
        dy = point[1] - featureDrag.y;
      featureDrag.x = point[0];
      featureDrag.y = point[1];
      if (dx || dy) {
        g.translateElementBy({ [featureDrag.id]: [dx, dy] }, false);
      }
    });
    var finishFeatureDrag = function (e) {
      if (!featureDrag) return;
      var drag = featureDrag;
      featureDrag = null;
      if (!drag.moved) return;
      if (e && e.detail && typeof e.detail === "object") {
        e.detail.preventClick = true;
      }
      wsKeep([drag.id]);
    };
    var cancelFeatureDrag = function () {
      featureDrag = null;
    };
    g.on("pointerup", finishFeatureDrag);
    document.addEventListener("pointerup", finishFeatureDrag);
    document.addEventListener("pointercancel", cancelFeatureDrag);
    g.on(G.GraphEvent.AFTER_TRANSFORM, function () {
      wsTerr();
      wsLevelCheck();
      wsPlaceCards();
      wsZoomLabel();
    });
    return g;
  }
  function wsAt(e) {
    var c = e.client || {},
      x = c.x != null ? c.x : (e.nativeEvent && e.nativeEvent.clientX) || 0,
      y = c.y != null ? c.y : (e.nativeEvent && e.nativeEvent.clientY) || 0;
    return { left: x - 1, top: y - 1, width: 2, height: 2, bottom: y + 1 };
  }
  function wsOverviewHit(e) {
    if (WS.level !== "macro" || !wsOverviewHits.length) return "";
    var at = wsAt(e),
      rect = wsStage().getBoundingClientRect(),
      x = at.left + 1 - rect.left,
      y = at.top + 1 - rect.top;
    return window.FMCore.findWorkspaceOverviewHit(x, y, wsOverviewHits);
  }
  function wsKeep(ids) {
    var g = WS.graph,
      layout = WSV.layout,
      m = workspacePositions.getState().manualPositionsFor(layout),
      savedPositions = Object.assign({}, m);
    ids.forEach(function (id) {
      if (!featOf(id)) return;
      try {
        var p = g.getElementPosition(id);
        savedPositions[id] = [Math.round(p[0]), Math.round(p[1])];
        WS.pos[id] = p;
      } catch (x) {
        /* gone */
      }
    });
    workspacePositions
      .getState()
      .setManualPositionsForLayout(layout, savedPositions);
    wsSave();
  }
  // Only scene inputs belong here. Panels, hover and the All lines toggle update their own UI or element states.
  function wsSceneKey() {
    return JSON.stringify([
      PM.ver,
      documentOperationClock.currentSequence(),
      PM.uid,
      SEEN.base,
      SEEN.entryBase,
      st.f,
      st.q,
      st.source,
      st.only && st.only.ids,
      WSV.layout,
      WSV.layers,
      WSV.flow,
      WSV.screenLines,
      WSV.areaLinks,
      WS.list,
      WS.sel,
    ]);
  }
  // Brings the graph to the store's data; layout positions come from wsPlace.
  function wsSync() {
    return workspaceScene.sync();
  }
  function wsRefreshTheme() {
    return workspaceScene.refreshTheme();
  }
  function wsRelayout() {
    workspacePositions.getState().resetLayout(WSV.layout);
    workspaceScene.invalidate();
    workspaceForceLayoutCache.getState().clear();
    wsSave();
    wsSync();
  }
  // Draw the area summary below the canvas so its badges and labels remain on top.
  function wsAreaMix(box, glyph, x, y, diameter) {
    var group = sv("g", {
      class: "ws-area-mix",
      "data-area": box.a,
      transform: "translate(" + x + " " + y + ") scale(" + diameter / 100 + ")",
    });
    var ring = sv("g", { opacity: glyph.on && !glyph.lit ? 0.35 : 1 }),
      radius = 47,
      circumference = 2 * Math.PI * radius;
    ring.appendChild(sv("circle", { r: radius, class: "k-trk" }));
    if (box.ok)
      ring.appendChild(
        sv("circle", {
          r: radius,
          class: "k-arc",
          transform: "rotate(-90)",
          "stroke-dasharray":
            (circumference * box.ok) / box.n + " " + circumference,
        }),
      );
    group.appendChild(ring);
    var classes = {
      decision: "k-dec",
      refine: "k-ref",
      experimental: "k-exp",
      out: "k-neu",
    };
    var grid = window.FMCore.computeWorkspaceOverviewGrid(
      box.features.map(function (feature) {
        return feature.id;
      }),
      x,
      y,
      diameter,
    );
    box.features.forEach(function (feature, i) {
      var d = feature.data,
        point = grid[i];
      var cls =
        d.st === "approved" ? (d.by ? "k-okby" : "k-ok") : classes[d.st];
      wsOverviewHits.push(point);
      group.appendChild(
        sv("circle", {
          class: "ws-feature-mark " + cls,
          "data-feature-id": d.fid,
          cx: point.cx,
          cy: point.cy,
          r: point.dotRadius,
          opacity: d.lit ? 1 : 0.22,
        }),
      );
    });
    return group;
  }
  // Territories are a base layer under the graph, like a map's land under its data: an SVG kept in step with the
  // camera, so a territory can never be drawn over a feature (G6 reorders its own shapes on every update).
  var WS_TERRITORY =
    "M .46 .04 C .65 .015 .85 .002 .93 .12 C 1 .22 .965 .42 .986 .58" +
    " C 1 .77 .96 .916 .81 .958 C .63 1 .49 .948 .32 .972 C .145 .997 .034 .92 .027 .76" +
    " C .018 .61 .058 .48 .031 .33 C .006 .197 .08 .053 .23 .032 C .315 .019 .4 .048 .46 .04 Z";
  function wsTerr() {
    var g = WS.graph,
      svg = document.getElementById("wsTerr"),
      stg = wsStage();
    wsOverviewHits = [];
    if (!g || !svg || !stg || !WS.boxes) return;
    var z;
    try {
      z = g.getZoom();
    } catch (x) {
      return;
    }
    var r = stg.getBoundingClientRect(),
      micro = window.FMCore.workspaceLevelForZoom(z) === "micro";
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    WS.boxes.forEach(function (b) {
      var p = g.getClientByCanvas([b.x1, b.y1]),
        q = g.getClientByCanvas([b.x2, b.y2]);
      var x = p[0] - r.left,
        y = p[1] - r.top,
        w = q[0] - p[0],
        h = q[1] - p[1];
      if (x > r.width || y > r.height || x + w < 0 || y + h < 0) return;
      if (micro) {
        var mirror = AREAS.indexOf(b.a) % 2 !== 0;
        svg.appendChild(
          sv("path", {
            class: "ws-territory",
            d: WS_TERRITORY,
            transform:
              "translate(" +
              (mirror ? x + w : x) +
              " " +
              y +
              ") scale(" +
              (mirror ? -w : w) +
              " " +
              h +
              ")",
          }),
        );
        var fs = Math.max(10, Math.min(24, 15 * z)),
          t = sv("text", {
            x: (x + w / 2).toFixed(1),
            y: (y + 34 * z).toFixed(1),
            "font-size": fs.toFixed(1),
          });
        var a1 = sv("tspan"),
          a2 = sv("tspan", { class: "c", dx: (fs * 0.6).toFixed(1) });
        a1.textContent = b.a;
        a2.textContent = b.ok + "/" + b.n;
        t.appendChild(a1);
        t.appendChild(a2);
        svg.appendChild(t);
      } else {
        var glyph = g.getNodeData("a:" + b.a),
          c = g.getClientByCanvas(WS.pos["a:" + b.a]);
        svg.appendChild(
          wsAreaMix(
            b,
            glyph.data,
            c[0] - r.left,
            c[1] - r.top,
            glyph.data.size * z,
          ),
        );
      }
    });
  }
  // Zoomed out: area glyphs; zoomed in: features on their territories. The switch fades, mid-zoom.
  function wsLevelCheck() {
    var g = WS.graph;
    if (!g || WS.busy) return;
    var z;
    try {
      z = g.getZoom();
    } catch (x) {
      return;
    }
    var lv = window.FMCore.workspaceLevelForZoom(z);
    if (lv === WS.level) return;
    var transition = window.FMCore.planWorkspaceLevelTransition(
      lv,
      WS.level,
      g.getNodeData().map(function (n) {
        return n.id;
      }),
    );
    if (!transition) return;
    WS.level = lv;
    // Zoomed out the whole map is on screen: the minimap would only repeat it.
    var vb = document.getElementById("wsView");
    if (vb) vb.classList.toggle("is-macro", lv === "macro");
    // Instant at the threshold: the camera's flight carries the motion. (G6's own show/hide fade, cut short by a
    // flight still running, left shapes half-transparent.)
    var anim = false;
    WS.lod = true;
    Promise.all([
      g.hideElement(transition.hideNodeIds, anim),
      g.showElement(transition.showNodeIds, anim),
    ]).then(
      function () {
        WS.lod = false;
        wsStates();
      },
      function () {
        WS.lod = false;
        wsStates();
      },
    );
    var b = document.querySelectorAll("[data-fkey^='wlv:']");
    b.forEach(function (x) {
      x.setAttribute("aria-pressed", String(x.dataset.fkey === "wlv:" + lv));
    });
    wsKeyRefresh();
  }
  function wsPinnedFeatures() {
    return WS.peek ? [WS.peek] : WS.sel;
  }
  function wsCanHover(gid) {
    var pinned = wsPinnedFeatures(),
      screenLayerEnabled = !!WSV.layers.screen,
      // Board membership stays relevant when optional screen paths are hidden.
      screenGroups =
        screenLayerEnabled && pinned.length ? gLayout().sgroups : [];
    return window.FMCore.canHoverWorkspaceNode(
      gid,
      pinned,
      WS.graph.getEdgeData(),
      screenLayerEnabled,
      screenGroups,
    );
  }
  var hoverT = 0;
  function wsHover(id) {
    if (id && WS.flight) return;
    clearTimeout(hoverT);
    hoverT = setTimeout(
      function () {
        if (WS.hover !== id) {
          WS.hover = id;
          wsStates();
        }
      },
      id ? 70 : 160,
    );
  }
  function wsStates() {
    var g = WS.graph;
    if (!g || WS.busy || WS.lod) return;
    var nodesNow = g.getNodeData(),
      here = Object.create(null);
    nodesNow.forEach(function (n) {
      here[n.id] = 1;
    });
    if (WS.hover && !here[WS.hover]) WS.hover = "";
    var pinned = wsPinnedFeatures(),
      edges = g.getEdgeData(),
      screenLayerEnabled = !!WSV.layers.screen,
      screenGroups =
        screenLayerEnabled && pinned.length ? gLayout().sgroups : [],
      hov =
        WS.hover &&
        window.FMCore.canHoverWorkspaceNode(
          WS.hover,
          pinned,
          edges,
          screenLayerEnabled,
          screenGroups,
        )
          ? featOf(WS.hover)
          : "";
    if (screenLayerEnabled && hov && !pinned.length) {
      screenGroups = gLayout().sgroups;
    }
    var map = window.FMCore.computeWorkspaceElementStates(nodesNow, edges, {
      level: WS.level === "micro" ? "micro" : "macro",
      hoveredFeatureId: hov,
      pinnedFeatureIds: pinned,
      selectedFeatureIds: WS.sel,
      peekFeatureId: WS.peek,
      focusedFeatureId: WS.focus,
      activeFlow: !!wsActiveFlow(),
      screenLayerEnabled: screenLayerEnabled,
      showAllLines: !!WSV.lines,
      screenGroups: screenGroups,
    });

    var changed = {};
    Object.keys(map).forEach(function (id) {
      var before = g.getElementState(id) || [],
        next = map[id];
      if (
        before.length !== next.length ||
        next.some(function (s, i) {
          return s !== before[i];
        })
      )
        changed[id] = next;
    });
    if (Object.keys(changed).length)
      g.setElementState(changed, false).catch(function () {
        /* drawn next time */
      });
  }

  // ---- interactions ----
  // A plain click reads one feature (the card) and never selects; Shift, ⌘ or Ctrl with a click selects.
  function wsCanvasClick() {
    if (WS.peek || WS.edge || WS.menu) {
      WS.peek = "";
      WS.edge = null;
      WS.menu = "";
      wsStates();
      wsChrome();
    }
  }
  function wsSelect(ids, add) {
    var base = add ? WS.sel.slice() : [];
    ids.forEach(function (id) {
      if (BYID[id] && base.indexOf(id) < 0) base.push(id);
    });
    WS.sel = base;
    WS.edge = null;
    WS.menu = "";
    renderWork();
  }
  function wsClick(gid, e) {
    hideTip();
    var add = !!(e && (e.shiftKey || e.metaKey || e.ctrlKey));
    if (gid.slice(0, 2) === "a:") {
      var a = gid.slice(2);
      if (add) {
        wsSelect(
          wsShown()
            .filter(function (r) {
              return r.area === a && (!filtersOn() || match(r));
            })
            .map(function (r) {
              return r.id;
            }),
          true,
        );
        return;
      }
      WS.hover = "";
      wsFlyArea(a);
      return;
    }
    var id = featOf(gid);
    if (!id) return;
    if (add) wsSelection.getState().toggleSelectedId(id);
    else {
      WS.peek = WS.peek === id ? "" : id;
      if (WS.peek && st.drawer) openDrawer(id, false);
    }
    WS.focus = id;
    st.sel = id;
    WS.edge = null;
    WS.menu = "";
    renderWork();
  }
  // The camera flies: to an area's territory, or to features a list, search or selection points at.
  // The open key covers the stage's left edge: fitting and flying aim at the space beside it.
  function wsKeyInset() {
    var k = document.querySelector("#wsStage .ws-key");
    return k && WSV.key ? k.offsetLeft + k.offsetWidth + 12 : 0;
  }
  // Zoom and centre a box of the graph (canvas coordinates) in the space beside the key.
  function wsAim(x1, y1, x2, y2, zmin, zmax, pad) {
    var g = WS.graph,
      stg = wsStage();
    if (!g || !stg) return Promise.resolve();
    var L = wsKeyInset(),
      W = stg.clientWidth - L,
      H = stg.clientHeight;
    var z = window.FMCore.workspaceZoomForBounds(
      [x1, y1, x2, y2],
      W,
      H,
      zmin,
      zmax,
      pad,
    );
    var cx = (x1 + x2) / 2,
      cy = (y1 + y2) / 2;
    return Promise.resolve(g.zoomTo(z, false, [L + W / 2, H / 2])).then(
      function () {
        var r = document.getElementById("wsCanvas").getBoundingClientRect(),
          c = g.getClientByCanvas([cx, cy]);
        return g.translateBy(
          [r.left + L + W / 2 - c[0], r.top + H / 2 - c[1]],
          false,
        );
      },
    );
  }
  function wsFlyBox(x1, y1, x2, y2) {
    clearTimeout(hoverT);
    WS.hover = "";
    var flight = wsAim(
      x1,
      y1,
      x2,
      y2,
      window.FMCore.WORKSPACE_MICRO_THRESHOLD + 0.08,
      1.25,
      60,
    );
    WS.flight = flight;
    return flight.finally(function () {
      if (WS.flight === flight) {
        WS.flight = null;
        wsStates();
      }
    });
  }
  function wsBoxOf(ids) {
    return window.FMCore.workspaceFeatureBounds(ids, WS.pos);
  }
  function wsFlyArea(a) {
    var b = wsBoxOf(
      wsShown()
        .filter(function (r) {
          return r.area === a;
        })
        .map(function (r) {
          return r.id;
        }),
    );
    return b
      ? wsFlyBox(b[0] - 30, b[1] - 70, b[2] + 30, b[3] + 30)
      : Promise.resolve();
  }
  function wsFlyTo(ids) {
    var b = wsBoxOf(ids);
    if (b) wsFlyBox(b[0], b[1], b[2], b[3]);
  }
  function wsFocusList(id, e) {
    var L = wsList(id);
    if (!L) return;
    if (e && e.shiftKey) {
      wsSelect(L.ids, true);
      wsFlyTo(L.ids);
      return;
    }
    WS.list = WS.list === id ? "" : id;
    renderWork();
    if (WS.list && L.ids.length) wsFlyTo(L.ids);
  }
  // A lasso (Shift and drag on empty canvas) selects the features inside it; zoomed out, a lasso round an area takes its features.
  function wsLassoStart(e) {
    var stg = wsStage(),
      svg = stg && stg.querySelector(".ws-lasso");
    if (!svg) return;
    var pts = [],
      start = wsAt(e);
    WS.lasso = true;
    var path = sv("path", { class: "ws-lasso-p" });
    svg.appendChild(path);
    var rect = stg.getBoundingClientRect();
    var add = function (x, y) {
      pts.push([x, y]);
      path.setAttribute(
        "d",
        "M" +
          pts
            .map(function (p) {
              return (
                (p[0] - rect.left).toFixed(1) +
                " " +
                (p[1] - rect.top).toFixed(1)
              );
            })
            .join("L") +
          "Z",
      );
    };
    add(start.left + 1, start.top + 1);
    var mv = function (ev) {
      add(ev.clientX, ev.clientY);
    };
    var up = function () {
      window.removeEventListener("pointermove", mv, true);
      window.removeEventListener("pointerup", up, true);
      path.remove();
      WS.lasso = false;
      if (pts.length < 3) return;
      var g = WS.graph,
        hit = [];
      g.getNodeData().forEach(function (n) {
        var id = featOf(n.id);
        if (!id || (filtersOn() && !match(BYID[id]))) return;
        var c = g.getClientByCanvas(g.getElementPosition(n.id));
        if (window.FMCore.workspacePointInPolygon(c[0], c[1], pts))
          hit.push(id);
      });
      wsSelect(hit, true);
    };
    window.addEventListener("pointermove", mv, true);
    window.addEventListener("pointerup", up, true);
  }
  // Arrows: zoomed in, the nearest feature that way; zoomed out, the nearest area.
  function wsArrow(key) {
    var g = WS.graph;
    if (!g) return;
    var micro = WS.level === "micro";
    var ids = g
      .getNodeData()
      .map(function (n) {
        return n.id;
      })
      .filter(function (id) {
        return micro ? featOf(id) : id.slice(0, 2) === "a:";
      });
    if (!ids.length) return;
    var curId = micro
      ? WS.focus
        ? "f:" + WS.focus
        : ""
      : WS.afocus
        ? "a:" + WS.afocus
        : "";
    if (!curId || ids.indexOf(curId) < 0) {
      if (micro) WS.focus = featOf(ids[0]);
      else WS.afocus = ids[0].slice(2);
      wsStates();
      wsAnnounce();
      return;
    }
    var positions = ids.map(function (id) {
        var p = g.getElementPosition(id);
        return { id: id, x: p[0], y: p[1] };
      }),
      current = positions[ids.indexOf(curId)],
      best = current
        ? window.FMCore.findWorkspaceDirectionalTarget(current, positions, key)
        : null;
    if (!best) return;
    if (micro) {
      WS.focus = featOf(best);
      st.sel = WS.focus;
    } else WS.afocus = best.slice(2);
    wsStates();
    wsAnnounce();
  }
  function wsAnnounce() {
    var n = document.getElementById("wsLive");
    if (!n) return;
    if (WS.level === "micro" && WS.focus && BYID[WS.focus]) {
      var r = BYID[WS.focus];
      n.textContent = r.name + " · " + T(WSTK[wsStatus(r)].t) + " · " + r.area;
    } else if (WS.afocus)
      n.textContent = WS.afocus + " · " + T("Enter to zoom in");
  }
  function wsZoomLabel() {
    var z = document.getElementById("wsZoom");
    if (!z || !WS.graph) return;
    try {
      z.textContent = Math.round(WS.graph.getZoom() * 100) + "%";
    } catch (x) {
      /* before the first draw */
    }
  }
  function wsTargets() {
    return WS.sel.length
      ? WS.sel.slice()
      : WS.peek
        ? [WS.peek]
        : WS.focus
          ? [WS.focus]
          : [];
  }

  // ---- tooltips and cards ----
  function wsTipNode(gid, e) {
    var g = WS.graph,
      d = g.getNodeData(gid);
    if (!d) return;
    var out;
    if (d.data.kind === "glyph")
      out = [
        el("b", { text: d.data.area }),
        el("span", {
          class: "m",
          text: d.data.ok + " of " + d.data.n + " approved",
        }),
      ].concat(
        WSTAT.filter(function (x) {
          return d.data.mix[x.k];
        }).map(function (x) {
          return el("span", { class: "k" }, [
            el("span", { class: "ws-sw s-" + x.k }),
            x.t,
            el("b", { text: " " + d.data.mix[x.k] }),
          ]);
        }),
        [
          el("span", {
            class: "m",
            text: "Click to zoom in · Shift-click to select its features",
          }),
        ],
      );
    else {
      var r = BYID[d.data.fid];
      if (!r || WS.peek === r.id) return;
      out = [
        el("b", { text: r.name }),
        el("span", {
          class: "m",
          text: r.area + " · " + (PH[effPhase(r)] ? PH[effPhase(r)].t : ""),
        }),
        el("span", { class: "k" }, [
          el("span", {
            class: "ws-sw s-" + d.data.st + (d.data.by ? " by" : ""),
          }),
          WSTK[d.data.st].t,
          d.data.by ? " (set by you)" : "",
        ]),
        d.data.flowSteps.length
          ? el("span", {
              class: "m",
              text: T("Flow steps") + " " + d.data.flowSteps.join(", "),
            })
          : null,
        el("span", { class: "m", text: plural(d.data.deg, "connection") }),
      ];
    }
    tipAt(wsAt(e), out);
  }
  function wsEdgeTip(d) {
    var x = d.data,
      nm = function (id) {
        var n = WS.graph.getNodeData(id);
        return n ? (n.data.kind === "glyph" ? n.data.area : n.data.name) : id;
      };
    var ends = el("b", {
      text: nm(d.source) + (x.dir ? " → " : " — ") + nm(d.target),
    });
    var flow = wsActiveFlow();
    if (x.kind === "area")
      return [
        ends,
        el("span", {
          class: "m",
          text:
            x.label + (flow && x.layer === "flow" ? " · " + flow.title : ""),
        }),
        el("span", { class: "m", text: "Click to see each one" }),
      ];
    var rel = WREL.filter(function (r) {
      return r.k === x.layer;
    })[0];
    var why = x.why && x.why[0],
      reason =
        why &&
        (why.flow && FLOWBY[why.flow]
          ? FLOWBY[why.flow].title + " · " + why.s
          : why.g
            ? why.g.t
            : why.board);
    return [
      ends,
      el("span", { class: "m", text: rel.t + " · " + (reason || x.label) }),
      el("span", { class: "m", text: "Click for details" }),
    ];
  }
  // The card sits at the stage's right edge; when the feature would be under it, the graph slides left once.
  function wsPlaceCards() {
    var g = WS.graph,
      stg = wsStage();
    if (!g || !stg) return;
    var card = stg.querySelector(".ws-peek");
    if (!card || !WS.peek || WS.sliding || WS.level !== "micro") return;
    var gid = "f:" + WS.peek;
    var c;
    try {
      c = g.getClientByCanvas(g.getElementPosition(gid));
    } catch (x) {
      return;
    }
    var r = stg.getBoundingClientRect(),
      edge = r.right - card.offsetWidth - 48;
    if (c[0] > edge && c[0] < r.right + 40) {
      WS.sliding = true;
      Promise.resolve(g.translateBy([edge - c[0] - 40, 0], false)).then(
        function () {
          WS.sliding = false;
        },
        function () {
          WS.sliding = false;
        },
      );
    }
  }
  function wsPeek(r) {
    var s = wsStatus(r),
      L = WS.list ? wsList(WS.list) : null,
      pos = L ? L.ids.indexOf(r.id) + 1 : 0,
      b = blockersOf(r) || [];
    var card = el("section", {
      class: "g-peek ws-peek",
      role: "dialog",
      "aria-label": r.name,
      "data-id": r.id,
    });
    card.appendChild(
      el("div", { class: "g-pk-h" }, [
        el("div", null, [
          el("span", {
            class: "g-pk-crumb",
            text: r.area + " · " + (PH[effPhase(r)] ? PH[effPhase(r)].t : ""),
          }),
          el("h3", { class: "g-pk-t", tabindex: "-1", text: r.name }),
        ]),
        el(
          "button",
          {
            type: "button",
            class: "ib",
            "aria-label": "Close (Esc)",
            title: "Close (Esc)",
            onclick: function () {
              WS.peek = "";
              renderWork();
            },
          },
          [icon("i-x")],
        ),
      ]),
    );
    if (r.desc) card.appendChild(el("p", { class: "g-pk-d", text: r.desc }));
    var ss = el("select", {
      class: "g-cond",
      "aria-label": "Status of " + r.name,
      "data-fkey": "wpk-st",
      disabled: !PM.canWrite,
      onchange: function (e) {
        wsSetStatus([r.id], e.target.value);
      },
    });
    ss.appendChild(
      el("option", {
        value: "",
        text: T("From the map") + ": " + T(WSTK[wsStatusAuto(r)].t),
      }),
    );
    WSTAT.forEach(function (x) {
      if (x.k === "out") return;
      var o = el("option", { value: x.k, text: x.t });
      if (wsSetBy(r) && s === x.k) o.selected = true;
      ss.appendChild(o);
    });
    card.appendChild(
      el("div", { class: "g-pk-grid" }, [
        el("span", { class: "l", text: "Status" }),
        el("span", { class: "cellrow nw" }, [
          el("span", { class: "ws-sw s-" + s + (wsSetBy(r) ? " by" : "") }),
          ss,
        ]),
        el("span", { class: "l", text: L ? "Position" : "Queue" }),
        el(
          "span",
          { class: "g-pk-q" },
          L
            ? [
                el("b", {
                  text: pos ? "#" + pos + " of " + L.ids.length : "Not in it",
                }),
                el("span", { class: "who", text: L.t }),
                mini(
                  "",
                  "",
                  function () {
                    wsNudge(r.id, -1);
                  },
                  {
                    icon: "i-up",
                    aria: "Up (Alt ↑)",
                    title: "Up (Alt ↑)",
                    disabled: pos === 1,
                  },
                ),
                mini(
                  "",
                  "",
                  function () {
                    wsNudge(r.id, 1);
                  },
                  {
                    icon: "i-down",
                    aria: "Down (Alt ↓)",
                    title: "Down (Alt ↓)",
                    disabled: !pos || pos === L.ids.length,
                  },
                ),
              ]
            : [
                el("b", { text: queuePos(r.id) ? "#" + queuePos(r.id) : "—" }),
                mini("To the top", "t", function () {
                  wsMove([r.id], 1);
                }),
              ],
        ),
        el("span", { class: "l", text: "Priority" }),
        prioCtl(r, "wpk"),
        el("span", { class: "l", text: "Design" }),
        el("span", { class: "cellrow" }, [statusEl(r), designBtn(r)]),
        b.length ? el("span", { class: "l", text: "Waiting on" }) : null,
        b.length
          ? el("span", {
              text: b
                .map(function (k) {
                  var x = READY.filter(function (y) {
                    return y.k === k;
                  })[0];
                  return x ? T(x.t) : k;
                })
                .join(", "),
            })
          : null,
      ]),
    );
    var conns = connectionsOf(r.id);
    if (conns.length) {
      var ul = el("ul", { class: "g-conn" });
      conns.slice(0, 6).forEach(function (x) {
        ul.appendChild(
          el("li", null, [
            el("span", {
              class: "g-ln l-" + (x.layer === "flows" ? "flows" : x.layer),
            }),
            el("span", null, [
              x.go
                ? el(
                    "button",
                    { type: "button", class: "who-l", onclick: x.go },
                    [el("b", { text: x.t })],
                  )
                : el("b", { text: x.t }),
              el(
                "small",
                null,
                [x.s].concat(
                  x.ids.length && x.layer !== "links"
                    ? [" · with "].concat(
                        [].concat.apply(
                          [],
                          x.ids.slice(0, 3).map(function (id, k) {
                            return [
                              k ? ", " : "",
                              el("button", {
                                type: "button",
                                class: "who-l",
                                text: BYID[id].name,
                                onclick: function () {
                                  wsGo(id);
                                },
                              }),
                            ];
                          }),
                        ),
                        x.ids.length > 3
                          ? [" and " + (x.ids.length - 3) + " more"]
                          : [],
                      )
                    : [],
                ),
              ),
            ]),
            el("span"),
          ]),
        );
      });
      if (conns.length > 6)
        ul.appendChild(
          el("li", {
            class: "who",
            text: "and " + (conns.length - 6) + " more in the details",
          }),
        );
      card.appendChild(
        el("div", { class: "g-pk-sec" }, [
          el("h4", { class: "eyebrow", text: "Relationships" }),
          ul,
        ]),
      );
    }
    var note = noteSlot(
      "wpk:" + r.id,
      pmF(r.id).note,
      "Scope, open questions, links to issues",
      "Your note on " + r.name,
      function (v) {
        wsFeatureCommand("Note on “" + r.name + "”", {
          type: "feature.setNote",
          featureIds: [r.id],
          note: v,
        });
      },
    );
    if (note)
      card.appendChild(
        el("div", { class: "g-pk-sec" }, [
          el("h4", { class: "eyebrow", text: "Note" }),
          note,
        ]),
      );
    card.appendChild(
      el("div", { class: "g-pk-foot" }, [
        mini(
          "Details",
          "↵",
          function () {
            openDrawer(r.id, true);
          },
          { primary: true, fkey: "wpk-details" },
        ),
        r.bound && hasFB
          ? mini("Show on the design", "s", function () {
              FB.open(r.id);
            })
          : null,
        s !== "approved" || !wsSetBy(r)
          ? mini(
              "Approve",
              "a",
              function () {
                wsSetStatus([r.id], "approved");
              },
              { fkey: "wpk-approve" },
            )
          : null,
      ]),
    );
    return card;
  }
  function wsStatusAuto(r) {
    return wsStatusWithCondition(r, "");
  }
  function wsGo(id) {
    WS.peek = id;
    WS.focus = id;
    WS.edge = null;
    st.sel = id;
    renderWork();
    wsFlyTo([id]);
  }
  function wsEdgeCard() {
    var d = WS.edge,
      card = el("section", {
        class: "g-peek ws-ecard",
        role: "dialog",
        "aria-label": "Relationship",
      });
    var close = el(
      "button",
      {
        type: "button",
        class: "ib",
        "aria-label": "Close (Esc)",
        title: "Close (Esc)",
        onclick: function () {
          WS.edge = null;
          wsChrome();
        },
      },
      [icon("i-x")],
    );
    var x = d.data,
      rows = [];
    if (x.kind === "area") {
      var A = d.source.slice(2),
        B = d.target.slice(2);
      wsVisibleRelationships(wsShown()).forEach(function (e) {
        if (x.layer !== e.layer) return;
        var a1 = BYID[e.a].area,
          b1 = BYID[e.b].area;
        if ((a1 === A && b1 === B) || (a1 === B && b1 === A)) rows.push(e);
      });
      card.appendChild(
        el("div", { class: "g-pk-h" }, [
          el("div", null, [
            el("span", { class: "g-pk-crumb", text: x.label }),
            el("h3", {
              class: "g-pk-t",
              text: A + (x.dir ? " → " : " — ") + B,
            }),
          ]),
          close,
        ]),
      );
    } else {
      rows = [
        {
          layer: x.layer,
          a: featOf(d.source),
          b: featOf(d.target),
          dir: x.dir,
          why: x.why,
        },
      ];
      var rel = WREL.filter(function (r) {
        return r.k === x.layer;
      })[0];
      card.appendChild(
        el("div", { class: "g-pk-h" }, [
          el("div", null, [
            el("span", { class: "g-pk-crumb", text: rel.t }),
            el("h3", { class: "g-pk-t", text: rel.s }),
          ]),
          close,
        ]),
      );
    }
    var ul = el("ul", { class: "g-conn" });
    rows.slice(0, 40).forEach(function (e) {
      var why = e.why
        .map(function (w) {
          return w.flow && FLOWBY[w.flow]
            ? FLOWBY[w.flow].title + " · " + w.s
            : w.g
              ? w.g.t + " · " + groupState(w.g)
              : w.board;
        })
        .filter(Boolean);
      ul.appendChild(
        el("li", null, [
          el("span", {
            class:
              "g-ln l-" +
              {
                flow: "flows",
                decision: "decisions",
                screen: "screens",
                needs: "links",
                related: "related",
              }[e.layer],
          }),
          el(
            "span",
            null,
            [
              el("button", {
                type: "button",
                class: "who-l",
                text: BYID[e.a].name,
                onclick: function () {
                  wsGo(e.a);
                },
              }),
              e.dir ? " → " : " — ",
              el("button", {
                type: "button",
                class: "who-l",
                text: BYID[e.b].name,
                onclick: function () {
                  wsGo(e.b);
                },
              }),
            ].concat(
              why.length
                ? [el("small", { text: why.slice(0, 3).join("; ") })]
                : [],
            ),
          ),
          e.layer === "needs" || e.layer === "related"
            ? el(
                "button",
                {
                  type: "button",
                  class: "ib",
                  "aria-label": "Remove this link",
                  title: "Remove this link",
                  onclick: function () {
                    unlinkPair(e.a, e.b);
                  },
                },
                [icon("i-x")],
              )
            : el("span"),
        ]),
      );
    });
    card.appendChild(ul);
    return card;
  }
  function unlinkPair(a, b) {
    wsFeatureCommand("Remove a link", {
      type: "relationship.removePair",
      featureIds: [a, b],
    });
  }

  // ---- menus ----
  function wsListsPop() {
    var close = function () {
      WS.menu = "";
      WS.confirmDeleteList = "";
      renderWork();
      var button = document.querySelector('[data-fkey="wt:lists"]');
      if (button) button.focus({ preventScroll: true });
    };
    var q = el("input", {
      type: "search",
      placeholder: "Find a list",
      "aria-label": "Find a list",
      "data-fkey": "wl-query",
      value: WS.listQuery || "",
    });
    var body = el("div", { class: "g-pop-lists" }),
      lists = wsLists();
    q.addEventListener("input", function () {
      WS.listQuery = q.value;
    });
    q.addEventListener("keydown", function (e) {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        close();
      }
      if (e.key === "Enter") {
        var button = body.querySelector(
          "li:not([hidden]) button.pick:not([disabled])",
        );
        if (button) {
          e.preventDefault();
          button.click();
        }
      }
    });
    [
      ["Your lists", ["mine", "queue"]],
      ["Smart lists", ["smart"]],
      ["User flows", ["flow"]],
    ].forEach(function (section) {
      var rows = lists.filter(function (L) {
        return section[1].includes(L.kind);
      });
      if (!rows.length) return;
      var ul = el("ul", { class: "g-lists" });
      rows.forEach(function (L) {
        var title = L.t,
          search = (T(title) + " " + title).toLowerCase();
        var pick = el(
          "button",
          {
            type: "button",
            class: "pick",
            "data-fkey": "wlp:" + L.id,
            disabled: !L.ids.length,
            title: "Select these features (Shift adds them to the selection)",
            onclick: function (e) {
              WS.peek = "";
              WS.list = L.id;
              wsSelect(L.ids, e.shiftKey);
              var trigger = document.querySelector('[data-fkey="wt:lists"]');
              if (trigger) trigger.focus({ preventScroll: true });
            },
          },
          [
            el("span", { text: title }),
            el("small", { text: String(L.ids.length) }),
          ],
        );
        var confirming = WS.confirmDeleteList === L.id;
        var remove =
          L.kind === "mine" && PM.canWrite
            ? el(
                "button",
                {
                  type: "button",
                  class: "ib",
                  "data-confirm": confirming ? "1" : null,
                  "aria-label":
                    (confirming
                      ? T("Press again to delete")
                      : T("Delete the list")) +
                    " “" +
                    title +
                    "”",
                  title: confirming
                    ? T("Press again to delete")
                    : "Delete the list",
                  onclick: function (e) {
                    var button = e.currentTarget;
                    if (WS.confirmDeleteList !== L.id) {
                      WS.confirmDeleteList = L.id;
                      button.dataset.confirm = "1";
                      button.title = T("Press again to delete");
                      button.setAttribute(
                        "aria-label",
                        button.title + " “" + title + "”",
                      );
                      button.replaceChildren(icon("i-check"));
                      return;
                    }
                    WS.confirmDeleteList = "";
                    wsDeleteList(L.id, title, function () {
                      if (WS.list === L.id) WS.list = "";
                    });
                  },
                },
                [icon(confirming ? "i-check" : "i-x")],
              )
            : null;
        ul.appendChild(el("li", { "data-q": search }, [pick, remove]));
      });
      add(body, [el("h4", { class: "eyebrow", text: section[0] }), ul]);
    });
    filterRows(q, body);
    q.dispatchEvent(new Event("input"));
    return el(
      "div",
      { class: "g-pop at-right", role: "dialog", "aria-label": "Lists" },
      [
        el("div", { class: "g-pop-h" }, [
          el("h3", { text: "Lists" }),
          el(
            "button",
            {
              type: "button",
              class: "ib",
              "aria-label": "Close (Esc)",
              onclick: close,
            },
            [icon("i-x")],
          ),
        ]),
        q,
        body,
      ],
    );
  }
  function wsMenu() {
    var tg = wsTargets(),
      m = WS.menu,
      n = tg.length;
    if (!m) return null;
    var pop = function (title, kids, wide) {
      return el(
        "div",
        {
          class: "g-pop at-bar" + (wide ? " wide" : ""),
          role: "dialog",
          "aria-label": title,
        },
        [
          el("div", { class: "g-pop-h" }, [
            el("h3", { text: title }),
            el(
              "button",
              {
                type: "button",
                class: "ib",
                "aria-label": "Close (Esc)",
                onclick: function () {
                  WS.menu = "";
                  renderWork();
                },
              },
              [icon("i-x")],
            ),
          ]),
        ].concat(kids),
      );
    };
    var items = function (list) {
      var ul = el("ul", { class: "g-menu" });
      list.forEach(function (it, i) {
        if (it)
          ul.appendChild(
            el("li", null, [
              el(
                "button",
                {
                  type: "button",
                  "data-fkey": "wm:" + i,
                  disabled: !!it.disabled,
                  onclick: function () {
                    WS.menu = "";
                    it.fn();
                  },
                },
                [
                  it.sw ? el("span", { class: "ws-sw s-" + it.sw }) : null,
                  it.t,
                  it.n != null
                    ? el("small", { class: "mono muted", text: String(it.n) })
                    : null,
                  it.key ? el("kbd", { text: it.key }) : null,
                ],
              ),
            ]),
          );
      });
      return ul;
    };
    if (m === "lists") return wsListsPop();
    if (m === "status")
      return pop(T("Status of") + " " + wsCount(n), [
        items(
          WSTAT.filter(function (x) {
            return x.k !== "out";
          })
            .map(function (x) {
              return {
                t: x.t,
                sw: x.k,
                key: x.k === "approved" ? "a" : "",
                fn: function () {
                  wsSetStatus(tg, x.k);
                },
              };
            })
            .concat([
              {
                t: "As the map works it out",
                fn: function () {
                  wsSetStatus(tg, "");
                },
              },
            ]),
        ),
      ]);
    if (m === "prio")
      return pop(T("Priority of") + " " + wsCount(n), [
        items(
          PRIO.map(function (p, i) {
            return {
              t: p.k ? p.t : "No priority",
              key: "⇧" + (p.k ? i + 1 : 0),
              fn: function () {
                wsSetPrio(tg, p.k);
              },
            };
          }),
        ),
      ]);
    if (m === "phase")
      return pop(T("Move to phase"), [
        items(
          PHASES.map(function (p) {
            return {
              t: p.t + (p.s ? " · " + p.s : ""),
              fn: function () {
                wsSetPhase(tg, p.k);
              },
            };
          }),
        ),
      ]);
    if (m === "add") {
      var own = wsLists().filter(function (l) {
        return l.kind === "mine" || l.kind === "queue";
      });
      var name = el("input", {
        type: "text",
        placeholder: "New list from the " + plural(n, "selected feature"),
        "aria-label": "Name of the new list",
        "data-fkey": "wm-new",
      });
      name.addEventListener("keydown", function (e) {
        if (e.key === "Enter" && name.value.trim()) {
          e.preventDefault();
          WS.menu = "";
          wsNewList(name.value.trim(), tg);
        }
      });
      return pop(T("Add to a list"), [
        el("div", { class: "g-new" }, [
          name,
          el("button", {
            type: "button",
            class: "btn",
            text: "Create",
            onclick: function () {
              if (name.value.trim()) {
                WS.menu = "";
                wsNewList(name.value.trim(), tg);
              }
            },
          }),
        ]),
        items(
          own.map(function (L) {
            return {
              t: L.t,
              n: L.ids.length,
              fn: function () {
                wsAddTo(L, tg);
              },
            };
          }),
        ),
      ]);
    }
    if (m === "pos") {
      var L = wsList(WS.list) || wsList("smart:queue");
      var inp = el("input", {
        type: "number",
        min: "1",
        max: String(L.ids.length + 1),
        value: "1",
        "aria-label": "Position in " + L.t,
        "data-fkey": "wm-pos",
      });
      var go2 = function () {
        var v = parseInt(inp.value, 10);
        if (v >= 1) {
          WS.menu = "";
          wsMove(tg, v);
        }
      };
      inp.addEventListener("keydown", function (e) {
        if (e.key === "Enter") {
          e.preventDefault();
          go2();
        }
      });
      return pop(T("Move to position in") + " “" + L.t + "”", [
        el("div", { class: "g-new" }, [
          inp,
          el("button", {
            type: "button",
            class: "btn",
            text: "Move",
            onclick: go2,
          }),
        ]),
        el("p", {
          class: "who",
          text:
            L.ids.length +
            " in this list now. Pick a list on the left to order another one.",
        }),
      ]);
    }
    if (m === "note" || m === "comment") {
      var ta = el("textarea", {
        rows: "3",
        placeholder:
          m === "note"
            ? "Added to each feature's note"
            : "Added as a comment on each feature",
        "aria-label": m === "note" ? "Note" : "Comment",
        "data-fkey": "wm-text",
      });
      var kind = el("select", {
        class: "ctl",
        "aria-label": "Kind of comment",
      });
      IDEA_KINDS.forEach(function (x) {
        kind.appendChild(el("option", { value: x.k, text: x.t }));
      });
      var save = function () {
        var v = ta.value.trim();
        if (!v) {
          ta.focus();
          return;
        }
        WS.menu = "";
        if (m === "note") wsNote(tg, v);
        else wsComment(tg, kind.value, v);
      };
      ta.addEventListener("keydown", function (e) {
        if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
          e.preventDefault();
          save();
        }
      });
      return pop(
        (m === "note" ? T("Note on") : T("Comment on")) + " " + wsCount(n),
        [
          ta,
          el("div", { class: "g-new" }, [
            m === "comment" ? kind : null,
            el("button", {
              type: "button",
              class: "btn",
              text: "Save",
              onclick: save,
            }),
            el("span", { class: "who", text: "⌘ Enter" }),
          ]),
        ],
      );
    }
    if (m === "link") {
      if (n !== 2)
        return pop(T("Link two features"), [
          el("p", {
            class: "who",
            text: "Select exactly two features, then press x.",
          }),
        ]);
      var a = BYID[tg[0]].name,
        b = BYID[tg[1]].name;
      return pop(T("Link two features"), [
        items([
          {
            t: a + " needs " + b,
            fn: function () {
              wsLink(tg[0], tg[1], "needs");
            },
          },
          {
            t: b + " needs " + a,
            fn: function () {
              wsLink(tg[1], tg[0], "needs");
            },
          },
          {
            t: "They are related",
            fn: function () {
              wsLink(tg[0], tg[1], "related");
            },
          },
        ]),
      ]);
    }
    if (m === "filters") {
      var box = el("div", { class: "side-in" });
      box.style.padding = "0";
      renderFacets(box);
      return el(
        "div",
        {
          class: "g-pop at-left",
          role: "dialog",
          "aria-label": "Filter features",
        },
        [
          el("div", { class: "g-pop-h" }, [
            el("h3", { text: "Filter features" }),
            el("span", { class: "cellrow" }, [
              filtersOn()
                ? el("button", {
                    type: "button",
                    class: "linkbtn",
                    text: "Clear all",
                    onclick: clearAll,
                  })
                : null,
              el(
                "button",
                {
                  type: "button",
                  class: "ib",
                  "aria-label": "Close (Esc)",
                  onclick: function () {
                    WS.menu = "";
                    renderWork();
                  },
                },
                [icon("i-x")],
              ),
            ]),
          ]),
          el("p", {
            class: "who",
            text: "Features that do not match stay on the graph, dimmed. Layers are not filters.",
          }),
          box,
        ],
      );
    }
    return null;
  }

  // ---- the chrome around the graph ----
  function wsBar() {
    var ids = WS.sel;
    if (!ids.length) return null;
    var L = WS.list ? wsList(WS.list) : null;
    var b = function (label, key, fn, o) {
      o = o || {};
      return el(
        "button",
        {
          type: "button",
          "data-fkey": "wb:" + label,
          "data-pop": o.pop ? "1" : null,
          "aria-expanded": o.pop ? String(WS.menu === o.pop) : null,
          disabled: !!o.disabled,
          title: o.title || null,
          onclick: fn,
        },
        [label, key ? el("kbd", { text: key }) : null],
      );
    };
    var menu = function (k) {
      return function () {
        WS.menu = WS.menu === k ? "" : k;
        renderWork();
      };
    };
    return el(
      "div",
      {
        class: "g-bar ws-bar",
        role: "toolbar",
        "aria-label": "Actions for the selected features",
      },
      [
        el("b", { text: ids.length + " selected" }),
        b("Approve", "a", function () {
          wsSetStatus(ids, "approved");
        }),
        b("Status…", "m", menu("status"), { pop: "status" }),
        b("Priority…", "⇧1–4", menu("prio"), { pop: "prio" }),
        b("Phase…", "", menu("phase"), { pop: "phase" }),
        el("span", { class: "sep" }),
        b("Add to list…", "l", menu("add"), { pop: "add" }),
        L && (L.kind === "mine" || L.kind === "queue")
          ? b("Remove from “" + L.t + "”", "", function () {
              wsRemoveFrom(L, ids);
            })
          : null,
        b("Position…", "p", menu("pos"), { pop: "pos" }),
        b("To the top", "t", function () {
          wsMove(ids, 1);
        }),
        el("span", { class: "sep" }),
        b("Note", "n", menu("note"), { pop: "note" }),
        b("Comment", "c", menu("comment"), { pop: "comment" }),
        b("Link", "x", menu("link"), {
          pop: "link",
          disabled: ids.length !== 2,
        }),
        b("Table", "", function () {
          featureFilters.setOnlyFilter({
            t: "Selected in the workspace",
            ids: ids.slice(),
          });
          go("table");
        }),
        el("span", { class: "sep" }),
        el(
          "button",
          {
            type: "button",
            "aria-label": "Clear the selection (Esc)",
            title: "Clear (Esc)",
            onclick: function () {
              WS.sel = [];
              WS.menu = "";
              renderWork();
            },
          },
          [icon("i-x")],
        ),
      ],
    );
  }
  function wsRail() {
    var lists = wsLists(),
      rail = el("aside", { class: "ws-rail", "aria-label": "Lists" });
    var row = function (L) {
      return el("li", { class: WS.list === L.id ? "on" : null }, [
        el(
          "button",
          {
            type: "button",
            class: "pick",
            "data-fkey": "wl:" + L.id,
            "aria-pressed": String(WS.list === L.id),
            title:
              "Click to order it and light it up; Shift-click to select its features",
            onclick: function (e) {
              wsFocusList(L.id, e);
            },
          },
          [
            el("span", { text: L.t }),
            el("small", { text: String(L.ids.length) }),
          ],
        ),
      ]);
    };
    var sec = function (title, ls, extra) {
      if (!ls.length && !extra) return;
      rail.appendChild(
        el("div", { class: "ws-rail-h" }, [
          el("h3", { class: "eyebrow", text: title }),
          extra || null,
        ]),
      );
      var ul = el("ul", { class: "g-lists" });
      ls.forEach(function (L) {
        ul.appendChild(row(L));
      });
      rail.appendChild(ul);
    };
    var newBtn = el("button", {
      type: "button",
      class: "linkbtn",
      text: "+ New",
      onclick: function () {
        WS.menu = "add";
        if (!WS.sel.length) toast("Select features first, then name the list.");
        renderWork();
      },
    });
    sec(
      "Your lists",
      lists.filter(function (L) {
        return L.kind === "mine" || L.kind === "queue";
      }),
      newBtn,
    );
    sec(
      "Smart lists",
      lists.filter(function (L) {
        return L.kind === "smart";
      }),
    );
    sec(
      "User flows",
      lists.filter(function (L) {
        return L.kind === "flow";
      }),
    );
    var L = WS.list ? wsList(WS.list) : null;
    if (L) {
      var ol = el("ol", { class: "ws-order" });
      L.ids.forEach(function (id, i) {
        var r = BYID[id],
          s = wsStatus(r);
        var li = el(
          "li",
          {
            draggable: PM.canWrite ? "true" : null,
            "data-id": id,
            class: WS.sel.indexOf(id) >= 0 ? "sel" : null,
          },
          [
            el("span", { class: "pos", text: String(i + 1) }),
            el("span", { class: "ws-sw s-" + s + (wsSetBy(r) ? " by" : "") }),
            el(
              "button",
              {
                type: "button",
                class: "nm",
                "data-fkey": "wo:" + id,
                onclick: function (e) {
                  if (e.shiftKey) wsSelect([id], true);
                  else wsGo(id);
                },
              },
              [el("span", { text: r.name }), el("small", { text: r.area })],
            ),
          ],
        );
        li.addEventListener("dragstart", function (e) {
          WS.drag = id;
          try {
            e.dataTransfer.setData("text/plain", id);
            e.dataTransfer.effectAllowed = "move";
          } catch (x) {
            /* ignore */
          }
        });
        li.addEventListener("dragover", function (e) {
          if (WS.drag) {
            e.preventDefault();
            li.classList.add("drop");
          }
        });
        li.addEventListener("dragleave", function () {
          li.classList.remove("drop");
        });
        li.addEventListener("drop", function (e) {
          e.preventDefault();
          li.classList.remove("drop");
          var mv = WS.drag;
          WS.drag = "";
          if (!mv || mv === id) return;
          var at =
            L.ids
              .filter(function (x) {
                return x !== mv;
              })
              .indexOf(id) + 1;
          wsMoveTo(
            "Move “" + BYID[mv].name + "” to #" + at + " in “" + L.t + "”",
            L,
            [mv],
            at,
          );
        });
        ol.appendChild(li);
      });
      rail.appendChild(
        el("div", { class: "ws-focus" }, [
          el("div", { class: "ws-rail-h" }, [
            el("h3", { class: "eyebrow", text: "Order of “" + L.t + "”" }),
            el(
              "button",
              {
                type: "button",
                class: "ib",
                "aria-label": "Stop focusing this list",
                title: "Stop focusing it",
                onclick: function () {
                  WS.list = "";
                  renderWork();
                },
              },
              [icon("i-x")],
            ),
          ]),
          L.ids.length
            ? ol
            : el("p", {
                class: "who",
                text:
                  L.kind === "mine"
                    ? "Empty. Select features and press l to add them."
                    : "Nothing in it right now.",
              }),
        ]),
      );
    }
    return rail;
  }
  function wsTop() {
    var bar = el("div", { class: "ws-top" });
    var lv = el("div", {
      class: "seg",
      role: "group",
      "aria-label": "Zoom level",
    });
    [
      ["macro", "Areas", "e"],
      ["micro", "Features", "e"],
    ].forEach(function (x) {
      lv.appendChild(
        el(
          "button",
          {
            type: "button",
            "aria-pressed": String(WS.level === x[0]),
            "data-fkey": "wlv:" + x[0],
            onclick: function () {
              wsSetLevel(x[0]);
            },
          },
          [x[1]],
        ),
      );
    });
    var seg = el("div", {
      class: "seg",
      role: "group",
      "aria-label": "Layout",
    });
    [
      ["force", "Force", "f"],
      ["hierarchy", "Hierarchy", "h"],
    ].forEach(function (x) {
      seg.appendChild(
        el(
          "button",
          {
            type: "button",
            "aria-pressed": String(WSV.layout === x[0]),
            "data-fkey": "wly:" + x[0],
            onclick: function () {
              wsSetLayout(x[0]);
            },
          },
          [x[1], el("kbd", { text: x[2] })],
        ),
      );
    });
    var lay = el(
      "div",
      { class: "g-layers", role: "group", "aria-label": "Relationship layers" },
      [el("span", { class: "eyebrow", text: "Relationships" })],
    );
    WREL.forEach(function (x) {
      lay.appendChild(
        el(
          "button",
          {
            type: "button",
            class: "g-layer",
            "aria-pressed": String(!!WSV.layers[x.k]),
            "data-fkey": "wr:" + x.k,
            title: x.s,
            onclick: function () {
              wsLayer(x.k);
            },
          },
          [
            el("span", {
              class:
                "g-ln l-" +
                {
                  flow: "flows",
                  decision: "decisions",
                  screen: "screens",
                  needs: "links",
                  related: "related",
                }[x.k],
            }),
            x.t,
            el("kbd", { text: x.key }),
          ],
        ),
      );
      if (x.k === "flow" && FLOWS.length) {
        var picker = el(
          "select",
          {
            class: "ctl ws-flow",
            "aria-label": "User flow to show",
            "data-fkey": "wflow",
            onchange: function (e) {
              wsViewer.getState().chooseFlow(e.target.value);
              WS.edge = null;
              wsSave();
              renderWork();
            },
          },
          [el("option", { value: "", text: "All flows" })].concat(
            FLOWS.map(function (fl) {
              return el("option", { value: fl.id, text: fl.title });
            }),
          ),
        );
        picker.value = FLOWBY[WSV.flow] ? WSV.flow : "";
        lay.appendChild(picker);
      }
    });
    var tog = function (k, label, key, title) {
      return el("label", { class: "switch", title: title }, [
        (function () {
          var c = el("input", { type: "checkbox", "data-fkey": "wsw:" + k });
          c.checked = !!WSV[k];
          c.addEventListener("change", function () {
            WSV[k] = c.checked;
            WS.edge = null;
            wsSave();
            renderWork();
          });
          return c;
        })(),
        el("span", null, [label, key ? el("kbd", { text: key }) : null]),
      ]);
    };
    add(bar, [
      lv,
      seg,
      el(
        "button",
        {
          type: "button",
          class: "btn",
          "data-fkey": "wre",
          title: "Lay everything out again",
          onclick: wsRelayout,
        },
        ["Re-arrange"],
      ),
      tog(
        "lines",
        "All lines",
        "6",
        "Draw every relationship faintly, not only those of the feature in focus",
      ),
      tog(
        "areaLinks",
        "Between areas",
        "7",
        "Zoomed out: separate lines for each relationship layer",
      ),
      WSV.layers.screen
        ? tog(
            "screenLines",
            "Screen lines",
            "",
            "Draw dotted lines between features on the same board",
          )
        : null,
      lay,
    ]);
    return bar;
  }
  function wsSetLevel(lv) {
    if (lv === "macro") {
      wsFit();
      return;
    }
    var a =
      (WS.peek && BYID[WS.peek].area) || WS.afocus || (wsShown()[0] || {}).area;
    if (a) wsFlyArea(a);
  }
  function wsLayer(k) {
    wsViewer.getState().toggleLayer(k);
    WS.edge = null;
    wsSave();
    renderWork();
  }
  function wsSetLayout(k) {
    if (WSV.layout === k) return;
    WSV.layout = k;
    workspaceScene.resetFit();
    wsSave();
    renderWork();
  }
  // The key: every mark drawn as the graph draws it, for areas (zoomed out) and features (zoomed in); the relationship
  // chips above the graph are the key to its lines. The section for the level on screen is open; a status in it is
  // also a filter (click to show only those).
  function km(kids, w) {
    var g = sv("svg", {
      class: "ws-km",
      width: w || 28,
      height: 20,
      viewBox: "0 0 " + (w || 28) + " 20",
      "aria-hidden": "true",
    });
    kids.forEach(function (k) {
      g.appendChild(k);
    });
    return g;
  }
  function kText(x, y, t, cls) {
    var e = sv("text", {
      x: x,
      y: y,
      class: cls || "k-t",
      "text-anchor": "middle",
      "dominant-baseline": "central",
    });
    e.textContent = t;
    return e;
  }
  function kPill(x, w, t, cls) {
    return [
      sv("rect", { x: x, y: 4, width: w, height: 12, rx: 6, class: cls }),
      kText(x + w / 2, 10.5, t, "k-pt"),
    ];
  }
  function wsKeyRefresh() {
    var old = document.querySelector("#wsView .ws-key");
    if (old) old.replaceWith(wsKeyPanel());
  }
  function wsKeyPanel() {
    var micro = WS.level === "micro",
      shown = wsShown();
    var cnt = function (f) {
      return shown.filter(f).length;
    };
    var on = st.f.cond || [];
    var panel = el("section", {
      class: "ws-key" + (WSV.key ? "" : " shut"),
      "aria-label": "Key",
    });
    panel.appendChild(
      el(
        "button",
        {
          type: "button",
          class: "ws-key-h",
          "aria-expanded": String(!!WSV.key),
          "data-fkey": "wkey",
          onclick: function () {
            WSV.key = !WSV.key;
            wsSave();
            renderWork();
          },
        },
        [icon("i-help"), el("span", { text: "Key" }), icon("i-chev", "chev")],
      ),
    );
    if (!WSV.key) return panel;
    var row = function (mark, label, n, o) {
      o = o || {};
      var kids = [
        mark,
        el("span", { class: "lab" }, [
          label,
          o.sub ? el("small", { text: o.sub }) : null,
        ]),
        n != null ? el("b", { text: String(n) }) : el("span"),
      ];
      if (!o.filter)
        return el("div", { class: "ws-key-row" + (o.off ? " off" : "") }, kids);
      var pressed = on.indexOf(o.filter) >= 0;
      return el(
        "button",
        {
          type: "button",
          class: "ws-key-row",
          "aria-pressed": String(pressed),
          "data-fkey": "wkf:" + o.filter,
          title: pressed ? "Show every feature again" : "Show only these",
          onclick: function () {
            var a = st.f.cond,
              i = a.indexOf(o.filter);
            featureFilters.setFacet(
              "cond",
              i >= 0
                ? a.filter(function (value) {
                    return value !== o.filter;
                  })
                : a.concat(o.filter),
            );
            persist();
            renderWork();
          },
        },
        kids,
      );
    };
    // The sections for the level on screen are open; the others fold to a header that opens them.
    WS.keyFlip = WS.keyFlip || {};
    var sec = function (id, title, sub, lit, rows) {
      var open = WS.keyFlip[id] ? !lit : lit;
      var h = el(
        "button",
        {
          type: "button",
          class: "ws-key-sh",
          "aria-expanded": String(open),
          "data-fkey": "wks:" + id,
          onclick: function () {
            WS.keyFlip = Object.assign({}, WS.keyFlip, {
              [id]: !WS.keyFlip[id],
            });
            wsKeyRefresh();
          },
        },
        [
          el("span", { class: "eyebrow", text: title }),
          el("span", { class: "s", text: sub }),
          icon("i-chev", "chev"),
        ],
      );
      return el(
        "div",
        { class: "ws-key-sec" + (lit ? "" : " dim") },
        [h].concat(open ? rows : []),
      );
    };
    var dec = cnt(function (r) {
        return wsStatus(r) === "decision";
      }),
      ref = cnt(function (r) {
        return wsStatus(r) === "refine";
      });
    var apr = cnt(function (r) {
        return wsStatus(r) === "approved";
      }),
      byYou = cnt(function (r) {
        return wsStatus(r) === "approved" && wsSetBy(r);
      }),
      exp = cnt(function (r) {
        return wsStatus(r) === "experimental";
      });
    var grid = function (cells) {
      return el(
        "div",
        { class: "ws-key-grid" },
        cells.map(function (c) {
          return el("div", { class: "ws-key-cell" }, [
            c[0],
            el("span", { text: c[1] }),
          ]);
        }),
      );
    };
    // Areas: a glyph's parts.
    panel.appendChild(
      sec("areas", "Areas", "zoomed out", !micro, [
        row(
          km([
            sv("circle", { cx: 14, cy: 10, r: 8.5, class: "k-trk" }),
            sv("path", {
              d: "M14 1.5 A8.5 8.5 0 0 1 22.1 12.6",
              class: "k-arc",
            }),
            sv("circle", { cx: 11, cy: 10, r: 1.7, class: "k-ok" }),
            sv("circle", { cx: 17, cy: 10, r: 2, class: "k-dec" }),
          ]),
          "One dot per feature",
          null,
          { sub: "Green arc: features ready or approved" },
        ),
        grid([
          [km(kPill(1, 26, "3", "k-p-dec")), "To decide"],
          [km(kPill(1, 26, "1", "k-p-ref")), "To refine"],
        ]),
      ]),
    );
    // Features: colour is the status (a filter on click); size, shape and badges add the rest.
    panel.appendChild(
      sec("feats", "Features", "zoomed in", micro, [
        row(
          km([
            sv("circle", { cx: 7, cy: 10, r: 5.5, class: "k-dec" }),
            sv("circle", { cx: 20, cy: 10, r: 7, class: "k-dec" }),
            kText(20, 10.5, "2", "k-in"),
          ]),
          "Needs decision",
          dec,
          { filter: "decision", sub: "a number: its open calls" },
        ),
        row(
          km([
            sv("circle", { cx: 7, cy: 10, r: 5, class: "k-ok" }),
            sv("circle", { cx: 20, cy: 10, r: 5, class: "k-okby" }),
          ]),
          "Approved",
          apr,
          {
            filter: "approved",
            sub: byYou
              ? "filled: by you (" + byYou + ")"
              : "filled once you approve",
          },
        ),
        row(
          km([sv("circle", { cx: 14, cy: 10, r: 6.5, class: "k-ref" })]),
          "Needs refinement",
          ref,
          { filter: "refine" },
        ),
        row(
          km([sv("circle", { cx: 14, cy: 10, r: 6.5, class: "k-exp" })]),
          "Experimental",
          exp,
          { filter: "experimental" },
        ),
        grid([
          [
            km([
              sv("circle", { cx: 7, cy: 10, r: 3.5, class: "k-neu" }),
              sv("circle", { cx: 19, cy: 10, r: 7.5, class: "k-neu" }),
            ]),
            "More links",
          ],
          [
            km([
              sv("rect", {
                x: 8,
                y: 4,
                width: 12,
                height: 12,
                rx: 2.5,
                class: "k-neu",
              }),
            ]),
            "A quality",
          ],
          [km(kPill(1, 26, "#2", "k-p-ink")), "List place"],
          [km(kPill(1, 26, "new", "k-p-new")), "Since last visit"],
        ]),
      ]),
    );
    if (on.length)
      panel.appendChild(
        el("button", {
          type: "button",
          class: "linkbtn ws-key-clear",
          text: "Show every status again",
          onclick: function () {
            featureFilters.setFacet("cond", []);
            persist();
            renderWork();
          },
        }),
      );
    return panel;
  }
  // Everything but the graph itself: drawn again on each change; the canvas element stays.
  function wsChrome() {
    var box = document.getElementById("wsView");
    if (!box || box.hidden) return;
    var keep = document.getElementById("wsStage");
    ["ws-top", "ws-rail", "ws-bar", "g-pop", "ws-legend", "ws-key"].forEach(
      function (c) {
        box.querySelectorAll("." + c).forEach(function (n) {
          n.remove();
        });
      },
    );
    var body = box.querySelector(".ws-body");
    box.insertBefore(wsTop(), body);
    body.classList.toggle("no-rail", !WSV.rail);
    // The key sits under the lists, so it never covers the graph; with the rail hidden it floats on the stage.
    if (WSV.rail) {
      var rl = wsRail(),
        sc = el("div", { class: "ws-rail-sc" });
      while (rl.firstChild) sc.appendChild(rl.firstChild);
      rl.appendChild(sc);
      rl.appendChild(wsKeyPanel());
      body.insertBefore(rl, body.firstChild);
    }
    keep.querySelectorAll(".g-peek").forEach(function (n) {
      n.remove();
    });
    if (WS.peek && BYID[WS.peek] && !st.drawer)
      keep.appendChild(wsPeek(BYID[WS.peek]));
    if (WS.edge) keep.appendChild(wsEdgeCard());
    var bar = wsBar();
    if (bar) box.appendChild(bar);
    var pop = wsMenu();
    if (pop) {
      box.appendChild(pop);
      if (WS.menuFocus) {
        WS.menuFocus = false;
        var f = pop.querySelector(
          "textarea, input, .g-menu button:not([disabled])",
        );
        if (f) f.focus({ preventScroll: true });
      }
    }
    if (!WSV.rail) keep.appendChild(wsKeyPanel());
    wsPlaceCards();
    box.classList.toggle("docked", !!st.drawer);
  }
  function renderWsView() {
    var box = document.getElementById("wsView");
    if (!box.querySelector(".ws-body")) {
      box.textContent = "";
      add(box, [
        el("div", { class: "ws-body" }, [
          el("div", { class: "ws-stage", id: "wsStage" }, [
            sv("svg", {
              class: "ws-terr",
              id: "wsTerr",
              "aria-hidden": "true",
            }),
            el("div", { class: "ws-canvas", id: "wsCanvas" }),
            sv("svg", { class: "ws-lasso", "aria-hidden": "true" }),
            el("div", { class: "ws-mini", "aria-hidden": "true" }, [
              el("div", { id: "wsMini" }),
            ]),
            el("div", { class: "ws-zoom" }, [
              el(
                "button",
                {
                  type: "button",
                  class: "ib",
                  "aria-label": "Zoom out (-)",
                  title: "Zoom out (-)",
                  onclick: function () {
                    wsZoom(1 / 1.25);
                  },
                },
                ["−"],
              ),
              el("span", { id: "wsZoom", class: "mono", text: "100%" }),
              el(
                "button",
                {
                  type: "button",
                  class: "ib",
                  "aria-label": "Zoom in (+)",
                  title: "Zoom in (+)",
                  onclick: function () {
                    wsZoom(1.25);
                  },
                },
                ["+"],
              ),
              el(
                "button",
                {
                  type: "button",
                  class: "ib",
                  "aria-label": "Fit (0)",
                  title: "Fit (0)",
                  onclick: wsFit,
                },
                [icon("i-frame")],
              ),
            ]),
            el("p", { class: "ws-state", id: "wsState", role: "status" }),
            el("div", { id: "wsLive", class: "sr", "aria-live": "polite" }),
          ]),
        ]),
      ]);
    }
    wsChrome();
    var sEl = document.getElementById("wsState");
    if (WS.lib === "failed") {
      sEl.hidden = false;
      sEl.textContent = "";
      add(sEl, [
        "The graph could not load here. ",
        el("button", {
          type: "button",
          class: "linkbtn",
          text: "Try again",
          onclick: function () {
            workspaceGraphLibraryController.retry();
            renderWork();
          },
        }),
        " · ",
        el("a", { href: "#overview", text: "Overview" }),
        " · ",
        el("a", { href: "#table", text: "Table" }),
      ]);
      return;
    }
    if (!WS.graph) {
      sEl.hidden = false;
      sEl.textContent = "Loading the graph…";
      workspaceGraphLibraryController.load({
        onLoaded: function (G) {
          WS.graph = wsCreate(G);
          sEl.hidden = true;
          wsWatchSize();
          wsSync();
        },
        onFailed: function () {
          renderWork();
        },
      });
      return;
    }
    sEl.hidden = true;
    wsRefreshTheme();
    // A search that finds a handful of features flies to them.
    if (st.q !== WS.lastQ) {
      WS.lastQ = st.q;
      var hits = st.q
        ? wsShown()
            .filter(function (r) {
              return match(r);
            })
            .map(function (r) {
              return r.id;
            })
        : [];
      if (hits.length && hits.length <= 15)
        setTimeout(function () {
          wsFlyTo(hits);
        }, 60);
    }
    var ids = wsShown().map(function (r) {
      return r.id;
    });
    st.nav = ids;
    document.getElementById("count").textContent =
      (filtersOn()
        ? wsShown().filter(function (r) {
            return match(r);
          }).length
        : ids.length) +
      " of " +
      feats.length +
      " features";
    wsSync();
  }
  function wsWatchSize() {
    var stg = wsStage();
    if (!stg || !window.ResizeObserver) return;
    new ResizeObserver(function () {
      var g = WS.graph,
        c = document.getElementById("wsCanvas");
      if (!g || !c) return;
      var r = c.getBoundingClientRect();
      if (r.width > 50 && r.height > 50) {
        try {
          g.setSize(r.width, r.height);
        } catch (x) {
          /* later */
        }
        wsTerr();
        wsPlaceCards();
      }
    }).observe(stg);
  }
  function wsZoom(f) {
    var g = WS.graph;
    if (g) g.zoomBy(f, false);
  }
  // Fit the territories (the graph's own bounds leave them out: they are drawn under it), never closer than 120%.
  function wsFit() {
    var g = WS.graph,
      B = WS.boxes || [];
    if (!g) return Promise.resolve();
    if (!B.length) return Promise.resolve(g.fitView(undefined, false));
    var mn = function (k) {
        return Math.min.apply(
          null,
          B.map(function (b) {
            return b[k];
          }),
        );
      },
      mx = function (k) {
        return Math.max.apply(
          null,
          B.map(function (b) {
            return b[k];
          }),
        );
      };
    return wsAim(mn("x1"), mn("y1"), mx("x2"), mx("y2"), 0.05, 1.2, 28);
  }
  window.addEventListener("resize", function () {
    if (st.view === "features" && st.mode === "ws") wsPlaceCards();
  });
  try {
    window
      .matchMedia("(prefers-color-scheme: dark)")
      .addEventListener("change", function () {
        if (!WS.graph) return;
        workspaceScene.markThemeDirty();
        wsRefreshTheme();
      });
  } catch (x) {
    /* older engines */
  }

  // ---- keys ----
  function wsKey(e) {
    if (
      st.view !== "features" ||
      st.mode !== "ws" ||
      (hasFB && FB.isOpen && FB.isOpen())
    )
      return false;
    var k = e.key,
      low = k.length === 1 ? k.toLowerCase() : k,
      tg = wsTargets();
    if (e.metaKey || e.ctrlKey) {
      if (low === "z") {
        e.preventDefault();
        if (e.shiftKey) wsRedo();
        else wsUndo();
        return true;
      }
      if (low === "y") {
        e.preventDefault();
        wsRedo();
        return true;
      }
      if (low === "a") {
        e.preventDefault();
        var all = wsShown()
          .filter(function (r) {
            return !filtersOn() || match(r);
          })
          .map(function (r) {
            return r.id;
          });
        wsSelect(all);
        return true;
      }
      return false;
    }
    if (k === "Escape") {
      if (WS.menu) {
        WS.menu = "";
        renderWork();
        return true;
      }
      if (WS.edge) {
        WS.edge = null;
        wsChrome();
        return true;
      }
      if (WS.peek) {
        WS.peek = "";
        renderWork();
        return true;
      }
      if (WS.sel.length) {
        WS.sel = [];
        renderWork();
        return true;
      }
      if (WS.list) {
        WS.list = "";
        renderWork();
        return true;
      }
      return false;
    }
    if (e.altKey) {
      if ((k === "ArrowUp" || k === "ArrowDown") && tg.length === 1) {
        e.preventDefault();
        wsNudge(tg[0], k === "ArrowUp" ? -1 : 1);
        return true;
      }
      return false;
    }
    if (e.shiftKey && /^Digit[0-9]$/.test(e.code)) {
      var real = PRIO.filter(function (p) {
          return p.k;
        }),
        d = +e.code.slice(5);
      if (d > real.length) return false;
      e.preventDefault();
      if (!tg.length) {
        toast("Select a feature first: click it, or Shift-click several.");
        return true;
      }
      wsSetPrio(tg, d ? real[d - 1].k : "");
      return true;
    }
    if (e.shiftKey) return false;
    if (/^[1-5]$/.test(k)) {
      e.preventDefault();
      wsLayer(WREL[+k - 1].k);
      return true;
    }
    if (/^Arrow/.test(k)) {
      e.preventDefault();
      wsArrow(k);
      return true;
    }
    if (k === " " && WS.focus) {
      e.preventDefault();
      wsClick("f:" + WS.focus, { shiftKey: true });
      return true;
    }
    if (
      k === "Enter" &&
      !(
        e.target &&
        e.target.closest &&
        e.target.closest("button, a, input, select, textarea")
      )
    ) {
      if (WS.level !== "micro" && WS.afocus) {
        e.preventDefault();
        wsFlyArea(WS.afocus);
        return true;
      }
      var id = WS.peek || WS.focus;
      if (!id) return false;
      e.preventDefault();
      if (WS.peek === id) openDrawer(id, true);
      else wsGo(id);
      return true;
    }
    var menu = function (m) {
      return function () {
        WS.menu = WS.menu === m ? "" : m;
        WS.menuFocus = true;
        renderWork();
      };
    };
    var acts = {
      e: function () {
        wsSetLevel(WS.level === "micro" ? "macro" : "micro");
      },
      6: function () {
        WSV.lines = !WSV.lines;
        wsSave();
        renderWork();
      },
      7: function () {
        WSV.areaLinks = !WSV.areaLinks;
        wsSave();
        renderWork();
      },
      f: function () {
        wsSetLayout("force");
      },
      h: function () {
        wsSetLayout("hierarchy");
      },
      0: wsFit,
      "+": function () {
        wsZoom(1.25);
      },
      "=": function () {
        wsZoom(1.25);
      },
      "-": function () {
        wsZoom(1 / 1.25);
      },
      a: function () {
        wsSetStatus(tg, "approved");
      },
      m: menu("status"),
      t: function () {
        wsMove(tg, 1);
      },
      p: menu("pos"),
      l: menu("add"),
      n: menu("note"),
      c: menu("comment"),
      x: menu("link"),
      ".": menu("filters"),
    };
    if (acts[low]) {
      e.preventDefault();
      if ("amtplncx".indexOf(low) >= 0 && !tg.length) {
        toast("Select a feature first: click it, or Shift-click several.");
        return true;
      }
      acts[low]();
      return true;
    }
    return false;
  }

  function renderWork() {
    var f = focusKey();
    var mode = st.view === "features" ? st.mode : "",
      map = mode === "map",
      graph = mode === "graph",
      wsm = mode === "ws";
    if (wsm) renderReadinessSignals();
    else renderKpis();
    document.getElementById("fhead").hidden = st.view !== "features";
    document.querySelectorAll("#fhead [data-mode]").forEach(function (b) {
      b.setAttribute("aria-pressed", String(b.dataset.mode === mode));
    });
    document.getElementById("kpis").hidden = map || graph || wsm;
    document.getElementById("workGrid").hidden = map || graph || wsm;
    document.getElementById("ovView").hidden = !map;
    if (!map) unmountOverviewIsland();
    document.getElementById("gView").hidden = !graph;
    document.getElementById("wsView").hidden = !wsm;
    document.body.classList.toggle("ws-on", wsm);
    renderOvCtl();
    document.getElementById("work-h").textContent =
      st.view === "roadmap" ? "Roadmap" : "Features";
    if (map) {
      renderOverview();
      restoreFocus(f);
      return;
    }
    if (graph) {
      renderGraph();
      restoreFocus(f);
      return;
    }
    if (wsm) {
      renderWsView();
      restoreFocus(f);
      return;
    }
    hideTip();
    renderFacets();
    renderActive();
    document.getElementById("listView").hidden = st.view !== "features";
    document.getElementById("roadView").hidden = st.view !== "roadmap";
    document.getElementById("groupWrap").hidden = st.view !== "features";
    if (st.view === "roadmap") renderRoad();
    else renderList();
    restoreFocus(f);
  }

  // ---------- focus keeping across re-renders ----------
  function focusKey() {
    var a = document.activeElement;
    return a && a.dataset ? a.dataset.fkey || "" : "";
  }
  function restoreFocus(k) {
    if (!k) return;
    var a = document.activeElement;
    if (a && a.dataset && a.dataset.fkey === k && document.body.contains(a))
      return;
    var n = document.querySelector(
      '[data-fkey="' + k.replace(/"/g, '\\"') + '"]',
    );
    if (n) n.focus({ preventScroll: true });
  }

  // ---------- reusable text areas (kept while typing) ----------
  var TA = {};
  var featureNoteDrafts = Object.create(null);
  function featureNoteDraft(id, persistedValue, save) {
    var draft = featureNoteDrafts[id];
    if (!draft) {
      draft = {
        value: persistedValue || "",
        dirty: false,
        timer: 0,
        save: save,
      };
      featureNoteDrafts[id] = draft;
    }
    if (!draft.dirty) draft.value = persistedValue || "";
    draft.save = save;
    return draft;
  }
  function flushFeatureNoteDraft(id) {
    var draft = featureNoteDrafts[id];
    if (!draft || !draft.dirty) return;
    draft.dirty = false;
    clearTimeout(draft.timer);
    draft.timer = 0;
    if (draft.save) draft.save(draft.value.trim());
  }
  function updateFeatureNoteDraft(id, value, save) {
    var draft = featureNoteDraft(id, "", save);
    draft.value = value;
    draft.dirty = true;
    clearTimeout(draft.timer);
    draft.timer = setTimeout(function () {
      flushFeatureNoteDraft(id);
    }, 900);
  }
  function noteArea(key, value, placeholder, label, save) {
    var t = TA[key];
    if (!t) {
      t = {
        el: el("textarea", {
          placeholder: placeholder,
          "aria-label": label,
          "data-fkey": "ta:" + key,
        }),
        dirty: false,
        timer: 0,
      };
      var flush = function () {
        if (!t.dirty) return;
        t.dirty = false;
        clearTimeout(t.timer);
        save(t.el.value.trim());
      };
      t.el.addEventListener("input", function () {
        t.dirty = true;
        clearTimeout(t.timer);
        t.timer = setTimeout(flush, 900);
      });
      t.el.addEventListener("blur", flush);
      TA[key] = t;
    }
    if (document.activeElement !== t.el && !t.dirty) t.el.value = value || "";
    t.el.disabled = !PM.canWrite;
    return t.el;
  }
  // Every feature row was drafted by Claude from the materials; it reads as a draft until someone confirms it.
  function checksBlock(r) {
    if (!PLATS.length) return null;
    return el(
      "ul",
      { class: "plat-list", "aria-label": "Checked in the running app" },
      PLATS.map(function (p) {
        var c = checkOf(r.id, p.k);
        return el("li", null, [
          el("span", {
            class: "plat " + (c ? c.v : "none"),
            text: p.t + " " + (c ? CHECK_T[c.v].m : "—"),
          }),
          " " +
            checkLine(p, c).slice(p.t.length + 2) +
            (c && c.run ? " (" + c.run + ")" : ""),
        ]);
      }),
    );
  }
  function parityBlock(r) {
    var p = PARITY[r.id];
    if (!p) return null;
    return el("div", { class: "note-box news-box" }, [
      icon("i-frame"),
      el(
        "span",
        null,
        p.state === "different"
          ? [
              el("b", { text: "Intentionally different from the original. " }),
              p.note || "",
              p.ref
                ? el("span", { class: "who", text: " The original: " + p.ref })
                : null,
            ]
          : [el("b", { text: "As in the original: " }), p.ref || ""],
      ),
    ]);
  }
  function issuesBlock(r) {
    var list = ISSUES[r.id] || [];
    if (!list.length) return null;
    return el(
      "ul",
      { class: "plat-list", "aria-label": "Issues" },
      list.map(function (x) {
        var t = "#" + x.number + " " + x.title;
        return el("li", null, [
          el("span", {
            class: "plat " + (x.state === "open" ? "fails" : "works"),
            text: x.state === "open" ? "open" : "closed",
          }),
          " ",
          x.url
            ? el("a", {
                href: x.url,
                target: "_blank",
                rel: "noopener",
                text: t,
              })
            : t,
        ]);
      }),
    );
  }
  // What the project's own documents and code say about a feature, found by its code at each build (bind.mjs evidence).
  var EVID = (hasFB && FBD.evidence) || {};
  function evBoardName(cid, file) {
    var c = hasFB
      ? FBD.canvases.filter(function (x) {
          return x.id === cid;
        })[0]
      : null;
    var b =
      c &&
      c.boards.filter(function (x) {
        return x.file === file;
      })[0];
    return b ? b.title.split(" (")[0] : file.replace(/(\.dc)?\.html?$/i, "");
  }
  function evidenceSection(r) {
    var e = EVID[r.id];
    if (!e || !(e.d.length || e.c.length || e.b.length || e.r.length))
      return null;
    var sec = el("section", { class: "dr-sec", "aria-labelledby": "dr-evid" }, [
      el("h3", { class: "eyebrow", id: "dr-evid", text: "In the project" }),
    ]);
    var all = !!st.allEls["ev:" + r.id],
      LIM = 3;
    if (e.d.length) {
      var ul = el("ul", {
        class: "elist evlist",
        "aria-label": "Where it is described",
      });
      e.d.slice(0, all ? e.d.length : LIM).forEach(function (x) {
        ul.appendChild(
          el("li", null, [
            el("span", { class: "stepn plain", text: "§" }),
            el("span", { "data-i18n-skip": "" }, [
              x[2],
              el("small", { class: "mono", text: x[0] + ":" + x[1] }),
            ]),
          ]),
        );
      });
      sec.appendChild(ul);
      if (e.d.length > LIM)
        sec.appendChild(
          el("button", {
            type: "button",
            class: "linkbtn",
            "data-fkey": "dr-ev",
            text: all ? "Show fewer" : "Show all " + e.d.length + " places",
            onclick: function () {
              panelDisclosureState.toggleExpanded("ev:" + r.id);
              renderDrawer();
            },
          }),
        );
    }
    if (e.b.length) {
      var bl = el("p", { class: "evrow" }, [
        el("span", { class: "l", text: "Boards named" }),
      ]);
      e.b.forEach(function (x) {
        bl.appendChild(
          el("span", {
            class: "tag",
            "data-i18n-skip": "",
            text: evBoardName(x[0], x[1]),
          }),
        );
      });
      sec.appendChild(bl);
    }
    if (e.c.length) {
      var tests = e.c.filter(function (x) {
        return x[2];
      }).length;
      var cl = el("p", { class: "evrow" }, [
        el("span", { class: "l", text: tests ? "Code and tests" : "Code" }),
      ]);
      e.c.forEach(function (x) {
        cl.appendChild(
          el("span", {
            class: "tag mono" + (x[2] ? " evtest" : ""),
            "data-i18n-skip": "",
            title: x[0] + ":" + x[1] + (x[2] ? " (test)" : ""),
            text: x[0].split("/").pop(),
          }),
        );
      });
      sec.appendChild(cl);
    }
    var rel = e.r.filter(function (id) {
      return BYID[id];
    });
    if (rel.length) {
      var rl = el("p", { class: "evrow" }, [
        el("span", { class: "l", text: "Related" }),
      ]);
      rel.forEach(function (id) {
        rl.appendChild(
          el("a", {
            class: "tag",
            "data-i18n-skip": "",
            href: "#f-" + id,
            text: BYID[id].name,
          }),
        );
      });
      sec.appendChild(rl);
    }
    return sec;
  }
  var APPK = {
    code: "Code names it",
    test: "A test names it",
    label: "Shows its label",
    bound: "Shows the design's words",
    phrase: "Shows matching words",
    term: "Mentions",
    ui: "On a built-app screen",
  };
  function appSection(r) {
    var a = appRec(r);
    if (!APPD) return null;
    var stt = appState(r),
      def =
        APPV.filter(function (x) {
          return x.k === stt;
        })[0] || APPV[6];
    var sec = el("section", { class: "dr-sec", "aria-labelledby": "dr-app" }, [
      el("h3", { class: "eyebrow", id: "dr-app", text: "In the app" }),
    ]);
    var head = el("p", { class: "evrow" }, [
      el("span", { class: "tag appst app-" + stt, text: def.t }),
    ]);
    if (a && a.w.length) {
      head.appendChild(el("span", { class: "l", text: "Screens" }));
      a.w.forEach(function (w) {
        head.appendChild(
          el("span", { class: "tag", "data-i18n-skip": "", text: w }),
        );
      });
    }
    sec.appendChild(head);
    if (a && a.v)
      sec.appendChild(
        el("p", { class: "who" }, [
          "Checked by reading the code" +
            (a.v.by ? " (" + a.v.by + ")" : "") +
            (a.v.at ? " · " + a.v.at : "") +
            (a.v.n ? ": " : "."),
          a.v.n ? el("span", { "data-i18n-skip": "", text: a.v.n }) : null,
        ]),
      );
    else if (stt === "none" || stt === "mention")
      sec.appendChild(
        el("p", {
          class: "who",
          text: "Reading the code will tell whether it is there.",
        }),
      );
    var places = a
      ? a.h.filter(function (h) {
          return !(a.v && a.v.s !== "in" && h[0] === "term");
        })
      : [];
    if (a && a.v && a.v.f && a.v.f.length)
      a.v.f.forEach(function (f) {
        places.unshift(["checked", f, 0, "", 0]);
      });
    if (places.length) {
      var all = !!st.allEls["app:" + r.id],
        LIM = 3;
      var ul = el("ul", {
        class: "elist evlist",
        "aria-label": "Where it is in the app",
      });
      places.slice(0, all ? places.length : LIM).forEach(function (h) {
        var loc = h[1] + (h[2] ? ":" + h[2] : "");
        ul.appendChild(
          el("li", { class: h[4] ? "apneg" : "" }, [
            el("span", {
              class: "stepn plain",
              text: h[0] === "checked" ? "✓" : h[4] ? "✗" : "·",
            }),
            el("span", null, [
              el("span", {
                class: "l",
                text: h[0] === "checked" ? "Read" : APPK[h[0]] || h[0],
              }),
              h[3]
                ? el("span", { "data-i18n-skip": "", text: " " + h[3] })
                : null,
              el("small", { class: "mono", "data-i18n-skip": "", text: loc }),
            ]),
          ]),
        );
      });
      sec.appendChild(ul);
      if (places.length > LIM)
        sec.appendChild(
          el("button", {
            type: "button",
            class: "linkbtn",
            "data-fkey": "dr-app",
            text: all ? "Show fewer" : "Show all " + places.length + " places",
            onclick: function () {
              panelDisclosureState.toggleExpanded("app:" + r.id);
              renderDrawer();
            },
          }),
        );
    }
    var rel = a
      ? a.r.filter(function (id) {
          return BYID[id];
        })
      : [];
    if (rel.length) {
      var rl = el("p", { class: "evrow" }, [
        el("span", { class: "l", text: "Built with" }),
      ]);
      rel.forEach(function (id) {
        rl.appendChild(
          el("a", {
            class: "tag",
            "data-i18n-skip": "",
            href: "#f-" + id,
            title: "Shares the app's files with this feature",
            text: BYID[id].name,
          }),
        );
      });
      sec.appendChild(rl);
    }
    return sec;
  }
  function provenance(r) {
    var rec = pmF(r.id),
      from = "Status from " + (r.statusFrom || "the feature list") + ".";
    if (rec.confirmed)
      return el("p", { class: "who prov" }, [
        from +
          " Confirmed" +
          (rec.confirmedBy && PM.names[rec.confirmedBy]
            ? " by " + PM.names[rec.confirmedBy]
            : "") +
          (rec.confirmedAt ? " · " + fmtDate(rec.confirmedAt) : "") +
          ". ",
        PM.canWrite
          ? el("button", {
              type: "button",
              class: "linkbtn",
              "data-fkey": "unconfirm:" + r.id,
              text: "Undo",
              onclick: function () {
                wsFeatureCommand("Unconfirm “" + r.name + "”", {
                  type: "feature.setConfirmation",
                  featureIds: [r.id],
                  confirmed: false,
                  confirmedBy: null,
                  confirmedAt: null,
                });
              },
            })
          : null,
      ]);
    return el("p", { class: "who prov draft" }, [
      el("span", { class: "tag draftmark", text: "Drafted by Claude" }),
      " from " + (r.src || "the project's materials") + ". " + from + " ",
      PM.canWrite
        ? el("button", {
            type: "button",
            class: "linkbtn",
            "data-fkey": "confirm:" + r.id,
            text: "Confirm",
            onclick: function () {
              wsFeatureCommand("Confirm “" + r.name + "”", {
                type: "feature.setConfirmation",
                featureIds: [r.id],
                confirmed: true,
                confirmedBy: PM.uid || null,
                confirmedAt: new Date().toISOString(),
              });
            },
          })
        : null,
    ]);
  }
  function drawerDetailsProps(r) {
    var phase = effPhase(r),
      phaseMoved = moved(r),
      phaseMeta = PH[phase],
      phaseSource = PH[r.phase],
      statusQuality = !!(r.quality && r.status === "none"),
      statusMeta = STAT[r.status],
      rec = pmF(r.id),
      parity = PARITY[r.id];
    return {
      featureId: r.id,
      featureName: r.name,
      phase: {
        className: phCls(phase) + (phaseMoved ? " moved" : ""),
        title: phaseMoved
          ? "Moved by you from " + (phaseSource ? phaseSource.t : r.phase)
          : phaseMeta
            ? phaseMeta.t + (phaseMeta.s ? " · " + phaseMeta.s : "")
            : phase,
        label: phShort(phase),
        inferred: !!(r.inf && !phaseMoved),
        inferredTitle:
          r.phaseFrom === "app"
            ? "Placed here because the app already has it; the roadmap does not name it"
            : "Phase inferred by Claude; the roadmap does not name it",
      },
      status: {
        className: statusQuality ? "quality" : r.status,
        label: statusQuality ? "Quality" : statusMeta.t,
        title: statusQuality
          ? "A quality of the product, not a screen: it is checked in the build, not on the design"
          : statusMeta.s + (r.statusFrom ? " · from " + r.statusFrom : ""),
        platforms: PLATS.map(function (platform) {
          var check = checkOf(r.id, platform.k);
          return {
            name: platform.t,
            state: check ? check.v : "none",
            marker: check ? CHECK_T[check.v].m : "—",
            title: checkLine(platform, check),
          };
        }),
        gap: r.gap
          ? {
              title: WORDS.liveNote + r.pnote,
              label: "Gap: " + r.pnote,
            }
          : null,
      },
      priority: prio(r)
        ? { className: prio(r), label: priorityLabel(prio(r)) }
        : null,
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
      checks: PLATS.map(function (platform) {
        var check = checkOf(r.id, platform.k);
        return {
          platform: platform.t,
          state: check ? check.v : "none",
          marker: check ? CHECK_T[check.v].m : "—",
          detail:
            checkLine(platform, check).slice(platform.t.length + 2) +
            (check && check.run ? " (" + check.run + ")" : ""),
        };
      }),
      parity: parity
        ? {
            state: parity.state === "different" ? "different" : "same",
            note: parity.note || "",
            reference: parity.ref || "",
          }
        : null,
      issues: (ISSUES[r.id] || []).map(function (issue) {
        return {
          number: issue.number,
          title: issue.title,
          state: issue.state === "open" ? "open" : "closed",
          url: issue.url || null,
        };
      }),
      canWrite: !!PM.canWrite,
      onConfirm: function () {
        wsFeatureCommand("Confirm “" + r.name + "”", {
          type: "feature.setConfirmation",
          featureIds: [r.id],
          confirmed: true,
          confirmedBy: PM.uid || null,
          confirmedAt: new Date().toISOString(),
        });
      },
      onUndoConfirmation: function () {
        wsFeatureCommand("Unconfirm “" + r.name + "”", {
          type: "feature.setConfirmation",
          featureIds: [r.id],
          confirmed: false,
          confirmedBy: null,
          confirmedAt: null,
        });
      },
      t: T,
    };
  }
  function whoLine(rec, verb) {
    if (!rec || !rec.at) return null;
    var name = rec.by ? PM.names[rec.by] || "" : "";
    return el("span", {
      class: "who",
      text:
        (verb || "Changed") +
        (name ? " by " + name : "") +
        " · " +
        fmtDate(rec.at),
    });
  }
  function roNote() {
    if (PM.canWrite) return null;
    return el("p", {
      class: "ro-note",
      text:
        PM.mode === "local"
          ? "Open this page in Claude to record priorities, notes and decisions."
          : PM.mode === "connecting"
            ? "Connecting to saved decisions…"
            : "Recording decisions needs edit access to this page.",
    });
  }
  function seg(label, opts, value, onpick, key) {
    var g = el("div", { class: "seg", role: "group", "aria-label": label });
    opts.forEach(function (o) {
      var on = value === o.k;
      g.appendChild(
        el("button", {
          type: "button",
          "aria-pressed": String(on),
          disabled: !PM.canWrite,
          "data-fkey": key + ":" + o.k,
          text: o.t,
          onclick: function () {
            onpick(on && o.clear !== false ? "" : o.k);
          },
        }),
      );
    });
    return g;
  }

  // ---------- detail drawer ----------
  var drawer = document.getElementById("drawer");
  var drawerIslandUnmounts = [];
  function trackDrawerIsland(unmount) {
    if (typeof unmount === "function") drawerIslandUnmounts.push(unmount);
  }
  function unmountDrawerIsland() {
    var unmounts = drawerIslandUnmounts;
    drawerIslandUnmounts = [];
    for (var i = unmounts.length - 1; i >= 0; i--) unmounts[i]();
  }
  function openDrawer(id, focus) {
    if (!BYID[id]) return;
    st.sel = id;
    st.drawer = id;
    try {
      history.replaceState(null, "", location.href.split("#")[0] + "#f-" + id);
    } catch (e) {
      /* ignore */
    }
    renderDrawer();
    markSelection();
    var pk = document.querySelector(".g-peek");
    if (pk) pk.hidden = true;
    if (st.view === "features" && st.mode === "ws") {
      var wv = document.getElementById("wsView");
      if (wv) wv.classList.add("docked");
    }
    if (focus) {
      var t = drawer.querySelector(".dr-title");
      if (t) t.focus({ preventScroll: true });
    }
  }
  function closeDrawer(restoreHash) {
    if (!st.drawer) return;
    var id = st.drawer;
    unmountDrawerIsland();
    st.drawer = "";
    drawer.hidden = true;
    if (PV.h) {
      PV.h.destroy();
      PV.h = null;
      PV.id = "";
    }
    if (st.view === "features" && (st.mode === "graph" || st.mode === "ws"))
      renderWork();
    if (restoreHash !== false) {
      try {
        history.replaceState(
          null,
          "",
          location.href.split("#")[0] + "#" + viewHash(),
        );
      } catch (e) {
        /* ignore */
      }
    }
    var back = rowFocus(id);
    if (back) back.focus({ preventScroll: true });
  }
  function markSelection() {
    document.querySelectorAll("tr.fr").forEach(function (tr) {
      tr.setAttribute("aria-selected", String(tr.dataset.id === st.sel));
    });
    document.querySelectorAll(".rc, .ot").forEach(function (c) {
      if (c.dataset.id === st.sel) c.setAttribute("aria-current", "true");
      else c.removeAttribute("aria-current");
    });
  }
  // The control that stands for a feature in the view on screen: its name in the table, its card, or its square.
  function rowFocus(id) {
    return (
      document.querySelector('[data-fkey="n:' + id + '"]') ||
      document.querySelector('[data-fkey="r:' + id + '"]') ||
      document.querySelector('[data-fkey="o:' + id + '"]')
    );
  }
  // The Features view shows a graph, an overview or a table; each has its own address, and #features opens the last one.
  var MODEH = {
      workspace: "ws",
      graph: "graph",
      overview: "map",
      table: "table",
    },
    HMODE = {
      ws: "workspace",
      graph: "graph",
      map: "overview",
      table: "table",
    };
  function viewHash() {
    return st.view === "features" ? HMODE[st.mode] || "features" : st.view;
  }
  function stepDrawer(d) {
    var i = st.nav.indexOf(st.drawer);
    if (i < 0) return;
    var j = i + d;
    if (j < 0 || j >= st.nav.length) return;
    openDrawer(st.nav[j], false);
    scrollToSel();
  }
  function scrollToSel() {
    var n =
      document.querySelector('tr.fr[data-id="' + st.sel + '"]') ||
      document.querySelector('.rc[data-id="' + st.sel + '"]') ||
      document.querySelector(
        '#ovView:not([hidden]) .ot[data-id="' + st.sel + '"]',
      );
    if (n) n.scrollIntoView({ block: "nearest" });
  }
  function boardName(b) {
    return BMAP[b] ? BMAP[b].title : b;
  }
  function renderDrawer() {
    var r = BYID[st.drawer];
    if (!r) {
      unmountDrawerIsland();
      drawer.hidden = true;
      return;
    }
    var f = focusKey();
    unmountDrawerIsland();
    Array.prototype.slice.call(drawer.childNodes).forEach(function (c) {
      if (c !== PV.el) drawer.removeChild(c);
    });
    drawer.hidden = false;
    drawer.setAttribute("aria-label", "Details: " + r.name);
    PV.slot = null;
    var i = st.nav.indexOf(r.id),
      islands = window.FeatureMapIslands,
      useReactHeader =
        islands && typeof islands.mountFeatureDrawerHeader === "function";
    var top = el("div", { class: "dr-top" });
    if (useReactHeader) top.setAttribute("data-i18n-skip", "");
    drawer.appendChild(top);
    if (useReactHeader) {
      trackDrawerIsland(
        islands.mountFeatureDrawerHeader(top, {
          area: r.area,
          featureId: r.id,
          canPrevious: i > 0,
          canNext: i >= 0 && i < st.nav.length - 1,
          t: T,
          onCopyLink: function () {
            copyText(SELF_URL + "#f-" + r.id, "Link copied");
          },
          onPrevious: function () {
            stepDrawer(-1);
          },
          onNext: function () {
            stepDrawer(1);
          },
          onClose: function () {
            closeDrawer();
          },
        }),
      );
    } else {
      add(top, [
        el("span", { class: "dr-crumb" }, [
          r.area + " · ",
          el("span", { class: "mono", text: r.id }),
        ]),
        el(
          "button",
          {
            type: "button",
            class: "ib",
            "aria-label": "Copy a link to this feature",
            title: "Copy link",
            onclick: function () {
              copyText(SELF_URL + "#f-" + r.id, "Link copied");
            },
          },
          [icon("i-link")],
        ),
        el(
          "button",
          {
            type: "button",
            class: "ib",
            "aria-label": "Previous feature (k)",
            title: "Previous (k)",
            disabled: i <= 0,
            onclick: function () {
              stepDrawer(-1);
            },
          },
          [icon("i-left")],
        ),
        el(
          "button",
          {
            type: "button",
            class: "ib",
            "aria-label": "Next feature (j)",
            title: "Next (j)",
            disabled: i < 0 || i >= st.nav.length - 1,
            onclick: function () {
              stepDrawer(1);
            },
          },
          [icon("i-right")],
        ),
        el(
          "button",
          {
            type: "button",
            class: "ib",
            "aria-label": "Close details (Esc)",
            title: "Close (Esc)",
            "data-fkey": "dr-close",
            onclick: function () {
              closeDrawer();
            },
          },
          [icon("i-x")],
        ),
      ]);
    }

    if (
      r.kind === "feature" &&
      islands &&
      typeof islands.mountFeatureDetails === "function"
    ) {
      var detailsHost = el("div", {
        class: "dr-head",
        "data-i18n-skip": "",
      });
      drawer.appendChild(detailsHost);
      trackDrawerIsland(
        islands.mountFeatureDetails(detailsHost, drawerDetailsProps(r)),
      );
    } else {
      var pills = el("div", { class: "dr-pills" }, [phasePill(r), statusEl(r)]);
      if (r.kind === "feature" && prio(r))
        pills.appendChild(
          el("span", {
            class: "prio-t " + prio(r),
            text: priorityLabel(prio(r)),
          }),
        );
      if (r.kind === "add")
        pills.appendChild(
          el("span", { class: "tag", text: "Suggested addition" }),
        );
      drawer.appendChild(
        el("div", { class: "dr-head" }, [
          el("h2", { class: "dr-title", tabindex: "-1", text: r.name }),
          pills,
          r.kind === "feature"
            ? el("p", { class: "dr-desc", text: r.desc })
            : null,
          r.kind === "feature" ? provenance(r) : null,
          r.kind === "feature" ? checksBlock(r) : null,
          r.kind === "feature" ? parityBlock(r) : null,
          r.kind === "feature" ? issuesBlock(r) : null,
        ]),
      );
    }

    if (r.kind === "add") {
      renderAddDrawer(r);
      placePreview();
      restoreFocus(f);
      return;
    }

    var nIdeas = ideasOf(r.id).length;
    var tabBtn = function (k, label, n) {
      return el(
        "button",
        {
          type: "button",
          role: "tab",
          class: "dr-tab",
          "aria-selected": String((st.drTab || "overview") === k),
          "data-fkey": "dt:" + k,
          onclick: function () {
            st.drTab = k;
            renderDrawer();
          },
        },
        [label, n ? el("span", { class: "n", text: String(n) }) : null],
      );
    };
    drawer.appendChild(
      el(
        "div",
        { class: "dr-tabs", role: "tablist", "aria-label": "Feature views" },
        [tabBtn("overview", "Overview"), tabBtn("work", "Workspace", nIdeas)],
      ),
    );
    if (st.drTab === "work") {
      renderWorkspace(r);
      placePreview();
      restoreFocus(f);
      return;
    }
    ((hasFB && FBD.heal) || [])
      .filter(function (x) {
        return window.FMCore.featureIdsFromReference(x.feature).includes(r.id);
      })
      .forEach(function (x) {
        drawer.appendChild(healItem(x));
      });
    if (DRIFT[r.id])
      drawer.appendChild(
        el("div", { class: "note-box" }, [
          icon("i-gap"),
          el("span", null, [
            el("b", { text: "The design changed under this feature. " }),
            DRIFT[r.id]
              .map(function (x) {
                return (
                  (x.kind === "broken" ? "Lost: " : "May point elsewhere: ") +
                  x.detail
                );
              })
              .join("; ") +
              ". Its walkthrough may miss steps until the binding rule is fixed.",
          ]),
        ]),
      );

    var nwr = NEWS().ids[r.id];
    if (nwr)
      drawer.appendChild(
        el("div", { class: "note-box news-box" }, [
          icon("i-bookmark"),
          el("span", null, [
            el("b", { text: "Since your last visit: " }),
            nwr.what.join("; ") + ".",
          ]),
        ]),
      );
    if (r.pnote)
      drawer.appendChild(
        el("div", { class: "note-box" }, [
          icon(r.gap ? "i-gap" : "i-frame"),
          el("span", null, [
            el("b", { text: r.gap ? WORDS.liveNote : WORDS.canvasNote }),
            r.pnote,
          ]),
        ]),
      );

    // Plan: the PM's own fields.
    var rec = PM.feat[r.id];
    var priorityOptions = PRIO.filter(function (p) {
      return p.k;
    });
    var onChange = function (field, value) {
      var priority = field === "priority";
      wsFeatureCommand(
        priority
          ? "Set priority for “" + r.name + "”"
          : "Move “" +
              r.name +
              "” to " +
              (PH[value] ? PH[value].t : "the original phase"),
        {
          type: priority ? "feature.setPriority" : "feature.moveToPhase",
          featureIds: [r.id],
          [priority ? "priority" : "phaseId"]: value,
        },
      );
    };
    var planControls = el("div", { class: "pmgrid" });
    var noteKey = "feat:" + r.id;
    var noteSave = function (v) {
      wsFeatureCommand("Note on “" + r.name + "”", {
        type: "feature.setNote",
        featureIds: [r.id],
        note: v,
      });
    };
    var noteHost = el("div");
    var noteGrid = el("div", { class: "pmgrid" }, [
      el("span", { class: "l", text: "Note" }),
      noteHost,
    ]);
    var plan = el(
      "section",
      { class: "dr-sec", "aria-labelledby": "dr-plan" },
      [
        el("h3", { class: "eyebrow", id: "dr-plan", text: "Your plan" }),
        planControls,
        noteGrid,
        readyList(r),
        whoLine(rec),
        roNote(),
      ],
    );
    drawer.appendChild(plan);
    var islands = window.FeatureMapIslands;
    if (islands && typeof islands.mountFeatureNoteEditor === "function") {
      noteHost.setAttribute("data-i18n-skip", "");
      var noteDraft = featureNoteDraft(r.id, pmF(r.id).note, noteSave);
      trackDrawerIsland(
        islands.mountFeatureNoteEditor(noteHost, {
          value: noteDraft.value,
          placeholder: T("Scope, open questions, links to issues"),
          label: T("Your note on " + r.name),
          dataFkey: "ta:" + noteKey,
          canWrite: PM.canWrite,
          onChange: function (value) {
            updateFeatureNoteDraft(r.id, value, noteSave);
          },
          onBlur: function () {
            flushFeatureNoteDraft(r.id);
          },
        }),
      );
    } else {
      noteHost.parentNode.replaceChild(
        noteArea(
          noteKey,
          pmF(r.id).note,
          "Scope, open questions, links to issues",
          "Your note on " + r.name,
          noteSave,
        ),
        noteHost,
      );
    }
    if (islands && islands.mountFeaturePlanControls) {
      planControls.setAttribute("data-i18n-skip", "");
      trackDrawerIsland(
        islands.mountFeaturePlanControls(planControls, {
          featureName: r.name,
          priority: prio(r),
          priorityOptions: priorityOptions,
          phase: effPhase(r),
          phaseOptions: PHASES,
          phaseSource: r.phase,
          phaseFrom: r.phaseFrom,
          phaseInferred: !!r.inf,
          canWrite: PM.canWrite,
          onChange: onChange,
          t: T,
        }),
      );
    } else {
      var phaseSel = el("select", {
        class: "ctl",
        id: "dr-phase",
        "data-fkey": "dr-phase",
        disabled: !PM.canWrite,
        onchange: function (e) {
          onChange("phase", e.target.value);
        },
      });
      PHASES.forEach(function (p) {
        var o = el("option", {
          value: p.k,
          text:
            p.t +
            (p.k === r.phase
              ? r.phaseFrom === "app"
                ? " (in the app)"
                : " (roadmap" + (r.inf ? ", inferred" : "") + ")"
              : ""),
        });
        if (p.k === effPhase(r)) o.selected = true;
        phaseSel.appendChild(o);
      });
      planControls.appendChild(el("span", { class: "l", text: "Priority" }));
      planControls.appendChild(
        seg(
          "Priority for " + r.name,
          priorityOptions,
          prio(r),
          onChange.bind(null, "priority"),
          "dr-prio",
        ),
      );
      planControls.appendChild(el("label", { for: "dr-phase", text: "Phase" }));
      planControls.appendChild(phaseSel);
    }
    var evs = evidenceSection(r);
    if (evs) drawer.appendChild(evs);
    var aps = appSection(r);
    if (aps) drawer.appendChild(aps);

    // On the design.
    var dsec = el(
      "section",
      { class: "dr-sec", "aria-labelledby": "dr-design" },
      [el("h3", { class: "eyebrow", id: "dr-design", text: "On the design" })],
    );
    if (r.bound && hasFB) {
      var binds = FBD.bindings[r.id] || [];
      var boardTitle = function (b) {
        var c = FBD.canvases.filter(function (x) {
          return x.id === b.canvas;
        })[0];
        var bd =
          c &&
          c.boards.filter(function (x) {
            return x.file === b.board;
          })[0];
        return (bd ? bd.title : b.board) + (c ? " · " + c.title : "");
      };
      dsec.appendChild(
        el("div", { class: "cellrow" }, [
          el(
            "button",
            {
              type: "button",
              class: "btn primary",
              "data-fkey": "dr-show",
              onclick: function () {
                FB.open(r.id);
              },
            },
            [
              icon(r.steps ? "i-play" : "i-frame"),
              r.steps
                ? "Play the " + r.steps + "-step walkthrough"
                : "Show the outlined elements",
            ],
          ),
          el("span", { class: "who", text: plural(r.bound, "element") }),
        ]),
      );
      PV.slot = el("div", { class: "dr-prev-slot", "aria-hidden": "true" });
      dsec.appendChild(PV.slot);
      var seen = {},
        ul = el("ol", { class: "elist" }),
        lis = [];
      binds
        .slice()
        .sort(function (a, b) {
          return (
            (a.step == null ? 99 : a.step) - (b.step == null ? 99 : b.step)
          );
        })
        .forEach(function (b) {
          var key = b.canvas + "|" + b.board + "|" + b.order;
          if (seen[key]) return;
          seen[key] = 1;
          lis.push(
            el("li", null, [
              el("span", {
                class: "stepn" + (b.step == null ? " plain" : ""),
                text: b.step == null ? "·" : String(b.step),
              }),
              el("span", null, [
                b.label || b.tag,
                el("small", {
                  text:
                    boardTitle(b) +
                    (b.variant &&
                    variantsOf(r.id).length > 1 &&
                    boardTitle(b).indexOf(vTitle(r.id, b.variant)) < 0
                      ? " · " + vTitle(r.id, b.variant)
                      : ""),
                }),
              ]),
            ]),
          );
        });
      var LIM = 5,
        allEls = !!st.allEls[r.id];
      lis.slice(0, allEls ? lis.length : LIM).forEach(function (li) {
        ul.appendChild(li);
      });
      dsec.appendChild(ul);
      if (lis.length > LIM)
        dsec.appendChild(
          el("button", {
            type: "button",
            class: "linkbtn",
            "data-fkey": "dr-els",
            text: allEls
              ? "Show fewer"
              : "Show all " + lis.length + " elements",
            onclick: function () {
              panelDisclosureState.toggleExpanded(r.id);
              renderDrawer();
            },
          }),
        );
    } else {
      var drawnOn = r.boardIds
        .filter(function (b) {
          return BMAP[b];
        })
        .map(boardName);
      dsec.appendChild(
        el("p", {
          class: "who",
          text:
            r.status === "none"
              ? "Not drawn yet. Only the spec describes it."
              : "Not bound to a design yet" +
                (drawnOn.length
                  ? ". Drawn on " +
                    drawnOn.join(", ") +
                    "; open it from Sources below."
                  : "."),
        }),
      );
    }
    drawer.appendChild(dsec);

    // Ways it is drawn.
    if (variantsOf(r.id).length > 1)
      drawer.appendChild(
        el("section", { class: "dr-sec", "aria-labelledby": "dr-var" }, [
          el("h3", { class: "eyebrow", id: "dr-var" }, [
            "Ways it is drawn ",
            el("span", { class: "n", text: String(variantsOf(r.id).length) }),
          ]),
          el("p", {
            class: "who",
            text: choiceOf(r.id).chosen
              ? "Walkthroughs and user flows play the chosen way; the others stay here to compare."
              : "Choose the one to build. Until then, walkthroughs and flows play the first way not rejected.",
          }),
          variantBlock(r, "dr"),
        ]),
      );

    // Sources.
    if (r.srcs.length) {
      var sl = el("ul", { class: "srcl" });
      r.srcs.forEach(function (s) {
        if (s.board && BMAP[s.board]) {
          var b = BMAP[s.board];
          sl.appendChild(
            el("li", null, [
              el("span", null, [
                el("b", {
                  text: (s.code ? s.code + " · " : "") + (s.label || b.title),
                }),
                el("small", {
                  text: [s.label ? b.title : "", b.tier, b.use]
                    .filter(Boolean)
                    .join(" · "),
                }),
              ]),
              LINKS[b.url]
                ? el(
                    "a",
                    {
                      class: "ext",
                      href: LINKS[b.url],
                      target: "_blank",
                      rel: "noopener",
                    },
                    ["Open", icon("i-ext")],
                  )
                : null,
            ]),
          );
        } else if (s.doc) {
          var d = P.docs[s.doc];
          sl.appendChild(
            el("li", null, [
              el("span", null, [
                el("b", { text: d.title }),
                el("small", { class: "mono", text: d.path }),
              ]),
              d.url && LINKS[d.url]
                ? el(
                    "a",
                    {
                      class: "ext",
                      href: LINKS[d.url],
                      target: "_blank",
                      rel: "noopener",
                    },
                    ["Open", icon("i-ext")],
                  )
                : null,
            ]),
          );
        } else sl.appendChild(el("li", null, [el("span", { text: s.raw })]));
      });
      drawer.appendChild(
        el("section", { class: "dr-sec" }, [
          el("h3", { class: "eyebrow", text: "Where it is specified" }),
          sl,
        ]),
      );
    }

    // Suggestions on this feature.
    if (r.sugg.length) {
      var ss = el("section", { class: "dr-sec" }, [
        el("h3", { class: "eyebrow" }, [
          "Claude's suggestions ",
          el("span", { class: "n", text: String(r.sugg.length) }),
        ]),
      ]);
      r.sugg.forEach(function (s) {
        ss.appendChild(suggCard(s, "dr"));
      });
      drawer.appendChild(ss);
    }

    // Open questions.
    var qs = r.decs
      .map(function (d) {
        var review = decisionReviewState(d.id, "question");
        return {
          id: d.id,
          t: d.question,
          k: "Question",
          done: review.status !== "open",
          lab: review.status === "open" ? "Open" : "Decided",
        };
      })
      .concat(
        r.confs.map(function (c) {
          var review = decisionReviewState(c.id, "conflict");
          return {
            id: c.id,
            t: c.title,
            k: "Conflict · " + c.where,
            done: review.status !== "open",
            lab: review.status === "open" ? "Open" : "Resolved",
          };
        }),
      );
    if (qs.length) {
      var ql = el("ul", { class: "qlist" });
      qs.forEach(function (q) {
        ql.appendChild(
          el("li", null, [
            el(
              "button",
              {
                type: "button",
                onclick: function () {
                  showDecision(q.id);
                },
              },
              [
                el("span", null, [q.t, el("small", { text: q.k })]),
                el("span", {
                  class: "sts" + (q.done ? " done" : ""),
                  text: q.lab,
                }),
              ],
            ),
          ]),
        );
      });
      drawer.appendChild(
        el("section", { class: "dr-sec" }, [
          el("h3", { class: "eyebrow", text: "Decisions that touch it" }),
          ql,
        ]),
      );
    }
    var fls = flowsOf(r.id);
    if (fls.length) {
      var fll = el("ul", { class: "qlist" });
      fls.forEach(function (fl) {
        var at = fl.steps
          .filter(function (s) {
            return s.features.indexOf(r.id) >= 0;
          })
          .map(function (s) {
            return s.n;
          });
        fll.appendChild(
          el("li", null, [
            el(
              "button",
              {
                type: "button",
                onclick: function () {
                  showFlow(fl.id, at[0]);
                },
              },
              [
                el("span", null, [
                  fl.title,
                  el("small", {
                    text:
                      (at.length > 1 ? "Steps " : "Step ") +
                      at.join(", ") +
                      " · " +
                      fl.persona,
                  }),
                ]),
                flowStateEl(fl.id),
              ],
            ),
          ]),
        );
      });
      drawer.appendChild(
        el("section", { class: "dr-sec" }, [
          el("h3", { class: "eyebrow", text: "In user flows" }),
          fll,
        ]),
      );
    }
    var rels = connectionsOf(r.id).filter(function (x) {
      return x.layer !== "flows";
    });
    if (rels.length) {
      var relationshipRows = rels.map(function (x, index) {
        return {
          key:
            x.layer + ":" + (x.other || x.ids.join(",") || index) + ":" + index,
          layer: x.layer,
          title: x.t,
          description:
            x.s +
            (x.ids.length && x.layer !== "links"
              ? " · with " +
                x.ids
                  .slice(0, 4)
                  .map(function (id) {
                    return BYID[id].name;
                  })
                  .join(", ") +
                (x.ids.length > 4 ? " and " + (x.ids.length - 4) + " more" : "")
              : ""),
          onNavigate: x.go || null,
          onRemove: x.other
            ? function () {
                unlinkPair(r.id, x.other);
              }
            : null,
        };
      });
      var relationshipSection = el("section", { class: "dr-sec" });
      drawer.appendChild(relationshipSection);
      var islands = window.FeatureMapIslands;
      if (islands && islands.mountFeatureRelationships) {
        relationshipSection.setAttribute("data-i18n-skip", "");
        trackDrawerIsland(
          islands.mountFeatureRelationships(relationshipSection, {
            rows: relationshipRows,
            t: T,
          }),
        );
      } else {
        var rl = el("ul", { class: "g-conn" });
        relationshipRows.forEach(function (row) {
          rl.appendChild(
            el("li", null, [
              el("span", { class: "g-ln l-" + row.layer }),
              el("span", null, [
                row.onNavigate
                  ? el(
                      "button",
                      {
                        type: "button",
                        class: "who-l",
                        onclick: row.onNavigate,
                      },
                      [el("b", { text: row.title })],
                    )
                  : el("b", { text: row.title }),
                el("small", { text: row.description }),
              ]),
              row.onRemove
                ? el(
                    "button",
                    {
                      type: "button",
                      class: "ib",
                      "aria-label": "Remove this link",
                      title: "Remove this link",
                      onclick: row.onRemove,
                    },
                    [icon("i-x")],
                  )
                : el("span"),
            ]),
          );
        });
        relationshipSection.appendChild(
          el("h3", { class: "eyebrow" }, [
            "Relationships ",
            el("span", { class: "n", text: String(relationshipRows.length) }),
          ]),
        );
        relationshipSection.appendChild(rl);
      }
    }
    drawer.appendChild(
      el("p", { class: "dr-nav" }, [
        el("span", {
          text:
            i >= 0
              ? i + 1 + " of " + st.nav.length + " in this list"
              : "Not in the current list",
        }),
        el("span", null, [
          el("kbd", { text: "j" }),
          " ",
          el("kbd", { text: "k" }),
          " move · ",
          el("kbd", { text: "s" }),
          " show",
        ]),
      ]),
    );
    placePreview();
    restoreFocus(f);
  }
  // ---------- variants: choosing between ways a feature is drawn ----------
  function chooseVariant(id, name) {
    var r = BYID[id];
    wsVariantCommand("Choose " + vTitle(id, name) + " for " + r.name, {
      type: "variant.choose",
      featureId: id,
      variantName: name,
    });
  }
  function rejectVariant(id, name) {
    var r = BYID[id],
      c = choiceOf(id),
      on = c.rejected.indexOf(name) >= 0;
    wsVariantCommand(
      (on ? "Restore " : "Reject ") + vTitle(id, name) + " for " + r.name,
      { type: "variant.toggleRejection", featureId: id, variantName: name },
    );
  }
  function clearVariantChoice(id) {
    var r = BYID[id];
    wsVariantCommand("Clear the choice for " + r.name, {
      type: "variant.clear",
      featureId: id,
    });
  }
  function saveVariantWhy(id, why) {
    var r = BYID[id];
    wsVariantCommand("Update the rationale for " + r.name, {
      type: "variant.setWhy",
      featureId: id,
      why: why,
    });
  }
  var decisionVariantUnmounts = [];
  function unmountDecisionVariantIslands() {
    var unmounts = decisionVariantUnmounts;
    decisionVariantUnmounts = [];
    for (var i = unmounts.length - 1; i >= 0; i--) unmounts[i]();
  }
  function boardTitleOf(key) {
    var p = key.split("/"),
      c = FBD.canvases.filter(function (x) {
        return x.id === p[0];
      })[0];
    var b =
      c &&
      c.boards.filter(function (x) {
        return x.file === p.slice(1).join("/");
      })[0];
    return b ? b.title : key;
  }
  function variantBlock(r, ctx, useReactIsland) {
    var vs = variantsOf(r.id),
      c = choiceOf(r.id),
      gone = GONE[r.id] || [];
    var islands = useReactIsland && window.FeatureMapIslands;
    var mountReact =
      islands && typeof islands.mountFeatureVariants === "function";
    var variantHost = mountReact ? el("div", { "data-i18n-skip": "" }) : null;
    var ul = variantHost ? null : el("ul", { class: "vlist" });
    if (ul)
      vs.forEach(function (v) {
        var stt = vState(r.id, v.name),
          explicit = c.rejected.indexOf(v.name) >= 0;
        ul.appendChild(
          el("li", { class: "vrow" + (stt ? " " + stt : "") }, [
            el("span", { class: "vname" }, [
              el("b", { text: v.title }),
              el("small", {
                text:
                  v.boards.map(boardTitleOf).join(", ") +
                  " · " +
                  plural(v.count, "element") +
                  (v.steps ? " · " + plural(v.steps, "step") : "") +
                  (gone.indexOf(v.name) >= 0
                    ? " · no longer on the design"
                    : ""),
              }),
            ]),
            el("span", {
              class: "sts" + (stt === "chosen" ? " done" : stt ? " off" : ""),
              text:
                stt === "chosen"
                  ? "Chosen"
                  : stt
                    ? explicit
                      ? "Rejected"
                      : "Not chosen"
                    : "Open",
            }),
            el(
              "button",
              {
                type: "button",
                class: "ib",
                title: "Show " + v.title + " on the design",
                "aria-label": "Show " + v.title + " on the design",
                onclick: function () {
                  FB.open(r.id, { variant: v.name });
                },
              },
              [icon(v.steps ? "i-play" : "i-frame")],
            ),
            PM.canWrite
              ? el("span", { class: "vact" }, [
                  stt === "chosen"
                    ? null
                    : el(
                        "button",
                        {
                          type: "button",
                          class: "btn",
                          "data-fkey": ctx + "vc:" + r.id + ":" + v.name,
                          onclick: function () {
                            chooseVariant(r.id, v.name);
                            toast(r.name + ": " + v.title + " chosen");
                          },
                        },
                        ["Choose"],
                      ),
                  stt === "chosen" || (c.chosen && !explicit)
                    ? null
                    : el(
                        "button",
                        {
                          type: "button",
                          class: "btn",
                          "data-fkey": ctx + "vr:" + r.id + ":" + v.name,
                          onclick: function () {
                            rejectVariant(r.id, v.name);
                          },
                        },
                        [explicit ? "Undo reject" : "Reject"],
                      ),
                ])
              : null,
          ]),
        );
      });
    var gRej = gone.filter(function (n) {
        return vState(r.id, n) === "rejected";
      }),
      gOpen = gone.filter(function (n) {
        return vState(r.id, n) !== "rejected";
      });
    var block = add(el("div", { class: "vblock" }), [
      variantHost || ul,
      variantHost
        ? null
        : el("div", { class: "cellrow" }, [
            el(
              "button",
              {
                type: "button",
                class: "btn",
                "data-fkey": ctx + "vcmp:" + r.id,
                onclick: function () {
                  FB.open(r.id, { compare: true });
                },
              },
              [icon("i-frame"), "Compare side by side"],
            ),
            PM.canWrite && (c.chosen || c.rejected.length)
              ? el(
                  "button",
                  {
                    type: "button",
                    class: "linkbtn",
                    onclick: function () {
                      clearVariantChoice(r.id);
                    },
                  },
                  ["Clear the choice"],
                )
              : null,
          ]),
      noteSlot(
        "vari:" + r.id,
        c.why,
        "Why this way: what it does better, what to take from the others",
        "Why, for " + r.name,
        function (v) {
          saveVariantWhy(r.id, v);
        },
        "Write why",
      ),
      c.file
        ? el("p", {
            class: "who",
            text:
              "Recorded in the bindings" +
              (c.chosen ? ": " + vTitle(r.id, c.chosen) + " chosen." : "."),
          })
        : whoLine(PM.vari[r.id], c.chosen ? "Chosen" : "Changed"),
      gRej.length
        ? el("p", {
            class: "who",
            text:
              gRej
                .map(function (n) {
                  return vTitle(r.id, n);
                })
                .join(", ") +
              " left the design, as decided; its rules can be cleared (bind.mjs variants --prune).",
          })
        : null,
      gOpen.length
        ? el("div", { class: "note-box" }, [
            icon("i-gap"),
            el("span", null, [
              el("b", { text: "Left the design without a choice: " }),
              gOpen
                .map(function (n) {
                  return vTitle(r.id, n);
                })
                .join(", ") +
                ". Choose another way, or ask Claude to bind it again.",
            ]),
          ])
        : null,
      roNote(),
    ]);
    if (variantHost) {
      var unmount = islands.mountFeatureVariants(variantHost, {
        featureId: r.id,
        context: ctx,
        rows: vs.map(function (v) {
          return {
            name: v.name,
            title: v.title,
            description:
              v.boards.map(boardTitleOf).join(", ") +
              " · " +
              plural(v.count, "element") +
              (v.steps ? " · " + plural(v.steps, "step") : "") +
              (gone.indexOf(v.name) >= 0 ? " · no longer on the design" : ""),
            state: vState(r.id, v.name),
            explicitlyRejected: c.rejected.indexOf(v.name) >= 0,
            hasSteps: !!v.steps,
          };
        }),
        chosenVariantName: c.chosen || "",
        canClearChoice: !!(c.chosen || c.rejected.length),
        canWrite: !!PM.canWrite,
        onOpenVariant: function (name) {
          FB.open(r.id, { variant: name });
        },
        onChooseVariant: function (name) {
          chooseVariant(r.id, name);
          toast(r.name + ": " + vTitle(r.id, name) + " chosen");
        },
        onToggleRejection: function (name) {
          rejectVariant(r.id, name);
        },
        onCompare: function () {
          FB.open(r.id, { compare: true });
        },
        onClearChoice: function () {
          clearVariantChoice(r.id);
        },
        t: T,
      });
      if (typeof unmount === "function") decisionVariantUnmounts.push(unmount);
    }
    return block;
  }
  // How the feature looks, kept outside the drawer's re-rendered content: a re-render (every saved call) would reload
  // the board. It sits over a placeholder of the same size in the "On the design" section and scrolls with the drawer.
  var PV = { el: null, id: "", h: null, slot: null };
  function placePreview() {
    if (!PV.el) {
      PV.el = el("div", { class: "dr-prev" });
      drawer.appendChild(PV.el);
    }
    var id = PV.slot && hasFB && FB.preview ? st.drawer : "";
    if (id !== PV.id) {
      if (PV.h) PV.h.destroy();
      PV.h = null;
      PV.id = id;
      if (id) PV.h = FB.preview(id, PV.el, { height: 220 });
    }
    PV.el.hidden = !PV.slot || !PV.h;
    if (PV.el.hidden) return;
    var d = drawer.getBoundingClientRect(),
      q = PV.slot.getBoundingClientRect();
    PV.el.style.top =
      q.top - d.top + drawer.scrollTop - drawer.clientTop + "px";
    PV.el.style.left = q.left - d.left - drawer.clientLeft + "px";
    PV.el.style.width = q.width + "px";
  }
  window.addEventListener("resize", function () {
    if (st.drawer) placePreview();
  });
  function renderAddDrawer(r) {
    var s = r.s;
    drawer.appendChild(
      el("section", { class: "dr-sec" }, [
        el("h3", { class: "eyebrow", text: "Why it is needed" }),
        el("p", { class: "dr-desc", text: s.problem }),
      ]),
    );
    drawer.appendChild(
      el("section", { class: "dr-sec" }, [
        el("h3", { class: "eyebrow", text: "What it does" }),
        el("p", { class: "dr-desc", text: s.proposal }),
      ]),
    );
    drawer.appendChild(
      el("section", { class: "dr-sec" }, [
        el("h3", { class: "eyebrow", text: "Your call" }),
        triage(s, "dra"),
        whoLine(PM.sugg[s.id], "Set"),
        roNote(),
        el("p", {
          class: "who",
          text:
            "Proposed for " +
            PH[s.phase].t +
            " in " +
            s.area +
            ". An accepted addition joins the feature list when you ask Claude to update it.",
        }),
      ]),
    );
  }
  var TRIAGE = [
    { k: "accepted", t: "Accept" },
    { k: "later", t: "Later" },
    { k: "rejected", t: "Reject" },
  ];
  function triage(s, ctx) {
    return seg(
      "Your call on " + s.title,
      TRIAGE,
      suggStatus(s.id),
      function (v) {
        workspaceCommandController.applyReviewCommand(
          "Set suggestion “" + s.title + "” to " + v,
          {
            type: "review.setSuggestionStatus",
            id: s.id,
            status: v,
          },
        );
      },
      ctx + ":" + s.id,
    );
  }
  function suggCard(s, ctx) {
    return el("article", { class: "sg" }, [
      el("h4", { text: s.title }),
      el("dl", null, [
        el("dt", { text: "What is weak now" }),
        el("dd", { text: s.problem }),
        el("dt", { text: "Proposal" }),
        el("dd", { text: s.proposal }),
      ]),
      el("div", { class: "sg-foot" }, [
        triage(s, ctx),
        el("span", {
          class: phCls(s.phase),
          text: s.phase === "-" ? "Later" : phShort(s.phase),
        }),
        whoLine(PM.sugg[s.id], "Set"),
      ]),
    ]);
  }

  // ---------- decisions view ----------
  function featChips(ids) {
    var w = el("div", { class: "fchips" });
    ids.forEach(function (id) {
      var r = BYID[id];
      if (!r) return;
      w.appendChild(
        el(
          "button",
          {
            type: "button",
            class: "fchip",
            "data-fkey": "fc:" + id,
            onclick: function () {
              openDrawer(id, true);
            },
          },
          [r.name],
        ),
      );
    });
    return w;
  }
  function decCard(x, kind) {
    var review = decisionReviewState(
        x.id,
        kind === "dec" ? "question" : "conflict",
      ),
      stt = decState(x.id),
      doneK = kind === "dec" ? "decided" : "resolved";
    var card = el("article", { class: "card dcard", id: "d-" + x.id });
    var rows =
      kind === "dec"
        ? [
            el("dt", { text: WORDS.designsAssume }),
            el("dd", { text: x.assumption }),
            el("dt", { text: "Why it matters" }),
            el("dd", { text: x.why }),
          ]
        : [
            el("dt", { text: "On the board" }),
            el("dd", { class: "q", text: x.quote }),
            el("dt", { text: "Where" }),
            el("dd", { text: x.where }),
            el("dt", { text: "Recommendation" }),
            el("dd", { text: x.resolution }),
          ];
    if (x.decision && BYID) {
      var dq = DEC.filter(function (d) {
        return d.id === x.decision;
      })[0];
      if (dq)
        rows.push(
          el("dt", { text: "Depends on" }),
          el("dd", null, [
            el("button", {
              type: "button",
              class: "linkbtn",
              onclick: function () {
                showDecision(dq.id);
              },
              text: dq.question,
            }),
          ]),
        );
    }
    if (x.suggestion) {
      var sq = SUG.filter(function (s) {
        return s.id === x.suggestion;
      })[0];
      if (sq)
        rows.push(
          el("dt", { text: "Suggestion" }),
          el("dd", null, [
            el("button", {
              type: "button",
              class: "linkbtn",
              onclick: function () {
                featureFilters.setSuggestionFilter("all");
                renderDecisions();
                var n = document.getElementById("s-" + sq.id);
                if (n) {
                  n.scrollIntoView({ block: "center" });
                }
              },
              text: sq.title,
            }),
          ]),
        );
    }
    add(card, [
      el("div", { class: "dcard-h" }, [
        el("h3", { text: kind === "dec" ? x.question : x.title }),
        el("span", {
          class: "sts" + (review.status !== "open" ? " done" : ""),
          text:
            review.status === "open"
              ? "Open"
              : kind === "dec"
                ? "Decided"
                : "Resolved",
        }),
      ]),
      el("dl", null, rows),
      featChips(x.features),
      el("div", { class: "pmrow" }, [
        el("div", { class: "pmrow-top" }, [
          seg(
            "Status of " + (x.question || x.title),
            [
              { k: "open", t: "Open", clear: false },
              {
                k: doneK,
                t: kind === "dec" ? "Decided" : "Resolved",
                clear: false,
              },
            ],
            stt,
            function (v) {
              if (v && v !== "open")
                panelDisclosureState.markTextAreaOpen("dec:" + x.id);
              workspaceCommandController.applyReviewCommand(
                "Update status of “" + (x.question || x.title) + "”",
                kind === "dec"
                  ? {
                      type: "review.setQuestionStatus",
                      id: x.id,
                      status: v || "open",
                    }
                  : {
                      type: "review.setConflictStatus",
                      id: x.id,
                      status: v || "open",
                    },
              );
            },
            "ds:" + x.id,
          ),
          whoLine(
            PM.dec[x.id],
            review.status === "open"
              ? "Changed"
              : kind === "dec"
                ? "Decided"
                : "Resolved",
          ),
        ]),
        noteSlot(
          "dec:" + x.id,
          (PM.dec[x.id] || {}).text,
          kind === "dec" ? "What was decided, and why" : "How it was resolved",
          "Decision on " + (x.question || x.title),
          function (v) {
            workspaceCommandController.applyReviewCommand(
              "Update note on “" + (x.question || x.title) + "”",
              {
                type: "review.setDecisionText",
                id: x.id,
                text: v,
              },
            );
          },
          kind === "dec" ? "Write the decision" : "Write how it was resolved",
        ),
        roNote(),
      ]),
    ]);
    return card;
  }
  var decisionsOverviewIsland = null;
  function renderDecisions() {
    var f = focusKey();
    var nc = needCall();
    var tiles = document.getElementById("dtiles");
    var vfeats = feats.filter(function (r) {
      return variantsOf(r.id).length > 1;
    });
    var tileItems = (
      vfeats.length
        ? [
            {
              k: "Ways to choose",
              n: nc.variants,
              s: vfeats.length + " in all",
              to: "sec-variants",
            },
          ]
        : []
    ).concat([
      {
        k: "Suggestions to triage",
        n: nc.suggestions,
        s: SUG.length + " in all",
        to: "sec-suggestions",
      },
      {
        k: "Open questions",
        n: nc.decisions,
        s: DEC.length + " in all",
        to: "sec-decisions",
      },
      {
        k: "Open conflicts",
        n: nc.conflicts,
        s: CONF.length + " in all",
        to: "sec-conflicts",
      },
    ]);
    var act = document.getElementById("activity");
    var items = activity();
    var islands = window.FeatureMapIslands;
    if (islands && typeof islands.mountDecisionsOverview === "function") {
      if (decisionsOverviewIsland && decisionsOverviewIsland !== islands) {
        decisionsOverviewIsland.unmountIsland(tiles);
        decisionsOverviewIsland.unmountIsland(act);
      }
      if (decisionsOverviewIsland !== islands) {
        tiles.textContent = "";
        act.textContent = "";
      }
      decisionsOverviewIsland = islands;
      islands.mountDecisionsOverview(tiles, act, {
        tiles: tileItems,
        activity: items,
        names: PM.names,
        uid: PM.uid,
        seenBase: SEEN.base,
        formatDate: fmtDate,
        localMode: PM.mode === "local",
        expanded: !!st.actAll,
        onToggleActivityExpanded: function () {
          panelDisclosureState.toggleActivityExpanded();
          renderDecisions();
        },
        t: T,
      });
    } else {
      if (decisionsOverviewIsland) {
        decisionsOverviewIsland.unmountIsland(tiles);
        decisionsOverviewIsland.unmountIsland(act);
        decisionsOverviewIsland = null;
      }
      tiles.textContent = "";
      tileItems.forEach(function (t) {
        tiles.appendChild(
          el(
            "button",
            {
              type: "button",
              class: "kpi" + (t.n ? " hot" : ""),
              onclick: function () {
                document
                  .getElementById(t.to)
                  .scrollIntoView({ block: "start" });
              },
            },
            [
              el("span", { class: "k", text: t.k }),
              el("b", { text: String(t.n) }),
              el("span", { text: t.s }),
            ],
          ),
        );
      });
      act.textContent = "";
      if (!items.length)
        act.appendChild(
          el("li", {
            class: "who",
            text:
              PM.mode === "local"
                ? "Open this page in Claude to see the calls recorded on it."
                : "Nothing recorded yet.",
          }),
        );
      items.slice(0, st.actAll ? 40 : 5).forEach(function (a) {
        var fresh = a.at > SEEN.base && a.by && a.by !== PM.uid;
        act.appendChild(
          el("li", null, [
            el("button", { type: "button", onclick: a.go }, [
              el("span", null, [
                a.t,
                fresh ? " " : null,
                fresh ? el("span", { class: "tag new", text: "New" }) : null,
                el("small", { text: a.s }),
              ]),
              el("span", {
                class: "who",
                text:
                  (a.by && PM.names[a.by] ? PM.names[a.by] + " · " : "") +
                  fmtDate(a.at),
              }),
            ]),
          ]),
        );
      });
      if (items.length > 5)
        act.appendChild(
          el("li", null, [
            el("button", {
              type: "button",
              class: "linkbtn",
              "data-fkey": "act-all",
              text: st.actAll ? "Show fewer" : "Show all " + items.length,
              onclick: function () {
                panelDisclosureState.toggleActivityExpanded();
                renderDecisions();
              },
            }),
          ]),
        );
    }
    var vl = document.getElementById("varList");
    unmountDecisionVariantIslands();
    vl.textContent = "";
    document.getElementById("sec-variants").hidden = !vfeats.length;
    vfeats.forEach(function (r) {
      var c = choiceOf(r.id);
      vl.appendChild(
        el("article", { class: "card dcard", id: "v-" + r.id }, [
          el("div", { class: "dcard-h" }, [
            el("h3", null, [
              el("button", {
                type: "button",
                class: "linkbtn tt",
                text: r.name,
                onclick: function () {
                  openDrawer(r.id, true);
                },
              }),
            ]),
            el("span", {
              class: "sts" + (c.chosen ? " done" : ""),
              text: c.chosen ? "Chosen: " + vTitle(r.id, c.chosen) : "Open",
            }),
          ]),
          el("p", {
            class: "who",
            text:
              r.area +
              " · " +
              (PH[effPhase(r)] ? PH[effPhase(r)].t : effPhase(r)),
          }),
          variantBlock(r, "dv", true),
        ]),
      );
    });
    var dl = document.getElementById("decList");
    dl.textContent = "";
    DEC.forEach(function (d) {
      dl.appendChild(decCard(d, "dec"));
    });
    var cl = document.getElementById("confList");
    cl.textContent = "";
    CONF.forEach(function (c) {
      cl.appendChild(decCard(c, "conf"));
    });

    var opts = [
      { k: "untriaged", t: "Waiting for you" },
      { k: "accepted", t: "Accepted" },
      { k: "later", t: "Later" },
      { k: "rejected", t: "Rejected" },
      { k: "all", t: "All" },
    ];
    var fr = document.getElementById("sugFilter");
    fr.textContent = "";
    opts.forEach(function (o) {
      var n =
        o.k === "all"
          ? SUG.length
          : SUG.filter(function (s) {
              return (suggStatus(s.id) || "untriaged") === o.k;
            }).length;
      fr.appendChild(
        el(
          "button",
          {
            type: "button",
            class: "fbtn",
            "aria-pressed": String(st.sugFilter === o.k),
            "data-fkey": "sf:" + o.k,
            onclick: function () {
              featureFilters.setSuggestionFilter(o.k);
              persist();
              renderDecisions();
            },
          },
          [o.t, el("span", { class: "n", text: String(n) })],
        ),
      );
    });
    var tb = document.querySelector("#sugTable tbody");
    tb.textContent = "";
    var list = SUG.filter(function (s) {
      return (
        st.sugFilter === "all" ||
        (suggStatus(s.id) || "untriaged") === st.sugFilter
      );
    });
    list.forEach(function (s) {
      var ss = suggStatus(s.id);
      var first =
        s.kind === "improve"
          ? el("td", null, [
              el("span", { class: "tt", text: s.title }),
              el("span", { class: "sub", text: "Improves" }),
              featChips(s.features),
            ])
          : el("td", null, [
              el("button", {
                type: "button",
                class: "linkbtn tt",
                text: s.title,
                onclick: function () {
                  if (!st.sugg) {
                    featureFilters.setSuggestionsIncluded(true);
                    document.getElementById("showSugg").checked = true;
                    persist();
                  }
                  openDrawer(s.id, true);
                },
              }),
              el("span", { class: "sub", text: "New feature · " + s.area }),
            ]);
      tb.appendChild(
        el(
          "tr",
          { id: "s-" + s.id, class: ss === "rejected" ? "done" : null },
          [
            first,
            el("td", { class: "t", text: s.problem }),
            el("td", { class: "t", text: s.proposal }),
            el("td", null, [
              el("span", {
                class: phCls(s.phase),
                text: s.phase === "-" ? "Later" : phShort(s.phase),
              }),
            ]),
            el("td", null, [triage(s, "st"), whoLine(PM.sugg[s.id], "Set")]),
          ],
        ),
      );
    });
    if (!list.length)
      tb.appendChild(
        el("tr", null, [
          el("td", {
            colspan: "5",
            class: "t",
            text:
              st.sugFilter === "untriaged"
                ? "Nothing waiting: every suggestion has a call."
                : "None here.",
          }),
        ]),
      );
    restoreFocus(f);
  }
  function showDecision(id) {
    go("decisions");
    closeDrawer(false);
    requestAnimationFrame(function () {
      var n = document.getElementById("d-" + id);
      if (!n) return;
      n.scrollIntoView({ block: "center" });
      n.classList.remove("flash");
      void n.offsetWidth;
      n.classList.add("flash");
      var t = n.querySelector("textarea");
      if (t && !t.disabled) t.focus({ preventScroll: true });
    });
  }

  // ---------- boards view ----------
  var boardTableIsland = null;
  function showBoardFeatures(id) {
    featureFilters.clearFacets();
    st.source = id;
    st.q = "";
    featureFilters.clearOnlyFilter();
    document.getElementById("q").value = "";
    go("table");
  }
  function renderBoards() {
    renderMirror();
    var cov = document.querySelector("#covTable tbody");
    cov.textContent = "";
    if (hasFB)
      FBD.canvases.forEach(function (c) {
        c.boards.forEach(function (b) {
          var here = [],
            seen = {},
            els = 0;
          feats.forEach(function (r) {
            var recs = (FBD.bindings[r.id] || []).filter(function (x) {
              return x.canvas === c.id && x.board === b.file;
            });
            if (recs.length) here.push(r);
            recs.forEach(function (x) {
              if (!seen[x.order]) {
                seen[x.order] = 1;
                els++;
              }
            });
          });
          var chips = el("div", { class: "fchips" });
          here.forEach(function (r) {
            chips.appendChild(
              el(
                "button",
                {
                  type: "button",
                  class: "fchip",
                  onclick: function () {
                    FB.open(r.id);
                  },
                },
                [
                  r.name,
                  r.steps
                    ? el("i", {
                        text: "▶ " + r.steps,
                        "aria-label": r.steps + " steps",
                      })
                    : null,
                ],
              ),
            );
          });
          if (!here.length)
            chips = el("span", { class: "muted", text: "None yet" });
          var ub = (
            (FBD.unbound || []).filter(function (u) {
              return u.canvas === c.id && u.board === b.file;
            })[0] || { items: [] }
          ).items;
          var chg = (FBD.changes || []).filter(function (u) {
            return u.canvas === c.id && u.board === b.file;
          })[0];
          var listOf = function (items, sign) {
            return el(
              "ul",
              { class: "mini" },
              items.map(function (x) {
                return el("li", {
                  text:
                    (sign || "") +
                    (x.kind === "heading" ? "heading" : x.tag) +
                    " “" +
                    x.label +
                    "”",
                });
              }),
            );
          };
          var ubCell = ub.length
            ? el("details", { class: "dd" }, [
                el("summary", { text: plural(ub.length, "control") }),
                listOf(ub),
              ])
            : el("span", { class: "muted", text: "—" });
          var chCell =
            chg && (chg.added.length || chg.removed.length)
              ? el("details", { class: "dd" }, [
                  el("summary", {
                    text:
                      "+" +
                      chg.added.length +
                      " / −" +
                      chg.removed.length +
                      (chg.at ? " · " + fmtWhen(chg.at) : ""),
                  }),
                  listOf(chg.added, "+ "),
                  listOf(chg.removed, "− "),
                ])
              : el("span", {
                  class: "muted",
                  text: chg ? "Changed, same controls" : "—",
                });
          cov.appendChild(
            el("tr", null, [
              el("td", null, [
                el("span", { class: "tt", text: b.title }),
                el("span", { class: "sub mono", text: c.title }),
              ]),
              el("td", null, [chips]),
              el("td", { class: "r num", text: String(els) }),
              el("td", null, [ubCell]),
              el("td", null, [chCell]),
            ]),
          );
        });
      });
    var bt = document.querySelector("#boardTable tbody");
    var boardRows = window.FMCore.projectBoardSummaries({
      boards: BOARDS,
      features: feats,
      bindings: (hasFB && FBD.bindings) || {},
      links: LINKS,
      primaryTier: TIERS[0],
    });
    var island = window.FeatureMapIslands;
    if (island && typeof island.mountBoardTable === "function") {
      if (boardTableIsland && boardTableIsland !== island)
        boardTableIsland.unmountIsland(bt);
      if (!boardTableIsland) bt.textContent = "";
      boardTableIsland = island;
      island.mountBoardTable(bt, {
        rows: boardRows,
        onSelectBoard: showBoardFeatures,
        t: T,
      });
      return;
    }
    if (boardTableIsland) {
      boardTableIsland.unmountIsland(bt);
      boardTableIsland = null;
    }
    bt.textContent = "";
    boardRows.forEach(function (b) {
      var fbtn = b.featureCount
        ? el("button", {
            type: "button",
            class: "linkbtn num",
            text: String(b.featureCount),
            "aria-label": T(
              "Show the " +
                plural(b.featureCount, "feature") +
                " drawn on " +
                b.title,
            ),
            "data-i18n-skip": "",
            onclick: function () {
              showBoardFeatures(b.id);
            },
          })
        : el("span", { class: "muted", text: "0" });
      bt.appendChild(
        el("tr", null, [
          el("td", { "data-i18n-skip": "" }, [
            el("span", { class: "cellrow" }, [
              el("span", { class: "tt", text: b.title }),
              b.tier
                ? el("span", {
                    class: "tier" + (b.primaryTier ? " t1" : ""),
                    text: b.tier,
                  })
                : null,
            ]),
            el("span", {
              class: "sub mono",
              text: b.subtitle,
            }),
          ]),
          el("td", { class: "t", "data-i18n-skip": "" }, [
            b.use,
            b.note ? el("span", { class: "sub", text: b.note }) : null,
          ]),
          el("td", {
            class: "mono t",
            "data-i18n-skip": "",
            text: b.screens,
          }),
          el("td", { class: "r" }, [fbtn]),
          el(
            "td",
            null,
            b.boundCount
              ? [
                  el("span", { class: "cov" }, [
                    el("span", {
                      class: "num",
                      text: T(b.boundCount + " bound"),
                    }),
                    el("span", {
                      class: "who",
                      text: T(plural(b.walkthroughCount, "walkthrough")),
                    }),
                  ]),
                ]
              : [el("span", { class: "muted", text: T("Not bound") })],
          ),
          el("td", null, [
            b.externalUrl
              ? el(
                  "a",
                  {
                    class: "ext",
                    href: b.externalUrl,
                    target: "_blank",
                    rel: "noopener",
                  },
                  [T("Open in Claude"), icon("i-ext")],
                )
              : null,
          ]),
        ]),
      );
    });
  }

  // ---------- flows view ----------
  var FLOW_ST = [
    { k: "proposed", t: "Proposed", clear: false },
    { k: "agreed", t: "Agreed", clear: false },
    { k: "changes", t: "Needs changes", clear: false },
  ];
  var STATE_TEXT = {
    play: "Plays on the design",
    drawn: "Drawn, not bound yet",
    none: "Not drawn",
  };
  function flowState(id) {
    return window.FMCore.resolveFlowReviewStatus(
      PM.flow[id] && PM.flow[id].status,
    );
  }
  function flowStateEl(id) {
    var s = flowState(id);
    return el("span", {
      class:
        "sts" + (s === "agreed" ? " done" : s === "proposed" ? " off" : ""),
      text: FLOW_ST.filter(function (x) {
        return x.k === s;
      })[0].t,
    });
  }
  // A flow is possible from the latest phase among its features, in the phases' own order.
  function flowPhase(fl) {
    return window.FMCore.resolveFlowPhase(
      fl.featureIds,
      PHASES,
      PHORD,
      function (id) {
        return effPhase(BYID[id]);
      },
    );
  }
  function cbar(fl) {
    var w = el("span", { class: "cbar", "aria-hidden": "true" });
    fl.steps.forEach(function (s) {
      w.appendChild(
        el("i", {
          class: s.state,
          title: "Step " + s.n + " · " + s.title + ": " + STATE_TEXT[s.state],
        }),
      );
    });
    return w;
  }
  function names(ids, n) {
    var a = ids.slice(0, n).map(function (id) {
      return BYID[id].name;
    });
    return (
      a.join(", ") +
      (ids.length > n ? " and " + (ids.length - n) + " more" : "")
    );
  }
  function flowMarkdown(fl) {
    var ph = flowPhase(fl),
      note = (PM.flow[fl.id] || {}).note;
    return window.FMCore.formatFlowMarkdown(fl, {
      phaseLabel:
        ph.phase === "-" ? "not phased" : "possible from " + PH[ph.phase].t,
      reviewLabel: FLOW_ST.filter(function (x) {
        return x.k === flowState(fl.id);
      })[0].t,
      note: note,
      featureName: function (id) {
        return BYID[id].name;
      },
      stateNames: STATE_TEXT,
      pageUrl: SELF_URL,
    });
  }
  var flowOverviewIsland = null;
  function flowListItemView(fl) {
    var phase = flowPhase(fl);
    var counts = window.FMCore.countFlowStepStates(fl.steps);
    var status = flowState(fl.id);
    var review = FLOW_ST.filter(function (item) {
      return item.k === status;
    })[0];
    return {
      id: fl.id,
      title: fl.title,
      persona: fl.persona,
      phaseClass: phCls(phase.phase),
      phaseShort: phShort(phase.phase),
      playCount: counts.play,
      stepCount: fl.steps.length,
      reviewStatus: status,
      reviewLabel: review.t,
      hasNote: !!(PM.flow[fl.id] || {}).note,
      steps: fl.steps.map(function (step) {
        return { title: step.title, state: step.state };
      }),
    };
  }
  function flowDetailView(fl) {
    if (!fl) return null;
    var phase = flowPhase(fl);
    var status = flowState(fl.id);
    var review = FLOW_ST.filter(function (item) {
      return item.k === status;
    })[0];
    var counts = window.FMCore.countFlowStepStates(fl.steps);
    var record = PM.flow[fl.id] || {};
    var byline = whoLine(record);
    var relatedItems = window.FMCore.projectFlowRelatedItems(
      fl.related,
      DEC,
      CONF,
      SUG,
      function (id) {
        return !window.FMCore.isDecisionReviewOpen(decState(id));
      },
      function (id) {
        return !!suggStatus(id);
      },
    ).map(function (item) {
      if (item.kind === "suggestion")
        return {
          id: item.id,
          title: item.title,
          kindLabel: "Suggestion",
          done: item.done,
          onActivate: function () {
            featureFilters.setSuggestionFilter("all");
            go("decisions");
            requestAnimationFrame(function () {
              var node = document.getElementById("s-" + item.id);
              if (node) node.scrollIntoView({ block: "center" });
            });
          },
        };
      return {
        id: item.id,
        title: item.title,
        kindLabel:
          item.kind === "decision"
            ? "Open question"
            : "Conflict · " + item.where,
        done: item.done,
        onActivate: function () {
          showDecision(item.id);
        },
      };
    });
    return {
      id: fl.id,
      title: fl.title,
      persona: fl.persona,
      goal: fl.goal,
      phaseClass: phCls(phase.phase),
      phaseLabel:
        phase.phase === "-"
          ? "Not phased"
          : "Possible from " + PH[phase.phase].t,
      becauseLabel:
        phase.by.length &&
        phase.by.length < fl.featureIds.length - phase.unphased.length
          ? "because of " + names(phase.by, 2)
          : "",
      unphasedMessage: phase.unphased.length
        ? "Also needs " +
          plural(phase.unphased.length, "feature") +
          " with no phase yet: " +
          names(phase.unphased, 3) +
          "."
        : "",
      reviewStatus: status,
      reviewLabel: review.t,
      canWrite: !!PM.canWrite,
      note: record.note || "",
      noteOpen: !!st.openTA["flow:" + fl.id],
      reviewByline: byline ? byline.textContent || "" : "",
      readOnlyMessage: PM.canWrite
        ? ""
        : PM.mode === "local"
          ? "Open this page in Claude to record priorities, notes and decisions."
          : PM.mode === "connecting"
            ? "Connecting to saved decisions…"
            : "Recording decisions needs edit access to this page.",
      playable: !!fl.playable,
      playCount: counts.play,
      stepCount: fl.steps.length,
      partCount: fl.parts,
      steps: fl.steps.map(function (step) {
        var board = BMAP[step.board];
        return {
          n: step.n,
          state: step.state,
          title: step.title,
          does: step.does,
          screenLabel: step.screen + " · " + step.screenName,
          boardTitle: board ? board.title : "",
          boardUrl: board && LINKS[board.url] ? LINKS[board.url] : "",
          stateLabel:
            step.state === "play"
              ? STATE_TEXT.play + " · " + plural(step.refs.length, "part")
              : step.state === "drawn" && board
                ? "Drawn on " + board.title + ", not bound yet"
                : STATE_TEXT[step.state],
          gap: step.gap,
          features: step.features.map(function (id) {
            var feature = BYID[id];
            var featurePhase = effPhase(feature);
            return {
              id: id,
              name: feature.name,
              status: feature.status,
              statusTitle:
                STAT[feature.status].t + " · " + phaseTitle(featurePhase),
              phaseLabel: featurePhase === "-" ? "—" : "P" + featurePhase,
            };
          }),
        };
      }),
      relatedItems: relatedItems,
    };
  }
  function renderFlows() {
    var f = focusKey();
    if (!FLOWBY[st.flow]) st.flow = FLOWS.length ? FLOWS[0].id : "";
    var lg = document.getElementById("flowLegend");
    var list = document.getElementById("flowList");
    var detail = document.getElementById("flowDetail");
    var islands = window.FeatureMapIslands;
    var allSteps = FLOWS.reduce(function (steps, fl) {
      return steps.concat(fl.steps);
    }, []);
    var totals = window.FMCore.countFlowStepStates(allSteps);
    if (islands && typeof islands.mountFlowOverview === "function") {
      if (flowOverviewIsland && flowOverviewIsland !== islands) {
        flowOverviewIsland.unmountIsland(lg);
        flowOverviewIsland.unmountIsland(list);
        flowOverviewIsland.unmountIsland(detail);
      }
      if (flowOverviewIsland !== islands) {
        lg.textContent = "";
        list.textContent = "";
        detail.textContent = "";
      }
      flowOverviewIsland = islands;
      islands.mountFlowOverview(lg, list, detail, {
        counts: totals,
        flows: FLOWS.map(flowListItemView),
        selectedId: st.flow,
        flow: flowDetailView(FLOWBY[st.flow]),
        onSelectFlow: selectFlow,
        onPlayFlow: function (id) {
          if (FLOWBY[id]) FB.open(id);
        },
        onCopyMarkdown: function (id) {
          var flow = FLOWBY[id];
          if (flow) copyText(flowMarkdown(flow), "Flow copied as Markdown");
        },
        onCopyLink: function (id) {
          copyText(SELF_URL + "#" + id, "Link copied");
        },
        onSetReviewStatus: function (id, status) {
          var flow = FLOWBY[id];
          if (!flow) return;
          workspaceCommandController.applyReviewCommand(
            "Review flow “" + flow.title + "”",
            { type: "review.setFlowStatus", id: id, status: status },
          );
        },
        onSetReviewNote: function (id, note) {
          var flow = FLOWBY[id];
          if (!flow) return;
          workspaceCommandController.applyReviewCommand(
            "Note on flow “" + flow.title + "”",
            { type: "review.setFlowNote", id: id, note: note },
          );
        },
        onOpenNote: function (id) {
          panelDisclosureState.markTextAreaOpen("flow:" + id);
        },
        onSelectStep: function (id, stepNumber) {
          var node = document.getElementById("fs-" + id + "-" + stepNumber);
          if (node) node.scrollIntoView({ block: "center" });
        },
        onOpenFeature: function (id) {
          openDrawer(id, true);
        },
        t: T,
      });
    } else {
      if (flowOverviewIsland) {
        flowOverviewIsland.unmountIsland(lg);
        flowOverviewIsland.unmountIsland(list);
        flowOverviewIsland.unmountIsland(detail);
        flowOverviewIsland = null;
      }
      lg.textContent = "";
      ["play", "drawn", "none"].forEach(function (k) {
        lg.appendChild(
          el("span", null, [
            el("i", { class: k }),
            STATE_TEXT[k] + " · " + totals[k],
          ]),
        );
      });
      list.textContent = "";
      FLOWS.forEach(function (fl) {
        var ph = flowPhase(fl);
        var counts = window.FMCore.countFlowStepStates(fl.steps);
        list.appendChild(
          el(
            "button",
            {
              type: "button",
              class: "fl-item",
              "aria-current": String(st.flow === fl.id),
              "data-fkey": "fl:" + fl.id,
              onclick: function () {
                selectFlow(fl.id);
              },
            },
            [
              el("span", { class: "fl-top" }, [
                el("b", { text: fl.title }),
                el("span", { class: phCls(ph.phase), text: phShort(ph.phase) }),
              ]),
              el("span", { class: "meta" }, [
                el("span", { text: fl.persona }),
                el("span", {
                  text: counts.play + " of " + fl.steps.length + " steps play",
                }),
                flowStateEl(fl.id),
                (PM.flow[fl.id] || {}).note
                  ? el("span", { class: "flag", title: "Has a note" }, [
                      icon("i-note"),
                    ])
                  : null,
              ]),
              cbar(fl),
            ],
          ),
        );
      });
      renderFlowDetail(FLOWBY[st.flow]);
    }
    if (hasFB)
      FB.sequence(
        FLOWS.filter(function (fl) {
          return fl.playable;
        }).map(function (fl) {
          return fl.id;
        }),
      );
    restoreFocus(f);
    if (st.flowStep) {
      var n = document.getElementById("fs-" + st.flowStep);
      st.flowStep = 0;
      if (n) {
        n.scrollIntoView({ block: "center" });
        n.classList.remove("flash");
        void n.offsetWidth;
        n.classList.add("flash");
      }
    }
  }
  function renderFlowDetail(fl) {
    var box = document.getElementById("flowDetail");
    box.textContent = "";
    if (!fl) return;
    var ph = flowPhase(fl),
      stt = flowState(fl.id);
    var phPill = el("span", {
      class: phCls(ph.phase),
      text: ph.phase === "-" ? "Not phased" : "Possible from " + PH[ph.phase].t,
    });
    var head = el("div", { class: "fl-head" }, [
      el("span", { class: "eyebrow", text: "User flow · " + fl.persona }),
      el("h2", { text: fl.title }),
      el("p", { class: "goal", text: fl.goal }),
      el("div", { class: "dr-pills" }, [
        phPill,
        ph.by.length && ph.by.length < fl.featureIds.length - ph.unphased.length
          ? el("span", { class: "who", text: "because of " + names(ph.by, 2) })
          : null,
        flowStateEl(fl.id),
      ]),
      ph.unphased.length
        ? el("div", { class: "note-box" }, [
            icon("i-gap"),
            el("span", {
              text:
                "Also needs " +
                plural(ph.unphased.length, "feature") +
                " with no phase yet: " +
                names(ph.unphased, 3) +
                ".",
            }),
          ])
        : null,
    ]);
    var playN = window.FMCore.countFlowStepStates(fl.steps).play;
    var actions = el("div", { class: "fl-actions" }, [
      el(
        "button",
        {
          type: "button",
          class: "btn primary",
          disabled: !fl.playable,
          "data-fkey": "fl-play",
          onclick: function () {
            FB.open(fl.id);
          },
        },
        [
          icon("i-play"),
          fl.playable ? "Play the flow on the design" : "Nothing to play yet",
        ],
      ),
      el("span", {
        class: "who",
        text:
          playN +
          " of " +
          fl.steps.length +
          " steps play · " +
          plural(fl.parts, "part"),
      }),
      el(
        "button",
        {
          type: "button",
          class: "btn",
          onclick: function () {
            copyText(flowMarkdown(fl), "Flow copied as Markdown");
          },
        },
        [icon("i-copy"), "Copy as Markdown"],
      ),
      el(
        "button",
        {
          type: "button",
          class: "ib",
          "aria-label": "Copy a link to this flow",
          title: "Copy link",
          onclick: function () {
            copyText(SELF_URL + "#" + fl.id, "Link copied");
          },
        },
        [icon("i-link")],
      ),
    ]);
    var pm = el(
      "section",
      { class: "card fl-pm", "aria-label": "Your review of this flow" },
      [
        el("div", { class: "pmrow-top" }, [
          el("span", { class: "eyebrow", text: "Your review" }),
          seg(
            "Review of " + fl.title,
            FLOW_ST,
            stt,
            function (v) {
              if (v === "changes")
                panelDisclosureState.markTextAreaOpen("flow:" + fl.id);
              workspaceCommandController.applyReviewCommand(
                "Review flow “" + fl.title + "”",
                {
                  type: "review.setFlowStatus",
                  id: fl.id,
                  status: v,
                },
              );
            },
            "fs:" + fl.id,
          ),
          whoLine(PM.flow[fl.id]),
        ]),
        noteSlot(
          "flow:" + fl.id,
          (PM.flow[fl.id] || {}).note,
          "What is missing or wrong in this flow",
          "Your note on " + fl.title,
          function (v) {
            workspaceCommandController.applyReviewCommand(
              "Note on flow “" + fl.title + "”",
              {
                type: "review.setFlowNote",
                id: fl.id,
                note: v,
              },
            );
          },
          "Add a note on this flow",
        ),
        roNote(),
      ],
    );
    var stepper = el("ol", { class: "stepper", "aria-label": "Steps" });
    fl.steps.forEach(function (s) {
      stepper.appendChild(
        el("li", null, [
          el(
            "button",
            {
              type: "button",
              title: STATE_TEXT[s.state],
              onclick: function () {
                var n = document.getElementById("fs-" + fl.id + "-" + s.n);
                if (n) n.scrollIntoView({ block: "center" });
              },
            },
            [
              el("span", { class: "sn " + s.state, text: String(s.n) }),
              s.title,
            ],
          ),
        ]),
      );
    });
    var ol = el("ol", { class: "fsteps" });
    fl.steps.forEach(function (s) {
      var b = BMAP[s.board];
      var chips = el("div", { class: "fchips" });
      s.features.forEach(function (id) {
        var r = BYID[id],
          p = effPhase(r);
        chips.appendChild(
          el(
            "button",
            {
              type: "button",
              class: "fchip",
              title: STAT[r.status].t + " · " + phaseTitle(p),
              onclick: function () {
                openDrawer(id, true);
              },
            },
            [
              el("span", { class: "st " + r.status }),
              r.name,
              el("i", { text: p === "-" ? "—" : "P" + p }),
            ],
          ),
        );
      });
      var stateEl =
        s.state === "play"
          ? el("span", { class: "dstate play" }, [
              icon("i-play"),
              STATE_TEXT.play + " · " + plural(s.refs.length, "part"),
            ])
          : el("span", { class: "dstate" }, [
              s.state === "drawn" && b
                ? "Drawn on " + b.title + ", not bound yet"
                : STATE_TEXT[s.state],
            ]);
      ol.appendChild(
        el("li", { class: "card fstep", id: "fs-" + fl.id + "-" + s.n }, [
          el("span", { class: "sn " + s.state, text: String(s.n) }),
          el("div", { class: "fstep-b" }, [
            el("h3", { text: s.title }),
            el("p", { class: "does", text: s.does }),
            el("div", { class: "where" }, [
              el("span", null, [
                el("b", { text: s.screen + " · " + s.screenName }),
                b ? " · " + b.title : "",
              ]),
              stateEl,
              b && LINKS[b.url]
                ? el(
                    "a",
                    {
                      class: "ext",
                      href: LINKS[b.url],
                      target: "_blank",
                      rel: "noopener",
                    },
                    ["Open in Claude", icon("i-ext")],
                  )
                : null,
            ]),
            s.gap
              ? el("div", { class: "note-box" }, [
                  icon("i-gap"),
                  el("span", { text: s.gap }),
                ])
              : null,
            chips,
          ]),
        ]),
      );
    });
    add(box, [head, actions, pm, stepper, ol]);
    var rel = window.FMCore.projectFlowRelatedItems(
      fl.related,
      DEC,
      CONF,
      SUG,
      function (id) {
        return !window.FMCore.isDecisionReviewOpen(decState(id));
      },
      function (id) {
        return !!suggStatus(id);
      },
    ).map(function (item) {
      if (item.kind === "suggestion")
        return {
          t: item.title,
          k: "Suggestion",
          go: function () {
            featureFilters.setSuggestionFilter("all");
            go("decisions");
            requestAnimationFrame(function () {
              var n = document.getElementById("s-" + item.id);
              if (n) n.scrollIntoView({ block: "center" });
            });
          },
          done: item.done,
        };
      return {
        t: item.title,
        k:
          item.kind === "decision"
            ? "Open question"
            : "Conflict · " + item.where,
        go: function () {
          showDecision(item.id);
        },
        done: item.done,
      };
    });
    if (rel.length) {
      var ql = el("ul", { class: "qlist" });
      rel.forEach(function (q) {
        ql.appendChild(
          el("li", null, [
            el("button", { type: "button", onclick: q.go }, [
              el("span", null, [q.t, el("small", { text: q.k })]),
              el("span", {
                class: "sts" + (q.done ? " done" : ""),
                text: q.done ? "Settled" : "Open",
              }),
            ]),
          ]),
        );
      });
      box.appendChild(
        el("section", { class: "dr-sec" }, [
          el("h3", {
            class: "eyebrow",
            text: "Decisions that shape this flow",
          }),
          ql,
        ]),
      );
    }
  }
  function selectFlow(id) {
    st.flow = id;
    try {
      history.replaceState(null, "", location.href.split("#")[0] + "#" + id);
    } catch (e) {
      /* ignore */
    }
    renderFlows();
    var d = document.getElementById("flowDetail");
    if (d && d.getBoundingClientRect().top < 0)
      d.scrollIntoView({ block: "start" });
  }
  function showFlow(id, step) {
    st.flow = id;
    st.flowStep = step ? id + "-" + step : 0;
    closeDrawer(false);
    if (location.hash.slice(1) === id) {
      showView("flows");
      return;
    }
    location.hash = id;
  }

  // ---------- feature workspace: ideas, thinking with Claude, agent task handoff ----------
  var IDEA_KINDS = [
    { k: "idea", t: "Idea" },
    { k: "question", t: "Question" },
    { k: "risk", t: "Risk" },
    { k: "criterion", t: "Acceptance criterion" },
  ];
  var IK = { sent: { k: "sent", t: "Sent request" } };
  IDEA_KINDS.forEach(function (x) {
    IK[x.k] = x;
  });
  var RULES_TEXT = PROJECT.rules || [];
  var PRESETS = PROJECT.presets || [
    {
      t: "Acceptance criteria",
      kind: "criterion",
      q: "Draft acceptance criteria for this feature: short, testable statements a developer and a tester can check.",
    },
    {
      t: "What could go wrong",
      kind: "risk",
      q: "List what could go wrong with this feature for the people who use it, including privacy and trust risks, and how the design could prevent each.",
    },
    {
      t: "Questions before build",
      kind: "question",
      q: "List the open questions a product manager should answer before this feature goes to build.",
    },
    {
      t: "Smallest version",
      kind: "idea",
      q: "Describe the smallest version of this feature worth shipping in its phase, and what to leave for later.",
    },
  ];
  var VARIANT_PRESET = {
    t: "Compare the ways it is drawn",
    kind: "idea",
    q: "This feature is drawn more than one way (listed above). Compare them against the product rules and the people who use it: which would you build, and what would you take from the others?",
  };
  function presetsFor(r) {
    return variantsOf(r.id).length > 1
      ? PRESETS.concat([VARIANT_PRESET])
      : PRESETS;
  }
  function assistantFeatureState(id) {
    return panelAssistantState.getFeature(id);
  }
  function ideasOf(id) {
    return window.FMCore.projectFeatureIdeas(PM.idea, id);
  }
  function newId() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }
  function addIdea(fid, kind, text) {
    if (!text) return;
    workspaceCommandController.applyIdeaCommand("Add idea", {
      type: "idea.create",
      entries: [
        {
          id: newId(),
          featureId: fid,
          kind: kind,
          text: text,
          createdAt: new Date().toISOString(),
        },
      ],
    });
  }
  function removeIdea(id) {
    workspaceCommandController.applyIdeaCommand("Delete idea", {
      type: "idea.delete",
      id: id,
    });
  }
  function setIdeaDone(id, done) {
    workspaceCommandController.applyIdeaCommand(
      done ? "Mark idea done" : "Reopen idea",
      {
        type: "idea.setDone",
        id: id,
        done: done,
      },
    );
  }
  function keptArea(key, placeholder, label, rows) {
    var t = TA["ws:" + key];
    if (!t) {
      t = {
        el: el("textarea", {
          placeholder: placeholder,
          "aria-label": label,
          "data-fkey": "ws:" + key,
          rows: String(rows || 2),
        }),
        dirty: false,
      };
      TA["ws:" + key] = t;
    }
    return t.el;
  }
  function featureContext(r) {
    var phase = effPhase(r),
      priority = prio(r),
      hasMoved = moved(r),
      variants = variantsOf(r.id),
      choice = choiceOf(r.id);
    var app = null;
    if (APPD) {
      var ap = appRec(r),
        appStatus = APPV.filter(function (x) {
          return x.k === appState(r);
        })[0];
      app = {
        status: appStatus ? appStatus.t : "not found",
        screens: ap && ap.w.length ? ap.w : [],
        examples:
          ap && ap.h.length
            ? ap.h.slice(0, 2).map(function (h) {
                return h[1] + (h[2] ? ":" + h[2] : "");
              })
            : [],
        checkedCount: ap && ap.v && ap.v.n ? ap.v.n : null,
      };
    }
    return window.FMCore.formatFeatureContext({
      productName: PROJECT.summary || PROJECT.name || "this product",
      rules: RULES_TEXT,
      feature: {
        name: r.name,
        area: r.area,
        description: r.desc,
        roadmap: {
          phase: phase,
          phaseTitle: phase === "-" ? undefined : PH[phase].t,
          phaseSummary: phase === "-" ? undefined : PH[phase].s,
          inferred: !!r.inf,
          inferredFromApp: r.phaseFrom === "app",
          moved: hasMoved,
          movedFrom: hasMoved ? PH[r.phase].t : undefined,
        },
        priority: priorityLabel(priority, "not set"),
        design: STAT[r.status].s,
        designNote: r.pnote,
      },
      app: app,
      variants:
        variants.length > 1
          ? variants.map(function (v) {
              var state = window.FMCore.variantState(choice, v.name);
              return {
                title: v.title,
                boards: v.boards.map(boardTitleOf),
                choice: state
                  ? state === "chosen"
                    ? "chosen"
                    : "not chosen"
                  : undefined,
              };
            })
          : [],
      variantWhy: choice.why,
      boundDesignElements:
        r.bound && hasFB
          ? (FBD.bindings[r.id] || []).map(function (b) {
              return b.label;
            })
          : null,
      flows: flowsOf(r.id).map(function (fl) {
        return {
          title: fl.title,
          steps: fl.steps
            .filter(function (s) {
              return s.features.indexOf(r.id) >= 0;
            })
            .map(function (s) {
              return { number: s.n, title: s.title };
            }),
        };
      }),
      decisions: r.decs.map(function (d) {
        return {
          question: d.question,
          status: decState(d.id),
          decision: (PM.dec[d.id] || {}).text,
        };
      }),
      conflicts: r.confs.map(function (c) {
        return { title: c.title, resolution: c.resolution };
      }),
      suggestions: r.sugg.map(function (sg) {
        return {
          status: suggStatus(sg.id),
          title: sg.title,
          proposal: sg.proposal,
        };
      }),
      pmNote: pmF(r.id).note,
      ideas: ideasOf(r.id).map(function (idea) {
        return { kindLabel: (IK[idea.kind] || IK.idea).t, text: idea.text };
      }),
    });
  }
  async function askClaude(r, q, preset) {
    var w = assistantFeatureState(r.id);
    if (!q || w.busy || !PM.sample) return;
    panelAssistantState.beginAnswer(
      r.id,
      preset ? preset.t : q,
      preset ? preset.kind : "idea",
    );
    renderDrawer();
    try {
      var prompt =
        featureContext(r) +
        "\n\nThe product manager asks: " +
        q +
        "\n\nAnswer for a product manager in plain text: short and concrete, a list where it helps, at most about 250 words. Keep to the product rules above." +
        (PROJECT.askRules ? " " + PROJECT.askRules : "");
      var res = await PM.sample([{ role: "user", content: prompt }], {
        onText: function (u) {
          panelAssistantState.setAnswer(r.id, u.text);
          var a = document.getElementById("ws-answer");
          if (
            a &&
            st.drawer === r.id &&
            !drawer.querySelector("[data-feature-workspace]")
          )
            a.textContent = u.text;
        },
      });
      var answer = (res && res.text) || assistantFeatureState(r.id).answer;
      panelAssistantState.completeAnswer(r.id, answer);
    } catch (e) {
      var error =
        e && e.code === "not_granted"
          ? "Asking Claude is turned off for this page."
          : e && e.code === "rate_limited"
            ? "Claude is busy. Try again in a minute."
            : "Claude did not answer. Try again.";
      panelAssistantState.failAnswer(
        r.id,
        error,
        e && e.text ? e.text : undefined,
      );
    }
    if (st.drawer === r.id) renderDrawer();
  }
  async function handToAgent(r, draft) {
    var w = assistantFeatureState(r.id),
      taskPort = PM.agentTasks,
      text = (typeof draft === "string" ? draft : draft.value).trim();
    if (!text || !taskPort || w.sending) return;
    panelAssistantState.beginSend(r.id);
    try {
      var msg =
        "Feature: " +
        r.name +
        " (" +
        r.id +
        ")\n" +
        SELF_URL +
        "#f-" +
        r.id +
        "\n\n" +
        text;
      await taskPort.submit({
        source: drawer.querySelector(".dr-title") || drawer,
        text: msg.slice(0, 3900),
      });
      if (typeof draft === "string") setWorkspaceDraft(r.id, "handoff", "");
      else draft.value = "";
      panelAssistantState.completeSend(r.id, new Date().toISOString());
      addIdea(r.id, "sent", text);
    } catch (e) {
      var error =
        e && e.code === "authorization_required"
          ? "Not sent: allow this page to submit tasks, then send again. Your text is kept."
          : e && e.code === "temporarily_unavailable"
            ? "Not sent: the task destination is temporarily unavailable. Your text is kept."
            : e && e.code === "permission_denied"
              ? "You can't submit tasks through this destination. Your text is kept."
              : "Not sent. Your text is kept; try again.";
      panelAssistantState.failSend(r.id, error);
    }
    if (st.drawer === r.id) renderDrawer();
  }
  function refreshAgentTaskAvailability(r) {
    var taskPort = PM.agentTasks;
    if (!taskPort) return;
    var check = ++agentTaskAvailabilitySequence;
    taskPort.availability().then(
      function (availability) {
        if (
          PM.agentTasks !== taskPort ||
          agentTaskAvailabilitySequence !== check
        )
          return;
        var status = availability || "available";
        if (assistantFeatureState(r.id).can !== status) {
          panelAssistantState.setPermissionStatus(r.id, status);
          if (
            st.drawer === r.id &&
            st.drTab === "work" &&
            !drawer.querySelector("[data-feature-workspace]")
          )
            renderDrawer();
        }
      },
      function () {
        if (
          PM.agentTasks !== taskPort ||
          agentTaskAvailabilitySequence !== check
        )
          return;
        var status = "Sending is not available in this view.";
        if (assistantFeatureState(r.id).can !== status) {
          panelAssistantState.setPermissionStatus(r.id, status);
          if (
            st.drawer === r.id &&
            st.drTab === "work" &&
            !drawer.querySelector("[data-feature-workspace]")
          )
            renderDrawer();
        }
      },
    );
  }
  var workspaceDraftsByFeature = Object.create(null);
  function workspaceDraftsFor(id) {
    if (!workspaceDraftsByFeature[id]) {
      workspaceDraftsByFeature[id] = { idea: "", ask: "", handoff: "" };
    }
    return workspaceDraftsByFeature[id];
  }
  function setWorkspaceDraft(id, field, value) {
    workspaceDraftsFor(id)[field] = value;
  }
  function renderWorkspace(r) {
    var islands = window.FeatureMapIslands;
    if (islands && typeof islands.mountFeatureWorkspace === "function") {
      var host = el("div", {
        "data-feature-workspace": "",
        "data-i18n-skip": "",
      });
      var drafts = workspaceDraftsFor(r.id);
      var kindLabels = {};
      Object.keys(IK).forEach(function (kind) {
        kindLabels[kind] = IK[kind].t;
      });
      drawer.appendChild(host);
      trackDrawerIsland(
        islands.mountFeatureWorkspace(host, {
          featureId: r.id,
          featureName: r.name,
          ideas: ideasOf(r.id).map(function (idea) {
            return {
              id: idea.id,
              kind: idea.kind,
              text: idea.text,
              by: idea.by || null,
              created: idea.created || idea.at || idea.createdAt || null,
              at: idea.at || null,
              done: !!idea.done,
            };
          }),
          canWrite: !!PM.canWrite,
          readOnlyMessage:
            PM.mode === "local"
              ? "Open this page in Claude to record priorities, notes and decisions."
              : PM.mode === "connecting"
                ? "Connecting to saved decisions…"
                : "Recording decisions needs edit access to this page.",
          mode: PM.mode,
          canAskClaude: !!PM.sample,
          kindOptions: IDEA_KINDS,
          kindLabels: kindLabels,
          presets: presetsFor(r),
          names: PM.names || {},
          drafts: {
            idea: drafts.idea,
            ask: drafts.ask,
            handoff: drafts.handoff,
          },
          assistantStore: panelAssistantState,
          taskDestination: PM.agentTasks
            ? {
                label: PM.agentTasks.label,
                description: PM.agentTasks.description,
              }
            : null,
          t: T,
          formatDate: fmtDate,
          onDraftChange: function (field, value) {
            setWorkspaceDraft(r.id, field, value);
          },
          onChangeKind: function (kind) {
            panelAssistantState.setKind(r.id, kind);
          },
          onAddIdea: function (kind, text) {
            addIdea(r.id, kind, text);
            renderDrawer();
          },
          onSetIdeaDone: function (id, done) {
            setIdeaDone(id, done);
            renderDrawer();
          },
          onDeleteIdea: function (id) {
            removeIdea(id);
            renderDrawer();
          },
          onAsk: function (question, preset) {
            askClaude(r, question, preset);
          },
          onSaveAnswer: function () {
            var current = assistantFeatureState(r.id);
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
          onClearAnswer: function () {
            panelAssistantState.clearAnswer(r.id);
          },
          onSendTask: function (text) {
            handToAgent(r, text);
          },
        }),
      );
      refreshAgentTaskAvailability(r);
      return;
    }

    var w = assistantFeatureState(r.id),
      list = ideasOf(r.id);
    // Ideas and notes
    var sec = el(
      "section",
      { class: "dr-sec", "aria-labelledby": "ws-ideas" },
      [
        el("h3", { class: "eyebrow", id: "ws-ideas" }, [
          "Ideas and notes ",
          el("span", { class: "n", text: String(list.length) }),
        ]),
      ],
    );
    if (PM.canWrite) {
      var kindSel = el("select", {
        class: "ctl",
        "aria-label": "Kind of note",
        "data-fkey": "ws-kind",
        onchange: function (e) {
          panelAssistantState.setKind(r.id, e.target.value);
        },
      });
      IDEA_KINDS.forEach(function (x) {
        var o = el("option", { value: x.k, text: x.t });
        if (x.k === w.kind) o.selected = true;
        kindSel.appendChild(o);
      });
      var ta = keptArea(
        "new:" + r.id,
        "An idea, a question, a risk or an acceptance criterion",
        "New note on " + r.name,
        2,
      );
      var addIt = function () {
        var v = ta.value.trim();
        if (!v) return;
        ta.value = "";
        addIdea(r.id, assistantFeatureState(r.id).kind, v);
      };
      ta.onkeydown = function (e) {
        if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
          e.preventDefault();
          addIt();
        }
      };
      sec.appendChild(
        el("div", { class: "ws-row" }, [
          ta,
          el("div", { class: "stack", style: "display:grid;gap:.4rem" }, [
            kindSel,
            el(
              "button",
              {
                type: "button",
                class: "btn primary",
                "data-fkey": "ws-add",
                onclick: addIt,
              },
              ["Add"],
            ),
          ]),
        ]),
      );
    } else sec.appendChild(roNote());
    if (list.length) {
      var ul = el("ul", { class: "ideas" });
      list
        .slice()
        .reverse()
        .forEach(function (d) {
          var del = el("button", {
            type: "button",
            class: "linkbtn danger",
            text: "Delete",
          });
          del.addEventListener("click", function () {
            if (del.dataset.armed) removeIdea(d.id);
            else {
              del.dataset.armed = "1";
              del.textContent = "Delete for good?";
            }
          });
          ul.appendChild(
            el("li", { class: "idea" + (d.done ? " done" : "") }, [
              el("span", {
                class: "ik ik-" + d.kind,
                text: (IK[d.kind] || IK.idea).t,
              }),
              el("p", { class: "itext", text: d.text }),
              el("span", {
                class: "who",
                text:
                  (d.by && PM.names[d.by] ? PM.names[d.by] + " · " : "") +
                  fmtDate(d.created || d.at),
              }),
              PM.canWrite
                ? el("span", { class: "iact" }, [
                    d.kind === "sent"
                      ? null
                      : el("button", {
                          type: "button",
                          class: "linkbtn",
                          "data-fkey": "id:" + d.id,
                          text: d.done ? "Reopen" : "Mark done",
                          onclick: function () {
                            setIdeaDone(d.id, !d.done);
                          },
                        }),
                    del,
                  ])
                : null,
            ]),
          );
        });
      sec.appendChild(ul);
    } else
      sec.appendChild(
        el("p", {
          class: "who",
          text: "Nothing yet. Collect ideas, questions, risks and acceptance criteria here as they come; everyone with edit access sees them.",
        }),
      );
    drawer.appendChild(sec);

    // Think it through with Claude, inside the page
    var think = el(
      "section",
      { class: "dr-sec", "aria-labelledby": "ws-think" },
      [
        el("h3", {
          class: "eyebrow",
          id: "ws-think",
          text: "Think it through with Claude",
        }),
      ],
    );
    if (!PM.sample)
      think.appendChild(
        el("p", {
          class: "who",
          text:
            PM.mode === "local"
              ? "Open this page in Claude to ask Claude about this feature here."
              : "Asking Claude is not available in this view.",
        }),
      );
    else {
      var chips = el("div", { class: "fchips" });
      presetsFor(r).forEach(function (pr) {
        chips.appendChild(
          el(
            "button",
            {
              type: "button",
              class: "fchip",
              disabled: w.busy,
              "data-fkey": "ws-p:" + pr.t,
              onclick: function () {
                askClaude(r, pr.q, pr);
              },
            },
            [pr.t],
          ),
        );
      });
      var qa = keptArea(
        "ask:" + r.id,
        "Ask anything about this feature",
        "Question for Claude about " + r.name,
        2,
      );
      var ask = function () {
        var v = qa.value.trim();
        if (v) askClaude(r, v, null);
      };
      qa.onkeydown = function (e) {
        if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
          e.preventDefault();
          ask();
        }
      };
      var ans = el("div", {
        class: "answer",
        id: "ws-answer",
        "aria-live": "polite",
      });
      ans.textContent = w.answer || "";
      add(think, [
        chips,
        el("div", { class: "ws-row" }, [
          qa,
          el(
            "button",
            {
              type: "button",
              class: "btn",
              disabled: w.busy,
              "data-fkey": "ws-ask",
              onclick: ask,
            },
            [w.busy ? "Thinking…" : "Ask"],
          ),
        ]),
        w.title && (w.answer || w.busy)
          ? el("span", { class: "eyebrow", text: w.title })
          : null,
        ans,
        w.err ? el("p", { class: "ro-note", text: w.err }) : null,
        w.answer && !w.busy && PM.canWrite
          ? el("div", { class: "cellrow" }, [
              el(
                "button",
                {
                  type: "button",
                  class: "btn",
                  "data-fkey": "ws-save",
                  onclick: function () {
                    var current = assistantFeatureState(r.id);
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
                },
                ["Save as " + (IK[w.saveKind] || IK.idea).t.toLowerCase()],
              ),
              el(
                "button",
                {
                  type: "button",
                  class: "linkbtn",
                  onclick: function () {
                    panelAssistantState.clearAnswer(r.id);
                    renderDrawer();
                  },
                },
                ["Clear"],
              ),
            ])
          : null,
        el("p", {
          class: "who",
          text: "Claude sees this feature's details, design elements, flows, decisions, your note and ideas. It cannot see the code or change the design.",
        }),
      ]);
    }
    drawer.appendChild(think);

    // Hand the request to the configured agent task destination.
    var hand = el(
      "section",
      { class: "dr-sec", "aria-labelledby": "ws-hand" },
      [
        el("h3", {
          class: "eyebrow",
          id: "ws-hand",
          text: PM.agentTasks
            ? "Hand it to " + PM.agentTasks.label
            : "Agent task handoff",
        }),
      ],
    );
    if (!PM.agentTasks)
      hand.appendChild(
        el("p", {
          class: "who",
          text:
            PM.mode === "local"
              ? "Open this page in a supported host to send a task."
              : "Task handoff is unavailable here.",
        }),
      );
    else {
      var ht = keptArea(
        "hand:" + r.id,
        "What should " +
          PM.agentTasks.label +
          " change, check or design for this feature?",
        "Request for " + r.name,
        3,
      );
      var can = w.can || "";
      var why = w.sent
        ? "Sent to " + PM.agentTasks.label + "."
        : can && can !== "available"
          ? can
          : "";
      add(hand, [
        ht,
        el("div", { class: "cellrow" }, [
          el(
            "button",
            {
              type: "button",
              class: "btn primary",
              disabled: can !== "available" || w.sending,
              "data-fkey": "ws-send",
              onclick: function () {
                handToAgent(r, ht);
              },
            },
            [
              icon("i-send"),
              w.sending ? "Sending…" : "Send to " + PM.agentTasks.label,
            ],
          ),
        ]),
        why ? el("p", { class: "who", text: why }) : null,
        w.err2 ? el("p", { class: "ro-note", text: w.err2 }) : null,
        el("p", {
          class: "who",
          text: PM.agentTasks.description,
        }),
      ]);
      refreshAgentTaskAvailability(r);
    }
    drawer.appendChild(hand);
  }

  // A lost binding with a close match left in the design: accepting it is saved here, and the mod applies it at the next check.
  function healItem(x) {
    var accepted = PM.heal[x.key];
    var done =
      accepted &&
      accepted.accepted &&
      accepted.feature === x.feature &&
      accepted.proposalHash === x.proposalHash;
    return el("div", { class: "heal" }, [
      el("span", null, [
        el("b", { text: "Fix offered: " }),
        "“" +
          x.label +
          "” is gone from " +
          x.file +
          "; the closest element now is " +
          x.tag +
          " “" +
          x.to +
          "” (" +
          Math.round(x.score * 100) +
          "% alike).",
      ]),
      done
        ? el("span", {
            class: "sts done",
            text: "Accepted · queued for the next design check",
          })
        : el(
            "button",
            {
              type: "button",
              class: "btn",
              disabled:
                !PM.canWrite || !/^[a-f0-9]{64}$/.test(x.proposalHash || ""),
              "data-fkey": "heal:" + x.key,
              onclick: function () {
                workspaceCommandController.applyReviewCommand(
                  "Accept design match",
                  {
                    type: "review.acceptDesignMatch",
                    key: x.key,
                    feature: x.feature,
                    proposalHash: x.proposalHash,
                  },
                );
              },
            },
            ["Use this match"],
          ),
    ]);
  }

  // ---------- design mirror ----------
  function fmtWhen(iso) {
    try {
      return new Date(iso).toLocaleString(undefined, {
        day: "numeric",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      });
    } catch (e) {
      return "";
    }
  }
  function renderDesignSync() {
    var a = document.getElementById("dsync"),
      sy = hasFB && FBD.sync,
      n = Object.keys(DRIFT).length;
    if (!sy) {
      a.hidden = true;
      return;
    }
    a.hidden = false;
    a.className = "dsync" + (n ? " warn" : "");
    a.textContent = "";
    add(a, [
      el("i"),
      n
        ? plural(n, "feature") + " lost design bindings"
        : "Designs synced " + fmtWhen(sy.syncedAt),
    ]);
    a.title =
      "Mirrors the designs in Claude as last checked " +
      fmtWhen(sy.checkedAt || sy.syncedAt) +
      ".";
  }
  function renderMirror() {
    var box = document.getElementById("mirror"),
      dl = document.getElementById("driftList"),
      sy = hasFB && FBD.sync;
    box.textContent = "";
    dl.textContent = "";
    if (!sy) {
      box.appendChild(
        el("p", {
          class: "who",
          text: "Not synced yet: the page shows the design copies it was built from.",
        }),
      );
      return;
    }
    (sy.canvases || []).forEach(function (c) {
      var changed = c.changedInLastSync || [],
        files = Object.keys(c.files || {}).length;
      box.appendChild(
        el("article", { class: "card mcard" }, [
          el("h3", null, [
            c.title,
            c.url
              ? el(
                  "a",
                  {
                    class: "ext",
                    href: c.url,
                    target: "_blank",
                    rel: "noopener",
                  },
                  ["Open in Claude", icon("i-ext")],
                )
              : null,
          ]),
          el("p", {
            text:
              plural(files, "file") +
              " in step with the design · version " +
              (c.version || "unknown"),
          }),
          el("p", {
            class: "who",
            text: changed.length
              ? "Changed in the last sync: " + changed.join(", ")
              : "No design changes since the map was first synced.",
          }),
        ]),
      );
    });
    var nUb = ((hasFB && FBD.unbound) || []).reduce(function (n, u) {
      return n + u.items.length;
    }, 0);
    if (nUb)
      dl.appendChild(
        el("li", {
          class: "who",
          text:
            plural(nUb, "control") +
            " on the screens below " +
            (nUb === 1 ? "is" : "are") +
            " not bound to any feature: bind them, or leave them if they belong to no feature.",
        }),
      );
    ((hasFB && FBD.variantsGone) || []).forEach(function (x) {
      var r = BYID[x.id];
      if (!r) return;
      dl.appendChild(
        el("li", null, [
          el(
            "button",
            {
              type: "button",
              onclick: function () {
                openDrawer(x.id, true);
              },
            },
            [
              el("span", null, [
                r.name,
                el("small", {
                  text:
                    vTitle(x.id, x.variant) +
                    " is no longer on the design" +
                    (vState(x.id, x.variant) === "rejected"
                      ? ", as decided"
                      : "; no way was chosen yet"),
                }),
              ]),
            ],
          ),
        ]),
      );
    });
    var probs = ((hasFB && FBD.problems) || []).filter(function (x) {
      return x.kind === "broken" || x.kind === "shifted";
    });
    if (!probs.length) {
      dl.appendChild(
        el("li", {
          class: "who",
          text:
            "Every binding was found in the current designs (" +
            ((hasFB && FBD.rules) || 0) +
            " rules) · synced " +
            fmtWhen(sy.syncedAt) +
            ".",
        }),
      );
      return;
    }
    probs.forEach(function (x) {
      var ids = window.FMCore.featureIdsFromReference(x.id).filter(
        function (id) {
          return BYID[id];
        },
      );
      dl.appendChild(
        el("li", null, [
          el(
            "button",
            {
              type: "button",
              onclick: function () {
                if (ids[0]) openDrawer(ids[0], true);
              },
            },
            [
              el("span", null, [
                ids
                  .map(function (id) {
                    return BYID[id].name;
                  })
                  .join(", ") || x.id,
                el("small", { text: x.detail }),
              ]),
              el("span", {
                class: "sts" + (x.kind === "broken" ? "" : " off"),
                text:
                  x.kind === "broken" ? "Binding lost" : "May point elsewhere",
              }),
            ],
          ),
        ]),
      );
    });
    ((hasFB && FBD.heal) || []).forEach(function (x) {
      dl.appendChild(el("li", null, [healItem(x)]));
    });
  }

  // ---------- writes ----------
  var documentOperationClock = window.FMState.createDocumentOperationClock(),
    writeScheduler = window.FMState.createDocumentWriteScheduler(),
    pendingWrites = window.FMState.createPendingWriteQueue(),
    writeFailureStore = window.FMState.createDocumentWriteFailureStore(),
    recentDocumentWrites = window.FMState.createRecentDocumentWriteStore(),
    localVersions = window.FMState.createLocalDocumentVersionStore(),
    serverDocumentCache = window.FMState.createServerDocumentCacheStore(),
    documentSnapshotRefreshes =
      window.FMState.createDocumentSnapshotRefreshStore();
  // Session counters order local writes; snapshots order remote commits.
  function compareVersions(a, b) {
    return window.FMCore.compareDocumentVersions(
      a,
      b,
      documentOperationClock.sessionId,
    );
  }
  function sameSessionVersion(a, b) {
    return documentOperationClock.sameSessionVersion(a, b);
  }
  function sameServerDocument(a, b) {
    if (a === b) return true;
    if (!a || !b) return !a && !b;
    return JSON.stringify(a) === JSON.stringify(b);
  }
  // The operation ID makes a retry and its audit record idempotent, even within one millisecond.
  function logChange(kind, id, patch, prev, at, operationId) {
    var key =
      "op-" +
      String(operationId)
        .replace(/[^A-Za-z0-9_-]/g, "-")
        .slice(0, 180);
    try {
      Promise.resolve(
        PM.db
          .collection("pmLog")
          .doc(key)
          .set({
            operationId: operationId,
            kind: kind,
            id: id,
            patch: patch,
            prev: prev || null,
            by: PM.uid || null,
            at: at,
          }),
      ).catch(function () {
        /* the record itself is saved; the trail is best effort */
      });
    } catch (e) {
      /* idem */
    }
  }
  function clearConfirmedWriteFailure(key, saved, previous) {
    var failures = writeFailureList(key);
    if (!failures.length) return;
    setWriteFailureList(
      key,
      window.FMCore.reconcileDocumentWriteFailures(failures, saved, previous),
    );
  }
  // Keep unresolved failures per operation so later writes clear only superseded fields.
  function writeFailureList(key) {
    return writeFailureStore.getState().getDocumentFailures(key).slice();
  }
  function setWriteFailureList(key, failures) {
    writeFailureStore.getState().setDocumentFailures(key, failures);
  }
  function isServerConfirmedSnapshot(snapshot) {
    var metadata = snapshot && snapshot.metadata;
    return !(metadata && (metadata.fromCache || metadata.hasPendingWrites));
  }
  var refreshQueuedWriteBase = window.FMState.createQueuedWriteBaseRefresher({
    documentSnapshotRefreshes: documentSnapshotRefreshes,
    serverDocumentCache: serverDocumentCache,
    localVersions: localVersions,
    isServerConfirmedSnapshot: isServerConfirmedSnapshot,
    sameServerDocument: sameServerDocument,
  });
  var refreshSavedDocument =
    window.FMState.createDocumentSnapshotRefreshController({
      documentSnapshotRefreshes: documentSnapshotRefreshes,
      pendingWrites: pendingWrites,
      serverDocumentCache: serverDocumentCache,
      localVersions: localVersions,
      isServerConfirmedSnapshot: isServerConfirmedSnapshot,
      sameServerDocument: sameServerDocument,
      noticeOverwrites: noticeOverwrites,
      clearConfirmedWriteFailure: clearConfirmedWriteFailure,
      applyDocument: function (kind, id, saved) {
        if (saved) pmDatabase.setRecord(kind, id, saved);
        else pmDatabase.deleteRecord(kind, id);
      },
      changePendingCount: function (delta) {
        pmDatabase.changePendingCount(delta);
      },
      getPendingCount: function () {
        return PM.pending;
      },
      canWrite: function () {
        return PM.canWrite;
      },
      setSync: setSync,
      updateWriteSync: updateWriteSync,
      bumpVersionAndRender: function () {
        pmDatabase.bumpVersion();
        scheduleRender();
      },
    });
  var planDocumentOverwriteNotices =
    window.FMState.createDocumentOverwriteNoticePlanner({
      recentDocumentWrites: recentDocumentWrites,
      pendingWrites: pendingWrites,
      localVersions: localVersions,
      getWriteFailures: writeFailureList,
    });
  var connectionDrainAllowsRetries = false;
  var writeCoordinator = window.FMState.createDocumentWriteCoordinator({
    operationClock: documentOperationClock,
    recentDocumentWrites: recentDocumentWrites,
    localVersions: localVersions,
    serverDocumentCache: serverDocumentCache,
    documentSnapshotRefreshes: documentSnapshotRefreshes,
    pendingWrites: pendingWrites,
    writeScheduler: writeScheduler,
    writeFailures: {
      getDocumentFailures: function (key) {
        return writeFailureStore.getState().getDocumentFailures(key);
      },
      setDocumentFailures: function (key, failures) {
        writeFailureStore.getState().setDocumentFailures(key, failures);
      },
    },
    retry: window.FMState.createWriteRetrier(function () {
      return PM.canWrite || connectionDrainAllowsRetries;
    }),
    refreshQueuedWriteBase: refreshQueuedWriteBase,
    canStartWrite: function () {
      return !!PM.db && PM.canWrite;
    },
    canRetryWrite: function () {
      return PM.canWrite || connectionDrainAllowsRetries;
    },
    getCurrentDocument: function (kind, id) {
      return PM[kind][id] || null;
    },
    getUserId: function () {
      return PM.uid || null;
    },
    getDocument: function (kind, id) {
      return PM.db.collection(COL[kind]).doc(id);
    },
    isCollectionLoaded: function (kind) {
      return !!PM.loaded[kind];
    },
    getPendingCount: function () {
      return PM.pending;
    },
    changePendingCount: function (delta) {
      pmDatabase.changePendingCount(delta);
    },
    applyDocument: function (kind, id, saved) {
      if (saved) pmDatabase.setRecord(kind, id, saved);
      else pmDatabase.deleteRecord(kind, id);
    },
    setCanWrite: function (canWrite) {
      pmDatabase.setCanWrite(canWrite);
    },
    setSync: function (status) {
      setSync(status);
    },
    scheduleRender: scheduleRender,
    bumpVersionAndRender: function () {
      pmDatabase.bumpVersion();
      scheduleRender();
    },
    updateWriteSync: updateWriteSync,
    recordWorkspaceChange: workspaceHistoryController.recordChange,
    logChange: logChange,
    noticeOverwrites: noticeOverwrites,
    refreshSavedDocument: refreshSavedDocument,
  });
  function write(kind, id, patch, remove) {
    writeCoordinator.write(kind, id, patch, !!remove);
  }
  // ---------- sync status ----------
  var SYNC_TEXT = {
    local: "Not connected",
    connecting: "Connecting…",
    live: "Decisions saved",
    saving: "Saving…",
    readonly: "View only",
    stale: "Can't reach saved decisions",
    error: "Not saved",
  };
  var SYNC_TITLE = {
    local:
      "This copy is not open in Claude, so priorities, notes and decisions cannot be saved here.",
    live: "Priorities, phase moves, notes and decisions are saved for everyone with edit access.",
    readonly: "You can see decisions; recording them needs edit access.",
    stale:
      "The saved decisions have not loaded yet; what you see may be out of date.",
  };
  function setSync(s, text) {
    if (s !== "saving" && s !== "error") pmDatabase.setMode(s);
    var n = document.getElementById("sync");
    n.dataset.s = s;
    n.title = SYNC_TITLE[s] || "";
    n.lastChild.textContent = text || SYNC_TEXT[s];
  }
  function updateWriteSync(savedText) {
    if (!PM.canWrite) {
      setSync("readonly");
      return;
    }
    if (PM.pending) {
      setSync("saving");
      return;
    }
    var latestFailure = null;
    writeFailureStore
      .getState()
      .documentKeys()
      .forEach(function (key) {
        writeFailureList(key).forEach(function (failed) {
          if (!latestFailure || failed.sequence > latestFailure.sequence)
            latestFailure = failed;
        });
      });
    if (latestFailure) {
      setSync("error", latestFailure.message);
      return;
    }
    setSync("live", savedText || "Saved");
  }

  // ---------- connect to the artifact database ----------
  var injectedHost = null;
  var connectionSequence = 0;
  var connectionTimeout = null;
  var stopCollectionSubscriptions = null;
  function waitForPendingOperations(isCurrentConnection) {
    return new Promise(function (resolve) {
      var unsubscribe = null;
      var settleTimer = null;
      function finish(drained) {
        if (settleTimer !== null) clearTimeout(settleTimer);
        if (unsubscribe) unsubscribe();
        resolve(drained);
      }
      function check() {
        if (!isCurrentConnection()) {
          finish(false);
          return;
        }
        if (PM.pending || settleTimer !== null) return;
        // Let the current write callback finish scheduling any canonical refresh.
        settleTimer = setTimeout(function () {
          settleTimer = null;
          if (!isCurrentConnection()) {
            finish(false);
            return;
          }
          if (PM.pending) {
            check();
            return;
          }
          finish(true);
        }, 0);
      }
      unsubscribe = pmDatabase.store.subscribe(check);
      check();
    });
  }
  function resetConnectionScopedState() {
    pmDatabase.resetForConnection();
    pendingWrites.clearAll();
    localVersions.clearAll();
    serverDocumentCache.clearAll();
    documentSnapshotRefreshes.clearAll();
    recentDocumentWrites.clearAll();
    writeFailureStore.getState().clearAll();
    asked = {};
  }
  async function connect() {
    var sequence = ++connectionSequence;
    if (connectionTimeout !== null) {
      clearTimeout(connectionTimeout);
      connectionTimeout = null;
    }
    if (stopCollectionSubscriptions) {
      stopCollectionSubscriptions();
      stopCollectionSubscriptions = null;
    }
    function isCurrentConnection() {
      return sequence === connectionSequence;
    }
    connectionDrainAllowsRetries = connectionDrainAllowsRetries || PM.canWrite;
    pmDatabase.setConnection(null, null);
    pmDatabase.setUserId(null);
    pmDatabase.setCanWrite(false);
    pmDatabase.setInference(null);
    pmDatabase.setComments(null);
    pmDatabase.setAgentTasks(null);
    agentTaskAvailabilitySequence++;
    setSync("connecting");
    var host = injectedHost;
    if (!host) {
      try {
        host = window.FMHost && window.FMHost.detect();
      } catch (e) {
        host = null;
      }
    }
    var pendingOperationsDrained =
      await waitForPendingOperations(isCurrentConnection);
    if (!pendingOperationsDrained || !isCurrentConnection()) return;
    connectionDrainAllowsRetries = false;
    resetConnectionScopedState();
    if (!host) {
      if (!isCurrentConnection()) return;
      setSync("local");
      scheduleRender();
      return;
    }
    setSync("connecting");
    var timer = setTimeout(function () {
      if (connectionTimeout === timer) connectionTimeout = null;
      if (isCurrentConnection() && Object.keys(PM.loaded).length < KINDS.length)
        setSync("stale");
    }, 10000);
    connectionTimeout = timer;
    function loadOptionalPort(promise, apply) {
      promise.then(
        function (value) {
          if (!isCurrentConnection()) return;
          apply(value || null);
          scheduleRender();
        },
        function () {},
      );
    }
    loadOptionalPort(host.inference(), pmDatabase.setInference);
    loadOptionalPort(host.comments(), pmDatabase.setComments);
    loadOptionalPort(host.agentTasks(), pmDatabase.setAgentTasks);
    var resolved = await Promise.all([
      host.database().catch(function () {
        return null;
      }),
      host.identity().catch(function () {
        return null;
      }),
    ]);
    if (!isCurrentConnection()) return;
    var db = resolved[0],
      user = resolved[1],
      userId = null;
    if (user) {
      try {
        userId = await user.id();
      } catch (e) {
        userId = null;
      }
      if (!isCurrentConnection()) return;
    }
    if (!db) {
      clearTimeout(timer);
      if (connectionTimeout === timer) connectionTimeout = null;
      pmDatabase.setConnection(null, user);
      pmDatabase.setUserId(userId);
      pmDatabase.setCanWrite(false);
      setSync("local");
      scheduleRender();
      return;
    }
    var writeAccess = await host.resolveWriteAccess(user, isCurrentConnection);
    if (!writeAccess || !isCurrentConnection()) return;
    pmDatabase.setConnection(db, user);
    pmDatabase.setUserId(userId);
    pmDatabase.setCanWrite(writeAccess.canWrite);
    loadSeen(isCurrentConnection).catch(function () {});
    var applyCollectionSnapshot =
      window.FMState.createCollectionSnapshotApplier({
        pendingWrites: pendingWrites,
        localVersions: localVersions,
        serverDocumentCache: serverDocumentCache,
        documentSnapshotRefreshes: documentSnapshotRefreshes,
        isCollectionLoaded: function (kind) {
          return !!PM.loaded[kind];
        },
        markCollectionLoaded: function (kind) {
          pmDatabase.markCollectionLoaded(kind);
        },
        sameSessionVersion: sameSessionVersion,
        compareVersions: compareVersions,
        sameServerDocument: sameServerDocument,
        isServerConfirmedSnapshot: isServerConfirmedSnapshot,
        noticeOverwrites: noticeOverwrites,
        clearConfirmedWriteFailures: function (kind, documents, previous) {
          var prefix = kind + "/";
          writeFailureStore
            .getState()
            .documentKeys()
            .forEach(function (key) {
              if (key.slice(0, prefix.length) !== prefix) return;
              var id = key.slice(prefix.length);
              clearConfirmedWriteFailure(key, documents[id], previous[id]);
            });
        },
        onSnapshotApplied: function (kind, documents) {
          if (!isCurrentConnection()) return;
          pmDatabase.replaceRecords(kind, documents);
          pmDatabase.bumpVersion();
          if (kind === "vari") registerFlows();
          if (Object.keys(PM.loaded).length === KINDS.length) {
            clearTimeout(timer);
            if (connectionTimeout === timer) connectionTimeout = null;
            if (!PM.pending) updateWriteSync("Decisions saved");
          }
          resolveNames(isCurrentConnection);
          scheduleRender();
        },
      });
    function reportReadError(e) {
      if (!isCurrentConnection()) return;
      clearTimeout(timer);
      if (connectionTimeout === timer) connectionTimeout = null;
      if (e && e.code === "revoked") {
        pmDatabase.setCanWrite(false);
        setSync("readonly");
      } else setSync("stale");
      scheduleRender();
    }
    try {
      stopCollectionSubscriptions =
        window.FMState.createCollectionSubscriptionController({
          isCurrentDatabase: function (candidate) {
            return isCurrentConnection() && PM.db === candidate;
          },
          isPending: function () {
            return !!PM.pending;
          },
          currentOperationSequence: function () {
            return documentOperationClock.currentSequence();
          },
          applySnapshot: function (kind, snap) {
            applyCollectionSnapshot(kind, snap);
          },
          reportReadError: reportReadError,
        })(db, KINDS, COL, writeAccess.permission);
    } catch (e) {
      reportReadError(e);
    }
  }
  // Someone else changed a record this viewer changed in the last few minutes: say so, since the map now shows theirs.
  function noticeOverwrites(k, m, previous) {
    planDocumentOverwriteNotices(k, m, previous, PM.uid).forEach(
      function (action) {
        if (action.type === "clearRecentWrite") {
          recentDocumentWrites.clear(action.key);
          return;
        }
        if (action.type === "changed") {
          var what = BYID[action.id]
            ? "“" + BYID[action.id].name + "”"
            : k === "flow" && FLOWBY[action.id]
              ? "“" + FLOWBY[action.id].title + "”"
              : "a record you just changed";
          toast(
            (PM.names[action.by] || "Someone else") +
              " changed " +
              what +
              " while your edit was recent. The saved version is now shown.",
          );
          return;
        }
        toast(
          (k === "idea" ? "A note" : "A record") +
            " you just changed was deleted. The saved version is now shown.",
        );
      },
    );
  }
  var asked = {};
  function resolveNames(isCurrentConnection) {
    if (!PM.user || typeof PM.user.profiles !== "function") return;
    var ids = [];
    KINDS.forEach(function (k) {
      Object.keys(PM[k]).forEach(function (id) {
        var b = PM[k][id].by;
        if (b && !asked[b]) {
          asked[b] = 1;
          ids.push(b);
        }
      });
    });
    if (!ids.length) return;
    PM.user.profiles(ids).then(
      function (ps) {
        if (!isCurrentConnection()) return;
        if (ps) {
          var names = {};
          ids.forEach(function (id) {
            if (ps[id]) names[id] = ps[id].name || "";
          });
          pmDatabase.mergeNames(names);
        }
        scheduleRender();
      },
      function () {
        /* names are optional */
      },
    );
  }

  // ---------- render scheduling ----------
  var raf = 0;
  function scheduleRender() {
    if (raf) return;
    raf = requestAnimationFrame(function () {
      raf = 0;
      renderAll();
    });
  }
  function renderAll() {
    if (st.view === "features" || st.view === "roadmap") renderWork();
    else renderKpis();
    if (st.view === "decisions") renderDecisions();
    if (st.view === "boards") renderBoards();
    if (st.view === "flows") renderFlows();
    if (st.drawer) renderDrawer();
  }

  // ---------- views and routing ----------
  var VIEWS = [
    "features",
    "roadmap",
    "flows",
    "decisions",
    "boards",
    "reference",
  ];
  function showView(v) {
    st.view = v;
    if (v !== "features") unmountOverviewIsland();
    document.getElementById("v-work").hidden = !(
      v === "features" || v === "roadmap"
    );
    ["flows", "decisions", "boards"].forEach(function (k) {
      document.getElementById("v-" + k).hidden = v !== k;
    });
    ["v-product", "v-about"].forEach(function (k) {
      var n = document.getElementById(k);
      if (n) n.hidden = v !== "reference";
    });
    document.querySelectorAll("#nav a").forEach(function (a) {
      if (a.dataset.view === v) a.setAttribute("aria-current", "page");
      else a.removeAttribute("aria-current");
    });
    document.title =
      (v === "features"
        ? ""
        : document
            .querySelector('#nav a[data-view="' + v + '"]')
            .firstChild.textContent.trim() + " · ") +
      (PROJECT.name ? PROJECT.name + " " : "") +
      "Feature Map";
    renderAll();
  }
  function go(v) {
    if (location.hash.slice(1) === v) {
      route();
      return;
    }
    location.hash = v;
  }
  function route() {
    var h = location.hash.slice(1);
    if (h.indexOf("design-") === 0) return;
    if (h.indexOf("f-") === 0) {
      var id = h.slice(2);
      if (!st.rendered) showView(st.view);
      if (BYID[id]) openDrawer(id, false);
      return;
    }
    if (FLOWBY[h]) {
      st.flow = h;
      if (st.drawer) closeDrawer(false);
      showView("flows");
      if (!st.flowStep) window.scrollTo(0, 0);
      return;
    }
    var v =
      h === "product" || h === "about"
        ? "reference"
        : MODEH[h]
          ? "features"
          : VIEWS.indexOf(h) >= 0
            ? h
            : "features";
    if (v === "features" && MODEH[h] && st.mode !== MODEH[h]) {
      st.mode = MODEH[h];
      persist();
    }
    if (st.drawer) closeDrawer(false);
    showView(v);
    window.scrollTo(0, 0);
  }

  // ---------- events ----------
  document.getElementById("q").addEventListener("input", function (e) {
    st.q = e.target.value.trim().toLowerCase();
    if (st.view !== "features" && st.view !== "roadmap") {
      go("table");
      return;
    }
    renderWork();
  });
  document.getElementById("q").addEventListener("keydown", function (e) {
    if (e.key === "Escape") {
      if (e.target.value) {
        e.target.value = "";
        st.q = "";
        renderWork();
      } else e.target.blur();
      e.stopPropagation();
    }
    if (e.key === "Enter" && st.nav.length) {
      e.preventDefault();
      openDrawer(st.nav[0], true);
    }
  });
  document.getElementById("clearAll").addEventListener("click", clearAll);
  document.getElementById("keysBtn").addEventListener("click", function () {
    toggleKeys();
  });
  document.getElementById("emptyClear").addEventListener("click", clearAll);
  document.querySelectorAll("#fhead [data-mode]").forEach(function (b) {
    b.addEventListener("click", function () {
      go(HMODE[b.dataset.mode]);
    });
  });
  var groupSel = document.getElementById("group");
  groupSel.value = st.group;
  groupSel.addEventListener("change", function () {
    st.group = groupSel.value;
    persist();
    renderWork();
  });
  var sugSw = document.getElementById("showSugg");
  sugSw.checked = st.sugg;
  sugSw.addEventListener("change", function () {
    featureFilters.setSuggestionsIncluded(sugSw.checked);
    persist();
    renderWork();
  });
  document.querySelectorAll("#ft thead button[data-s]").forEach(function (b) {
    b.addEventListener("click", function () {
      var k = b.dataset.s;
      if (st.sort === k) {
        if (st.dir === 1) st.dir = -1;
        else {
          st.sort = "";
          st.dir = 1;
        }
      } else {
        st.sort = k;
        st.dir = 1;
      }
      persist();
      renderWork();
    });
  });
  function copyList(format) {
      var list =
        st.view === "roadmap"
          ? st.nav
              .map(function (id) {
                return BYID[id];
              })
              .filter(Boolean)
          : grouped(visible()).reduce(function (a, g) {
              return a.concat(g.rows);
            }, []);
      var head = [
        "Feature",
        "Area",
        "Phase",
        "Status",
        "Design",
        "Priority",
        "Note",
        "Link",
      ];
      var rows = list.map(function (r) {
        var p = effPhase(r);
        return [
          r.name + (r.kind === "add" ? " (suggested)" : ""),
          r.area,
          p === "-" ? "Not phased" : "Phase " + p,
          r.kind === "add" ? "Suggested" : STAT[r.status].t,
          r.steps
            ? r.steps + "-step walkthrough"
            : r.bound
              ? r.bound + " outlined"
              : "",
          prio(r) ? priorityLabel(prio(r)) : "",
          (pmF(r.id).note || "").replace(/\s+/g, " "),
          SELF_URL + "#f-" + r.id,
        ];
      });
      var text =
        format === "tsv"
          ? [head]
              .concat(rows)
              .map(function (r) {
                return r
                  .map(function (c) {
                    return String(c).replace(/\t/g, " ");
                  })
                  .join("\t");
              })
              .join("\n")
          : [
              "| " + head.join(" | ") + " |",
              "|" +
                head
                  .map(function () {
                    return " --- ";
                  })
                  .join("|") +
                "|",
            ]
              .concat(
                rows.map(function (r) {
                  return (
                    "| " +
                    r
                      .map(function (c) {
                        return String(c).replace(/\|/g, "\\|");
                      })
                      .join(" | ") +
                    " |"
                  );
                }),
              )
              .join("\n");
      copyText(text, plural(rows.length, "row") + " copied");
      document.getElementById("copyMenu").open = false;
  }
  document.querySelectorAll("[data-copy]").forEach(function (b) {
    b.addEventListener("click", function () {
      copyList(b.dataset.copy);
    });
  });
  document.addEventListener("click", function (e) {
    var m = document.getElementById("copyMenu");
    if (m.open && !m.contains(e.target)) m.open = false;
  });

  document.addEventListener("keydown", function (e) {
    if (hasFB && FB.isOpen && FB.isOpen()) return;
    var t = e.target,
      typing =
        t &&
        (t.tagName === "INPUT" ||
          t.tagName === "TEXTAREA" ||
          t.tagName === "SELECT" ||
          t.isContentEditable);
    if (
      !typing &&
      (e.metaKey || e.ctrlKey || e.altKey) &&
      (wsKey(e) || graphKey(e))
    )
      return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === "Escape") {
      if (typing && t.tagName !== "SELECT") {
        t.blur();
        return;
      }
      if (document.getElementById("copyMenu").open) {
        document.getElementById("copyMenu").open = false;
        return;
      }
      if (!document.getElementById("keysPop").hidden) {
        toggleKeys(false);
        return;
      }
      if (st.drawer) {
        e.preventDefault();
        closeDrawer();
        return;
      }
      if (!wsKey(e)) graphKey(e);
      return;
    }
    if (typing) return;
    var work = st.view === "features" || st.view === "roadmap";
    if (e.key === "/") {
      e.preventDefault();
      document.getElementById("q").focus();
      document.getElementById("q").select();
      return;
    }
    if (e.key === "?") {
      e.preventDefault();
      toggleKeys();
      return;
    }
    if (wsKey(e) || graphKey(e)) return;
    if (/^[1-6]$/.test(e.key)) {
      e.preventDefault();
      go(VIEWS[+e.key - 1]);
      return;
    }
    if ((e.key === "j" || e.key === "k") && work && st.nav.length) {
      e.preventDefault();
      var i = st.nav.indexOf(st.sel),
        j =
          i < 0
            ? 0
            : Math.max(
                0,
                Math.min(st.nav.length - 1, i + (e.key === "j" ? 1 : -1)),
              );
      if (st.drawer) openDrawer(st.nav[j], false);
      else {
        st.sel = st.nav[j];
        markSelection();
        var b = rowFocus(st.sel);
        if (b) b.focus({ preventScroll: true });
      }
      scrollToSel();
      return;
    }
    if (
      (e.key === "Enter" || e.key === "o") &&
      work &&
      st.sel &&
      !st.drawer &&
      !(t && t.tagName === "BUTTON")
    ) {
      e.preventDefault();
      openDrawer(st.sel, true);
      return;
    }
    if (
      e.key === "s" &&
      st.sel &&
      hasFB &&
      BYID[st.sel] &&
      BYID[st.sel].bound
    ) {
      e.preventDefault();
      FB.open(st.sel);
    }
  });
  window.addEventListener("hashchange", route);

  // Facets open on wide screens, folded on narrow ones.
  var mq = window.matchMedia("(max-width: 880px)");
  function syncSide() {
    document.getElementById("side").open = !mq.matches;
  }
  try {
    mq.addEventListener("change", syncSide);
  } catch (e) {
    /* older engines */
  }
  syncSide();
  function measureTop() {
    var h = document.querySelector(".top").offsetHeight;
    if (h) document.documentElement.style.setProperty("--top-h", h + "px");
  }
  window.addEventListener("resize", measureTop);
  measureTop();

  renderDesignSync();

  // Numbers in the About view.
  var nb = {
    bound: feats.filter(function (r) {
      return r.bound;
    }).length,
    walk: feats.filter(function (r) {
      return r.steps;
    }).length,
  };
  document.querySelectorAll("[data-k]").forEach(function (n) {
    if (nb[n.dataset.k] != null) n.textContent = nb[n.dataset.k];
  });

  // Start.
  var h0 = location.hash.slice(1);
  st.view =
    h0 === "product" || h0 === "about"
      ? "reference"
      : MODEH[h0]
        ? "features"
        : VIEWS.indexOf(h0) >= 0
          ? h0
          : FLOWBY[h0]
            ? "flows"
            : "features";
  if (MODEH[h0]) st.mode = MODEH[h0];
  if (FLOWBY[h0]) st.flow = h0;
  showView(st.view);
  st.rendered = true;
  if (h0.indexOf("f-") === 0) route();
  connect();

  // Differential migration baseline. Read from the legacy calculations themselves so any
  // replacement can be compared on the same fixtures, including saved PM overrides.
  function exportBaseline() {
    return {
      features: feats.map(function (r) {
        return {
          id: r.id,
          name: r.name,
          area: r.area,
          phase: effPhase(r),
          status: r.status,
          design: r.design,
          condition: condOf(r),
          priority: prio(r),
          ready: readyKeys(r),
          lists: wsMember(r.id).filter(function (id) {
            return id !== "smart:new";
          }),
        };
      }),
      lists: wsListsRaw()
        .filter(function (l) {
          return l.id !== "smart:new";
        })
        .map(function (l) {
          return { id: l.id, kind: l.kind, ids: l.ids };
        }),
      relations: {
        flows: flowEdges(),
        decisions: decisionGroups().map(function (g) {
          return { id: g.id, kind: g.kind, ids: g.ids };
        }),
        screens: screenGroups().map(function (g) {
          return { id: g.id, ids: g.ids };
        }),
        links: linkEdges(),
      },
      flows: FLOWS.map(function (f) {
        return {
          id: f.id,
          featureIds: f.featureIds,
          steps: f.steps.map(function (s) {
            return {
              n: s.n,
              title: s.title,
              features: s.features,
              state: s.state,
            };
          }),
        };
      }),
      variants: Object.keys(VAR)
        .sort()
        .map(function (id) {
          var choice = choiceOf(id);
          return {
            id: id,
            names: variantsOf(id).map(function (v) {
              return v.name;
            }),
            choice: {
              chosen: choice.chosen,
              rejected: choice.rejected,
              why: choice.why,
            },
          };
        }),
      filtered: visible().map(function (r) {
        return r.id;
      }),
      workspace: {
        layout: WSV.layout,
        layers: WSV.layers,
        apos: WSV.apos,
        mpos: WSV.mpos,
      },
    };
  }

  // A test hook for local checks: lets a script stand in for the artifact database.
  window.FeatureMapPanel = {
    state: st,
    pm: PM,
    databaseStore: pmDatabase.store,
    documentWriteFailures: writeFailureStore,
    stores: stores,
    ws: WS,
    wsView: WSV,
    workspacePositions: workspacePositions,
    workspaceSelection: wsSelection,
    workspaceViewer: wsViewer,
    workspaceGraphRuntime: workspaceGraphRuntime,
    workspaceGraphLibrary: workspaceGraphLibrary,
    workspaceHistory: historyStore,
    writeForTest: function (kind, id, patch, remove) {
      write(kind, id, patch, remove);
    },
    wsGraph: function () {
      return WS.graph;
    },
    wsFly: function (a) {
      return wsFlyArea(a);
    },
    exportBaseline: exportBaseline,
    connectWith: function (db, user, services) {
      injectedHost = window.FMHost.fromServices(
        Object.assign({}, services || {}, { db: db, user: user }),
      );
      return connect();
    },
  };
})();
