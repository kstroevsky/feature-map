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
    automaticCondition: () => automaticCondition,
    blockersOf: () => blockersOf,
    checkBucket: () => checkBucket,
    compareKeys: () => compareKeys,
    conditionOf: () => conditionOf,
    effectivePhase: () => effectivePhase,
    hasMoved: () => hasMoved,
    isExcluded: () => isExcluded,
    matchesRow: () => matchesRow,
    needsVariant: () => needsVariant,
    openVariants: () => openVariants,
    playVariant: () => playVariant,
    priority: () => priority,
    queue: () => queue,
    queuePos: () => queuePos,
    rankOf: () => rankOf,
    readyBucket: () => readyBucket,
    readyKeys: () => readyKeys,
    sorted: () => sorted,
    variantState: () => variantState
  });

  // packages/core/src/feature-state.ts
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

  // packages/core/src/feature-assessment.ts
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

  // packages/core/src/feature-filter.ts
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

  // packages/core/src/feature-queue.ts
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
  return __toCommonJS(index_exports);
})();
  global.FMCore = Object.freeze(FeatureMapCoreExports);
})(window);
