/* Generated from packages/core/src/index.ts. */
(function (global) {
  "use strict";
"use strict";
var FeatureMapCoreExports = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

  // packages/core/src/index.ts
  var index_exports = {};
  __export(index_exports, {
    appendWorkspaceCommand: () => appendWorkspaceCommand,
    automaticCondition: () => automaticCondition,
    blockersOf: () => blockersOf,
    captureWorkspaceChange: () => captureWorkspaceChange,
    checkBucket: () => checkBucket,
    compareDocumentVersions: () => compareDocumentVersions,
    compareKeys: () => compareKeys,
    computeForceLayout: () => computeForceLayout,
    conditionOf: () => conditionOf,
    decisionGroups: () => decisionGroups,
    effectivePhase: () => effectivePhase,
    flowEdges: () => flowEdges,
    flowsOf: () => flowsOf,
    formatFlowMarkdown: () => formatFlowMarkdown,
    hasMoved: () => hasMoved,
    isExcluded: () => isExcluded,
    linkEdges: () => linkEdges,
    matchesRow: () => matchesRow,
    membersByFeature: () => membersByFeature,
    minimumSpanningTree: () => minimumSpanningTree,
    moveToPosition: () => moveToPosition,
    needsVariant: () => needsVariant,
    newsSince: () => newsSince,
    openVariants: () => openVariants,
    orderBy: () => orderBy,
    orderByPositions: () => orderByPositions,
    planWorkspaceCommentCreate: () => planWorkspaceCommentCreate,
    planWorkspaceFeatureCommand: () => planWorkspaceFeatureCommand,
    planWorkspaceListCreate: () => planWorkspaceListCreate,
    planWorkspaceListMembership: () => planWorkspaceListMembership,
    planWorkspaceListMove: () => planWorkspaceListMove,
    playVariant: () => playVariant,
    priority: () => priority,
    projectWorkspaceLists: () => projectWorkspaceLists,
    projectWorkspaceRelationships: () => projectWorkspaceRelationships,
    queue: () => queue,
    queuePos: () => queuePos,
    rankOf: () => rankOf,
    readyBucket: () => readyBucket,
    readyKeys: () => readyKeys,
    relationshipDegree: () => relationshipDegree,
    resolveFlowPhase: () => resolveFlowPhase,
    resolveFlows: () => resolveFlows,
    screenGroups: () => screenGroups,
    screenMates: () => screenMates,
    sorted: () => sorted,
    stepWorkspaceHistory: () => stepWorkspaceHistory,
    variantState: () => variantState,
    visibleWorkspaceRelationships: () => visibleWorkspaceRelationships,
    workspaceAreaEdges: () => workspaceAreaEdges,
    workspaceCluster: () => workspaceCluster,
    workspaceFeatureBounds: () => workspaceFeatureBounds,
    workspacePointInPolygon: () => workspacePointInPolygon,
    workspaceRanks: () => workspaceRanks,
    workspaceReplayConflict: () => workspaceReplayConflict,
    workspaceStatus: () => workspaceStatus,
    workspaceZoomForBounds: () => workspaceZoomForBounds
  });

  // packages/core/src/features/feature-state.ts
  function effectivePhase(row, override) {
    return row.kind === "feature" ? override.phase || row.phase : row.phase;
  }
  function hasMoved(row, override) {
    return row.kind === "feature" && !!override.phase && override.phase !== row.phase;
  }
  function priority(row, override) {
    return row.kind === "feature" ? override.priority || "" : "";
  }
  function isExcluded(row, override, priorities) {
    const definition = priorities[priority(row, override)];
    return !!(definition && definition.exclude) || !!row.retired;
  }
  function variantState(choice, name) {
    if (choice.chosen === name) return "chosen";
    return choice.rejected.includes(name) || choice.chosen && choice.chosen !== name ? "rejected" : "";
  }
  function openVariants(variants, choice) {
    return variants.filter(
      (variant) => variantState(choice, variant.name) !== "rejected"
    );
  }
  function needsVariant(kind, variants, choice) {
    return kind === "feature" && variants.length > 1 && !choice.chosen && openVariants(variants, choice).length > 1;
  }
  function playVariant(variants, choice) {
    if (!variants.length) return "";
    return choice.chosen || (openVariants(variants, choice)[0] || variants[0]).name;
  }

  // packages/core/src/features/feature-assessment.ts
  function automaticCondition(row, facts) {
    if (facts.excluded) return "out";
    if (facts.openCount || facts.needsVariant || facts.pendingSuggestions)
      return "decision";
    if (row.status === "none" && !row.quality) return "develop";
    if (facts.phase === "-") return "experimental";
    return "review";
  }
  function conditionOf(row, facts, chosen, allowed) {
    return chosen && allowed[chosen] ? chosen : automaticCondition(row, facts);
  }
  function workspaceStatus(row, facts, override) {
    if (override === "approved" || override === "review") return "approved";
    if (override === "decision") return "decision";
    if (override === "develop") return "refine";
    if (override === "experimental") return "experimental";
    if (facts.excluded) return "out";
    if (facts.openCount || facts.needsVariant || facts.pendingSuggestions)
      return "decision";
    if (row.status === "none" && !row.quality || facts.drifted) return "refine";
    if (facts.phase === "-") return "experimental";
    return "approved";
  }
  function blockersOf(row, facts) {
    if (row.kind !== "feature" || facts.excluded) return null;
    const blockers = [];
    if (facts.phase === "-") blockers.push("unplaced");
    if (!facts.priority) blockers.push("noprio");
    if (row.status === "none" && !row.quality) blockers.push("undesigned");
    if (facts.needsVariant) blockers.push("variant");
    if (facts.hasPlatforms && !facts.fullyChecked) blockers.push("unverified");
    if (facts.openCount) blockers.push("open");
    if (facts.pendingSuggestions) blockers.push("untriaged");
    return blockers;
  }
  function readyKeys(blockers) {
    return blockers == null ? [] : blockers.length ? blockers : ["ready"];
  }
  function readyBucket(blockers) {
    if (blockers == null) return "out";
    if (!blockers.length) return "ready";
    if (blockers.includes("undesigned")) return "design";
    if (["open", "variant", "untriaged"].some((key) => blockers.includes(key)))
      return "call";
    if (["unplaced", "noprio"].some((key) => blockers.includes(key)))
      return "plan";
    return "verify";
  }
  function checkBucket(checks) {
    if (checks.some((check) => check && check.v === "fails")) return "fails";
    if (checks.some((check) => check && check.v === "differs")) return "differs";
    if (checks.every((check) => check && check.v === "works")) return "works";
    return checks.some(Boolean) ? "partly" : "unchecked";
  }

  // packages/core/src/features/feature-filter.ts
  function matchesRow(row, facets, filters, skip) {
    var _a;
    if (row.kind === "add" && !filters.includeSuggestions) return false;
    for (const facet of facets) {
      if (facet.k === skip) continue;
      const selected = (_a = filters.selected[facet.k]) != null ? _a : [];
      if (selected.length && !facet.get(row).some((value) => selected.includes(value)))
        return false;
    }
    if (filters.source && !row.boardIds.includes(filters.source)) return false;
    if (filters.onlyIds && !filters.onlyIds.includes(row.id)) return false;
    if (filters.query) {
      const haystack = (row.name + " " + row.desc + " " + row.area + " " + row.src + " " + row.pnote + " " + filters.note + " " + row.id).toLowerCase();
      const words = filters.query.split(/\s+/).filter(Boolean);
      for (const word of words) if (!haystack.includes(word)) return false;
    }
    return true;
  }
  function compareKeys(left, right) {
    for (let index = 0; index < left.length; index++) {
      if (left[index] < right[index]) return -1;
      if (left[index] > right[index]) return 1;
    }
    return 0;
  }
  function sorted(rows, getKey, direction) {
    return rows.slice().sort((a, b) => compareKeys(getKey(a), getKey(b)) * direction);
  }

  // packages/core/src/features/feature-queue.ts
  function rankOf(override) {
    const rank = override.rank;
    return typeof rank === "number" && Number.isFinite(rank) ? rank : null;
  }
  function queue(features, overrides) {
    return features.filter((row) => rankOf(overrides[row.id] || {}) != null).sort(
      (a, b) => rankOf(overrides[a.id] || {}) - rankOf(overrides[b.id] || {}) || a.i - b.i
    );
  }
  function queuePos(id, rows) {
    const index = rows.findIndex((row) => row.id === id);
    return index < 0 ? 0 : index + 1;
  }

  // packages/core/src/lists/list-order.ts
  function orderBy(members, order) {
    const inList = {};
    const seen = {};
    const result = [];
    members.forEach((id) => {
      inList[id] = 1;
    });
    (order || []).forEach((id) => {
      if (inList[id] && !seen[id]) {
        seen[id] = 1;
        result.push(id);
      }
    });
    members.forEach((id) => {
      if (!seen[id]) result.push(id);
    });
    return result;
  }
  function orderByPositions(ids, ordered, navigation) {
    const positions = {};
    const fallback = {};
    ordered.forEach((id, index) => {
      positions[id] = index;
    });
    navigation.forEach((id, index) => {
      fallback[id] = index;
    });
    return ids.slice().sort((a, b) => {
      const x = positions[a];
      const y = positions[b];
      if (x != null && y != null) return x - y;
      if (x != null) return -1;
      if (y != null) return 1;
      return (fallback[a] || 0) - (fallback[b] || 0);
    });
  }
  function membersByFeature(lists) {
    const members = {};
    lists.forEach((list) => {
      list.ids.forEach((id) => {
        (members[id] = members[id] || []).push(list.id);
      });
    });
    return members;
  }
  function moveToPosition(list, ids, position, navigation) {
    const take = list.kind === "mine" || list.kind === "queue";
    const inList = {};
    list.ids.forEach((id) => {
      inList[id] = 1;
    });
    const moved = orderByPositions(
      ids.filter((id) => take || inList[id]),
      list.ids,
      navigation
    );
    if (!moved.length) return { ids: list.ids.slice(), moved: 0 };
    const rest = list.ids.filter((id) => !moved.includes(id));
    const at = Math.max(0, Math.min(rest.length, position - 1));
    return {
      ids: rest.slice(0, at).concat(moved, rest.slice(at)),
      moved: moved.length
    };
  }

  // packages/core/src/lists/workspace-lists.ts
  function projectWorkspaceLists(sources) {
    const out = [];
    sources.savedLists.forEach((list) => {
      out.push({
        id: list.id,
        t: list.title,
        kind: "mine",
        ids: (list.ids || []).filter(sources.isFeature)
      });
    });
    const smart = (key, title, members) => {
      const saved = sources.savedOrders["smart:" + key] || {};
      out.push({
        id: "smart:" + key,
        t: title,
        kind: "smart",
        ids: orderBy(members, saved.order)
      });
    };
    const matching = (matches) => sources.features.filter(matches).map((row) => row.id);
    out.push({
      id: "smart:queue",
      t: "Your queue",
      kind: "queue",
      ids: sources.queueIds.slice()
    });
    sources.statusDefinitions.forEach((status) => {
      if (status.k !== "out") {
        smart(
          status.k,
          status.t,
          matching((row) => row.status === status.k)
        );
      }
    });
    if (sources.currentPhase) {
      const phase = sources.currentPhase;
      smart(
        "phase",
        phase.title + (phase.subtitle ? " · " + phase.subtitle : ""),
        matching((row) => row.phase === phase.id)
      );
    }
    smart(
      "new",
      "New since your last visit",
      matching((row) => row.isNew)
    );
    smart(
      "notes",
      "With your notes",
      matching((row) => row.hasNote)
    );
    smart(
      "unbound",
      "Not on the design",
      matching((row) => row.unbound)
    );
    sources.flows.forEach((flow) => {
      const saved = sources.savedOrders["smart:flow:" + flow.id] || {};
      out.push({
        id: "smart:flow:" + flow.id,
        t: flow.title,
        kind: "flow",
        ids: orderBy(flow.featureIds.filter(sources.isFeature), saved.order)
      });
    });
    return out;
  }

  // packages/core/src/graph/relationships.ts
  function relationshipDegree(relationships) {
    const degree = {};
    const seen = {};
    relationships.forEach((edge) => {
      const key = edge.a + "|" + edge.b;
      if (seen[key]) return;
      seen[key] = 1;
      degree[edge.a] = (degree[edge.a] || 0) + 1;
      degree[edge.b] = (degree[edge.b] || 0) + 1;
    });
    return degree;
  }
  function screenMates(groups, selected) {
    const mates = {};
    groups.forEach((group) => {
      if (selected.some((id) => group.ids.includes(id))) {
        group.ids.forEach((id) => {
          mates[id] = 1;
        });
      }
    });
    selected.forEach((id) => {
      delete mates[id];
    });
    return mates;
  }
  function flowEdges(flows, isFeature) {
    const out = [];
    const seen = {};
    flows.forEach((flow) => {
      for (let index = 0; index + 1 < flow.steps.length; index++) {
        const current = flow.steps[index];
        const next = flow.steps[index + 1];
        const a = current.features.filter(isFeature);
        const b = next.features.filter(isFeature);
        const label = "Step " + current.n + " → " + next.n;
        a.forEach(
          (from) => b.forEach((to) => {
            const key = flow.id + "|" + from + "|" + to;
            if (from === to || seen[key]) return;
            seen[key] = 1;
            out.push({
              a: from,
              b: to,
              layer: "flows",
              group: flow.id,
              s: label,
              dir: true
            });
          })
        );
      }
    });
    return out;
  }
  function linkEdges(features, overrides, isFeature) {
    const out = [];
    features.forEach((feature) => {
      ((overrides[feature.id] || {}).links || []).forEach((link) => {
        if (isFeature(link.to) && link.to !== feature.id) {
          out.push({
            a: feature.id,
            b: link.to,
            layer: "links",
            kind: link.kind,
            dir: link.kind === "needs"
          });
        }
      });
    });
    return out;
  }
  function decisionGroups(decisions, conflicts, suggestions, isFeature) {
    const out = [];
    decisions.forEach(
      (decision) => out.push({
        id: decision.id,
        kind: "q",
        ids: decision.features,
        t: decision.question
      })
    );
    conflicts.forEach(
      (conflict) => out.push({
        id: conflict.id,
        kind: "c",
        ids: conflict.features,
        t: conflict.title
      })
    );
    suggestions.forEach((suggestion) => {
      if (suggestion.kind === "improve")
        out.push({
          id: suggestion.id,
          kind: "s",
          ids: suggestion.features,
          t: suggestion.title
        });
    });
    return out.map((group) => {
      const filtered = group.ids.filter(isFeature);
      return {
        ...group,
        ids: filtered.filter((id, index) => filtered.indexOf(id) === index)
      };
    }).filter((group) => group.ids.length > 1);
  }
  function screenGroups(features, bindings, canvases) {
    const by = {};
    const order = [];
    features.forEach((feature) => {
      (bindings[feature.id] || []).forEach((binding) => {
        const key = binding.canvas + "\n" + binding.board;
        if (!by[key]) {
          by[key] = {
            id: key,
            canvas: binding.canvas,
            board: binding.board,
            ids: []
          };
          order.push(key);
        }
        if (!by[key].ids.includes(feature.id)) by[key].ids.push(feature.id);
      });
    });
    return order.map((key) => {
      const group = by[key];
      const canvas = canvases.find((entry) => entry.id === group.canvas);
      const board = canvas && canvas.boards.find((entry) => entry.file === group.board);
      return { ...group, t: board ? board.title : group.board };
    }).filter((group) => group.ids.length > 1);
  }

  // packages/core/src/graph/minimum-spanning-tree.ts
  function minimumSpanningTree(ids, positions) {
    const inTree = [ids[0]];
    const remaining = ids.slice(1);
    const edges = [];
    while (remaining.length) {
      let best = null;
      inTree.forEach((a) => {
        remaining.forEach((b) => {
          const distance = Math.hypot(
            positions[a].x - positions[b].x,
            positions[a].y - positions[b].y
          );
          if (!best || distance < best.distance) {
            best = { a, b, distance };
          }
        });
      });
      const nearest = best;
      edges.push([nearest.a, nearest.b]);
      inTree.push(nearest.b);
      remaining.splice(remaining.indexOf(nearest.b), 1);
    }
    return edges;
  }

  // packages/core/src/graph/relationships/workspace.ts
  function projectWorkspaceRelationships(shown, flows, decisionGroups2, features, linksFor) {
    const visible = {};
    shown.forEach((row) => {
      visible[row.id] = 1;
    });
    const raw = [];
    const add = (layer, a, b, dir, reason) => {
      if (!visible[a] || !visible[b] || a === b) return;
      let source = a;
      let target = b;
      if (!dir && source > target) {
        source = b;
        target = a;
      }
      raw.push({ layer, a: source, b: target, dir, why: [reason] });
    };
    flows.forEach(
      (edge) => add("flow", edge.a, edge.b, true, { flow: edge.group, s: edge.s })
    );
    decisionGroups2.forEach((group) => {
      for (let i = 0; i < group.ids.length; i++) {
        for (let j = i + 1; j < group.ids.length; j++) {
          add("decision", group.ids[i], group.ids[j], false, { g: group });
        }
      }
    });
    features.forEach((feature) => {
      linksFor(feature.id).forEach(
        (link) => add(
          link.kind === "needs" ? "needs" : "related",
          feature.id,
          link.to,
          link.kind === "needs",
          {}
        )
      );
    });
    const byKey = {};
    const projected = [];
    raw.forEach((edge) => {
      const key = edge.layer + "|" + edge.a + "|" + edge.b;
      if (!byKey[key]) {
        byKey[key] = { ...edge, why: [] };
        projected.push(byKey[key]);
      }
      byKey[key].why.push(...edge.why);
    });
    return projected;
  }
  function visibleWorkspaceRelationships(relationships, shown, layers, activeFlowId, screenLines, screenGroups2, positions) {
    const links = [];
    relationships.forEach((edge) => {
      if (!layers[edge.layer]) return;
      const why = activeFlowId && edge.layer === "flow" ? edge.why.filter((reason) => reason.flow === activeFlowId) : edge.why;
      if (why.length) links.push({ ...edge, why });
    });
    if (layers.screen && screenLines) {
      const valid = new Set(shown.map((row) => row.id));
      const pairs = /* @__PURE__ */ new Map();
      screenGroups2.forEach((board) => {
        const ids = board.ids.filter((id) => valid.has(id));
        if (ids.length < 2) return;
        minimumSpanningTree(ids, positions).forEach((pair) => {
          pair.sort();
          const key = pair.join("|");
          if (!pairs.has(key)) {
            pairs.set(key, {
              layer: "screen",
              a: pair[0],
              b: pair[1],
              dir: false,
              why: []
            });
          }
          pairs.get(key).why.push({ board: board.t });
        });
      });
      links.push(...pairs.values());
    }
    return links;
  }

  // packages/core/src/graph/force-layout.ts
  function computeForceLayout(areaNames, features, flows, dgroups, sgroups) {
    const spiral = 0.62 * 21;
    const areas = areaNames.filter((name) => features.some((row) => row.area === name)).map((name, index) => {
      const rows = features.filter((row) => row.area === name);
      const r = Math.max(24, spiral * Math.sqrt(rows.length - 0.5) + 8 + 11);
      return {
        a: name,
        i: index,
        rows,
        r,
        cr: Math.max(r + 30, (name.length * 7.2 + 40) / 2 + 12),
        x: 0,
        y: 0
      };
    });
    const AI = {};
    areas.forEach((area) => {
      AI[area.a] = area;
    });
    const byId = new Map(features.map((row) => [row.id, row]));
    const weights = {};
    const addWeight = (left, right, weight) => {
      if (left === right) return;
      const key = left < right ? `${left}
${right}` : `${right}
${left}`;
      weights[key] = (weights[key] || 0) + weight;
    };
    flows.forEach((edge) => {
      addWeight(byId.get(edge.a).area, byId.get(edge.b).area, 1);
    });
    [...dgroups, ...sgroups].forEach((group) => {
      for (let i = 0; i < group.ids.length; i++) {
        for (let j = i + 1; j < group.ids.length; j++) {
          addWeight(
            byId.get(group.ids[i]).area,
            byId.get(group.ids[j]).area,
            2 / group.ids.length
          );
        }
      }
    });
    let maxWeight = 0;
    Object.keys(weights).forEach((key) => {
      maxWeight = Math.max(maxWeight, weights[key]);
    });
    const links = Object.keys(weights).map((key) => {
      const [left, right] = key.split("\n");
      return {
        A: AI[left],
        B: AI[right],
        w: weights[key] / (maxWeight || 1)
      };
    }).filter((link) => link.A && link.B);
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
        const movement = gap * 0.03 * link.w * alpha / distance;
        link.A.x += dx * movement;
        link.A.y += dy * movement;
        link.B.x -= dx * movement;
        link.B.y -= dy * movement;
      });
      for (let pass = 0; pass < 2; pass++) {
        for (let i = 0; i < areas.length; i++) {
          for (let j = i + 1; j < areas.length; j++) {
            const a = areas[i];
            const b = areas[j];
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
    const pos = {};
    let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
    areas.forEach((area) => {
      area.rows.forEach((row, index) => {
        const angle = index * 2.399963 + area.i;
        const radius = spiral * Math.sqrt(index + 0.5);
        pos[row.id] = {
          x: area.x + Math.cos(angle) * radius,
          y: area.y + Math.sin(angle) * radius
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
    const dEdges = [];
    const sEdges = [];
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
      sEdges
    };
  }

  // packages/core/src/graph/workspace/cluster.ts
  function ringSizes(count) {
    if (count <= 4) return [count];
    if (count <= 9) return [1, count - 1];
    let rings = 2;
    while (3 * rings * (rings + 1) < count) rings++;
    const total = (ring) => Math.round(count * ring * (ring + 1) / (rings * (rings + 1)));
    return Array.from(
      { length: rings },
      (_, index) => total(index + 1) - total(index)
    );
  }
  function workspaceCluster(nodes, labelWidth) {
    const rings = ringSizes(nodes.length);
    let points = [];
    let lastRadius = 0;
    rings.forEach((count) => {
      if (count === 1) {
        points.push([0, 0]);
        return;
      }
      let phase = count % 2 === 0 ? Math.PI / count : 0;
      if (count === 4 && rings.length === 1) phase = Math.PI / 6;
      const unit = Array.from(
        { length: count },
        (_, index) => {
          const angle = phase + 2 * Math.PI * index / count;
          return [Math.sin(angle), -Math.cos(angle)];
        }
      );
      let gap = Infinity;
      unit.forEach((point, index) => {
        for (let other = 0; other < index; other++) {
          const prior = unit[other];
          gap = Math.min(
            gap,
            Math.max(
              Math.abs(point[0] - prior[0]),
              Math.abs(point[1] - prior[1])
            )
          );
        }
      });
      let radius = Math.max(lastRadius, 1 / gap);
      let ring;
      do {
        ring = unit.map((point) => [point[0] * radius, point[1] * radius]);
        lastRadius = radius;
        radius += 0.125;
      } while (ring.some(
        (point) => points.some(
          (other) => Math.abs(point[0] - other[0]) < 0.999 && Math.abs(point[1] - other[1]) < 0.999
        )
      ));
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
        nodes[index].id,
        point[0] - centerX,
        point[1] - centerY
      ])
    };
  }

  // packages/core/src/graph/workspace/ranks.ts
  function workspaceRanks(ids, edges) {
    const included = {};
    const predecessors = {};
    const successors = {};
    const inDegree = {};
    const ranks = {};
    ids.forEach((id) => {
      included[id] = 1;
      predecessors[id] = [];
      successors[id] = [];
      inDegree[id] = 0;
      ranks[id] = 0;
    });
    const seen = {};
    edges.forEach(({ a, b }) => {
      const key = a + ">" + b;
      if (a === b || !included[a] || !included[b] || seen[key]) return;
      seen[key] = 1;
      successors[a].push(b);
      predecessors[b].push(a);
      inDegree[b]++;
    });
    const queue2 = ids.filter((id) => !inDegree[id]);
    const done = {};
    while (queue2.length) {
      const id = queue2.shift();
      done[id] = 1;
      successors[id].forEach((next) => {
        ranks[next] = Math.max(ranks[next], ranks[id] + 1);
        if (--inDegree[next] === 0) queue2.push(next);
      });
    }
    ids.forEach((id) => {
      if (!done[id]) {
        ranks[id] = predecessors[id].reduce(
          (maximum, predecessor) => done[predecessor] ? Math.max(maximum, ranks[predecessor] + 1) : maximum,
          0
        );
      }
    });
    const used = Array.from(new Set(ids.map((id) => ranks[id]))).sort(
      (a, b) => a - b
    );
    const compact = new Map(used.map((rank, index) => [rank, index]));
    ids.forEach((id) => {
      ranks[id] = compact.get(ranks[id]);
    });
    return ranks;
  }

  // packages/core/src/graph/workspace/area-edges.ts
  function workspaceAreaEdges(links, areaFor, showAll, hasActiveFlow, translate) {
    if (!showAll && !hasActiveFlow) return [];
    const names = {
      flow: ["flow link", "flow links"],
      decision: ["decision", "decisions"],
      screen: ["screen link", "screen links"],
      needs: ["need", "needs"],
      related: ["link", "links"]
    };
    const pairs = /* @__PURE__ */ new Map();
    links.forEach((edge) => {
      if (!showAll && edge.layer !== "flow") return;
      const a = areaFor(edge.a);
      const b = areaFor(edge.b);
      if (a === b) return;
      const ends = [a, b].sort();
      const key = edge.layer + "\n" + ends.join("\n");
      if (!pairs.has(key)) {
        pairs.set(key, {
          layer: edge.layer,
          a: ends[0],
          b: ends[1],
          n: 0,
          balance: 0
        });
      }
      const pair = pairs.get(key);
      pair.n++;
      if (edge.dir) pair.balance += a === pair.a ? 1 : -1;
    });
    const values = Array.from(pairs.values());
    const max = values.reduce((maximum, pair) => Math.max(maximum, pair.n), 1);
    return values.map((pair) => {
      const reverse = pair.balance < 0;
      const label = translate(
        pair.n + " " + names[pair.layer][pair.n === 1 ? 0 : 1]
      );
      return {
        id: "ae:" + pair.layer + ":" + pair.a + ">" + pair.b,
        source: "a:" + (reverse ? pair.b : pair.a),
        target: "a:" + (reverse ? pair.a : pair.b),
        data: {
          kind: "area",
          layer: pair.layer,
          n: pair.n,
          w: pair.n / max,
          dir: Math.abs(pair.balance) === pair.n,
          label
        }
      };
    });
  }

  // packages/core/src/graph/workspace/geometry.ts
  function workspaceFeatureBounds(ids, positions) {
    let x1 = Infinity;
    let y1 = Infinity;
    let x2 = -Infinity;
    let y2 = -Infinity;
    for (const id of ids) {
      const point = positions == null ? void 0 : positions["f:" + id];
      if (!point) continue;
      x1 = Math.min(x1, point[0] - 60);
      y1 = Math.min(y1, point[1] - 30);
      x2 = Math.max(x2, point[0] + 60);
      y2 = Math.max(y2, point[1] + 40);
    }
    return Number.isFinite(x1) ? [x1, y1, x2, y2] : null;
  }
  function workspaceZoomForBounds(bounds, usableWidth, height, minZoom, maxZoom, padding) {
    const [x1, y1, x2, y2] = bounds;
    return Math.max(
      minZoom,
      Math.min(
        maxZoom,
        Math.min(
          (usableWidth - 2 * padding) / Math.max(1, x2 - x1),
          (height - 2 * padding) / Math.max(1, y2 - y1)
        )
      )
    );
  }
  function workspacePointInPolygon(x, y, polygon) {
    let inside = false;
    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
      const current = polygon[i];
      const previous = polygon[j];
      if (current[1] > y !== previous[1] > y && x < (previous[0] - current[0]) * (y - current[1]) / (previous[1] - current[1]) + current[0]) {
        inside = !inside;
      }
    }
    return inside;
  }

  // packages/core/src/commands/workspace-history.ts
  function captureWorkspaceChange(kind, id, patch, previous) {
    const before = {};
    for (const key of Object.keys(patch)) {
      before[key] = (previous == null ? void 0 : previous[key]) === void 0 ? null : previous[key];
    }
    return { kind, id, before, after: { ...patch } };
  }
  function appendWorkspaceCommand(history, label, records) {
    if (!records.length) return history;
    return {
      undo: [...history.undo, { label, rec: records.slice() }].slice(-200),
      redo: []
    };
  }
  function stepWorkspaceHistory(history, direction) {
    const source = history[direction];
    const command = source[source.length - 1];
    if (!command) return null;
    const replay = direction === "undo" ? [...command.rec].reverse() : command.rec;
    const changes = replay.map(({ kind, id, before, after }) => ({
      kind,
      id,
      patch: direction === "undo" ? before : after
    }));
    return {
      command,
      changes,
      history: direction === "undo" ? {
        undo: history.undo.slice(0, -1),
        redo: [...history.redo, command]
      } : {
        undo: [...history.undo, command],
        redo: history.redo.slice(0, -1)
      }
    };
  }

  // packages/core/src/commands/workspace-feature-commands.ts
  function planWorkspaceFeatureCommand(command, lookup) {
    var _a;
    if (!Array.isArray(command.featureIds)) {
      throw new TypeError("Workspace feature IDs must be an array");
    }
    if (command.type === "relationship.removePair") {
      if (command.featureIds.length !== 2) {
        throw new TypeError(
          "Workspace relationship pair must contain two feature IDs"
        );
      }
      const [firstId, secondId] = command.featureIds;
      const first = lookup(firstId);
      const second = lookup(secondId);
      if (!firstId || (first == null ? void 0 : first.kind) !== "feature") {
        throw new Error(`Unknown workspace feature: ${firstId}`);
      }
      if (!secondId || (second == null ? void 0 : second.kind) !== "feature") {
        throw new Error(`Unknown workspace feature: ${secondId}`);
      }
      const changes2 = [];
      const firstLinks = first.links || [];
      if (firstLinks.some((link) => link.to === secondId)) {
        changes2.push({
          kind: "feat",
          id: firstId,
          patch: { links: firstLinks.filter((link) => link.to !== secondId) }
        });
      }
      if (secondId !== firstId) {
        const secondLinks = second.links || [];
        if (secondLinks.some((link) => link.to === firstId)) {
          changes2.push({
            kind: "feat",
            id: secondId,
            patch: { links: secondLinks.filter((link) => link.to !== firstId) }
          });
        }
      }
      return changes2;
    }
    let patchFor;
    switch (command.type) {
      case "feature.setCondition":
        if (typeof command.condition !== "string") {
          throw new TypeError("Workspace condition must be a string");
        }
        patchFor = () => ({ cond: command.condition });
        break;
      case "feature.setPriority":
        if (typeof command.priority !== "string") {
          throw new TypeError("Workspace priority must be a string");
        }
        patchFor = () => ({ priority: command.priority });
        break;
      case "feature.moveToPhase":
        if (typeof command.phaseId !== "string") {
          throw new TypeError("Workspace phase must be a string");
        }
        patchFor = (feature) => ({
          phase: command.phaseId === feature.phase ? "" : command.phaseId
        });
        break;
      case "feature.appendNote":
        if (typeof command.text !== "string") {
          throw new TypeError("Workspace note must be a string");
        }
        patchFor = (feature) => ({
          note: feature.note ? `${feature.note}
${command.text}` : command.text
        });
        break;
      case "relationship.set":
        if (typeof command.targetId !== "string" || ((_a = lookup(command.targetId)) == null ? void 0 : _a.kind) !== "feature") {
          throw new Error(`Unknown workspace feature: ${command.targetId}`);
        }
        if (command.featureIds.includes(command.targetId)) {
          throw new Error(
            "Workspace relationships cannot target the source feature"
          );
        }
        if (typeof command.relationshipKind !== "string") {
          throw new TypeError("Workspace relationship kind must be a string");
        }
        patchFor = (feature) => ({
          links: (feature.links || []).filter((link) => link.to !== command.targetId).concat([{ to: command.targetId, kind: command.relationshipKind }])
        });
        break;
      default:
        throw new Error("Unsupported workspace feature command");
    }
    const changes = [];
    for (const id of new Set(command.featureIds)) {
      const feature = lookup(id);
      if (!id || (feature == null ? void 0 : feature.kind) !== "feature") {
        throw new Error(`Unknown workspace feature: ${id}`);
      }
      changes.push({ kind: "feat", id, patch: patchFor(feature) });
    }
    return changes;
  }

  // packages/core/src/commands/lists/membership.ts
  function planWorkspaceListMembership(command, context) {
    if (!command.list || !Array.isArray(command.list.ids)) {
      throw new TypeError("Workspace list must include its current members");
    }
    if (!Array.isArray(command.featureIds)) {
      throw new TypeError("Workspace feature IDs must be an array");
    }
    if (command.type !== "list.addMembers" && command.type !== "list.removeMembers") {
      throw new Error("Unsupported workspace list command");
    }
    const selected = [...new Set(command.featureIds)];
    const ranks = /* @__PURE__ */ new Map();
    selected.forEach((id) => {
      const rank = context.featureRank(id);
      if (!id || rank === void 0) {
        throw new Error(`Unknown workspace feature: ${id}`);
      }
      ranks.set(id, rank);
    });
    if (command.list.kind === "mine") {
      const ids = command.type === "list.addMembers" ? [.../* @__PURE__ */ new Set([...command.list.ids, ...selected])] : command.list.ids.filter((id) => !ranks.has(id));
      return [{ kind: "list", id: command.list.id, patch: { ids } }];
    }
    if (command.list.kind !== "queue") return [];
    if (command.type === "list.removeMembers") {
      return selected.filter((id) => ranks.get(id) !== null).map((id) => ({ kind: "feat", id, patch: { rank: null } }));
    }
    const pending = orderByPositions(
      selected.filter((id) => ranks.get(id) === null),
      [...context.queueIds],
      [...context.navigationIds]
    );
    if (!pending.length) return [];
    const lastId = context.queueIds[context.queueIds.length - 1];
    const lastRank = lastId ? context.featureRank(lastId) : 0;
    if (lastRank == null) {
      throw new Error(`Missing rank for last queue feature: ${lastId}`);
    }
    return pending.map((id, index) => ({
      kind: "feat",
      id,
      patch: { rank: lastRank + index + 1 }
    }));
  }

  // packages/core/src/commands/lists/move.ts
  function planWorkspaceListMove(command, context) {
    if (command.type !== "list.moveMembers") {
      throw new Error("Unsupported workspace list command");
    }
    if (!command.list || !Array.isArray(command.list.ids)) {
      throw new TypeError("Workspace list must include its current members");
    }
    if (!Array.isArray(command.featureIds) || !Array.isArray(context.navigationIds)) {
      throw new TypeError("Workspace feature and navigation IDs must be arrays");
    }
    if (!Number.isFinite(command.position)) {
      throw new TypeError("Workspace list position must be finite");
    }
    const result = moveToPosition(
      {
        id: command.list.id,
        kind: command.list.kind,
        ids: [...command.list.ids]
      },
      [...command.featureIds],
      command.position,
      [...context.navigationIds]
    );
    if (!result.moved) return { moved: 0, changes: [] };
    if (command.list.kind !== "queue") {
      const key = command.list.kind === "mine" ? "ids" : "order";
      return {
        moved: result.moved,
        changes: [
          { kind: "list", id: command.list.id, patch: { [key]: result.ids } }
        ]
      };
    }
    const changes = [];
    result.ids.forEach((id, index) => {
      const currentRank = context.featureRank(id);
      if (currentRank === void 0) {
        throw new Error(`Unknown workspace feature: ${id}`);
      }
      if (currentRank !== index + 1) {
        changes.push({ kind: "feat", id, patch: { rank: index + 1 } });
      }
    });
    return { moved: result.moved, changes };
  }

  // packages/core/src/commands/lists/create.ts
  function planWorkspaceListCreate(command) {
    if (command.type !== "list.create") {
      throw new Error("Unsupported workspace list command");
    }
    if (typeof command.id !== "string" || !command.id) {
      throw new TypeError("Workspace list ID must be a nonempty string");
    }
    if (typeof command.title !== "string") {
      throw new TypeError("Workspace list title must be a string");
    }
    if (!Array.isArray(command.featureIds)) {
      throw new TypeError("Workspace feature IDs must be an array");
    }
    return [
      {
        kind: "list",
        id: command.id,
        patch: { title: command.title, ids: [...command.featureIds] }
      }
    ];
  }

  // packages/core/src/commands/comments/create.ts
  function planWorkspaceCommentCreate(command, isFeature) {
    if (command.type !== "comment.add") {
      throw new Error("Unsupported workspace comment command");
    }
    if (typeof command.kind !== "string" || typeof command.text !== "string") {
      throw new TypeError("Workspace comment kind and text must be strings");
    }
    if (!Array.isArray(command.entries)) {
      throw new TypeError("Workspace comment entries must be an array");
    }
    const seen = /* @__PURE__ */ new Set();
    return command.entries.map(({ id, featureId, createdAt }) => {
      if (!id || typeof id !== "string" || seen.has(id)) {
        throw new Error(`Invalid or duplicate workspace comment ID: ${id}`);
      }
      if (!featureId || !isFeature(featureId)) {
        throw new Error(`Unknown workspace feature: ${featureId}`);
      }
      if (typeof createdAt !== "string" || !createdAt) {
        throw new TypeError(
          "Workspace comment timestamp must be a nonempty string"
        );
      }
      seen.add(id);
      return {
        kind: "idea",
        id,
        patch: {
          f: featureId,
          kind: command.kind,
          text: command.text.slice(0, 4e3),
          done: false,
          created: createdAt
        }
      };
    });
  }

  // packages/core/src/commands/workspace-replay-validation.ts
  function workspaceReplayConflict(command, direction, current) {
    const simulated = /* @__PURE__ */ new Map();
    const records = direction === "undo" ? [...command.rec].reverse() : command.rec;
    for (const record of records) {
      const key = JSON.stringify([record.kind, record.id]);
      let value = simulated.get(key);
      if (!value) {
        value = { ...current(record.kind, record.id) };
        simulated.set(key, value);
      }
      const expected = direction === "undo" ? record.after : record.before;
      const next = direction === "undo" ? record.before : record.after;
      const fields = Object.keys(expected).filter(
        (field) => !sameDecisionValue(value[field], expected[field])
      );
      if (fields.length) {
        return { kind: record.kind, id: record.id, fields };
      }
      Object.assign(value, next);
    }
    return null;
  }
  function sameDecisionValue(left, right) {
    if (left === right || left == null && right == null) return true;
    if (Array.isArray(left) || Array.isArray(right)) {
      return Array.isArray(left) && Array.isArray(right) && left.length === right.length && left.every((item, index) => sameDecisionValue(item, right[index]));
    }
    if (left === null || right === null) return false;
    if (typeof left !== "object" || typeof right !== "object") return false;
    const a = left;
    const b = right;
    const keys = Object.keys(a);
    return keys.length === Object.keys(b).length && keys.every(
      (key) => Object.prototype.hasOwnProperty.call(b, key) && sameDecisionValue(a[key], b[key])
    );
  }

  // packages/core/src/news/news-since.ts
  function newsSince(changes, seen, isFeature, activity, uid, names, phaseTitle) {
    const ids = {};
    const boards = [];
    const removed = [];
    const calls = [];
    function note(id, text, at) {
      if (!isFeature(id)) return;
      const item = ids[id] || (ids[id] = { at, what: [] });
      if (!item.what.includes(text)) item.what.push(text);
      if (at > item.at) item.at = at;
    }
    changes.forEach((entry) => {
      if (!(entry.at > (seen.entryBase || ""))) return;
      (entry.changed || []).forEach(
        (id) => note(id, "changed on the design", entry.at)
      );
      (entry.bound || []).forEach(
        (id) => note(id, "now shown on the design", entry.at)
      );
      (entry.unbound || []).forEach(
        (id) => note(id, "no longer on the design", entry.at)
      );
      (entry.added || []).forEach(
        (id) => note(id, "added to the list", entry.at)
      );
      (entry.moved || []).forEach(
        (move) => note(move.id, "moved to " + phaseTitle(move.to), entry.at)
      );
      (entry.edited || []).forEach(
        (id) => note(id, "edited in the list", entry.at)
      );
      (entry.removed || []).forEach((item) => {
        if (!removed.includes(item.name)) removed.push(item.name);
      });
      (entry.boards || []).forEach((board) => {
        if (!boards.some(
          (other) => other.canvas === board.canvas && other.board === board.board
        )) {
          boards.push(board);
        }
      });
    });
    activity.forEach((item) => {
      if (!(item.at > seen.base) || !item.by || item.by === uid) return;
      calls.push(item);
      if (item.fid) {
        note(
          item.fid,
          (names[item.by] || "someone else") + ": " + item.s.charAt(0).toLowerCase() + item.s.slice(1),
          item.at
        );
      }
    });
    const order = Object.keys(ids).sort(
      (a, b) => ids[a].at < ids[b].at ? 1 : ids[a].at > ids[b].at ? -1 : 0
    );
    return {
      ids,
      order,
      boards,
      removed,
      calls,
      any: order.length + boards.length + removed.length + calls.length > 0
    };
  }

  // packages/core/src/flows/flow-resolution.ts
  function resolveFlows(flows, screens, featureExists, bindings, boardExists) {
    return flows.map((flow) => {
      const steps = flow.steps.map((step, index) => {
        const screen = screens[step.screen];
        const board = screen ? screen.board : "";
        const refs = (step.play || []).map((reference) => {
          const match = /^([a-z0-9-]+)(?::(\d+)|@(\d+))$/.exec(reference);
          if (!match || !bindings) return null;
          const records = (bindings[match[1]] || []).filter(
            (record) => match[2] ? record.step === +match[2] : record.step == null && record.order === +match[3]
          );
          return records.length ? { id: match[1], recs: records } : null;
        }).filter(
          (reference) => reference !== null
        );
        return {
          n: index + 1,
          title: step.title,
          does: step.does,
          screen: step.screen,
          screenName: screen ? screen.label : step.screen,
          board,
          features: step.features.filter(featureExists),
          refs,
          state: refs.length ? "play" : board && boardExists(board) ? "drawn" : "none",
          gap: step.gap || ""
        };
      });
      const allIds = steps.reduce(
        (ids, step) => ids.concat(step.features),
        []
      );
      return {
        id: flow.id,
        title: flow.title,
        persona: flow.persona,
        goal: flow.goal,
        related: flow.related || [],
        steps,
        parts: steps.reduce((count, step) => count + step.refs.length, 0),
        featureIds: allIds.filter((id, index) => allIds.indexOf(id) === index)
      };
    });
  }
  function flowsOf(flows, featureId) {
    return flows.filter((flow) => flow.featureIds.includes(featureId));
  }

  // packages/core/src/flows/flow-phase.ts
  function resolveFlowPhase(featureIds, phases, phaseOrder, effectivePhaseOf) {
    let max = -1;
    let by = [];
    const unphased = [];
    featureIds.forEach((id) => {
      const phase = effectivePhaseOf(id);
      const order = phaseOrder[phase];
      if (phase === "-" || order == null) {
        unphased.push(id);
        return;
      }
      if (order > max) {
        max = order;
        by = [id];
      } else if (order === max) {
        by.push(id);
      }
    });
    return { phase: max >= 0 ? phases[max].k : "-", by, unphased };
  }

  // packages/core/src/flows/flow-markdown.ts
  function formatFlowMarkdown(flow, options) {
    const output = [
      "## " + flow.title,
      "",
      flow.persona + " · " + options.phaseLabel + " · " + options.reviewLabel,
      "",
      flow.goal,
      ""
    ];
    for (const step of flow.steps) {
      output.push(
        step.n + ". **" + step.title + "** (" + step.screen + " · " + step.screenName + "). " + step.does + " Features: " + step.features.map(options.featureName).join(", ") + ". Design: " + options.stateNames[step.state].toLowerCase() + (step.gap ? " (" + step.gap + ")" : "") + "."
      );
    }
    if (options.note)
      output.push("", "Note: " + options.note.replace(/\s+/g, " "));
    output.push("", options.pageUrl + "#" + flow.id);
    return output.join("\n");
  }

  // packages/core/src/persistence/version-order.ts
  function operationSequence(operationId, sessionId) {
    const prefix = sessionId + "-";
    if (typeof operationId !== "string" || !operationId.startsWith(prefix)) {
      return 0;
    }
    const suffix = operationId.slice(prefix.length);
    if (!/^[0-9a-z]+$/i.test(suffix)) return 0;
    const sequence = parseInt(suffix, 36);
    return Number.isSafeInteger(sequence) ? sequence : 0;
  }
  function compareDocumentVersions(a, b, sessionId) {
    if (!a) return b ? -1 : 0;
    if (!b) return 1;
    const aSequence = operationSequence(a.operationId, sessionId);
    const bSequence = operationSequence(b.operationId, sessionId);
    if (aSequence && bSequence && aSequence !== bSequence) {
      return aSequence > bSequence ? 1 : -1;
    }
    const aTime = Date.parse(a.at);
    const bTime = Date.parse(b.at);
    const aHasTime = Number.isFinite(aTime);
    const bHasTime = Number.isFinite(bTime);
    if (aHasTime && bHasTime && aTime !== bTime) return aTime > bTime ? 1 : -1;
    if (aHasTime !== bHasTime) return aHasTime ? 1 : -1;
    const aOperationId = typeof a.operationId === "string" ? a.operationId : "";
    const bOperationId = typeof b.operationId === "string" ? b.operationId : "";
    if (aOperationId !== bOperationId)
      return aOperationId > bOperationId ? 1 : -1;
    const aBy = a.by == null ? "" : String(a.by);
    const bBy = b.by == null ? "" : String(b.by);
    if (aBy !== bBy) return aBy > bBy ? 1 : -1;
    return 0;
  }
  return __toCommonJS(index_exports);
})();
  global.FMCore = Object.freeze(FeatureMapCoreExports);
})(window);
