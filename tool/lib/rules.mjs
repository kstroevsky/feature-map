// @ts-check
// feature-bind · Binding rules: kept beside the design files, applied to the design as it is now.

import fs from "node:fs";
import path from "node:path";
import {
  bodyStart,
  decode,
  liveNorm,
  localAssets,
  shownTexts,
  parseAttrs,
  parseHtml,
  parseTokens,
  setAttr,
  textOf,
  tokenString,
  walk,
} from "./html.mjs";
import { loadCanvas, rel } from "./canvas.mjs";

/** @typedef {import("./types.js").BindingRule} BindingRule */
/** @typedef {import("./types.js").BindingContext} BindingContext */
/** @typedef {import("./types.js").CanvasConfig} CanvasConfig */
/** @typedef {import("./types.js").LoadedCanvas} LoadedCanvas */
/** @typedef {import("./types.js").LoadedBoard} LoadedBoard */
/** @typedef {import("./types.js").HtmlNode} HtmlNode */
/** @typedef {import("./types.js").FeatureToken} FeatureToken */
/** @typedef {import("./types.js").FindLocator} FindLocator */
/** @typedef {import("./types.js").HtmlBindingRule} HtmlBindingRule */
/** @typedef {import("./types.js").StoredHtmlBindingRule} StoredHtmlBindingRule */
/** @typedef {import("./types.js").ScriptBindingRule} ScriptBindingRule */
/** @typedef {import("./types.js").RuleApplyReport} RuleApplyReport */
/** @typedef {import("./types.js").HtmlRuleApplyResult} HtmlRuleApplyResult */
/** @typedef {import("./types.js").BindingFile} BindingFile */
/** @typedef {import("./types.js").ExtractedFile} ExtractedFile */
/** @typedef {import("./types.js").ExtractResult} ExtractResult */

// ---------- binding rules: bindings kept beside the design files, not inside them ----------
//
// A rule finds one element again in whatever the design currently holds, and binds it:
//   HTML: { canvas, file, find: { tag, text | textStarts, attr?, nth, of }, feature: "export:2", label?, note?, do? }
//   script: { canvas, file, after: "<code right before the spot>", insert: " data-feature=\"…\"" }
// `of` is how many elements matched when the rule was made; a different count later means the
// design changed around it ("shifted"), and no match means the binding is lost ("broken").

export const BIND_ATTRS = [
  "data-feature",
  "data-feature-label",
  "data-feature-note",
  "data-feature-do",
];
export const JS_BIND_RE =
  / ?data-feature(?:-[a-z]+)?="[^"]*"| ?[\w$.]+\.setAttribute\((['"])data-feature(?:-[a-z]+)?\1\s*,\s*(['"])[^'"]*\2\);?/g;

/** A board without binding attributes: exactly what the design contains. */
/** @param {string} src */
export function stripHtml(src) {
  /** @type {HtmlNode[]} */
  const els = [];
  walk(parseHtml(src), (e) => {
    if (/\sdata-feature/i.test(e.attrsSrc)) els.push(e);
  });
  let out = src;
  for (const e of els.reverse()) {
    let tag = out.slice(e.start, e.openEnd);
    for (const a of BIND_ATTRS) tag = setAttr(tag, a, null);
    out = out.slice(0, e.start) + tag + out.slice(e.openEnd);
  }
  return out;
}
/** @param {string} src */
export function stripJs(src) {
  return src.replace(JS_BIND_RE, "");
}

/** @param {string} src @returns {HtmlNode[]} */
export function elementsFrom(src) {
  const from = bodyStart(src),
    /** @type {HtmlNode[]} */
    els = [];
  walk(parseHtml(src), (e) => {
    if (e.start >= from) els.push(e);
  });
  return els;
}
/** @param {string} src @param {HtmlNode[]} els @param {FindLocator} f */
export function findMatches(src, els, f) {
  return els.filter(
    (x) =>
      x.tag === f.tag &&
      (f.text == null || textOf(src, x) === f.text) &&
      (f.textStarts == null || textOf(src, x).startsWith(f.textStarts)) &&
      (f.attr == null || src.slice(x.start, x.openEnd).includes(f.attr)),
  );
}

export const STRONG_ATTRS = [
  "id",
  "data-screen-label",
  "data-testid",
  "aria-label",
  "name",
];
/**
 * The steadiest way to find `e` again. In order: a naming attribute (id, data-screen-label, aria-label, name),
 * its own short text, another attribute, the start of a long text, text and attribute together, an inline style
 * (it moves with layout), and last its position among elements of the same tag.
 */
/** @param {string} src @param {HtmlNode[]} els @param {HtmlNode} e @returns {FindLocator} */
export function locatorFor(src, els, e) {
  const text = textOf(src, e);
  const a = parseAttrs(e.attrsSrc);
  /** @param {string} k */
  const attrOf = (k) => ({ attr: k + '="' + a[k] + '"' });
  const usable = Object.keys(a).filter(
    (k) =>
      a[k] &&
      a[k].length <= 160 &&
      !BIND_ATTRS.includes(k) &&
      k !== "data-fb-key",
  );
  const strong = STRONG_ATTRS.filter((k) => usable.includes(k)).map(attrOf);
  const weak = usable
    .filter((k) => !STRONG_ATTRS.includes(k) && k !== "style")
    .map(attrOf);
  const style = usable.includes("style") ? [attrOf("style")] : [];
  const exact = text && text.length <= 90 ? [{ text }] : [];
  const starts =
    text && text.length > 90 ? [{ textStarts: text.slice(0, 60) }] : [];
  const byText = exact[0] || starts[0];
  /** @type {Array<Pick<FindLocator, "attr" | "text" | "textStarts">>} */
  const tries = [
    ...strong,
    ...exact,
    ...weak,
    ...starts,
    ...(byText ? weak.map((x) => ({ ...byText, ...x })) : []),
    ...style,
  ];
  /** @type {FindLocator | null} */
  let best = null;
  for (const t of tries) {
    const f = /** @type {FindLocator} */ ({ tag: e.tag, ...t }),
      hits = findMatches(src, els, f),
      i = hits.indexOf(e);
    if (i < 0) continue;
    if (!best || hits.length < (best.of ?? Infinity))
      best = { ...f, nth: i + 1, of: hits.length };
    if (hits.length === 1) break;
  }
  if (!best) {
    const same = els.filter((x) => x.tag === e.tag);
    best = { tag: e.tag, nth: same.indexOf(e) + 1, of: same.length };
  }
  return best;
}

/** Rules for every bound element in a tagged board, and the board without its tags. */
/** @param {string} tagged */
export function extractHtmlRules(tagged) {
  const stripped = stripHtml(tagged);
  /** @type {HtmlNode[]} */
  const elsT = [];
  /** @type {HtmlNode[]} */
  const elsS = [];
  walk(parseHtml(tagged), (e) => elsT.push(e));
  walk(parseHtml(stripped), (e) => elsS.push(e));
  if (elsT.length !== elsS.length)
    throw new Error("the element count changed when the tags were removed");
  const from = bodyStart(stripped),
    cand = elsS.filter((e) => e.start >= from),
    /** @type {HtmlBindingRule[]} */
    rules = [];
  elsT.forEach((e, k) => {
    const a = parseAttrs(e.attrsSrc);
    if (!("data-feature" in a)) return;
    const r = /** @type {HtmlBindingRule} */ ({
      find: locatorFor(stripped, cand, elsS[k]),
      feature: a["data-feature"],
    });
    if (a["data-feature-label"]) r.label = decode(a["data-feature-label"]);
    if (a["data-feature-note"]) r.note = decode(a["data-feature-note"]);
    if (a["data-feature-do"]) r.do = a["data-feature-do"];
    rules.push(r);
  });
  return { stripped, rules };
}

/** @param {string} src @param {number} pos */
export function anchorFor(src, pos) {
  for (let k = 16; k <= 480; k += 8) {
    const a = src.slice(Math.max(0, pos - k), pos);
    if (src.indexOf(a) === src.lastIndexOf(a)) return a;
  }
  return src.slice(Math.max(0, pos - 480), pos);
}
/** Rules for the bindings a script writes, and the script without them. */
/** @param {string} tagged */
export function extractJsRules(tagged) {
  const stripped = stripJs(tagged),
    /** @type {Array<{ pos: number; text: string }>} */
    groups = [];
  let shift = 0,
    m;
  JS_BIND_RE.lastIndex = 0;
  while ((m = JS_BIND_RE.exec(tagged))) {
    const pos = m.index - shift;
    shift += m[0].length;
    const last = groups[groups.length - 1];
    if (last && last.pos === pos) last.text += m[0];
    else groups.push({ pos, text: m[0] });
  }
  return {
    stripped,
    rules: groups.map((g) => ({
      after: anchorFor(stripped, g.pos),
      insert: g.text,
    })),
  };
}

/** Applies a board's rules to the design as it is now. Returns the bound copy and a report per rule. */
/** @param {string} src @param {HtmlBindingRule[]} rules @returns {HtmlRuleApplyResult} */
export function applyHtmlRules(src, rules) {
  const els = elementsFrom(src),
    /** @type {import("./types.js").RuleApplyReport<HtmlBindingRule>[]} */
    report = [],
    /** @type {Map<HtmlNode, {el: HtmlNode, tokens: string[], label?: string, note?: string, do?: string, view?: string}>} */
    sets = new Map();
  for (const r of rules) {
    const hits = findMatches(src, els, r.find),
      el = hits[(r.find.nth || 1) - 1];
    report.push({
      rule: r,
      status: !el
        ? "broken"
        : hits.length !== (r.find.of || 1)
          ? "shifted"
          : "ok",
      found: hits.length,
    });
    if (!el) continue;
    const cur = sets.get(el) || { el, tokens: [] };
    cur.tokens.push(r.feature);
    if (r.label) cur.label = r.label;
    if (r.note) cur.note = r.note;
    if (r.do) cur.do = r.do;
    if (r.view) cur.view = r.view;
    sets.set(el, cur);
  }
  let out = src;
  for (const x of [...sets.values()].sort((a, b) => b.el.start - a.el.start)) {
    let tag = out.slice(x.el.start, x.el.openEnd);
    tag = setAttr(tag, "data-feature", x.tokens.join(" "));
    if (x.label) tag = setAttr(tag, "data-feature-label", x.label);
    if (x.note) tag = setAttr(tag, "data-feature-note", x.note);
    if (x.do) tag = setAttr(tag, "data-feature-do", x.do);
    if (x.view) tag = setAttr(tag, "data-feature-view", x.view);
    out = out.slice(0, x.el.start) + tag + out.slice(x.el.openEnd);
  }
  return { out, report };
}
/** @param {string} src @param {ScriptBindingRule[]} rules */
export function applyJsRules(src, rules) {
  /** @type {RuleApplyReport[]} */
  const report = [];
  /** @type {Array<{pos: number, text: string}>} */
  const ins = [];
  for (const r of rules) {
    const i = src.indexOf(r.after),
      j = i < 0 ? -1 : src.lastIndexOf(r.after);
    report.push({
      rule: r,
      status: i < 0 ? "broken" : i !== j ? "shifted" : "ok",
      found: i < 0 ? 0 : i === j ? 1 : 2,
    });
    if (i >= 0) ins.push({ pos: i + r.after.length, text: r.insert });
  }
  let out = src;
  for (const x of ins.sort((a, b) => b.pos - a.pos))
    out = out.slice(0, x.pos) + x.text + out.slice(x.pos);
  return { out, report };
}

/**
 * The screens a board's markup draws inside itself: `<dc-import name="Presets">` draws Presets.dc.html there. What
 * stands in a comment draws nothing.
 * @param {string} src
 * @returns {string[]}
 */
function importedNames(src) {
  /** @type {Set<string>} */
  const out = new Set();
  const tags = src
    .replace(/<!--[\s\S]*?-->/g, "")
    .matchAll(/<dc-import\b((?:[^>"']|"[^"]*"|'[^']*')*)>/g);
  for (const [, attrs] of tags) {
    const a = parseAttrs(attrs);
    const name = (a.name || a.component || "").trim();
    if (name && !/[{}]/.test(name)) out.add(name);
  }
  return [...out];
}

/** The file of a screen drawn by its name, if it is there. @param {string} dir @param {string} name */
const importedFile = (dir, name) =>
  [name + ".dc.html", name + ".html"]
    .map((f) => path.resolve(dir, f))
    .find(
      (f) => f.startsWith(path.resolve(dir) + path.sep) && fs.existsSync(f),
    );

/**
 * Every screen a board draws inside itself, those drawn inside them included: each name with its file, and the names no
 * file answers to. The design runtime looks for all of them beside the board it opened, whichever board names them.
 * @param {string} dir  the folder the board's own file is in
 * @param {string} src
 * @returns {{ files: Map<string, string>, missing: string[] }}
 */
export function embeddedScreens(dir, src) {
  /** @type {Map<string, string>} */
  const files = new Map();
  /** @type {Set<string>} */
  const missing = new Set();
  /** @param {string} html */
  const follow = (html) => {
    for (const name of importedNames(html)) {
      if (files.has(name) || missing.has(name)) continue;
      const file = importedFile(dir, name);
      if (!file) {
        missing.add(name);
        continue;
      }
      files.set(name, file);
      follow(fs.readFileSync(file, "utf8"));
    }
  };
  follow(src);
  return { files, missing: [...missing] };
}

/** Every whole text a board can show, with what the boards inside it show. @param {string} dir @param {string} src */
export function textsShown(dir, src) {
  const out = shownTexts(src);
  for (const file of embeddedScreens(dir, src).files.values())
    for (const t of shownTexts(fs.readFileSync(file, "utf8"))) out.add(t);
  return out;
}

/** @param {LoadedCanvas} c @param {LoadedBoard} b */
export const boardTexts = (c, b) =>
  textsShown(path.dirname(b.path), readBoard(c, b));

/** The canvas's boards that a board shows inside itself. @param {LoadedCanvas} c @param {LoadedBoard} b */
export const boardsInside = (c, b) =>
  b.image || b.missing
    ? []
    : importedNames(readBoard(c, b)).flatMap((name) => {
        const file = importedFile(path.dirname(b.path), name);
        return c.boards.filter((o) => o.path === file && o !== b);
      });

/** A board's HTML as the tool reads it: the file itself, or for a screenshot the page made from its regions. */
/** @param {LoadedCanvas} c @param {LoadedBoard} b */
export function readBoard(c, b) {
  if (!b.image) return fs.readFileSync(b.path, "utf8");
  /** @param {string | number} t */
  const esc = (t) =>
    String(t)
      .replace(/&/g, "&amp;")
      .replace(/"/g, "&quot;")
      .replace(/</g, "&lt;");
  const regions = (b.regions || [])
    .map(
      (r) =>
        `<div data-region="${esc(r.id)}" aria-label="${esc(r.label || r.id)}" style="position:absolute;left:${+r.x}px;top:${+r.y}px;width:${+r.w}px;height:${+r.h}px"></div>`,
    )
    .join("\n");
  return `<!doctype html><html><head><title>${esc(b.title)}</title></head><body style="margin:0"><div style="position:relative;width:${b.w}px;height:${b.h}px"><img src="img/${esc(c.id)}/${esc(encodeURIComponent(b.file))}" alt="${esc(b.title)}" style="display:block;width:100%;height:100%">\n${regions}\n</div></body></html>`;
}
/** @param {LoadedCanvas} canvas @param {string} absPath @param {BindingContext | null | undefined} ctx @param {string | null} [raw] */
export function boundSource(canvas, absPath, ctx, raw = null) {
  const src = raw != null ? raw : fs.readFileSync(absPath, "utf8");
  if (!ctx || !ctx.rules || !ctx.rules.length) return src;
  const file = path.relative(canvas.dir, absPath).split(path.sep).join("/");
  const all = ctx.rules.filter(
    (r) => r.canvas === canvas.id && r.file === file,
  );
  // Text rules bind what the board renders; here they are only checked: their text must still be in the file.
  if (ctx.report && !/\.js$/i.test(absPath)) {
    const live = all.filter(isLiveBindingRule);
    const shown = live.length
      ? textsShown(path.dirname(absPath), src)
      : new Set();
    for (const r of live) {
      const found = shown.has(liveNorm(r.live.text)) ? 1 : 0;
      ctx.report.push({
        canvas: canvas.id,
        file,
        status: found ? "ok" : "broken",
        found,
        feature: r.feature,
        label: r.label || r.live.text,
      });
    }
  }
  const rules = all.filter((r) => !isLiveBindingRule(r));
  if (!rules.length) return src;
  const res = /\.js$/i.test(absPath)
    ? applyJsRules(src, /** @type {ScriptBindingRule[]} */ (rules))
    : applyHtmlRules(src, /** @type {HtmlBindingRule[]} */ (rules));
  const report = ctx.report;
  if (report)
    res.report.forEach((x) =>
      report.push({
        canvas: canvas.id,
        file,
        status: x.status,
        found: x.found,
        feature:
          ("feature" in x.rule && x.rule.feature) ||
          (("insert" in x.rule ? x.rule.insert : "").match(
            /data-feature['"]?\s*[=,]\s*['"]([^'"]*)/,
          ) || [])[1] ||
          "",
        label:
          ("label" in x.rule && x.rule.label) ||
          (("insert" in x.rule ? x.rule.insert : "").match(
            /data-feature-label['"]?\s*[=,]\s*['"]([^'"]*)/,
          ) || [])[1] ||
          ("find" in x.rule && (x.rule.find.text || x.rule.find.textStarts)) ||
          "",
      }),
    );
  return res.out;
}

/** bindings.json as a whole: { rules, variants: { names: { <variant>: "<title>" }, chosen: { <feature>: { chosen, rejected, why, at } } } }. */
/** @param {import("./types.js").WorkspaceConfig} cfg @returns {BindingFile} */
export function readBindings(cfg) {
  const f = rel(cfg, cfg.rules || "bindings.json");
  /** @type {Partial<BindingFile>} */
  const all = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : {};
  all.rules = all.rules || [];
  all.variants = { names: {}, chosen: {}, ...(all.variants || {}) };
  return /** @type {BindingFile} */ (all);
}
/** @param {import("./types.js").WorkspaceConfig} cfg @param {BindingFile} all */
export function writeBindings(cfg, all) {
  const v = all.variants || {};
  /** @type {Partial<BindingFile>} */
  const out = { ...all };
  if (!Object.keys(v.names || {}).length && !Object.keys(v.chosen || {}).length)
    delete out.variants;
  fs.mkdirSync(path.dirname(rel(cfg, cfg.rules || "bindings.json")), {
    recursive: true,
  });
  fs.writeFileSync(
    rel(cfg, cfg.rules || "bindings.json"),
    JSON.stringify(out, null, 1) + "\n",
  );
}
/** The feature tokens a rule binds: its `feature`, or the data-feature text inside a script rule's insert. */
/** @param {BindingRule} r @returns {FeatureToken[]} */
export function ruleTokens(r) {
  if ("find" in r || "live" in r) return parseTokens(r.feature);
  const m = /data-feature(['"]?\s*[=,]\s*['"])([^'"]*)/.exec(r.insert || "");
  return m ? parseTokens(m[2]) : [];
}
/** @param {BindingRule} r @param {FeatureToken[]} toks */
export function setRuleTokens(r, toks) {
  if ("find" in r || "live" in r) {
    r.feature = toks.map(tokenString).join(" ");
    return;
  }
  const m = /data-feature(['"]?\s*[=,]\s*['"])([^'"]*)/.exec(r.insert || "");
  if (m)
    r.insert = r.insert.replace(
      m[0],
      "data-feature" + m[1] + toks.map(tokenString).join(" "),
    );
}

/** @param {import("./types.js").WorkspaceConfig} cfg @returns {BindingRule[] | null} */
export function loadRules(cfg) {
  if (!cfg.rules) return null;
  const f = rel(cfg, cfg.rules);
  if (!fs.existsSync(f)) return [];
  /** @type {{rules?: BindingRule[]}} */
  const data = JSON.parse(fs.readFileSync(f, "utf8"));
  return data.rules || [];
}

/** @param {BindingRule} rule @returns {rule is StoredHtmlBindingRule} */
export function isHtmlBindingRule(rule) {
  return "find" in rule;
}
/** @param {BindingRule} rule @returns {rule is import("./types.js").LiveBindingRule} */
export function isLiveBindingRule(rule) {
  return "live" in rule && !!rule.live && typeof rule.live.text === "string";
}

/** Turns the tags in a design's files into rules, and leaves the files exactly as the design had them. */
/** @param {import("./types.js").WorkspaceConfig} cfg @param {{write?: boolean}} [options] @returns {ExtractResult} */
export function extract(cfg, { write = false } = {}) {
  /** @type {BindingRule[]} */
  const out = [];
  /** @type {ExtractedFile[]} */
  const files = [];
  for (const c of (cfg.canvases || []).map((x) => loadCanvas(cfg, x))) {
    const seen = new Set();
    /** @param {string} absPath */
    const take = (absPath) => {
      if (seen.has(absPath) || !fs.existsSync(absPath)) return;
      seen.add(absPath);
      const tagged = fs.readFileSync(absPath, "utf8");
      if (!/data-feature/.test(tagged)) return;
      const file = path.relative(c.dir, absPath).split(path.sep).join("/");
      const res = /\.js$/i.test(absPath)
        ? extractJsRules(tagged)
        : extractHtmlRules(tagged);
      res.rules.forEach((r) => out.push({ canvas: c.id, file, ...r }));
      files.push({
        path: absPath,
        stripped: res.stripped,
        rules: res.rules.length,
      });
    };
    for (const b of c.boards) {
      if (b.missing) continue;
      take(b.path);
      if (c.kind === "html")
        for (const a of localAssets(
          fs.readFileSync(b.path, "utf8"),
          path.dirname(b.path),
        ))
          if (a.kind === "js") take(a.path);
    }
  }
  if (write) for (const f of files) fs.writeFileSync(f.path, f.stripped);
  return { rules: out, files };
}
