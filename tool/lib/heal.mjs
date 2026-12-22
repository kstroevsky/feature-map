// @ts-check
// feature-bind · Variants, self-healing of lost bindings, renamed boards, and the impact of a design change.

import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import {
  decode,
  labelOf,
  localAssets,
  parseAttrs,
  parseTokens,
  slug,
  textOf,
} from "./html.mjs";
import {
  applyHtmlRules,
  elementsFrom,
  findMatches,
  isHtmlBindingRule,
  loadRules,
  locatorFor,
  readBindings,
  readBoard,
  ruleTokens,
  setRuleTokens,
  writeBindings,
} from "./rules.mjs";
import {
  check,
  elementChanges,
  loadCanvas,
  loadFeatures,
  rel,
  scan,
} from "./project.mjs";
import { boardFor } from "./layout.mjs";

/** @typedef {import("./types.js").StoredHtmlBindingRule} StoredHtmlBindingRule */
/** @typedef {import("./types.js").BindingFile} BindingFile */
/** @typedef {import("./types.js").BindingRule} BindingRule */
/** @typedef {import("./types.js").BindingVariantChoice} BindingVariantChoice */
/** @typedef {import("./types.js").ElementChange} ElementChange */
/** @typedef {import("./types.js").FeatureToken} FeatureToken */
/** @typedef {import("./types.js").HealProposal} HealProposal */
/** @typedef {import("./types.js").HtmlNode} HtmlNode */
/** @typedef {import("./types.js").LoadedBoard} LoadedBoard */
/** @typedef {import("./types.js").LoadedCanvas} LoadedCanvas */
/** @typedef {import("./types.js").RuleStatus} RuleStatus */
/** @typedef {import("./types.js").WorkspaceConfig} WorkspaceConfig */

/** @typedef {{ key: string, title: string }} DesignFamily */
/** @typedef {{ key: string, title: string, canvas: string, boards: Set<string>, labels: Set<string> }} VariantFamilyAccumulator */
/** @typedef {{ name: string, title: string, canvas: string, whole: boolean, boards: string[], labels: string[] }} VariantFamily */
/** @typedef {{ id: string, reuse: boolean, families: VariantFamily[] }} VariantProposal */
/** @typedef {{ chosen: BindingVariantChoice | null, shared: number, variants: Array<{ name: string, title: string, boards: string[], count: number, steps: number }> }} MarkedVariantGroup */
/** @typedef {{ code: string, label: string, canvas: string, board: string }} ScreenRecord */
/** @typedef {{ canvas: string, from: string, to: string, rules: number, found: number, auto: boolean }} BoardRename */
/** @typedef {{ status: RuleStatus, label: string, features: string[] }} ImpactBreak */

// ---------- variants: several ways of drawing one feature ----------

/** Where a binding sits, as a "design family": a Claude Design canvas as a whole, or one plain HTML board. */
/** @param {LoadedCanvas | undefined} c @param {string} file @returns {DesignFamily} */
export function familyOf(c, file) {
  if (!c || c.kind === "dc")
    return { key: c ? c.id : file, title: c ? c.title : file };
  return {
    key: c.id + "/" + file,
    title: file.replace(/(\.dc)?\.html$/i, "").replace(/^[^-]+ - /, ""),
  };
}
/**
 * Variant groups marked in the rules (tokens with ~variant), with the choice recorded in bindings.json, and
 * proposals: features bound in more than one design family without marks. A proposal whose families bind
 * the same labels is probably one element reused on several screens (`reuse`), not a second way of drawing it.
 * @param {WorkspaceConfig} cfg
 * @param {ReturnType<typeof scan> | null} [scanned]
 * @returns {{ groups: Record<string, MarkedVariantGroup>, proposals: VariantProposal[] }}
 */
export function variantGroups(cfg, scanned = null) {
  const { canvases, bindings } = scanned || scan(cfg);
  const store = readBindings(cfg).variants;
  /** @param {string} id */
  const canvasOf = (id) => canvases.find((c) => c.id === id);
  /** @type {Record<string, MarkedVariantGroup>} */
  const groups = {};
  /** @type {VariantProposal[]} */
  const proposals = [];
  for (const [id, recs] of Object.entries(bindings)) {
    const names = [
      ...new Set(recs.flatMap((r) => (r.variant ? [r.variant] : []))),
    ];
    if (names.length) {
      groups[id] = {
        chosen: store.chosen[id] || null,
        shared: recs.filter((r) => !r.variant).length,
        variants: names.map((n) => {
          const own = recs.filter((r) => r.variant === n);
          return {
            name: n,
            title: store.names[n] || n,
            boards: [...new Set(own.map((r) => r.canvas + "/" + r.board))],
            count: own.length,
            steps: new Set(own.filter((r) => r.step != null).map((r) => r.step))
              .size,
          };
        }),
      };
      continue;
    }
    /** @type {Map<string, VariantFamilyAccumulator>} */
    const fam = new Map();
    for (const r of recs) {
      const f = familyOf(canvasOf(r.canvas), r.board);
      const x = fam.get(f.key) || {
        ...f,
        canvas: r.canvas,
        boards: new Set(),
        labels: new Set(),
      };
      x.boards.add(r.board);
      x.labels.add(r.label);
      fam.set(f.key, x);
    }
    if (fam.size < 2) continue;
    const list = [...fam.values()].map((x) => {
      const canvas = canvasOf(x.canvas);
      return {
        name: slug(x.title),
        title: x.title,
        canvas: x.canvas,
        whole: canvas?.kind === "dc",
        boards: [...x.boards],
        labels: [...x.labels],
      };
    });
    // Reused rather than redrawn: every design binds an element that reads like one in each of the others.
    /** @param {VariantFamily} x @param {VariantFamily} y */
    const alike = (x, y) =>
      x.labels.some((l) => y.labels.some((m) => similarity(l, m) >= 0.85));
    proposals.push({
      id,
      reuse: list.every((x) => list.every((y) => x === y || alike(x, y))),
      families: list,
    });
  }
  return { groups, proposals };
}

/**
 * Marks a feature's bindings on one design (a canvas, or one board) as a named variant.
 * @param {WorkspaceConfig} cfg
 * @param {string} featureId
 * @param {{ canvas?: string | null, board?: string | null, variant?: string, title?: string }} [options]
 */
export function markVariant(
  cfg,
  featureId,
  { canvas = null, board = null, variant, title = "" } = {},
) {
  if (!variant) throw new Error("name the variant (--as <name>)");
  if (!canvas && !board)
    throw new Error(
      "say where the variant is drawn: --canvas <id> or --board <file>",
    );
  const name = slug(variant),
    all = readBindings(cfg);
  // A plain HTML board also owns the bindings in the scripts it loads.
  const files = new Set(/** @type {string[]} */ (board ? [board] : []));
  if (board)
    for (const raw of cfg.canvases || []) {
      if (canvas && raw.id !== canvas) continue;
      const c = loadCanvas(cfg, raw),
        b = c.boards.find((x) => x.file === board);
      if (b && c.kind === "html" && fs.existsSync(b.path))
        for (const x of localAssets(
          fs.readFileSync(b.path, "utf8"),
          path.dirname(b.path),
        ))
          if (x.kind === "js")
            files.add(path.relative(c.dir, x.path).split(path.sep).join("/"));
    }
  let marked = 0;
  for (const r of all.rules) {
    if ((canvas && r.canvas !== canvas) || (board && !files.has(r.file)))
      continue;
    const toks = ruleTokens(r);
    if (!toks.some((t) => t.id === featureId)) continue;
    setRuleTokens(
      r,
      toks.map((t) => (t.id === featureId ? { ...t, variant: name } : t)),
    );
    marked++;
  }
  if (!marked)
    throw new Error(`no binding of "${featureId}" on ${board || canvas}`);
  if (title) all.variants.names[name] = title;
  writeBindings(cfg, all);
  return { name, marked };
}

/** Removes the rules of rejected variants that are no longer on the design. */
/** @param {WorkspaceConfig} cfg */
export function pruneVariants(cfg) {
  const gone = new Set(
    check(cfg).variantsGone.map((x) => x.id + "~" + x.variant),
  );
  const all = readBindings(cfg),
    chosen = all.variants.chosen;
  /** @param {FeatureToken} t */
  const rejected = (t) => {
    const c = chosen[t.id];
    return (
      !!c &&
      ((!!c.chosen && c.chosen !== t.variant) ||
        (!!t.variant && (c.rejected || []).includes(t.variant)))
    );
  };
  /** @type {BindingRule[]} */
  const removed = [];
  all.rules = all.rules.filter((r) => {
    const toks = ruleTokens(r);
    const drop =
      toks.length > 0 &&
      toks.every(
        (t) => t.variant && gone.has(t.id + "~" + t.variant) && rejected(t),
      );
    if (drop) removed.push(r);
    return !drop;
  });
  if (removed.length) writeBindings(cfg, all);
  return { removed };
}

/** Screens a board names: its own title ("B4 · Summary") and every data-screen-label ("A1 Home") inside it. */
/** @param {LoadedCanvas} c @param {LoadedBoard} b @param {string} src @returns {ScreenRecord[]} */
export function screensOf(c, b, src) {
  /** @type {ScreenRecord[]} */
  const out = [];
  /** @param {string} v @param {boolean} fromTitle */
  const add = (v, fromTitle) => {
    const t = decode(String(v || "")).trim();
    const m = /^(\S{1,6})\s+(?:·\s+)?(.+)$/.exec(t);
    if (m && /\d/.test(m[1]) && !/[–,]/.test(m[1]))
      out.push({ code: m[1], label: m[2], canvas: c.id, board: b.file });
    else if (t && !fromTitle)
      out.push({ code: t, label: t, canvas: c.id, board: b.file });
  };
  add(b.title, true);
  for (const m of src.matchAll(/data-screen-label="([^"]+)"/g))
    add(m[1], false);
  return out;
}

// ---------- self-healing: when a rule breaks, propose the closest remaining element ----------

/** @param {string} a @param {string} b @returns {number} */
export function similarity(a, b) {
  /** @param {string} x */
  const norm = (x) =>
    String(x || "")
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, " ")
      .replace(/\s+/g, " ")
      .trim();
  const A = norm(a),
    Bn = norm(b);
  if (!A || !Bn) return 0;
  if (A === Bn) return 1;
  /** @param {string} t */
  const grams = (t) => {
    /** @type {Map<string, number>} */
    const m = new Map();
    for (let i = 0; i < t.length - 1; i++) {
      const g = t.slice(i, i + 2);
      m.set(g, (m.get(g) || 0) + 1);
    }
    return m;
  };
  const x = grams(A),
    y = grams(Bn);
  let inter = 0;
  for (const [g, n] of x) inter += Math.min(n, y.get(g) || 0);
  return (2 * inter) / Math.max(1, A.length - 1 + Bn.length - 1);
}
/** A stable name for a rule, usable as a database document id. */
/** @param {StoredHtmlBindingRule} r @returns {string} */
export function ruleKey(r) {
  return (r.canvas + "~" + r.file + "~" + r.feature)
    .replace(/[^A-Za-z0-9_\-.~:@+]/g, "-")
    .slice(0, 180);
}

/** @param {unknown} value @returns {unknown} */
function canonicalFingerprintValue(value) {
  if (Array.isArray(value)) return value.map(canonicalFingerprintValue);
  if (value && typeof value === "object") {
    const record = /** @type {Record<string, unknown>} */ (value);
    return Object.fromEntries(
      Object.keys(record)
        .sort()
        .filter((key) => record[key] !== undefined)
        .map((key) => [key, canonicalFingerprintValue(record[key])]),
    );
  }
  return value;
}

/** @param {Omit<HealProposal, "proposalHash">} proposal */
function proposalFingerprint(proposal) {
  const reviewed = {
    version: 1,
    key: proposal.key,
    canvas: proposal.canvas,
    file: proposal.file,
    feature: proposal.feature,
    label: proposal.label,
    old: proposal.old,
    find: proposal.find,
    to: proposal.to,
    tag: proposal.tag,
    score: proposal.score,
    margin: proposal.margin,
    auto: proposal.auto,
  };
  return createHash("sha256")
    .update(JSON.stringify(canonicalFingerprintValue(reviewed)))
    .digest("hex");
}

/** For each broken element rule, the most similar element of the same kind that no working rule already uses. */
/** When a fix for a lost binding is applied by the rule alone: same kind of element, near-identical words, no close second. */
export const AUTO_FIX = { score: 0.95, margin: 0.1 };
/**
 * @param {WorkspaceConfig} cfg
 * @param {Array<{id: string, variant: string}> | null} [gone]
 * @returns {HealProposal[]}
 */
export function healProposals(cfg, gone = null) {
  const rules = (loadRules(cfg) || []).filter(isHtmlBindingRule),
    /** @type {HealProposal[]} */
    out = [];
  const goneKeys = new Set(
    (gone || check(cfg).variantsGone).map((x) => x.id + "~" + x.variant),
  );
  /** @param {StoredHtmlBindingRule} r */
  const isGone = (r) => {
    const t = parseTokens(r.feature);
    return (
      t.length > 0 &&
      t.every((x) => x.variant && goneKeys.has(x.id + "~" + x.variant))
    );
  };
  for (const raw of cfg.canvases || []) {
    const c = loadCanvas(cfg, raw);
    for (const b of c.boards) {
      if (b.missing) continue;
      if (!fs.existsSync(b.path)) continue;
      const src = readBoard(c, b),
        els = elementsFrom(src);
      const own = rules.filter((r) => r.canvas === c.id && r.file === b.file);
      /** @param {StoredHtmlBindingRule} r @returns {HtmlNode | undefined} */
      const hitOf = (r) => findMatches(src, els, r.find)[(r.find.nth || 1) - 1];
      const taken = new Set(
        /** @type {HtmlNode[]} */ (own.map(hitOf).filter(Boolean)),
      );
      for (const r of own) {
        if (hitOf(r) || isGone(r)) continue;
        const attrName = r.find.attr ? r.find.attr.split("=")[0] : "";
        const want =
          r.find.text ||
          r.find.textStarts ||
          (r.find.attr || "").replace(/^[^=]+="|"$/g, "");
        /** @type {{ e: HtmlNode, score: number } | null} */
        let best = null;
        let second = 0;
        for (const e of els) {
          if (e.tag !== r.find.tag || taken.has(e)) continue;
          const a = parseAttrs(e.attrsSrc),
            t = textOf(src, e);
          const cands = [
            r.find.textStarts ? t.slice(0, want.length + 12) : t,
            decode(a["aria-label"] || ""),
            attrName ? decode(a[attrName] || "") : "",
          ].filter(Boolean);
          const score = Math.max(0, ...cands.map((x) => similarity(want, x)));
          if (!best || score > best.score) {
            second = best ? best.score : second;
            best = { e, score };
          } else if (score > second) second = score;
        }
        if (best && best.score >= 0.5) {
          const score = Math.round(best.score * 100) / 100,
            margin = Math.round((best.score - second) * 100) / 100;
          // Safe to apply without anyone looking: an element of the same kind, nearly the same words, and no close second.
          const proposal = {
            key: ruleKey(r),
            canvas: c.id,
            file: b.file,
            feature: r.feature,
            label: r.label || want,
            old: r.find,
            find: locatorFor(src, els, best.e),
            to: labelOf(src, best.e),
            tag: best.e.tag,
            score,
            margin,
            auto: score >= AUTO_FIX.score && margin >= AUTO_FIX.margin,
          };
          out.push({
            ...proposal,
            proposalHash: proposalFingerprint(proposal),
          });
        }
      }
    }
  }
  return out;
}
/** Applies proposals by key (or all of them) to bindings.json. */
/**
 * Boards that left the design while a board with their elements arrived: a rename. For each board some rules still
 * point at, the current board of the same canvas where most of those rules find their element. Safe to move by the
 * rule alone when at least 80 % are found there and no other board does as well.
 * @param {WorkspaceConfig} cfg
 * @returns {BoardRename[]}
 */
export function boardRenames(cfg) {
  const rules = (loadRules(cfg) || []).filter(isHtmlBindingRule),
    /** @type {BoardRename[]} */
    out = [];
  for (const raw of cfg.canvases || []) {
    const c = loadCanvas(cfg, raw),
      present = c.boards.filter((b) => !b.missing),
      files = new Set(present.map((b) => b.file));
    for (const from of [
      ...new Set(
        rules
          .filter((r) => r.canvas === c.id && !files.has(r.file))
          .map((r) => r.file),
      ),
    ]) {
      const own = rules.filter((r) => r.canvas === c.id && r.file === from);
      const scored = present
        .map((b) => {
          const src = readBoard(c, b),
            els = elementsFrom(src);
          return {
            to: b.file,
            found: own.filter((r) => findMatches(src, els, r.find).length > 0)
              .length,
          };
        })
        .sort((a, b) => b.found - a.found || a.to.localeCompare(b.to));
      const best = scored[0],
        second = scored[1] ? scored[1].found : 0;
      if (best && best.found)
        out.push({
          canvas: c.id,
          from,
          to: best.to,
          rules: own.length,
          found: best.found,
          auto: best.found / own.length >= 0.8 && best.found > second,
        });
    }
  }
  return out;
}
/** @param {WorkspaceConfig} cfg @param {BoardRename[]} list @returns {number} */
export function applyRenames(cfg, list) {
  const store = readBindings(cfg);
  let n = 0;
  for (const x of list)
    for (const r of store.rules)
      if (r.canvas === x.canvas && r.file === x.from) {
        r.file = x.to;
        n++;
      }
  if (n) writeBindings(cfg, store);
  return n;
}

/** What a draft of a board would break: rules that find their element now but not in the draft, by feature and step. */
/** @param {WorkspaceConfig} cfg @param {string} file @param {string} draftSrc */
export function impactOf(cfg, file, draftSrc) {
  const { canvas: c, board: b } = boardFor(cfg, file);
  const rules = (loadRules(cfg) || [])
    .filter(isHtmlBindingRule)
    .filter((r) => r.canvas === c.id && r.file === b.file);
  const names = Object.fromEntries(
    loadFeatures(cfg).map((f) => [f.id, f.name]),
  );
  const curSrc = readBoard(c, b),
    now = applyHtmlRules(curSrc, rules).report,
    then = applyHtmlRules(draftSrc, rules).report;
  /** @type {ImpactBreak[]} */
  const breaks = [];
  then.forEach((x, i) => {
    if (x.status === "ok" || now[i].status !== "ok") return;
    breaks.push({
      status: x.status,
      label: x.rule.label || x.rule.find.text || x.rule.find.attr || "",
      features: parseTokens(x.rule.feature).map(
        (t) =>
          (names[t.id] || t.id) +
          (t.step != null ? " step " + t.step : "") +
          (t.variant ? " (" + t.variant + ")" : ""),
      ),
    });
  });
  return { board: b.file, breaks, changes: elementChanges(curSrc, draftSrc) };
}

/** Applies exact proposal approvals or all current proposals to bindings.json. */
/**
 * @param {WorkspaceConfig} cfg
 * @param {"all" | Array<{ key: string, proposalHash: string }>} approvals
 * @returns {{ applied: HealProposal[] }}
 */
export function applyHeal(cfg, approvals) {
  const available = healProposals(cfg);
  /** @type {HealProposal[]} */
  const props = [];
  if (approvals === "all") props.push(...available);
  else {
    const selected = new Map();
    for (const approval of approvals) {
      if (
        !approval ||
        typeof approval !== "object" ||
        typeof approval.key !== "string" ||
        !approval.key ||
        !/^[a-f0-9]{64}$/.test(approval.proposalHash)
      ) {
        throw new Error("invalid exact heal proposal approval");
      }
      const proposal = available.find(
        (x) =>
          x.key === approval.key && x.proposalHash === approval.proposalHash,
      );
      if (!proposal)
        throw new Error(`stale or missing heal proposal: ${approval.key}`);
      selected.set(`${proposal.key}\0${proposal.proposalHash}`, proposal);
    }
    props.push(...selected.values());
  }
  if (!props.length) return { applied: [] };
  const file_ = rel(cfg, cfg.rules || "bindings.json");
  const all = /** @type {BindingFile} */ (
    JSON.parse(fs.readFileSync(file_, "utf8"))
  );
  /** @type {Array<{ rule: StoredHtmlBindingRule, find: HealProposal["find"] }>} */
  const updates = [];
  const usedRules = new Set();
  for (const x of props) {
    const index = all.rules.findIndex(
      (y) =>
        isHtmlBindingRule(y) &&
        y.find &&
        ruleKey(y) === x.key &&
        JSON.stringify(y.find) === JSON.stringify(x.old),
    );
    if (index < 0 || usedRules.has(index))
      throw new Error(`binding changed while applying heal proposal: ${x.key}`);
    usedRules.add(index);
    const rule = all.rules[index];
    if (!isHtmlBindingRule(rule))
      throw new Error(`binding changed while applying heal proposal: ${x.key}`);
    updates.push({ rule, find: x.find });
  }
  for (const update of updates) update.rule.find = update.find;
  fs.mkdirSync(path.dirname(file_), { recursive: true });
  fs.writeFileSync(file_, JSON.stringify(all, null, 1) + "\n");
  return { applied: props };
}
