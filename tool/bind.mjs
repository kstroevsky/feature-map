#!/usr/bin/env node
// feature-bind: bind design elements to product features, check the bindings,
// and build a feature-map page that shows each feature on the design itself.
// Plain Node (18+), no dependencies. Run `node bind.mjs help` for usage.

import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import crypto from "node:crypto";
import os from "node:os";

/** This tool's version. A project keeps its own copy in tools/feature-bind; `upgrade` replaces it with a newer one. */
export const VERSION = "0.9.0";

const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]);
const RAW = new Set(["script", "style", "textarea", "title"]);
const ATTR_RE = /([^\s=\/>"']+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>"']+)))?/g;
const TAG_RE = /<!--[\s\S]*?-->|<\/([a-zA-Z][\w:-]*)\s*>|<([a-zA-Z][\w:-]*)((?:\s+[^\s=\/>"']+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>"']+))?)*)\s*(\/?)>/g;

// ---------- ids ----------

/** Feature id from its name: parentheses dropped, lowercase, hyphens. "Mark a moment (⚑, M)" -> "mark-a-moment". */
export function slug(name) {
  return String(name).replace(/\s*\([^)]*\)/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

/**
 * "export:2 audit-log export:1~compact" -> [{ id: "export", step: 2 }, { id: "audit-log", step: null },
 * { id: "export", step: 1, variant: "compact" }]. A variant names one of several ways a feature is drawn.
 */
export function parseTokens(value) {
  return String(value || "").split(/\s+/).filter(Boolean).map((t) => {
    const [head, variant] = t.split("~");
    const [id, step] = head.split(":");
    const o = { id, step: step && /^\d+$/.test(step) ? Number(step) : null };
    if (variant) o.variant = variant;
    return o;
  });
}
export function tokenString(t) { return t.id + (t.step != null ? ":" + t.step : "") + (t.variant ? "~" + t.variant : ""); }
const sameSlot = (a, b) => a.id === b.id && (a.variant || "") === (b.variant || "");

// ---------- a forgiving HTML scanner (enough for design files; not a full parser) ----------

export function parseAttrs(src) {
  const out = {};
  if (!src) return out;
  ATTR_RE.lastIndex = 0;
  let m;
  while ((m = ATTR_RE.exec(src))) out[m[1].toLowerCase()] = m[2] ?? m[3] ?? m[4] ?? "";
  return out;
}

export function parseHtml(src) {
  const root = { tag: "#root", start: 0, openEnd: 0, closeStart: src.length, end: src.length, children: [], parent: null, attrsSrc: "" };
  const stack = [root];
  const lower = src.toLowerCase();
  TAG_RE.lastIndex = 0;
  let m;
  while ((m = TAG_RE.exec(src))) {
    if (m[0].startsWith("<!--")) continue;
    if (m[1]) {
      const name = m[1].toLowerCase();
      for (let i = stack.length - 1; i > 0; i--) {
        if (stack[i].tag !== name) continue;
        while (stack.length > i + 1) { const inner = stack.pop(); inner.closeStart = inner.end = m.index; }
        const el = stack.pop(); el.closeStart = m.index; el.end = TAG_RE.lastIndex;
        break;
      }
      continue;
    }
    const name = m[2].toLowerCase();
    const parent = stack[stack.length - 1];
    const el = { tag: name, start: m.index, openEnd: TAG_RE.lastIndex, attrsSrc: m[3] || "", children: [], parent };
    parent.children.push(el);
    if (m[4] || VOID.has(name)) { el.closeStart = el.end = el.openEnd; continue; }
    if (RAW.has(name)) {
      const close = lower.indexOf("</" + name, el.openEnd);
      el.closeStart = close < 0 ? src.length : close;
      el.end = close < 0 ? src.length : src.indexOf(">", close) + 1;
      TAG_RE.lastIndex = el.end;
      continue;
    }
    stack.push(el);
  }
  while (stack.length > 1) { const el = stack.pop(); el.closeStart = el.end = src.length; }
  return root;
}

function walk(node, fn) { for (const c of node.children) { fn(c); walk(c, fn); } }

function decode(s) {
  return s.replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d));
}

export function textOf(src, el) {
  if (RAW.has(el.tag) && el.tag !== "textarea") return "";
  let inner = src.slice(el.openEnd, el.closeStart);
  inner = inner.replace(/<(script|style)\b[\s\S]*?<\/\1\s*>/gi, " ").replace(/<[^>]*>/g, " ");
  return decode(inner).replace(/\{\{[^}]*\}\}/g, "…").replace(/\s+/g, " ").trim();
}

export function labelOf(src, el) {
  const a = parseAttrs(el.attrsSrc);
  const raw = a["data-feature-label"] || a["aria-label"] || textOf(src, el) || a.placeholder || a.title || "<" + el.tag + ">";
  const t = raw.replace(/\{\{[^}]*\}\}/g, "…").replace(/\s+/g, " ").trim();
  return t.length > 72 ? t.slice(0, 71).trimEnd() + "…" : t;
}

function innermostAt(root, i) {
  let node = root;
  for (;;) {
    const next = node.children.find((c) => c.openEnd <= i && i < c.closeStart);
    if (!next) return node;
    node = next;
  }
}

function bodyStart(src) {
  const i = src.search(/<x-dc[\s>]/i);
  if (i >= 0) return i;
  const b = src.search(/<body[\s>]/i);
  return b >= 0 ? b : 0;
}

/** Elements in a file that carry data-feature, in document order. */
export function boundElements(src) {
  const root = parseHtml(src);
  const out = [];
  walk(root, (el) => {
    const a = parseAttrs(el.attrsSrc);
    if (!("data-feature" in a)) return;
    out.push({ el, tokens: parseTokens(a["data-feature"]), label: labelOf(src, el), note: a["data-feature-note"] || "", do: a["data-feature-do"] || "", view: a["data-feature-view"] || "", tag: el.tag });
  });
  return out;
}

// ---------- bindings inside scripts (for screens a script renders) ----------

const JS_ATTR_RE = /data-feature="([^"$`<>]*)"/g;
const JS_SET_RE = /([\w$.]+)\.setAttribute\(\s*(['"])data-feature\2\s*,\s*(['"])([^'"]*)\3\s*\)/g;

/**
 * Bindings a script writes into the DOM: `data-feature="…"` inside a template string, or
 * `el.setAttribute('data-feature', '…')`. Put data-feature-label (and -do, -note) right after it.
 */
export function scriptBindings(src) {
  const out = [];
  const near = (from, name) => {
    const tail = src.slice(from, from + 400);
    const stop = tail.search(/data-feature=|setAttribute\(\s*['"]data-feature['"]/);
    const scope = stop > 0 ? tail.slice(0, stop) : tail;
    const m = scope.match(new RegExp("data-feature-" + name + "=\"([^\"]*)\"")) || scope.match(new RegExp("setAttribute\\(\\s*['\"]data-feature-" + name + "['\"]\\s*,\\s*['\"]([^'\"]*)['\"]"));
    return m ? m[1] : "";
  };
  let m;
  JS_ATTR_RE.lastIndex = 0;
  while ((m = JS_ATTR_RE.exec(src))) {
    const lt = src.lastIndexOf("<", m.index);
    const tag = (lt >= 0 && /^<([a-zA-Z][\w-]*)/.exec(src.slice(lt, lt + 40))?.[1]) || "element";
    const end = m.index + m[0].length;
    out.push({ pos: end, kind: "attr", tokens: parseTokens(m[1]), tag: tag.toLowerCase(), label: near(end, "label") || "<" + tag.toLowerCase() + ">", note: near(end, "note"), do: near(end, "do") });
  }
  JS_SET_RE.lastIndex = 0;
  while ((m = JS_SET_RE.exec(src))) {
    const end = m.index + m[0].length;
    out.push({ pos: end, kind: "set", target: m[1], tokens: parseTokens(m[4]), tag: "element", label: near(end, "label") || "<element>", note: near(end, "note"), do: near(end, "do") });
  }
  return out.sort((a, b) => a.pos - b.pos);
}

/** Copy of a script with data-fb-key added next to each binding, numbered from `first`. */
export function scriptWithKeys(src, list, first) {
  let out = src;
  list.map((b, i) => ({ b, key: first + i })).reverse().forEach(({ b, key }) => {
    const add = b.kind === "attr" ? ' data-fb-key="' + key + '"' : "," + b.target + ".setAttribute('data-fb-key','" + key + "')";
    out = out.slice(0, b.pos) + add + out.slice(b.pos);
  });
  return out;
}

const isLocalRef = (u) => !!u && !/^(?:[a-z][a-z0-9+.-]*:)?\/\//i.test(u) && !/^(data|blob|javascript):/i.test(u) && !u.startsWith("#");

/** Local stylesheets and scripts a plain HTML board loads, in document order. */
function localAssets(src, dir) {
  const out = [];
  walk(parseHtml(src), (el) => {
    const a = parseAttrs(el.attrsSrc);
    if (el.tag === "link" && /\bstylesheet\b/i.test(a.rel || "") && isLocalRef(a.href)) out.push({ el, kind: "css", path: path.resolve(dir, decodeURI(a.href)) });
    if (el.tag === "script" && isLocalRef(a.src)) out.push({ el, kind: "js", path: path.resolve(dir, decodeURI(a.src)) });
  });
  return out;
}

/**
 * Everything bound on one board, and (with build) the self-contained HTML the viewer renders:
 * data-fb-key on each binding, and for plain HTML boards the local CSS and JS inlined.
 */
export function collectBoard(canvas, board, { build = false, ctx = null, src: override = null } = {}) {
  const src = override != null ? override : boundSource(canvas, board.path, ctx, board.image ? readBoard(canvas, board) : null);
  const records = boundElements(src).map((x) => ({ tokens: x.tokens, label: x.label, note: x.note, do: x.do, view: x.view, tag: x.tag, sig: elementPrint(src, x.el) }));
  const scripts = [];
  if (canvas.kind === "html") {
    for (const asset of localAssets(src, path.dirname(board.path))) {
      if (asset.kind !== "js" || !fs.existsSync(asset.path)) continue;
      const js = boundSource(canvas, asset.path, ctx);
      const list = scriptBindings(js);
      scripts.push({ path: asset.path, js, list, first: records.length });
      list.forEach((b) => records.push({ tokens: b.tokens, label: b.label, note: b.note, do: b.do, tag: b.tag, sig: shortHash(b.tag + "\u0001" + b.label) }));
    }
  }
  if (!build) return { records };
  let html = withKeys(src);
  if (canvas.kind === "html") {
    const assets = localAssets(html, path.dirname(board.path));
    for (const asset of assets.reverse()) {
      if (!fs.existsSync(asset.path)) throw new Error(`${board.file}: missing ${path.relative(process.cwd(), asset.path)}`);
      let body;
      if (asset.kind === "css") body = "<style>\n" + fs.readFileSync(asset.path, "utf8") + "\n</style>";
      else {
        const s = scripts.find((x) => x.path === asset.path);
        const js = s ? scriptWithKeys(s.js, s.list, s.first) : fs.readFileSync(asset.path, "utf8");
        body = "<script>\n" + js.replace(/<\/script/gi, "<\\/script") + "\n</script>";
      }
      html = html.slice(0, asset.el.start) + body + html.slice(asset.el.end);
    }
  }
  return { records, html };
}

// ---------- tagging ----------

function setAttr(startTag, name, value) {
  const esc = String(value).replace(/&/g, "&amp;").replace(/"/g, "&quot;");
  const re = new RegExp("\\s" + name + "\\s*=\\s*(\"[^\"]*\"|'[^']*'|[^\\s>]+)");
  if (re.test(startTag)) return value === null ? startTag.replace(re, "") : startTag.replace(re, " " + name + '="' + esc + '"');
  if (value === null) return startTag;
  return startTag.replace(/^<([a-zA-Z][\w:-]*)/, "<$1 " + name + '="' + esc + '"');
}

function findTarget(src, opts) {
  const root = parseHtml(src);
  const from = bodyStart(src);
  const nth = Math.max(1, Number(opts.nth || 1));
  let el = null;
  if (opts.attr) {
    const hits = [];
    walk(root, (e) => { if (e.start >= from && src.slice(e.start, e.openEnd).includes(opts.attr)) hits.push(e); });
    el = hits[nth - 1] || null;
    if (!el) throw new Error(`no start tag contains ${JSON.stringify(opts.attr)} (found ${hits.length}, wanted #${nth})`);
  } else if (opts.text) {
    let i = from, seen = 0;
    for (;;) {
      i = src.indexOf(opts.text, i);
      if (i < 0) throw new Error(`text ${JSON.stringify(opts.text)} not found (wanted #${nth})`);
      const e = innermostAt(root, i);
      // skip hits inside a start tag (the element's own or a child's), a script or a style
      const inTag = (e.tag !== "#root" && i < e.openEnd) || e.children.some((c) => c.start <= i && i < c.openEnd);
      if (!inTag && !(RAW.has(e.tag) && e.tag !== "textarea") && ++seen === nth) { el = e; break; }
      i += opts.text.length;
    }
  } else throw new Error("give --attr or --text to pick the element");
  for (let k = 0; k < Number(opts.up || 0); k++) { if (!el.parent || el.parent.tag === "#root") break; el = el.parent; }
  if (el.tag === "#root") throw new Error("matched outside any element");
  return el;
}

export function tagSource(src, opts, tokens) {
  const el = findTarget(src, opts);
  const a = parseAttrs(el.attrsSrc);
  let list = parseTokens(a["data-feature"]);
  for (const t of parseTokens(tokens.join(" "))) { list = list.filter((x) => !sameSlot(x, t)); list.push(t); }
  let tag = src.slice(el.start, el.openEnd);
  tag = setAttr(tag, "data-feature", list.map(tokenString).join(" "));
  if (opts.label) tag = setAttr(tag, "data-feature-label", opts.label);
  if (opts.note) tag = setAttr(tag, "data-feature-note", opts.note);
  if (opts.do) tag = setAttr(tag, "data-feature-do", opts.do);
  const out = src.slice(0, el.start) + tag + src.slice(el.openEnd);
  return { out, el, label: labelOf(out, parseFirstAt(out, el.start)) };
}

function parseFirstAt(src, start) {
  let found = null;
  walk(parseHtml(src), (e) => { if (!found && e.start === start) found = e; });
  return found;
}

export function untagSource(src, featureId) {
  const hits = boundElements(src).filter((b) => b.tokens.some((t) => t.id === featureId));
  let out = src;
  for (const b of hits.reverse()) {
    const rest = b.tokens.filter((t) => t.id !== featureId).map((t) => t.id + (t.step != null ? ":" + t.step : "")).join(" ");
    let tag = out.slice(b.el.start, b.el.openEnd);
    tag = setAttr(tag, "data-feature", rest || null);
    if (!rest) { tag = setAttr(tag, "data-feature-label", null); tag = setAttr(tag, "data-feature-note", null); }
    out = out.slice(0, b.el.start) + tag + out.slice(b.el.openEnd);
  }
  return { out, count: hits.length };
}

// ---------- binding rules: bindings kept beside the design files, not inside them ----------
//
// A rule finds one element again in whatever the design currently holds, and binds it:
//   HTML: { canvas, file, find: { tag, text | textStarts, attr?, nth, of }, feature: "export:2", label?, note?, do? }
//   script: { canvas, file, after: "<code right before the spot>", insert: " data-feature=\"…\"" }
// `of` is how many elements matched when the rule was made; a different count later means the
// design changed around it ("shifted"), and no match means the binding is lost ("broken").

const BIND_ATTRS = ["data-feature", "data-feature-label", "data-feature-note", "data-feature-do"];
const JS_BIND_RE = / ?data-feature(?:-[a-z]+)?="[^"]*"| ?[\w$.]+\.setAttribute\((['"])data-feature(?:-[a-z]+)?\1\s*,\s*(['"])[^'"]*\2\);?/g;

/** A board without binding attributes: exactly what the design contains. */
export function stripHtml(src) {
  const els = [];
  walk(parseHtml(src), (e) => { if (/\sdata-feature/i.test(e.attrsSrc)) els.push(e); });
  let out = src;
  for (const e of els.reverse()) {
    let tag = out.slice(e.start, e.openEnd);
    for (const a of BIND_ATTRS) tag = setAttr(tag, a, null);
    out = out.slice(0, e.start) + tag + out.slice(e.openEnd);
  }
  return out;
}
export function stripJs(src) { return src.replace(JS_BIND_RE, ""); }

function elementsFrom(src) {
  const from = bodyStart(src), els = [];
  walk(parseHtml(src), (e) => { if (e.start >= from) els.push(e); });
  return els;
}
function findMatches(src, els, f) {
  return els.filter((x) => x.tag === f.tag
    && (f.text == null || textOf(src, x) === f.text)
    && (f.textStarts == null || textOf(src, x).startsWith(f.textStarts))
    && (f.attr == null || src.slice(x.start, x.openEnd).includes(f.attr)));
}

const STRONG_ATTRS = ["id", "data-screen-label", "data-testid", "aria-label", "name"];
/**
 * The steadiest way to find `e` again. In order: a naming attribute (id, data-screen-label, aria-label, name),
 * its own short text, another attribute, the start of a long text, text and attribute together, an inline style
 * (it moves with layout), and last its position among elements of the same tag.
 */
export function locatorFor(src, els, e) {
  const text = textOf(src, e);
  const a = parseAttrs(e.attrsSrc);
  const attrOf = (k) => ({ attr: k + '="' + a[k] + '"' });
  const usable = Object.keys(a).filter((k) => a[k] && a[k].length <= 160 && !BIND_ATTRS.includes(k) && k !== "data-fb-key");
  const strong = STRONG_ATTRS.filter((k) => usable.includes(k)).map(attrOf);
  const weak = usable.filter((k) => !STRONG_ATTRS.includes(k) && k !== "style").map(attrOf);
  const style = usable.includes("style") ? [attrOf("style")] : [];
  const exact = text && text.length <= 90 ? [{ text }] : [];
  const starts = text && text.length > 90 ? [{ textStarts: text.slice(0, 60) }] : [];
  const byText = exact[0] || starts[0];
  const tries = [...strong, ...exact, ...weak, ...starts, ...(byText ? weak.map((x) => ({ ...byText, ...x })) : []), ...style];
  let best = null;
  for (const t of tries) {
    const f = { tag: e.tag, ...t }, hits = findMatches(src, els, f), i = hits.indexOf(e);
    if (i < 0) continue;
    if (!best || hits.length < best.of) best = { ...f, nth: i + 1, of: hits.length };
    if (hits.length === 1) break;
  }
  if (!best) { const same = els.filter((x) => x.tag === e.tag); best = { tag: e.tag, nth: same.indexOf(e) + 1, of: same.length }; }
  return best;
}

/** Rules for every bound element in a tagged board, and the board without its tags. */
export function extractHtmlRules(tagged) {
  const stripped = stripHtml(tagged);
  const elsT = [], elsS = [];
  walk(parseHtml(tagged), (e) => elsT.push(e));
  walk(parseHtml(stripped), (e) => elsS.push(e));
  if (elsT.length !== elsS.length) throw new Error("the element count changed when the tags were removed");
  const from = bodyStart(stripped), cand = elsS.filter((e) => e.start >= from), rules = [];
  elsT.forEach((e, k) => {
    const a = parseAttrs(e.attrsSrc);
    if (!("data-feature" in a)) return;
    const r = { find: locatorFor(stripped, cand, elsS[k]), feature: a["data-feature"] };
    if (a["data-feature-label"]) r.label = decode(a["data-feature-label"]);
    if (a["data-feature-note"]) r.note = decode(a["data-feature-note"]);
    if (a["data-feature-do"]) r.do = a["data-feature-do"];
    rules.push(r);
  });
  return { stripped, rules };
}

function anchorFor(src, pos) {
  for (let k = 16; k <= 480; k += 8) {
    const a = src.slice(Math.max(0, pos - k), pos);
    if (src.indexOf(a) === src.lastIndexOf(a)) return a;
  }
  return src.slice(Math.max(0, pos - 480), pos);
}
/** Rules for the bindings a script writes, and the script without them. */
export function extractJsRules(tagged) {
  const stripped = stripJs(tagged), groups = [];
  let shift = 0, m;
  JS_BIND_RE.lastIndex = 0;
  while ((m = JS_BIND_RE.exec(tagged))) {
    const pos = m.index - shift;
    shift += m[0].length;
    const last = groups[groups.length - 1];
    if (last && last.pos === pos) last.text += m[0]; else groups.push({ pos, text: m[0] });
  }
  return { stripped, rules: groups.map((g) => ({ after: anchorFor(stripped, g.pos), insert: g.text })) };
}

/** Applies a board's rules to the design as it is now. Returns the bound copy and a report per rule. */
export function applyHtmlRules(src, rules) {
  const els = elementsFrom(src), report = [], sets = new Map();
  for (const r of rules) {
    const hits = findMatches(src, els, r.find), el = hits[(r.find.nth || 1) - 1];
    report.push({ rule: r, status: !el ? "broken" : hits.length !== (r.find.of || 1) ? "shifted" : "ok", found: hits.length });
    if (!el) continue;
    const cur = sets.get(el) || { el, tokens: [] };
    cur.tokens.push(r.feature);
    for (const k of ["label", "note", "do", "view"]) if (r[k]) cur[k] = r[k];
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
export function applyJsRules(src, rules) {
  const report = [], ins = [];
  for (const r of rules) {
    const i = src.indexOf(r.after), j = i < 0 ? -1 : src.lastIndexOf(r.after);
    report.push({ rule: r, status: i < 0 ? "broken" : i !== j ? "shifted" : "ok", found: i < 0 ? 0 : i === j ? 1 : 2 });
    if (i >= 0) ins.push({ pos: i + r.after.length, text: r.insert });
  }
  let out = src;
  for (const x of ins.sort((a, b) => b.pos - a.pos)) out = out.slice(0, x.pos) + x.text + out.slice(x.pos);
  return { out, report };
}

/** A design file as the viewer should see it: the file on disk with its rules applied. */
/** A board's HTML as the tool reads it: the file itself, or for a screenshot the page made from its regions. */
export function readBoard(c, b) {
  if (!b.image) return fs.readFileSync(b.path, "utf8");
  const esc = (t) => String(t).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
  const regions = (b.regions || []).map((r) => `<div data-region="${esc(r.id)}" aria-label="${esc(r.label || r.id)}" style="position:absolute;left:${+r.x}px;top:${+r.y}px;width:${+r.w}px;height:${+r.h}px"></div>`).join("\n");
  return `<!doctype html><html><head><title>${esc(b.title)}</title></head><body style="margin:0"><div style="position:relative;width:${b.w}px;height:${b.h}px"><img src="img/${esc(c.id)}/${esc(encodeURIComponent(b.file))}" alt="${esc(b.title)}" style="display:block;width:100%;height:100%">\n${regions}\n</div></body></html>`;
}
function boundSource(canvas, absPath, ctx, raw = null) {
  const src = raw != null ? raw : fs.readFileSync(absPath, "utf8");
  if (!ctx || !ctx.rules || !ctx.rules.length) return src;
  const file = path.relative(canvas.dir, absPath).split(path.sep).join("/");
  const rules = ctx.rules.filter((r) => r.canvas === canvas.id && r.file === file);
  if (!rules.length) return src;
  const res = /\.js$/i.test(absPath) ? applyJsRules(src, rules) : applyHtmlRules(src, rules);
  if (ctx.report) res.report.forEach((x) => ctx.report.push({ canvas: canvas.id, file, status: x.status, found: x.found, feature: x.rule.feature || ((x.rule.insert || "").match(/data-feature['"]?\s*[=,]\s*['"]([^'"]*)/) || [])[1] || "", label: x.rule.label || ((x.rule.insert || "").match(/data-feature-label['"]?\s*[=,]\s*['"]([^'"]*)/) || [])[1] || (x.rule.find && (x.rule.find.text || x.rule.find.textStarts)) || "" }));
  return res.out;
}

/** bindings.json as a whole: { rules, variants: { names: { <variant>: "<title>" }, chosen: { <feature>: { chosen, rejected, why, at } } } }. */
function readBindings(cfg) {
  const f = rel(cfg, cfg.rules || "bindings.json");
  const all = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : {};
  all.rules = all.rules || [];
  all.variants = { names: {}, chosen: {}, ...(all.variants || {}) };
  return all;
}
function writeBindings(cfg, all) {
  const v = all.variants || {};
  const out = { ...all };
  if (!Object.keys(v.names || {}).length && !Object.keys(v.chosen || {}).length) delete out.variants;
  fs.mkdirSync(path.dirname(rel(cfg, cfg.rules || "bindings.json")), { recursive: true });
  fs.writeFileSync(rel(cfg, cfg.rules || "bindings.json"), JSON.stringify(out, null, 1) + "\n");
}
/** The feature tokens a rule binds: its `feature`, or the data-feature text inside a script rule's insert. */
function ruleTokens(r) {
  if (r.find) return parseTokens(r.feature);
  const m = /data-feature(['"]?\s*[=,]\s*['"])([^'"]*)/.exec(r.insert || "");
  return m ? parseTokens(m[2]) : [];
}
function setRuleTokens(r, toks) {
  if (r.find) { r.feature = toks.map(tokenString).join(" "); return; }
  const m = /data-feature(['"]?\s*[=,]\s*['"])([^'"]*)/.exec(r.insert || "");
  if (m) r.insert = r.insert.replace(m[0], "data-feature" + m[1] + toks.map(tokenString).join(" "));
}

function loadRules(cfg) {
  if (!cfg.rules) return null;
  const f = rel(cfg, cfg.rules);
  return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")).rules || [] : [];
}

/** Turns the tags in a design's files into rules, and leaves the files exactly as the design had them. */
export function extract(cfg, { write = false } = {}) {
  const out = [], files = [];
  for (const c of (cfg.canvases || []).map((x) => loadCanvas(cfg, x))) {
    const seen = new Set();
    const take = (absPath) => {
      if (seen.has(absPath) || !fs.existsSync(absPath)) return;
      seen.add(absPath);
      const tagged = fs.readFileSync(absPath, "utf8");
      if (!/data-feature/.test(tagged)) return;
      const file = path.relative(c.dir, absPath).split(path.sep).join("/");
      const res = /\.js$/i.test(absPath) ? extractJsRules(tagged) : extractHtmlRules(tagged);
      res.rules.forEach((r) => out.push({ canvas: c.id, file, ...r }));
      files.push({ path: absPath, stripped: res.stripped, rules: res.rules.length });
    };
    for (const b of c.boards) { if (b.missing) continue;
      take(b.path);
      if (c.kind === "html") for (const a of localAssets(fs.readFileSync(b.path, "utf8"), path.dirname(b.path))) if (a.kind === "js") take(a.path);
    }
  }
  if (write) for (const f of files) fs.writeFileSync(f.path, f.stripped);
  return { rules: out, files };
}

// ---------- project config ----------

function loadConfig(file) {
  const full = path.resolve(file);
  const cfg = JSON.parse(fs.readFileSync(full, "utf8"));
  cfg.__dir = path.dirname(full);
  cfg.__file = full;
  return cfg;
}
const rel = (cfg, p) => path.resolve(cfg.__dir, p);
/** Runs a small settings script ("window.NAME = …") and returns window[NAME]. */
function readWindow(file, name) {
  const ctx = { window: {} };
  vm.runInNewContext(fs.readFileSync(file, "utf8"), ctx, { filename: file });
  return ctx.window[name];
}

export function loadFeatures(cfg) {
  const file = rel(cfg, cfg.features.file);
  const src = fs.readFileSync(file, "utf8");
  let rows;
  if (file.endsWith(".json")) rows = JSON.parse(src);
  else {
    const ctx = { window: {} };
    vm.runInNewContext(src, ctx, { filename: file });
    rows = ctx.window[cfg.features.global || "FEATURES"];
  }
  if (!Array.isArray(rows)) throw new Error(`${file} did not define an array`);
  const col = cfg.features.columns || {};
  // Array.from: a list read from a script comes from the sandbox's realm; the result is always an ordinary array.
  const list = Array.from(rows).map((r, i) => {
    // Array rows read their fields through config columns; object rows by name (with common alternatives).
    const pick = (k, alts, d) => {
      if (Array.isArray(r)) return col[k] != null && r[col[k]] != null ? r[col[k]] : d;
      for (const a of [k, ...alts]) if (r[a] != null) return r[a];
      return d;
    };
    const name = pick("name", ["title"], "");
    // A given id (a checklist code, say) wins; otherwise the id is made from the name. Either way: a–z, 0–9, hyphens.
    const given = Array.isArray(r) ? (col.id != null ? r[col.id] : null) : r.id;
    return { i, id: slug(given || "") || slug(name), name, area: pick("area", [], ""), phase: String(pick("phase", [], "-")),
      desc: pick("desc", ["description"], ""), inferred: !!pick("inferred", [], 0), status: pick("proto", ["status"], "none"),
      note: pick("pnote", ["note"], ""), src: pick("src", ["source", "sources"], ""),
      // A quality (performance, say) has no element to show; it is not counted as missing from the design.
      quality: !!pick("quality", [], 0), retired: pick("retired", [], "") || undefined };
  });
  const seen = new Map();
  for (const f of list) {
    if (!f.id) throw new Error(f.name ? `feature #${f.i + 1} (“${f.name.slice(0, 60)}”) has no id: its name has no Latin letters or digits to make one from, so give the row an "id" (a code such as APP-01 works)` : `feature #${f.i + 1} has no name`);
    if (seen.has(f.id)) throw new Error(`two features share the id "${f.id}": "${seen.get(f.id)}" and "${f.name}". Rename one.`);
    seen.set(f.id, f.name);
  }
  return list;
}

export function loadCanvas(cfg, c) {
  const dir = rel(cfg, c.dir);
  let boards;
  const cj = path.join(dir, c.canvas || "canvas.json");
  const explicit = Array.isArray(c.boards) && c.boards.length && typeof c.boards[0] === "object";
  if (c.kind === "images") {
    // Screenshots: regions.json names each image's size and regions ({ "<image>": { title, w, h, regions: [{ id, label, x, y, w, h }] } }).
    const rf = path.join(dir, c.regions || "regions.json"), spec = fs.existsSync(rf) ? JSON.parse(fs.readFileSync(rf, "utf8")) : {};
    boards = Object.entries(spec).map(([file, v]) => ({ file, title: v.title || file, w: v.w || 1170, h: v.h || 2532, image: true, regions: v.regions || [] }));
  } else if (explicit) {
    boards = c.boards.map((b) => ({ file: b.file, title: b.title || b.file, w: b.w || 1440, h: b.h || 900, live: !!b.live, views: b.views || undefined }));
  } else if (fs.existsSync(cj)) {
    const j = JSON.parse(fs.readFileSync(cj, "utf8"));
    const order = j.order || Object.keys(j.boards || {});
    boards = order.map((f) => ({ file: f, title: (j.boards[f] && j.boards[f].title) || f, w: j.boards[f]?.w || 1440, h: j.boards[f]?.h || 900 }));
  } else {
    boards = fs.readdirSync(dir).filter((f) => /\.html$/.test(f)).sort().map((f) => ({ file: f, title: f.replace(/(\.dc)?\.html$/, ""), w: 1440, h: 900 }));
  }
  if (c.boards && !explicit) boards = boards.filter((b) => c.boards.includes(b.file));
  for (const b of boards) { b.path = path.join(dir, b.file); b.missing = !fs.existsSync(b.path); }
  const kind = c.kind || (boards.every((b) => /\.dc\.html$/.test(b.file)) ? "dc" : "html");
  return { id: c.id, title: c.title || c.id, url: c.url || "", kind, dir, clearStorage: c.clearStorage || [], runtime: c.runtime ? rel(cfg, c.runtime) : null, boards };
}

export function scan(cfg) {
  const canvases = (cfg.canvases || []).map((c) => loadCanvas(cfg, c));
  const bindings = {};
  const ctx = { rules: loadRules(cfg), report: [] };
  for (const c of canvases) {
    for (const b of c.boards) {
      if (b.missing) continue;
      collectBoard(c, b, { ctx }).records.forEach((x, order) => {
        for (const t of x.tokens) {
          (bindings[t.id] ||= []).push({ canvas: c.id, board: b.file, step: t.step, variant: t.variant || undefined, label: x.label, note: x.note, do: x.do || undefined, view: x.view || undefined, tag: x.tag, order, sig: x.sig });
        }
      });
    }
  }
  const boardIndex = {};
  canvases.forEach((c, ci) => c.boards.forEach((b, bi) => { boardIndex[c.id + "/" + b.file] = ci * 1000 + bi; }));
  for (const id in bindings) {
    bindings[id].sort((a, b) => {
      const sa = a.step ?? 1e6, sb = b.step ?? 1e6;
      if (sa !== sb) return sa - sb;
      const ba = boardIndex[a.canvas + "/" + a.board], bb = boardIndex[b.canvas + "/" + b.board];
      return ba !== bb ? ba - bb : a.order - b.order;
    });
  }
  // A rule whose board left the design (renamed, removed) would otherwise just stop applying: report it as lost.
  const known = new Map(canvases.map((c) => [c.id, new Set(c.boards.filter((b) => !b.missing).flatMap((b) => [b.file, ...(c.kind === "html" ? localAssets(fs.readFileSync(b.path, "utf8"), path.dirname(b.path)).map((a) => path.relative(c.dir, a.path).split(path.sep).join("/")) : [])]))]));
  for (const r of ctx.rules || []) {
    const files = known.get(r.canvas);
    if (files && files.has(r.file)) continue;
    ctx.report.push({ canvas: r.canvas, file: r.file, status: "broken", found: 0, orphan: true, feature: ruleTokens(r).map(tokenString).join(" "), label: r.label || (r.find && (r.find.text || r.find.textStarts)) || "" });
  }
  return { canvases, bindings, drift: ctx.report, rules: ctx.rules };
}

export function check(cfg) {
  const features = loadFeatures(cfg);
  const { canvases, bindings, drift, rules } = scan(cfg);
  const ids = new Set(features.map((f) => f.id));
  const problems = [];
  const gone = goneVariants(drift);
  for (const d of drift) {
    if (d.status === "ok") continue;
    const toks = parseTokens(d.feature);
    const kind = d.status === "broken" && toks.length && toks.every((t) => t.variant && gone.has(t.id + "~" + t.variant)) ? "variant-gone" : d.status;
    problems.push({ kind, id: d.feature, detail: d.file + (d.label ? " · " + d.label : "") + (d.status === "shifted" ? " (" + d.found + " matches now)" : "") + (d.orphan ? " (the board is no longer in the design)" : "") });
  }
  for (const id of Object.keys(bindings)) {
    if (!ids.has(id)) {
      const near = features.filter((f) => f.id.includes(id) || id.includes(f.id)).map((f) => f.id).slice(0, 3);
      problems.push({ kind: "unknown", id, where: [...new Set(bindings[id].map((b) => b.board))], hint: near });
    }
    const steps = bindings[id].filter((b) => b.step != null).map((b) => b.step);
    const uniq = [...new Set(steps)].sort((a, b) => a - b);
    uniq.forEach((s, k) => { if (s !== k + 1) problems.push({ kind: "step-gap", id, detail: `steps are ${uniq.join(", ")}` }); });
  }
  const unique = (arr) => [...new Set(arr)];
  for (const p of problems.filter((p) => p.kind === "step-gap")) p.detail = unique([p.detail])[0];
  for (const c of canvases) for (const b of c.boards) if (b.missing) problems.push({ kind: "missing-board", id: c.id, detail: `${b.file} is listed but not on disk` });
  const dedup = problems.filter((p, i) => problems.findIndex((q) => q.kind === p.kind && q.id === p.id && q.detail === p.detail) === i);
  const bound = features.filter((f) => bindings[f.id]);
  return { features, canvases, bindings, problems: dedup, bound, drift, rules, variantsGone: [...gone].map((k) => ({ id: k.split("~")[0], variant: k.split("~")[1] })) };
}

/** "id~variant" keys of variants none of whose rules find their element, while another variant of the same feature still does. */
function goneVariants(drift) {
  const per = new Map();
  for (const d of drift) for (const t of parseTokens(d.feature)) {
    const k = t.id + "~" + (t.variant || "");
    const x = per.get(k) || { id: t.id, variant: t.variant || "", ok: 0 };
    if (d.status !== "broken") x.ok++;
    per.set(k, x);
  }
  const all = [...per.values()];
  return new Set(all.filter((x) => x.variant && !x.ok && all.some((y) => y.id === x.id && y.ok && y.variant !== x.variant)).map((x) => x.id + "~" + x.variant));
}

// ---------- what is on a board: notable elements, changes between versions, unbound controls ----------

const INTERACTIVE = new Set(["button", "a", "input", "select", "textarea", "summary"]);
const ROLES = /^(button|switch|tab|checkbox|radio|link|menuitem|option|slider)$/;
function isInteractive(el) {
  if (INTERACTIVE.has(el.tag)) return true;
  const a = parseAttrs(el.attrsSrc);
  if (ROLES.test(a.role || "")) return true;
  return Object.keys(a).some((k) => /^on[a-z]+$/.test(k) || k.startsWith("@"));
}
function shortLabel(src, el) {
  const a = parseAttrs(el.attrsSrc);
  const t = (decode(a["aria-label"] || "") || textOf(src, el) || a.placeholder || a.title || a.value || a.name || "").replace(/\{\{[^}]*\}\}/g, "…").replace(/\s+/g, " ").trim();
  return t.length > 60 ? t.slice(0, 59).trimEnd() + "…" : t;
}
/** Buttons, links, fields and headings on a board, each with a signature (tag and label) that survives unrelated edits. */
export function inventoryOf(src, els = elementsFrom(src)) {
  const out = [];
  for (const el of els) {
    const heading = /^h[1-4]$/.test(el.tag), inter = isInteractive(el);
    if (!heading && !inter) continue;
    const label = shortLabel(src, el);
    out.push({ el, tag: el.tag, label, kind: heading ? "heading" : "control", sig: el.tag + "|" + label });
  }
  return out;
}
/** Elements added and removed between two versions of a board, by signature: a reworded control counts as one of each. */
export function elementChanges(prevSrc, curSrc) {
  const a = inventoryOf(prevSrc), b = inventoryOf(curSrc);
  const tally = (list) => list.reduce((m, x) => m.set(x.sig, (m.get(x.sig) || 0) + 1), new Map());
  const ca = tally(a), cb = tally(b), added = [], removed = [], seenA = new Map(), seenB = new Map();
  for (const x of b) { const n = (seenB.get(x.sig) || 0) + 1; seenB.set(x.sig, n); if (n > (ca.get(x.sig) || 0)) added.push({ tag: x.tag, label: x.label, kind: x.kind }); }
  for (const x of a) { const n = (seenA.get(x.sig) || 0) + 1; seenA.set(x.sig, n); if (n > (cb.get(x.sig) || 0)) removed.push({ tag: x.tag, label: x.label, kind: x.kind }); }
  return { added, removed };
}
/** Controls that no binding covers: neither the control nor anything around it carries data-feature. */
export function unboundOf(boundSrc) {
  return inventoryOf(boundSrc).filter((x) => {
    if (x.kind !== "control") return false;
    for (let e = x.el; e && e.tag !== "#root"; e = e.parent) if (/\sdata-feature=/.test(" " + e.attrsSrc)) return false;
    return true;
  }).map((x) => ({ tag: x.tag, label: x.label }));
}

function historyDir(cfg) { return rel(cfg, cfg.historyDir || "history"); }
/** Puts a file pulled from the design in place, keeping the copy it replaces (for before/after and element changes). */
/**
 * Puts a file read from the design in place of the local copy, keeping the previous copy for before/after.
 * `expectSha` is the hash the listing gave (whole or a prefix): a file that does not match it is refused,
 * so a changed listing format or a cut-short read never replaces a good copy.
 */
export function pull(cfg, canvasId, publishedPath, fromFile, expectSha = "") {
  const raw = (cfg.canvases || []).find((c) => c.id === canvasId);
  if (!raw) throw new Error(`no canvas "${canvasId}" in the config`);
  const root = (raw.artifact && raw.artifact.root) || "";
  const relPath = publishedPath.startsWith(root) ? publishedPath.slice(root.length) : publishedPath;
  const dest = path.join(rel(cfg, raw.dir), relPath);
  const next = fs.readFileSync(fromFile);
  const want = String(expectSha || "").toLowerCase();
  if (want) {
    const got = crypto.createHash("sha256").update(next).digest("hex");
    if (!/^[0-9a-f]{8,64}$/.test(want) || !got.startsWith(want)) throw new Error(`${relPath}: the file read (sha256 ${got.slice(0, 12)}) does not match the listing (${want.slice(0, 12)}); nothing replaced`);
  }
  let kept = false;
  if (fs.existsSync(dest)) {
    const prev = fs.readFileSync(dest);
    if (Buffer.compare(prev, next) === 0) return { dest, relPath, changed: false, kept };
    const h = path.join(historyDir(cfg), canvasId, relPath);
    fs.mkdirSync(path.dirname(h), { recursive: true });
    fs.writeFileSync(h, prev);
    const metaF = path.join(historyDir(cfg), canvasId, ".meta.json");
    const meta = fs.existsSync(metaF) ? JSON.parse(fs.readFileSync(metaF, "utf8")) : {};
    meta[relPath] = { replacedAt: new Date().toISOString() };
    fs.writeFileSync(metaF, JSON.stringify(meta, null, 1) + "\n");
    kept = true;
  }
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, next);
  return { dest, relPath, changed: true, kept };
}

// ---------- deterministic project setup and binding ----------

const TOOL_DIR = path.dirname(new URL(import.meta.url).pathname);
// What a project's copy holds: the tool, the page template, the pinned design runtime, the schemas. The tests stay in
// the plugin (they check a project through FEATURE_MAP_CONFIG), so a copy left by an older version loses them.
const TOOL_FILES = ["bind.mjs", "viewer.js", "viewer.css", "cdp.mjs", "README.md", "SYNC.md"], TOOL_DIRS = ["panel", "runtime", "schemas"], TOOL_GONE = ["test"];

/** The version of the tool copy in `dir`, read from its bind.mjs without running it ("" when there is none). */
export function versionAt(dir) {
  const f = path.join(dir, "bind.mjs");
  return fs.existsSync(f) ? ((/export const VERSION = "([^"]+)"/.exec(fs.readFileSync(f, "utf8")) || [])[1] || "0.0.0") : "";
}

const vparts = (v) => String(v || "0").split(".").map((n) => parseInt(n, 10) || 0);
/** -1, 0 or 1 as version a is older than, the same as, or newer than b. */
export function compareVersions(a, b) {
  const x = vparts(a), y = vparts(b);
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) < (y[i] || 0) ? -1 : 1;
  return 0;
}

/** Copies this tool into `root`/tools/feature-bind, replacing only the tool's own files; a project's data is never touched. */
export function vendor(root) {
  const toolHere = path.join(root, "tools", "feature-bind");
  if (path.resolve(TOOL_DIR) === path.resolve(toolHere)) return { dir: toolHere, from: VERSION, to: VERSION, copied: false };
  const from = versionAt(toolHere);
  fs.mkdirSync(toolHere, { recursive: true });
  for (const f of TOOL_FILES) if (fs.existsSync(path.join(TOOL_DIR, f))) fs.copyFileSync(path.join(TOOL_DIR, f), path.join(toolHere, f));
  for (const sub of TOOL_GONE) fs.rmSync(path.join(toolHere, sub), { recursive: true, force: true });
  for (const sub of TOOL_DIRS) {
    if (!fs.existsSync(path.join(TOOL_DIR, sub))) continue;
    fs.rmSync(path.join(toolHere, sub), { recursive: true, force: true });
    fs.cpSync(path.join(TOOL_DIR, sub), path.join(toolHere, sub), { recursive: true });
  }
  return { dir: toolHere, from, to: VERSION, copied: true };
}

/** Creates a feature map for a project: config, empty lists, settings, the sync marker; copies this tool in if needed. */
export function init(folder, { name, map = "", canvases = [], root = process.cwd(), phases = [], current = "" } = {}) {
  if (!name) throw new Error("give --name");
  const dir = path.resolve(root, folder);
  if (fs.existsSync(path.join(dir, LAYOUT.config)) || fs.existsSync(path.join(dir, "feature-bind.config.json"))) throw new Error(`${path.relative(root, dir)} already has a feature map`);
  const schemaRef = (n) => path.relative(dir, path.join(path.resolve(root, "tools/feature-bind"), "schemas", n + ".schema.json")).split(path.sep).join("/");
  fs.mkdirSync(dir, { recursive: true });
  const toolHere = vendor(root).dir;
  const relTool = (f) => path.relative(dir, path.join(toolHere, f)).split(path.sep).join("/");
  const cfg = {
    $schema: schemaRef("config"), layout: LAYOUT_VERSION, ...layoutPaths(), page: relTool("panel/panel.html"),
    canvases: canvases.map((c) => ({ id: c.id, title: c.title || c.id, kind: c.kind || "dc", dir: "../design/" + c.id, url: c.url, artifact: { root: "project/" },
      ...(c.kind === "html" ? { boards: [] } : { runtime: relTool("runtime/dc-support.js") }) }))
  };
  const w = (f, body) => { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), body); };
  w(LAYOUT.config, JSON.stringify(cfg, null, 2) + "\n");
  w(cfg.features.file, "[]\n");
  w(cfg.rules, JSON.stringify({ rules: [] }, null, 1) + "\n");
  const ph = phases.length ? phases.map((t) => ({ k: slug(t), t, s: "" })) : [1, 2, 3].map((n) => ({ k: String(n), t: "Phase " + n, s: "" }));
  const cur = current ? (ph.find((p) => p.k === slug(current) || p.t === current) || {}).k : ph[0].k;
  if (!cur) throw new Error(`--current "${current}" is not one of the phases`);
  w(cfg.project, JSON.stringify({ $schema: path.posix.join("..", schemaRef("project")), name, logo: name.toUpperCase(), url: map, summary: "", rules: [], phases: ph.concat([{ k: "-", t: "Not phased", s: "No phase yet" }]), currentPhase: cur }, null, 2) + "\n");
  for (const [k, v] of Object.entries(EMPTY_PLAN)) w(`${cfg.plan}/${k}.json`, JSON.stringify(v, null, 1) + "\n");
  w(cfg.reference, '<section class="view" id="v-product" hidden aria-labelledby="prod-h">\n  <div class="vhead"><h1 id="prod-h">Reference</h1><p>Product rules, how this map was made, and its sources.</p></div>\n</section>\n');
  w("README.md", layoutReadme());
  const marker = { config: path.relative(root, path.join(dir, LAYOUT.config)).split(path.sep).join("/"), map, tool: "tools/feature-bind/bind.mjs", every: 5 };
  fs.writeFileSync(path.join(root, ".feature-map.json"), JSON.stringify(marker, null, 1) + "\n");
  return { dir, cfg, marker };
}

// ---------- a coded checklist as the feature list; test runs filled from it ----------

const CHECK_ITEM = /^\s*[-*]\s+\[([ xX])\]\s+`([A-Za-z][A-Za-z0-9]*-[0-9A-Za-z]+)`\s*[—–-]\s*(.+?)\s*$/;
/**
 * A Markdown checklist: items `- [ ] \`CODE\` — text` under `##` headings (the area). Text after an item, up to the
 * next item or heading, is its note. `- Label: value` lines before the first item are the header (build, platform, …).
 */
export function parseChecklist(text) {
  const items = [], header = {};
  let area = "", cur = null;
  for (const line of text.split(/\r?\n/)) {
    const h = /^#{2,4}\s+(.+?)\s*$/.exec(line);
    if (h) { area = h[1]; cur = null; continue; }
    const m = CHECK_ITEM.exec(line);
    if (m) { cur = { code: m[2], ticked: m[1] !== " ", text: m[3], area, note: "" }; items.push(cur); continue; }
    if (!items.length) { const f = /^\s*[-*]\s+([^:\[\]]{2,40}):\s*(.*?)\s*$/.exec(line); if (f) header[f[1].trim()] = f[2].replace(/^_+$/, "").trim(); continue; }
    if (cur && line.trim() && !/^\s*[-*]\s+\[/.test(line)) cur.note = (cur.note ? cur.note + " " : "") + line.trim().replace(/^[-*>]\s*/, "");
  }
  return { items, header };
}
/** A short name from a checklist line: up to its first colon, at most 80 characters, cut at a word. */
export function shortName(text) {
  let t = String(text).split(/:\s/)[0].replace(/[.;,]\s*$/, "");
  if (t.length > 80) { t = t.slice(0, 80); t = t.slice(0, Math.max(40, t.lastIndexOf(" "))) + "…"; }
  return t;
}
/**
 * Brings a coded checklist into the feature list (a .json file of rows, one per line). Matched by code: changed text is
 * updated, new codes are added (phase and status left for people to set), and codes that left the checklist are marked
 * `retired` with the date, never deleted, so what was decided about them stays. Everything else in a row is kept.
 */
export function importChecklist(cfg, file, { write = false, today = new Date().toISOString().slice(0, 10) } = {}) {
  const { items } = parseChecklist(fs.readFileSync(file, "utf8"));
  if (!items.length) throw new Error(`${file}: no items of the form - [ ] \`CODE\` — text`);
  const featFile = rel(cfg, cfg.features.file);
  if (!featFile.endsWith(".json")) throw new Error("import writes rows with named fields: point features.file in the config at a .json file");
  const rows = fs.existsSync(featFile) ? JSON.parse(fs.readFileSync(featFile, "utf8")) : [];
  const idOf = (r) => slug(r.id || "") || slug(r.name || "");
  const byId = new Map(rows.map((r) => [idOf(r), r]));
  const src = path.basename(file), seen = new Set(), changes = { added: [], updated: [], retired: [], back: [] };
  for (const it of items) {
    const id = slug(it.code);
    if (seen.has(id)) throw new Error(`${src}: the code ${it.code} appears twice`);
    seen.add(id);
    const next = { area: it.area, name: shortName(it.text), desc: it.text, src: `${src} ${it.code}` };
    const r = byId.get(id);
    if (!r) { const row = { id, ...next, phase: "-", status: "none" }; rows.push(row); byId.set(id, row); changes.added.push(id); continue; }
    if (r.retired) { delete r.retired; changes.back.push(id); }
    if (["area", "name", "desc", "src"].some((k) => r[k] !== next[k])) { Object.assign(r, next); changes.updated.push(id); }
  }
  for (const r of rows) if (String(r.src || "").startsWith(src + " ") && !seen.has(idOf(r)) && !r.retired) { r.retired = today; changes.retired.push(idOf(r)); }
  if (write) { fs.mkdirSync(path.dirname(featFile), { recursive: true }); fs.writeFileSync(featFile, "[\n" + rows.map((r) => " " + JSON.stringify(r)).join(",\n") + "\n]\n"); }
  return { changes, count: items.length };
}
function isoDate(s) {
  const t = String(s || "");
  let m = /(\d{4})-(\d{1,2})-(\d{1,2})/.exec(t);
  if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  m = /(\d{1,2})[./](\d{1,2})[./](\d{4})/.exec(t);
  return m ? `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : "";
}
/** Where the per-platform results of the test runs are kept. */
export function checksPath(cfg) { return rel(cfg, cfg.checks || ((cfg.layout || 1) >= 2 ? "log/checks.json" : "checks.json")); }
/**
 * Reads filled copies of the checklist (one .md file per test run) into a status per feature per platform.
 * A ticked item works; ticked with a note it differs; a note without a tick means it does not work; neither, not checked.
 * The run's platform is found from its header ("Platform / device" in any language) by the platforms in project.js
 * (`{ k, t, match }`, match a regular expression); per platform, the latest run that checked a feature decides.
 */
const CODE_RE = /\b([A-Z][A-Z0-9]*-\d+)\b/g;
/**
 * An automated test report (JUnit XML: <testcase name classname> with <failure>, <error> or <skipped>) as a run: every
 * feature code in a test's name or class takes its result; a code with any failing test fails, else works. Skipped tests
 * check nothing. The date is the report's timestamp.
 */
export function junitRun(xml, file, platform) {
  const results = {}, notes = {};
  const date = isoDate((/<testsuites?\b[^>]*\btimestamp="([^"]+)"/.exec(xml) || [])[1] || "");
  const attr = (tag, k) => { const m = new RegExp("\\b" + k + '="([^"]*)"').exec(tag); return m ? m[1].replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">") : ""; };
  const re = /<testcase\b([^>]*?)(\/>|>([\s\S]*?)<\/testcase>)/g;
  let m;
  while ((m = re.exec(xml))) {
    const head = m[1], body = m[3] || "", label = attr(head, "classname") + " " + attr(head, "name");
    if (/<skipped\b/.test(body)) continue;
    const failed = /<(failure|error)\b/.test(body);
    for (const code of new Set([...label.matchAll(CODE_RE)].map((x) => x[1]))) {
      const id = slug(code);
      if (failed) { results[id] = "fails"; notes[id] = (notes[id] ? notes[id] + "; " : "") + attr(head, "name") + ": " + (attr(body, "message") || "failed").slice(0, 160); }
      else if (results[id] !== "fails") results[id] = "works";
    }
  }
  return { file, platform, device: "", build: "", date, tester: "tests", source: "tests", results, notes };
}
export function importRuns(cfg, dir, { write = false, tests = [] } = {}) {
  const plats = (loadProject(cfg) || {}).platforms || [];
  if (!plats.length) throw new Error("name the platforms in project.json first: platforms: [{ k: \"ios\", t: \"iOS\", match: \"iphone|ipad|ios\" }, …]");
  const runs = [];
  for (const t of tests) {
    const f = rel(cfg, t.path);
    if (!fs.existsSync(f)) continue;
    if (!plats.some((p) => p.k === t.platform)) throw new Error(`${t.path}: platform "${t.platform}" is not one of the platforms in the settings`);
    runs.push(junitRun(fs.readFileSync(f, "utf8"), path.basename(f), t.platform));
  }
  for (const f of (dir && fs.existsSync(dir) ? fs.readdirSync(dir).filter((x) => x.endsWith(".md")).sort() : [])) {
    const { items, header } = parseChecklist(fs.readFileSync(path.join(dir, f), "utf8"));
    if (!items.some((i) => i.ticked || i.note)) continue;
    const val = (re) => (Object.entries(header).find(([k]) => re.test(k)) || [])[1] || "";
    const device = val(/platform|device|платформ|устройств/i);
    const p = plats.find((x) => new RegExp(x.match || "\\b" + x.k + "\\b", "i").test(device + " " + f));
    const results = {}, notes = {};
    for (const it of items) { const id = slug(it.code); results[id] = it.ticked ? (it.note ? "differs" : "works") : it.note ? "fails" : "unchecked"; if (it.note) notes[id] = it.note; }
    runs.push({ file: f, platform: p ? p.k : "", device, build: val(/build|version|сборк|верси/i), date: isoDate(val(/date|дат/i)), tester: val(/tester|тестиров/i), results, notes });
  }
  const status = {};
  for (const r of runs.slice().sort((a, b) => a.date.localeCompare(b.date) || a.file.localeCompare(b.file))) {
    if (!r.platform) continue;
    for (const [id, v] of Object.entries(r.results)) if (v !== "unchecked") (status[id] ||= {})[r.platform] = { v, run: r.file, date: r.date || undefined, build: r.build || undefined, note: r.notes[id] };
  }
  const out = { runs: runs.map(({ results, notes, ...r }) => ({ ...r, checked: Object.values(results).filter((v) => v !== "unchecked").length })), status };
  if (write) { const f = checksPath(cfg); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, stableJson(out)); }
  return { ...out, unmapped: runs.filter((r) => !r.platform).map((r) => r.file) };
}

/** Where the issues matched to features, and the parity with an original, are kept. */
export function issuesPath(cfg) { return rel(cfg, cfg.issues || ((cfg.layout || 1) >= 2 ? "log/issues.json" : "issues.json")); }
export function parityPath(cfg) { return rel(cfg, cfg.parity || ((cfg.layout || 1) >= 2 ? "log/parity.json" : "parity.json")); }
/**
 * Issues (as `gh issue list --json number,title,labels,state,url` gives them) matched to features: by a code in the
 * title or a label (APP-01), or by a label `feature:<id>`. Open ones first, then by number.
 */
export function importIssues(cfg, issues, { write = false } = {}) {
  const ids = new Set(loadFeatures(cfg).map((f) => f.id)), byFeature = {};
  let matched = 0;
  for (const it of issues || []) {
    const labels = (it.labels || []).map((l) => (typeof l === "string" ? l : l.name || ""));
    const hit = new Set([...String(it.title || "").matchAll(CODE_RE), ...labels.join(" ").matchAll(CODE_RE)].map((m) => slug(m[1])).filter((id) => ids.has(id)));
    for (const l of labels) { const m = /^feature:(.+)$/i.exec(l); if (m && ids.has(slug(m[1]))) hit.add(slug(m[1])); }
    if (hit.size) matched++;
    const url = /^https:\/\//.test(it.url || "") ? it.url : undefined;
    for (const id of hit) (byFeature[id] ||= []).push({ number: it.number, title: it.title, state: String(it.state || "").toLowerCase(), url });
  }
  for (const id of Object.keys(byFeature)) byFeature[id].sort((a, b) => (a.state === "open" ? 0 : 1) - (b.state === "open" ? 0 : 1) || a.number - b.number);
  const out = { byFeature };
  if (write) { const f = issuesPath(cfg); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, stableJson(out)); }
  return { ...out, total: (issues || []).length, matched };
}
/**
 * Parity with an original, from a Markdown document of tables "| `CODE` | what the original does |": every such row is the
 * original's behaviour for that feature (it matches unless said otherwise); rows under a heading about intentional
 * changes or deltas mark the features they name (ranges like PR-09…PR-22 included) as intentionally different.
 */
export function importParity(cfg, file, { write = false } = {}) {
  const ids = new Set(loadFeatures(cfg).map((f) => f.id)), byFeature = {};
  let deltas = false, baseline = 0;
  const expand = (text) => {
    const out = new Set();
    for (const m of text.matchAll(/\b([A-Z][A-Z0-9]*)-(\d+)\s*(?:…|\.\.\.|–|—)\s*\1-(\d+)\b/g)) for (let n = +m[2]; n <= +m[3]; n++) out.add(slug(`${m[1]}-${String(n).padStart(m[2].length, "0")}`));
    for (const m of text.matchAll(CODE_RE)) out.add(slug(m[1]));
    return out;
  };
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const h = /^#{1,4}\s+(.+)$/.exec(line);
    if (h) { deltas = /intentional|delta|намерен|отлич|change/i.test(h[1]); continue; }
    const row = /^\|\s*`([A-Z][A-Z0-9]*-\d+)`\s*\|\s*(.+?)\s*\|\s*$/.exec(line);
    if (!row) continue;
    const id = slug(row[1]), text = row[2].replace(/`/g, "");
    if (!deltas) { if (ids.has(id)) { byFeature[id] = { ...(byFeature[id] || {}), state: (byFeature[id] || {}).state || "matches", ref: text }; baseline++; } continue; }
    for (const x of new Set([id, ...expand(text)])) if (ids.has(x)) byFeature[x] = { ...(byFeature[x] || {}), state: "different", note: `${row[1]}: ${text}`.slice(0, 240) };
  }
  const out = { byFeature };
  if (write) { const f = parityPath(cfg); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, stableJson(out)); }
  return { ...out, baseline, different: Object.values(byFeature).filter((x) => x.state === "different").length };
}

// ---------- the project's files, in folders by who writes them ----------

/**
 * Where each file of a feature map lives (config `layout: 2`), relative to its folder. One folder per writer:
 * product/ is the product as agreed; plan/ is Claude's drafts for the product manager to judge; design/ is how
 * features sit on the designs; decisions/ is the product manager's calls from the map; log/ is what happened.
 * The design copies themselves stay where the project keeps them (the config's canvas dirs).
 */
export const LAYOUT = {
  config: "config.json",
  features: "product/features.json", project: "product/project.json", reference: "product/reference.html",
  plan: "plan",
  rules: "bindings/bindings.json", heal: "bindings/fixes.json",
  snapshot: "decisions/snapshot.json",
  changelog: "log/changelog.json", syncFile: "log/sync.json", historyDir: "log/history",
  cache: ".cache", out: "dist"
};
const EMPTY_PLAN = { links: {}, screens: {}, boards: [], docs: {}, suggestions: [], decisions: [], conflicts: [], flows: [] };
const LAYOUT_VERSION = 3;
function layoutPaths() {
  const { config, features, ...rest } = LAYOUT;
  return { features: { file: features }, ...rest };
}
/** The settings, from project.json or an older project.js (window.PROJECT = …). */
export function loadProject(cfg) {
  if (!cfg.project) return null;
  const f = rel(cfg, cfg.project);
  if (!fs.existsSync(f)) return null;
  return f.endsWith(".json") ? JSON.parse(fs.readFileSync(f, "utf8")) : readWindow(f, "PROJECT");
}
/** A feature list as rows with named fields, one per line (the format imports and fold write too). */
export function featureRowsJson(rows) { return "[\n" + rows.map((r) => " " + JSON.stringify(r)).join(",\n") + "\n]\n"; }
/** Any feature list (array rows by column, or objects) as objects with named fields; empty and false fields left out. */
function namedRows(cfg) {
  const file = rel(cfg, cfg.features.file);
  if (file.endsWith(".json")) return JSON.parse(fs.readFileSync(file, "utf8"));
  const ctx = { window: {} }; vm.runInNewContext(fs.readFileSync(file, "utf8"), ctx);
  const rows = ctx.window[cfg.features.global || "FEATURES"], col = cfg.features.columns || {};
  return rows.map((r) => {
    if (!Array.isArray(r)) return r;
    const g = (k) => (col[k] != null ? r[col[k]] : undefined), o = {};
    if (g("id")) o.id = g("id");
    o.area = g("area") || ""; o.name = g("name"); o.desc = g("desc") || ""; o.phase = String(g("phase") ?? "-");
    if (g("inferred")) o.inferred = true;
    o.status = g("proto") || g("status") || "none";
    if (g("pnote") || g("note")) o.note = g("pnote") || g("note");
    if (g("src")) o.src = g("src");
    if (g("quality")) o.quality = true;
    if (g("retired")) o.retired = g("retired");
    return o;
  });
}
/** The folder's own README: what each part is and who writes it. Written by init and migrate. */
export function layoutReadme() {
  return `# The feature map's files

Written by the feature-map tool (\`tools/feature-bind/bind.mjs\`); \`bind.mjs doctor\` checks this structure, and \`tools/feature-bind/schemas/\` describes every file (editors use it for completion).

| Folder | Holds | Written by |
|---|---|---|
| \`config.json\` | where everything is: the designs, these folders, the page template | set up once; Claude |
| \`product/\` | the product as agreed: \`features.json\` (the list, one feature per line), \`project.json\` (settings), \`reference.html\` | Claude, reviewed by the team; \`fold\` writes the product manager's phase moves and additions |
| \`plan/\` | Claude's drafts for the product manager to judge: suggestions, open questions, conflicts, flows, the board catalogue, screens | Claude |
| \`bindings/\` | how features sit on the designs: \`bindings.json\` (rules), \`fixes.json\` (fixes offered for lost bindings) | the tool (\`bind\`, \`heal\`, \`build\`) |
| \`decisions/\` | \`snapshot.json\`: every call recorded in the map (priorities, notes, answers, triage, reviews, choices) | the tool, at each fold |
| \`log/\` | what happened: \`changelog.json\` (per build, per feature), \`sync.json\` (last sync), \`history/\` (replaced design files) | the tool |
| \`FEATURES.md\`, \`DESIGNS.md\` | the features and the designs as tables, for reading anywhere (GitHub, an editor) | the tool, at each build |
| \`.cache/\`, \`dist/\` | pulls, listings, the lock; the built map | the tool; not committed |

The design copies are not here: they stay where the project keeps them (see the canvases in \`config.json\`), byte for byte as in Claude.
`;
}
/** The plan (Claude's drafts): from plan/<kind>.json files, or from an older project's single pm-data.js. */
export function loadPlan(cfg) {
  if (cfg.plan) {
    const dir = rel(cfg, cfg.plan), out = {};
    if (fs.existsSync(dir)) for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".json")).sort()) out[f.slice(0, -5)] = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
    return out;
  }
  return cfg.pmData && fs.existsSync(rel(cfg, cfg.pmData)) ? readWindow(rel(cfg, cfg.pmData), "PM_DATA") || {} : {};
}

/** Everything a feature map holds, read through its config: what a migration must leave exactly as it was. */
function contentOf(cfg) {
  // Each file through the same default name the tool itself uses when the config does not name it.
  const DEF = { reference: "", rules: "bindings.json", changelog: "changelog.json", syncFile: "sync.json" };
  const read = (k, d) => { const p = cfg[k] || DEF[k]; return p && fs.existsSync(rel(cfg, p)) ? fs.readFileSync(rel(cfg, p), "utf8") : d; };
  const json = (k, d) => { const t = read(k, null); return t == null ? d : JSON.parse(t); };
  return {
    features: loadFeatures(cfg).map(({ i, ...f }) => f), plan: loadPlan(cfg),
    project: loadProject(cfg),
    reference: read("reference", ""), rules: json("rules", { rules: [] }), heal: fs.existsSync(rel(cfg, cfg.heal || "heal.json")) ? JSON.parse(fs.readFileSync(rel(cfg, cfg.heal || "heal.json"), "utf8")) : null,
    snapshot: fs.existsSync(snapshotPath(cfg)) ? JSON.parse(fs.readFileSync(snapshotPath(cfg), "utf8")) : null,
    changelog: json("changelog", null), sync: json("syncFile", null),
    history: fs.existsSync(rel(cfg, cfg.historyDir || "history")) ? listTree(rel(cfg, cfg.historyDir || "history")) : {}
  };
}
function listTree(dir) {
  const out = {};
  const walkDir = (d, pre) => { for (const n of fs.readdirSync(d).sort()) { const f = path.join(d, n); if (fs.statSync(f).isDirectory()) walkDir(f, pre + n + "/"); else out[pre + n] = crypto.createHash("sha256").update(fs.readFileSync(f)).digest("hex"); } };
  walkDir(dir, "");
  return out;
}
const same = (a, b) => JSON.stringify(sortDeep(a)) === JSON.stringify(sortDeep(b));
function sortDeep(x) { return Array.isArray(x) ? x.map(sortDeep) : x && typeof x === "object" ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, sortDeep(x[k])])) : x; }

/**
 * Moves a project into the layout above. Dry run by default: lists every move. With write: moves the files, splits
 * pm-data.js into plan/<kind>.json, writes config.json (and points .feature-map.json at it), then reads everything
 * back through the new config and compares it with what was there; any difference undoes every move.
 */
export function migrate(cfg, { write = false, root = path.resolve(cfg.__dir, "..") } = {}) {
  if ((cfg.layout || 1) >= LAYOUT_VERSION) return { moves: [], converts: [], already: true };
  const from = (k, d) => (cfg[k] ? rel(cfg, cfg[k]) : rel(cfg, d));
  const target = { $schema: path.relative(cfg.__dir, path.join(TOOL_DIR, "schemas", "config.schema.json")).split(path.sep).join("/"), ...cfg, layout: LAYOUT_VERSION, ...layoutPaths() };
  delete target.pmData; delete target.__dir; delete target.__file;
  if (!fs.existsSync(from("project", "project.js"))) delete target.project;
  if (!fs.existsSync(from("reference", "reference.html"))) delete target.reference;
  const at = (p) => path.join(cfg.__dir, p);
  const moves = [], converts = [];
  const plan = (src, dst) => { if (fs.existsSync(src) && path.resolve(src) !== path.resolve(dst)) moves.push({ from: src, to: dst }); };
  // The feature list and the settings become JSON with named fields; everything else is moved as it is.
  const featSrc = rel(cfg, cfg.features.file);
  if (featSrc.endsWith(".json")) plan(featSrc, at(LAYOUT.features)); else converts.push({ from: featSrc, to: at(LAYOUT.features), kind: "features" });
  const projSrc = from("project", "project.js");
  if (target.project) { if (projSrc.endsWith(".json")) plan(projSrc, at(LAYOUT.project)); else converts.push({ from: projSrc, to: at(LAYOUT.project), kind: "project" }); }
  plan(from("reference", "reference.html"), at(LAYOUT.reference));
  plan(from("rules", "bindings.json"), at(LAYOUT.rules));
  plan(from("heal", "heal.json"), at(LAYOUT.heal));
  plan(snapshotPath(cfg), at(LAYOUT.snapshot));
  plan(from("changelog", "changelog.json"), at(LAYOUT.changelog));
  plan(from("syncFile", "sync.json"), at(LAYOUT.syncFile));
  plan(from("historyDir", "history"), at(LAYOUT.historyDir));
  plan(from("cache", ".pull"), at(LAYOUT.cache));
  if (cfg.checks || fs.existsSync(checksPath(cfg))) plan(checksPath(cfg), at("log/checks.json"));
  const pmFile = !cfg.plan && cfg.pmData ? rel(cfg, cfg.pmData) : null;
  const planFiles = pmFile && fs.existsSync(pmFile) ? Object.keys(loadPlan(cfg)).map((k) => at(path.join(LAYOUT.plan, k + ".json"))) : [];
  if (cfg.plan && rel(cfg, cfg.plan) !== at(LAYOUT.plan)) plan(rel(cfg, cfg.plan), at(LAYOUT.plan));
  const cfgFile = cfg.__file, newCfg = at(LAYOUT.config);
  if (!write) return { moves, converts, planFiles, config: { from: cfgFile, to: newCfg } };
  const before = contentOf(cfg), rows = namedRows(cfg), proj = loadProject(cfg);
  const done = [], written = [];
  const undo = () => { for (const m of done.reverse()) { fs.mkdirSync(path.dirname(m.from), { recursive: true }); fs.renameSync(m.to, m.from); } for (const f of written) fs.rmSync(f, { force: true }); };
  const put = (f, text) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); written.push(f); };
  try {
    for (const m of moves) { fs.mkdirSync(path.dirname(m.to), { recursive: true }); fs.renameSync(m.from, m.to); done.push(m); }
    for (const c of converts) put(c.to, c.kind === "features" ? featureRowsJson(rows) : JSON.stringify(proj, null, 2) + "\n");
    if (pmFile && fs.existsSync(pmFile)) for (const [k, v] of Object.entries(readWindow(pmFile, "PM_DATA") || {})) put(at(path.join(LAYOUT.plan, k + ".json")), JSON.stringify(v, null, 1) + "\n");
    put(newCfg + (newCfg === cfgFile ? ".next" : ""), JSON.stringify(target, null, 2) + "\n");
    if (!fs.existsSync(at("README.md")) || /^# The feature map's files/.test(fs.readFileSync(at("README.md"), "utf8"))) put(at("README.md"), layoutReadme());
    const after = contentOf({ ...target, __dir: cfg.__dir, __file: newCfg });
    const diff = Object.keys(before).filter((k) => !same(before[k], after[k]));
    if (diff.length) throw new Error("after the move these read differently: " + diff.join(", ") + "; every move was undone");
  } catch (e) { undo(); throw e; }
  // Only now that everything reads the same: the old files go, and the marker points at the new config.
  for (const c of converts) if (fs.existsSync(c.from)) fs.rmSync(c.from);
  if (pmFile && fs.existsSync(pmFile)) fs.rmSync(pmFile);
  if (newCfg === cfgFile) fs.renameSync(newCfg + ".next", newCfg); else if (fs.existsSync(cfgFile)) fs.rmSync(cfgFile);
  for (const d of ["design"]) { const p = at(d); try { if (fs.existsSync(p) && !fs.readdirSync(p).length) fs.rmdirSync(p); } catch { /* not empty */ } }
  const marker = path.join(root, ".feature-map.json");
  if (fs.existsSync(marker)) {
    const mk = JSON.parse(fs.readFileSync(marker, "utf8"));
    mk.config = path.relative(root, newCfg).split(path.sep).join("/");
    fs.writeFileSync(marker, JSON.stringify(mk, null, 1) + "\n");
  }
  return { moves, converts, planFiles, config: { from: cfgFile, to: newCfg }, written: true };
}

/** Checks a feature map's structure and every reference between its files. Returns the problems found. */
export function doctor(cfg) {
  const out = [];
  const need = (k, label) => { if (cfg[k] && !fs.existsSync(rel(cfg, cfg[k]))) out.push(`${label} is missing: ${cfg[k]}`); };
  if (!fs.existsSync(rel(cfg, cfg.features.file))) out.push(`the feature list is missing: ${cfg.features.file}`);
  need("project", "the settings file"); need("reference", "the Reference page"); need("rules", "the bindings");
  if (cfg.plan) need("plan", "the plan folder"); else need("pmData", "the plan file");
  for (const c of cfg.canvases || []) if (!fs.existsSync(rel(cfg, c.dir))) out.push(`the copy of design "${c.id}" is missing: ${c.dir}`);
  let ids = new Set();
  try { ids = new Set(loadFeatures(cfg).map((f) => f.id)); } catch (e) { out.push(e.message); }
  const plan = loadPlan(cfg), screens = new Set(Object.keys(plan.screens || {}));
  const refs = (kind, list) => (list || []).forEach((x) => (x.features || []).forEach((id) => { if (!ids.has(id)) out.push(`${kind} "${x.id || x.title}" names an unknown feature: ${id}`); }));
  refs("suggestion", (plan.suggestions || []).filter((x) => x.kind !== "add")); refs("open question", plan.decisions); refs("conflict", plan.conflicts);
  for (const fl of plan.flows || []) (fl.steps || []).forEach((st, k) => {
    (st.features || []).forEach((id) => { if (!ids.has(id)) out.push(`flow "${fl.id}" step ${k + 1} names an unknown feature: ${id}`); });
    (st.play || []).forEach((p) => { const id = String(p).split(/[:@~]/)[0]; if (!ids.has(id)) out.push(`flow "${fl.id}" step ${k + 1} plays an unknown feature: ${p}`); });
    if (st.screen && screens.size && !screens.has(st.screen)) out.push(`flow "${fl.id}" step ${k + 1} is on an unknown screen: ${st.screen}`);
  });
  for (const b of plan.boards || []) (b.screens || []).forEach((sc) => { if (screens.size && !screens.has(sc)) out.push(`board "${b.id}" lists an unknown screen: ${sc}`); });
  for (const p of check(cfg).problems.filter((x) => x.kind === "unknown")) out.push(`a binding names an unknown feature: ${p.id}`);
  for (const p of check(cfg).problems.filter((x) => x.kind === "missing-board")) out.push(`design "${p.id}": ${p.detail}`);
  out.push(...dataProblems(cfg));
  if ((cfg.layout || 1) >= 2) {
    const known = new Set(["config.json", "README.md", "FEATURES.md", "DESIGNS.md", ...["features", "project", "reference", "plan", "rules", "heal", "snapshot", "changelog", "syncFile", "historyDir", "cache", "out", "page"].map((k) => k === "features" ? cfg.features.file : cfg[k]).filter(Boolean).map((p) => p.split("/")[0])]);
    for (const c of cfg.canvases || []) if (c.dir && !c.dir.startsWith("..")) known.add(c.dir.split("/")[0]);
    for (const n of fs.readdirSync(cfg.__dir)) if (!known.has(n) && n !== ".DS_Store") out.push(`a file outside the layout: ${n} (move it into a folder, or remove it)`);
  }
  return out;
}

function boardFor(cfg, file, canvasId) {
  const hits = [];
  for (const raw of cfg.canvases || []) {
    if (canvasId && raw.id !== canvasId) continue;
    const c = loadCanvas(cfg, raw);
    for (const b of c.boards) if (b.file === file) hits.push({ canvas: c, board: b });
  }
  if (!hits.length) throw new Error(`no board "${file}"${canvasId ? " on " + canvasId : ""}`);
  if (hits.length > 1) throw new Error(`"${file}" is on several designs: add --canvas`);
  return hits[0];
}

/** Every button, link, field and heading on each board, with a ready rule and what it is bound to now. */
export function inventory(cfg, { board: only } = {}) {
  const rules = loadRules(cfg) || [];
  const out = [];
  for (const raw of cfg.canvases || []) {
    const c = loadCanvas(cfg, raw);
    for (const b of c.boards) { if (b.missing) continue;
      if (only && b.file !== only) continue;
      if (!fs.existsSync(b.path)) continue;
      const src = readBoard(c, b);
      const els = elementsFrom(src);
      const own = rules.filter((r) => r.canvas === c.id && r.file === b.file && r.find);
      const boundAt = new Map();
      for (const r of own) { const hit = findMatches(src, els, r.find)[(r.find.nth || 1) - 1]; if (hit) boundAt.set(hit.start, (boundAt.get(hit.start) || []).concat(r.feature)); }
      const items = inventoryOf(src, els).map((x) => {
        let bound = boundAt.get(x.el.start) || null;
        for (let e = x.el.parent; !bound && e && e.tag !== "#root"; e = e.parent) if (boundAt.has(e.start)) bound = ["(inside " + boundAt.get(e.start).join(" ") + ")"];
        return { tag: x.tag, kind: x.kind, label: x.label, bound, find: locatorFor(src, els, x.el) };
      });
      out.push({ canvas: c.id, board: b.file, title: b.title, items });
    }
  }
  return out;
}

/** Adds a rule for one element of the design as it is now (by its text or a piece of its start tag), checked to be unique. */
export function bindRule(cfg, file, opts, tokens) {
  if (opts.variant) tokens = parseTokens(tokens.join(" ")).map((t) => tokenString({ ...t, variant: slug(opts.variant) }));
  const { canvas: c, board: b } = boardFor(cfg, file, opts.canvas);
  const src = readBoard(c, b);
  const target = findTarget(src, opts);
  const els = elementsFrom(src);
  const el = els.find((e) => e.start === target.start);
  const find = locatorFor(src, els, el);
  const ids = loadFeatures(cfg).map((f) => f.id);
  const unknown = parseTokens(tokens.join(" ")).map((t) => t.id).filter((id) => !ids.includes(id));
  const file_ = path.resolve(rel(cfg, cfg.rules || "bindings.json"));
  const all = fs.existsSync(file_) ? JSON.parse(fs.readFileSync(file_, "utf8")) : { rules: [] };
  all.rules = all.rules || [];
  const same = all.rules.find((r) => r.canvas === c.id && r.file === b.file && r.find && findMatches(src, els, r.find)[(r.find.nth || 1) - 1] === el);
  if (same) {
    let list = parseTokens(same.feature);
    for (const t of parseTokens(tokens.join(" "))) { list = list.filter((x) => !sameSlot(x, t)); list.push(t); }
    same.feature = list.map(tokenString).join(" ");
    for (const k of ["label", "note", "do", "view"]) if (opts[k]) same[k] = opts[k];
  } else {
    const r = { canvas: c.id, file: b.file, find, feature: tokens.join(" ") };
    for (const k of ["label", "note", "do", "view"]) if (opts[k]) r[k] = opts[k];
    all.rules.push(r);
  }
  fs.mkdirSync(path.dirname(file_), { recursive: true });
  fs.writeFileSync(file_, JSON.stringify(all, null, 1) + "\n");
  return { rule: same || all.rules[all.rules.length - 1], merged: !!same, unknown, label: labelOf(src, el) };
}

/** Removes a feature from the rules (of one board, or all), dropping rules left with nothing. */
export function unbindRule(cfg, featureId, { board, variant } = {}) {
  const drop = (t) => t.id === featureId && (!variant || t.variant === variant);
  const file_ = path.resolve(rel(cfg, cfg.rules || "bindings.json"));
  const all = JSON.parse(fs.readFileSync(file_, "utf8"));
  let removed = 0;
  all.rules = (all.rules || []).filter((r) => {
    if (board && r.file !== board) return true;
    if (r.find) {
      const before = parseTokens(r.feature), after = before.filter((t) => !drop(t));
      removed += before.length - after.length;
      r.feature = after.map(tokenString).join(" ");
      return after.length > 0;
    }
    const m = /data-feature(['"]?\s*[=,]\s*['"])([^'"]*)/.exec(r.insert || "");
    if (!m) return true;
    const before = parseTokens(m[2]), after = before.filter((t) => !drop(t));
    if (after.length === before.length) return true;
    removed += before.length - after.length;
    if (!after.length) return false;
    r.insert = r.insert.replace(m[0], m[1] + after.map(tokenString).join(" "));
    return true;
  });
  fs.mkdirSync(path.dirname(file_), { recursive: true });
  fs.writeFileSync(file_, JSON.stringify(all, null, 1) + "\n");
  return { removed };
}

/**
 * Folds a product manager's calls (exported from the map's database) into the feature list:
 * phase moves become the roadmap phase (no longer "inferred"), accepted additions become features.
 * pm: { pmFeatures: { <id>: { phase, priority, note } }, pmSuggestions: { <id>: { status } } }
 */
/** JSON with every object's keys sorted, so the same data always gives the same bytes. */
export function stableJson(v) {
  const sort = (x) => Array.isArray(x) ? x.map(sort) : x && typeof x === "object" ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, sort(x[k])])) : x;
  return JSON.stringify(sort(v), null, 1) + "\n";
}
/** Where the snapshot of the product manager's calls is kept (committed with the project, so every call has a history). */
export function snapshotPath(cfg) { return rel(cfg, cfg.snapshot || "pm-snapshot.json"); }
export function fold(cfg, pm, { write = false } = {}) {
  const file = rel(cfg, cfg.features.file), isJson = file.endsWith(".json");
  const text = fs.readFileSync(file, "utf8");
  let rows, head = "", global = cfg.features.global || "FEATURES";
  if (isJson) rows = JSON.parse(text);
  else { const ctx = { window: {} }; vm.runInNewContext(text, ctx); rows = ctx.window[global]; head = text.slice(0, text.indexOf("window." + global)); }
  const col = cfg.features.columns || {};
  const get = (r, k) => Array.isArray(r) ? r[col[k]] : r[k];
  const set = (r, k, v) => { if (Array.isArray(r)) { if (col[k] != null) r[col[k]] = v; } else r[k] = v; };
  const changes = [];
  const feats = pm.pmFeatures || {};
  for (const r of rows) {
    const id = (!Array.isArray(r) && slug(r.id || "")) || slug(get(r, "name"));
    const d = feats[id];
    if (d && d.phase && String(d.phase) !== String(get(r, "phase"))) {
      changes.push({ kind: "phase", id, from: get(r, "phase"), to: d.phase });
      set(r, "phase", String(d.phase)); set(r, "inferred", Array.isArray(r) ? 0 : false);
    }
  }
  const pmData = loadPlan(cfg);
  const have = new Set(rows.map((r) => (!Array.isArray(r) && slug(r.id || "")) || slug(get(r, "name"))));
  for (const sg of pmData.suggestions || []) {
    if (sg.kind !== "add" || ((pm.pmSuggestions || {})[sg.id] || {}).status !== "accepted" || have.has(slug(sg.title))) continue;
    let row;
    if (Array.isArray(rows[0]) || (!rows.length && !isJson)) {
      row = []; const n = Math.max(...Object.values(col)) + 1; for (let i = 0; i < n; i++) row.push("");
      set(row, "area", sg.area || ""); set(row, "name", sg.title); set(row, "desc", sg.proposal || ""); set(row, "phase", sg.phase || "-");
      set(row, "inferred", 0); set(row, "proto", "none"); set(row, "pnote", ""); set(row, "src", "Accepted suggestion");
    } else row = { area: sg.area || "", name: sg.title, desc: sg.proposal || "", phase: sg.phase || "-", inferred: false, status: "none", note: "", src: "Accepted suggestion" };
    const lastOfArea = rows.map((r) => get(r, "area")).lastIndexOf(sg.area);
    rows.splice(lastOfArea < 0 ? rows.length : lastOfArea + 1, 0, row);
    changes.push({ kind: "added", id: slug(sg.title), area: sg.area, phase: sg.phase });
  }
  const listChanged = changes.length > 0;
  // Variant choices go into bindings.json, beside the rules they decide between.
  const store = readBindings(cfg), chosen = store.variants.chosen;
  for (const [id, d] of Object.entries(pm.pmVariants || {})) {
    const next = { chosen: d.chosen || "", rejected: (d.rejected || []).slice().sort(), why: d.why || "" };
    const was = chosen[id] ? { chosen: chosen[id].chosen || "", rejected: (chosen[id].rejected || []).slice().sort(), why: chosen[id].why || "" } : { chosen: "", rejected: [], why: "" };
    if (JSON.stringify(next) === JSON.stringify(was)) continue;
    if (!next.chosen && !next.rejected.length) delete chosen[id]; else chosen[id] = { ...next, at: d.at || "" };
    changes.push({ kind: "variant", id, chosen: next.chosen, rejected: next.rejected });
  }
  if (write && changes.some((c) => c.kind === "variant")) writeBindings(cfg, store);
  // Every call the map holds, not only the ones folded into the files: the map's database alone is no record.
  let snapshot = false;
  if (write && pm && Object.keys(pm).length) {
    const f = snapshotPath(cfg), text = stableJson(pm);
    if (!fs.existsSync(f) || fs.readFileSync(f, "utf8") !== text) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); snapshot = true; }
  }
  if (write && listChanged) {
    let out;
    if (isJson) out = featureRowsJson(rows);
    else {
      const lines = [];
      rows.forEach((r, i) => { if (i && get(r, "area") !== get(rows[i - 1], "area")) lines.push(""); lines.push("  " + JSON.stringify(r) + (i < rows.length - 1 ? "," : "")); });
      out = head + "window." + global + " = [\n" + lines.join("\n").replace(/,\n\n/g, ",\n\n") + "\n];\n";
    }
    fs.writeFileSync(file, out);
  }
  return { changes, file, snapshot };
}

// ---------- variants: several ways of drawing one feature ----------

/** Where a binding sits, as a "design family": a Claude Design canvas as a whole, or one plain HTML board. */
function familyOf(c, file) {
  if (!c || c.kind === "dc") return { key: c ? c.id : file, title: c ? c.title : file };
  return { key: c.id + "/" + file, title: file.replace(/(\.dc)?\.html$/i, "").replace(/^[^-]+ - /, "") };
}
/**
 * Variant groups marked in the rules (tokens with ~variant), with the choice recorded in bindings.json, and
 * proposals: features bound in more than one design family without marks. A proposal whose families bind
 * the same labels is probably one element reused on several screens (`reuse`), not a second way of drawing it.
 */
export function variantGroups(cfg, scanned = null) {
  const { canvases, bindings } = scanned || scan(cfg);
  const store = readBindings(cfg).variants;
  const canvasOf = (id) => canvases.find((c) => c.id === id);
  const groups = {}, proposals = [];
  for (const [id, recs] of Object.entries(bindings)) {
    const names = [...new Set(recs.filter((r) => r.variant).map((r) => r.variant))];
    if (names.length) {
      groups[id] = { chosen: store.chosen[id] || null, shared: recs.filter((r) => !r.variant).length, variants: names.map((n) => {
        const own = recs.filter((r) => r.variant === n);
        return { name: n, title: store.names[n] || n, boards: [...new Set(own.map((r) => r.canvas + "/" + r.board))], count: own.length, steps: new Set(own.filter((r) => r.step != null).map((r) => r.step)).size };
      }) };
      continue;
    }
    const fam = new Map();
    for (const r of recs) {
      const f = familyOf(canvasOf(r.canvas), r.board);
      const x = fam.get(f.key) || { ...f, canvas: r.canvas, boards: new Set(), labels: new Set() };
      x.boards.add(r.board); x.labels.add(r.label); fam.set(f.key, x);
    }
    if (fam.size < 2) continue;
    const list = [...fam.values()].map((x) => ({ name: slug(x.title), title: x.title, canvas: x.canvas, whole: canvasOf(x.canvas) && canvasOf(x.canvas).kind === "dc", boards: [...x.boards], labels: [...x.labels] }));
    // Reused rather than redrawn: every design binds an element that reads like one in each of the others.
    const alike = (x, y) => x.labels.some((l) => y.labels.some((m) => similarity(l, m) >= 0.85));
    proposals.push({ id, reuse: list.every((x) => list.every((y) => x === y || alike(x, y))), families: list });
  }
  return { groups, proposals };
}

/** Marks a feature's bindings on one design (a canvas, or one board) as a named variant. */
export function markVariant(cfg, featureId, { canvas = null, board = null, variant, title = "" } = {}) {
  if (!variant) throw new Error("name the variant (--as <name>)");
  if (!canvas && !board) throw new Error("say where the variant is drawn: --canvas <id> or --board <file>");
  const name = slug(variant), all = readBindings(cfg);
  // A plain HTML board also owns the bindings in the scripts it loads.
  const files = new Set(board ? [board] : []);
  if (board) for (const raw of cfg.canvases || []) {
    if (canvas && raw.id !== canvas) continue;
    const c = loadCanvas(cfg, raw), b = c.boards.find((x) => x.file === board);
    if (b && c.kind === "html" && fs.existsSync(b.path)) for (const x of localAssets(fs.readFileSync(b.path, "utf8"), path.dirname(b.path))) if (x.kind === "js") files.add(path.relative(c.dir, x.path).split(path.sep).join("/"));
  }
  let marked = 0;
  for (const r of all.rules) {
    if ((canvas && r.canvas !== canvas) || (board && !files.has(r.file))) continue;
    const toks = ruleTokens(r);
    if (!toks.some((t) => t.id === featureId)) continue;
    setRuleTokens(r, toks.map((t) => (t.id === featureId ? { ...t, variant: name } : t)));
    marked++;
  }
  if (!marked) throw new Error(`no binding of "${featureId}" on ${board || canvas}`);
  if (title) all.variants.names[name] = title;
  writeBindings(cfg, all);
  return { name, marked };
}

/** Removes the rules of rejected variants that are no longer on the design. */
export function pruneVariants(cfg) {
  const gone = new Set(check(cfg).variantsGone.map((x) => x.id + "~" + x.variant));
  const all = readBindings(cfg), chosen = all.variants.chosen;
  const rejected = (t) => { const c = chosen[t.id]; return !!c && ((!!c.chosen && c.chosen !== t.variant) || (c.rejected || []).includes(t.variant)); };
  const removed = [];
  all.rules = all.rules.filter((r) => {
    const toks = ruleTokens(r);
    const drop = toks.length > 0 && toks.every((t) => t.variant && gone.has(t.id + "~" + t.variant) && rejected(t));
    if (drop) removed.push(r);
    return !drop;
  });
  if (removed.length) writeBindings(cfg, all);
  return { removed };
}

/** Screens a board names: its own title ("B4 · Summary") and every data-screen-label ("A1 Home") inside it. */
function screensOf(c, b, src) {
  const out = [];
  const add = (v, fromTitle) => {
    const t = decode(String(v || "")).trim();
    const m = /^(\S{1,6})\s+(?:·\s+)?(.+)$/.exec(t);
    if (m && /\d/.test(m[1]) && !/[–,]/.test(m[1])) out.push({ code: m[1], label: m[2], canvas: c.id, board: b.file });
    else if (t && !fromTitle) out.push({ code: t, label: t, canvas: c.id, board: b.file });
  };
  add(b.title, true);
  for (const m of src.matchAll(/data-screen-label="([^"]+)"/g)) add(m[1], false);
  return out;
}

// ---------- self-healing: when a rule breaks, propose the closest remaining element ----------

function similarity(a, b) {
  const norm = (x) => String(x || "").toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();
  const A = norm(a), Bn = norm(b);
  if (!A || !Bn) return 0;
  if (A === Bn) return 1;
  const grams = (t) => { const m = new Map(); for (let i = 0; i < t.length - 1; i++) { const g = t.slice(i, i + 2); m.set(g, (m.get(g) || 0) + 1); } return m; };
  const x = grams(A), y = grams(Bn);
  let inter = 0;
  for (const [g, n] of x) inter += Math.min(n, y.get(g) || 0);
  return (2 * inter) / Math.max(1, A.length - 1 + Bn.length - 1);
}
/** A stable name for a rule, usable as a database document id. */
export function ruleKey(r) { return (r.canvas + "~" + r.file + "~" + r.feature).replace(/[^A-Za-z0-9_\-.~:@+]/g, "-").slice(0, 180); }

/** For each broken element rule, the most similar element of the same kind that no working rule already uses. */
/** When a fix for a lost binding is applied by the rule alone: same kind of element, near-identical words, no close second. */
export const AUTO_FIX = { score: 0.95, margin: 0.1 };
export function healProposals(cfg, gone = null) {
  const rules = loadRules(cfg) || [], out = [];
  const goneKeys = new Set((gone || check(cfg).variantsGone).map((x) => x.id + "~" + x.variant));
  const isGone = (r) => { const t = parseTokens(r.feature); return t.length > 0 && t.every((x) => x.variant && goneKeys.has(x.id + "~" + x.variant)); };
  for (const raw of cfg.canvases || []) {
    const c = loadCanvas(cfg, raw);
    for (const b of c.boards) { if (b.missing) continue;
      if (!fs.existsSync(b.path)) continue;
      const src = readBoard(c, b), els = elementsFrom(src);
      const own = rules.filter((r) => r.canvas === c.id && r.file === b.file && r.find);
      const hitOf = (r) => findMatches(src, els, r.find)[(r.find.nth || 1) - 1];
      const taken = new Set(own.map(hitOf).filter(Boolean));
      for (const r of own) {
        if (hitOf(r) || isGone(r)) continue;
        const attrName = r.find.attr ? r.find.attr.split("=")[0] : "";
        const want = r.find.text || r.find.textStarts || (r.find.attr || "").replace(/^[^=]+="|"$/g, "");
        let best = null, second = 0;
        for (const e of els) {
          if (e.tag !== r.find.tag || taken.has(e)) continue;
          const a = parseAttrs(e.attrsSrc), t = textOf(src, e);
          const cands = [r.find.textStarts ? t.slice(0, want.length + 12) : t, decode(a["aria-label"] || ""), attrName ? decode(a[attrName] || "") : ""].filter(Boolean);
          const score = Math.max(0, ...cands.map((x) => similarity(want, x)));
          if (!best || score > best.score) { second = best ? best.score : second; best = { e, score }; } else if (score > second) second = score;
        }
        if (best && best.score >= 0.5) {
          const score = Math.round(best.score * 100) / 100, margin = Math.round((best.score - second) * 100) / 100;
          // Safe to apply without anyone looking: an element of the same kind, nearly the same words, and no close second.
          out.push({ key: ruleKey(r), canvas: c.id, file: b.file, feature: r.feature, label: r.label || want, old: r.find,
            find: locatorFor(src, els, best.e), to: labelOf(src, best.e), tag: best.e.tag, score, margin, auto: score >= AUTO_FIX.score && margin >= AUTO_FIX.margin });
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
 */
export function boardRenames(cfg) {
  const rules = loadRules(cfg) || [], out = [];
  for (const raw of cfg.canvases || []) {
    const c = loadCanvas(cfg, raw), present = c.boards.filter((b) => !b.missing), files = new Set(present.map((b) => b.file));
    for (const from of [...new Set(rules.filter((r) => r.canvas === c.id && r.find && !files.has(r.file)).map((r) => r.file))]) {
      const own = rules.filter((r) => r.canvas === c.id && r.file === from && r.find);
      const scored = present.map((b) => { const src = readBoard(c, b), els = elementsFrom(src); return { to: b.file, found: own.filter((r) => findMatches(src, els, r.find).length > 0).length }; }).sort((a, b) => b.found - a.found || a.to.localeCompare(b.to));
      const best = scored[0], second = scored[1] ? scored[1].found : 0;
      if (best && best.found) out.push({ canvas: c.id, from, to: best.to, rules: own.length, found: best.found, auto: best.found / own.length >= 0.8 && best.found > second });
    }
  }
  return out;
}
export function applyRenames(cfg, list) {
  const store = readBindings(cfg);
  let n = 0;
  for (const x of list) for (const r of store.rules) if (r.canvas === x.canvas && r.file === x.from) { r.file = x.to; n++; }
  if (n) writeBindings(cfg, store);
  return n;
}

/** What a draft of a board would break: rules that find their element now but not in the draft, by feature and step. */
export function impactOf(cfg, file, draftSrc) {
  const { canvas: c, board: b } = boardFor(cfg, file);
  const rules = (loadRules(cfg) || []).filter((r) => r.canvas === c.id && r.file === b.file && r.find);
  const names = Object.fromEntries(loadFeatures(cfg).map((f) => [f.id, f.name]));
  const curSrc = readBoard(c, b), now = applyHtmlRules(curSrc, rules).report, then = applyHtmlRules(draftSrc, rules).report;
  const breaks = [];
  then.forEach((x, i) => {
    if (x.status === "ok" || now[i].status !== "ok") return;
    breaks.push({ status: x.status, label: x.rule.label || x.rule.find.text || x.rule.find.attr || "", features: parseTokens(x.rule.feature).map((t) => (names[t.id] || t.id) + (t.step != null ? " step " + t.step : "") + (t.variant ? " (" + t.variant + ")" : "")) });
  });
  return { board: b.file, breaks, changes: elementChanges(curSrc, draftSrc) };
}

// ---------- does every Claude Design board still render? ----------

/**
 * Renders every bound Claude Design board of the built map in a headless Chrome, with the map's runtime or a candidate,
 * and counts the bound elements that appear. A board whose elements do not appear means the boards' format or the runtime
 * changed. Needs Chrome (CHROME_PATH); without it, says so and checks nothing.
 */
export async function renderCheck(cfg, { runtime = null } = {}) {
  const { findChrome, launch, serve } = await import("./cdp.mjs");
  const chrome = findChrome();
  if (!chrome) return { chrome: false, boards: [] };
  const res = build(cfg);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "feature-bind-render-"));
  fs.cpSync(res.out, dir, { recursive: true });
  if (runtime) fs.copyFileSync(runtime, path.join(dir, "dc-runtime.js"));
  const srv = await serve(dir), page = await launch(chrome);
  try {
    await page.goto(srv.url + "/index.html");
    const boards = await page.eval(`(async () => {
      const D = window.FEATURE_BIND, out = [], rt = D.runtime ? await (await fetch(D.runtime)).text() : "";
      for (const c of D.canvases.filter((x) => x.kind === "dc")) {
        const pay = await (await fetch(c.src)).json();
        for (const b of pay.boards) {
          const expected = (b.html.match(/data-fb-key=/g) || []).length;
          if (!expected) continue;
          const def = c.boards.find((x) => x.file === b.file) || { w: 1440, h: 900 };
          const f = document.createElement("iframe");
          f.style.cssText = "position:fixed;left:-30000px;top:0;border:0;width:" + def.w + "px;height:" + def.h + "px";
          document.body.appendChild(f);
          await new Promise((r) => { f.onload = r; f.srcdoc = FeatureBind.withRuntime(b.html, rt, c.runtimeRef); });
          let rendered = 0;
          for (let k = 0; k < 40; k++) { rendered = f.contentDocument.querySelectorAll("[data-fb-key]").length; if (rendered >= expected) break; await new Promise((r) => setTimeout(r, 100)); }
          out.push({ canvas: c.id, board: b.file, expected, rendered });
          f.remove();
        }
      }
      return out;
    })()`);
    return { chrome: true, boards, errors: page.errors.slice() };
  } finally { await page.close(); srv.close(); fs.rmSync(dir, { recursive: true, force: true }); }
}
/** A board renders when at least half of its bound elements appear (some sit in states a board does not open on). */
export const RENDERS = (b) => b.rendered >= Math.ceil(b.expected / 2);

// ---------- every data file against its schema (tool/schemas), and the values that depend on the settings ----------

/** Edits between two words (insert, delete, change, or swap two neighbours), for "did you mean". */
function editDistance(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return d[a.length][b.length];
}
function closest(k, keys) {
  let best = null, dist = Infinity;
  for (const x of keys) { const e = editDistance(k.toLowerCase(), x.toLowerCase()); if (e < dist) { dist = e; best = x; } }
  return best && dist <= Math.max(1, Math.floor(k.length / 3)) ? best : null;
}
/** A small JSON Schema check (type, enum, required, properties, additionalProperties, items, anyOf, minLength). */
export function validate(schema, v, where, out = []) {
  if (schema.anyOf) { if (!schema.anyOf.some((sub) => !validate(sub, v, where).length)) out.push(`${where}: does not match any allowed shape`); return out; }
  const t = Array.isArray(v) ? "array" : v === null ? "null" : typeof v;
  const types = schema.type ? [].concat(schema.type) : null;
  if (types && !types.includes(t)) { out.push(`${where}: expected ${types.join(" or ")}, found ${t}`); return out; }
  if (schema.enum && !schema.enum.includes(v)) out.push(`${where}: ${JSON.stringify(v)} is not one of ${schema.enum.join(", ")}`);
  if (t === "string" && schema.minLength && v.length < schema.minLength) out.push(`${where}: empty`);
  if (t === "object") {
    for (const k of schema.required || []) if (!(k in v)) out.push(`${where}: missing "${k}"`);
    const props = schema.properties || {};
    for (const [k, val] of Object.entries(v)) {
      if (props[k]) validate(props[k], val, `${where}.${k}`, out);
      else if (schema.additionalProperties === false) { const near = closest(k, Object.keys(props)); out.push(`${where}: unknown field "${k}"${near ? ` (did you mean "${near}"?)` : ""}`); }
      else if (schema.additionalProperties && typeof schema.additionalProperties === "object") validate(schema.additionalProperties, val, `${where}.${k}`, out);
    }
  }
  if (t === "array" && schema.items) v.forEach((x, i) => validate(schema.items, x, `${where}[${i}]`, out));
  return out;
}
const SCHEMA_DIR = path.join(path.dirname(new URL(import.meta.url).pathname), "schemas");
function schemaOf(name) { const f = path.join(SCHEMA_DIR, name + ".schema.json"); return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : null; }
/** Problems in the data files: shapes and field names by schema, then phases and statuses by the settings. */
export function dataProblems(cfg) {
  const out = [], sch = (n) => schemaOf(n);
  const fFile = rel(cfg, cfg.features.file);
  if (sch("config")) { const raw = cfg.__file && fs.existsSync(cfg.__file) ? JSON.parse(fs.readFileSync(cfg.__file, "utf8")) : null; if (raw) validate(sch("config"), raw, "config", out); }
  if (fs.existsSync(fFile) && fFile.endsWith(".json") && sch("features")) {
    const rows = JSON.parse(fs.readFileSync(fFile, "utf8")), item = sch("features").items;
    rows.forEach((r, i) => validate(item, r, `feature "${(r && (r.name || r.id)) || "#" + (i + 1)}"`, out));
  }
  const proj = loadProject(cfg);
  if (proj && sch("project")) validate(sch("project"), proj, "settings", out);
  if (cfg.plan) for (const k of ["suggestions", "decisions", "conflicts", "flows", "boards"]) {
    const f = path.join(rel(cfg, cfg.plan), k + ".json");
    if (fs.existsSync(f) && sch(k)) validate(sch(k), JSON.parse(fs.readFileSync(f, "utf8")), k, out);
  }
  try {
    const phases = new Set(((proj && proj.phases) || []).map((p) => String(p.k))), statuses = new Set(((proj && proj.statuses) || [{ k: "live" }, { k: "clickable" }, { k: "drawn" }, { k: "none" }]).map((x) => x.k));
    for (const f of loadFeatures(cfg)) {
      if (phases.size && f.phase !== "-" && !phases.has(f.phase)) out.push(`feature "${f.name}": phase "${f.phase}" is not one of the phases in the settings`);
      if (f.status && !statuses.has(f.status)) out.push(`feature "${f.name}": status "${f.status}" is not one of the statuses in the settings`);
    }
  } catch (e) { out.push(e.message); }
  return out;
}

export function applyHeal(cfg, keys) {
  const props = healProposals(cfg).filter((x) => keys === "all" || keys.includes(x.key));
  if (!props.length) return { applied: [] };
  const file_ = rel(cfg, cfg.rules || "bindings.json");
  const all = JSON.parse(fs.readFileSync(file_, "utf8"));
  for (const x of props) {
    const r = all.rules.find((y) => y.find && ruleKey(y) === x.key && JSON.stringify(y.find) === JSON.stringify(x.old));
    if (r) r.find = x.find;
  }
  fs.mkdirSync(path.dirname(file_), { recursive: true });
  fs.writeFileSync(file_, JSON.stringify(all, null, 1) + "\n");
  return { applied: props };
}

// ---------- sync with the live designs ----------
//
// Claude lists each design's files in Claude (with their sha256) and writes them to a "live" file:
//   { "<canvas id>": { "version": "<artifact version>", "files": { "project/Export.dc.html": "<sha256 or its first 32 hex>" } } }
// status() compares that with the local copies: what to pull, which boards are new, what is gone.
// With --record it writes sync.json, which the build puts on the page.

const sha256 = (buf) => crypto.createHash("sha256").update(buf).digest("hex");

/** Every local file a design depends on: canvas.json, its boards, and the stylesheets and scripts plain boards load. */
export function deps(cfg) {
  return (cfg.canvases || []).map((raw) => {
    const c = loadCanvas(cfg, raw), files = new Set();
    const cj = path.join(c.dir, raw.canvas || "canvas.json");
    if (fs.existsSync(cj) || c.kind === "dc") files.add(cj);
    for (const b of c.boards) {
      files.add(b.path);
      if (c.kind === "html" && fs.existsSync(b.path)) for (const a of localAssets(fs.readFileSync(b.path, "utf8"), path.dirname(b.path))) files.add(a.path);
    }
    return { canvas: c, root: (raw.artifact && raw.artifact.root) || "", files: [...files].map((abs) => ({ abs, rel: path.relative(c.dir, abs).split(path.sep).join("/"), sha: fs.existsSync(abs) ? sha256(fs.readFileSync(abs)) : null })) };
  });
}

/** Where a Claude Design canvas keeps its runtime, newest first. */
export const RUNTIME_PATHS = ["artifact-type/dc-runtime.js", "artifact-type/compat/support.js"];
export function status(cfg, live) {
  const prev = readSync(cfg) || { canvases: [] };
  return deps(cfg).map(({ canvas: c, root, files }) => {
    const L = live && live[c.id];
    const before = (prev.canvases || []).find((x) => x.id === c.id) || null;
    const res = { id: c.id, title: c.title, url: c.url, version: L ? L.version : before ? before.version : null, lastVersion: before ? before.version : null, files: {}, pull: [], gone: [], newBoards: [] };
    for (const f of files) {
      res.files[f.rel] = f.sha;
      if (!L) continue;
      const lv = L.files[root + f.rel];
      if (lv == null) res.gone.push(root + f.rel);
      else if (!f.sha || !f.sha.startsWith(String(lv).toLowerCase())) res.pull.push(root + f.rel);
    }
    if (L && c.kind === "dc") for (const p of Object.keys(L.files)) if (p.startsWith(root) && /\.dc\.html$/.test(p) && !files.some((f) => root + f.rel === p)) res.newBoards.push(p);
    res.changedSinceLast = before && before.files ? Object.keys(res.files).filter((k) => before.files[k] !== res.files[k]) : [];
    // The design's own runtime (the canvas ships it beside the boards): its hash is recorded; a change is said, never followed.
    const rt = L ? Object.entries(L.files).find(([p]) => RUNTIME_PATHS.includes(p)) : null;
    res.runtime = rt ? { path: rt[0], sha: String(rt[1]).toLowerCase() } : (before && before.runtime) || null;
    res.runtimeChanged = !!(rt && before && before.runtime && !res.runtime.sha.startsWith(before.runtime.sha) && !before.runtime.sha.startsWith(res.runtime.sha));
    return res;
  });
}

// ---------- build ----------

/** What the last sync with the live designs recorded (written by the sync procedure), if any. */
function readSync(cfg) {
  const f = rel(cfg, cfg.syncFile || "sync.json");
  try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return null; }
}

// ---------- the map's news: what changed for each feature since the previous build ----------

const NEWS_KEEP = 100;
const plural = (n, word) => n + " " + word + (n === 1 ? "" : "s");
const shortHash = (s) => crypto.createHash("sha1").update(s).digest("hex").slice(0, 12);
/** One bound element as it looks on the design: its own markup without the binding attributes, so binding it differently is not a design change. */
function elementPrint(src, el) {
  return shortHash(src.slice(el.start, el.end).replace(/\s(?:data-feature(?:-[a-z]+)?|data-fb-key)="[^"]*"/g, "").replace(/\s+/g, " "));
}
/** Per feature, one hash of how its elements look on every design, variants included. */
export function designPrints(bindings) {
  const out = {};
  for (const [id, list] of Object.entries(bindings)) out[id] = shortHash(list.map((b) => `${b.canvas}/${b.board}~${b.variant || ""}:${b.sig || ""}`).sort().join("|"));
  return out;
}
/**
 * Records what changed since the previous build in the change log (changelog.json beside the config):
 * features whose elements changed on a design, features put on or taken off the design, features added,
 * removed, moved to another phase or edited in the list, and the boards whose files changed. A build that
 * changes nothing adds nothing; the first build only records where things stand. Returns the kept entries.
 */
export function recordNews(cfg, res, boardChanges = [], now = new Date().toISOString()) {
  const file = rel(cfg, cfg.changelog || "changelog.json");
  let raw = "", log = null;
  try { raw = fs.readFileSync(file, "utf8"); log = JSON.parse(raw); } catch { log = null; }
  const prints = designPrints(res.bindings), rows = {}, boards = {}, titles = {};
  for (const f of res.features) rows[f.id] = [f.phase, shortHash([f.name, f.area, f.desc, f.status, f.note].join("\u0001")), f.name];
  for (const c of res.canvases) for (const b of c.boards) {
    if (!fs.existsSync(b.path)) continue;
    boards[c.id + "/" + b.file] = shortHash(fs.readFileSync(b.path));
    titles[c.id + "/" + b.file] = b.title;
  }
  const entries = log && Array.isArray(log.entries) ? log.entries.slice() : [];
  let entry = null;
  if (log && log.prints && log.rows) {
    const was = log.prints, had = log.rows, hadBoards = log.boards || {}, known = (id) => !!rows[id];
    const e = {
      changed: Object.keys(prints).filter((id) => known(id) && was[id] && was[id] !== prints[id]),
      bound: Object.keys(prints).filter((id) => known(id) && !was[id]),
      unbound: Object.keys(was).filter((id) => known(id) && !prints[id]),
      added: Object.keys(rows).filter((id) => !had[id]),
      removed: Object.keys(had).filter((id) => !rows[id]).map((id) => ({ id, name: had[id][2] || id })),
      moved: Object.keys(rows).filter((id) => had[id] && had[id][0] !== rows[id][0]).map((id) => ({ id, from: had[id][0], to: rows[id][0] })),
      edited: Object.keys(rows).filter((id) => had[id] && had[id][1] !== rows[id][1]),
      boards: Object.keys(boards).filter((k) => hadBoards[k] !== boards[k]).map((k) => {
        const cut = k.indexOf("/"), canvas = k.slice(0, cut), board = k.slice(cut + 1);
        const ch = boardChanges.find((x) => x.canvas === canvas && x.board === board);
        const out = { canvas, board, title: titles[k] };
        if (!hadBoards[k]) out.new = true;
        else if (ch) { out.added = ch.added.length; out.removed = ch.removed.length; }
        return out;
      })
    };
    for (const k of Object.keys(e)) if (!e[k].length) delete e[k];
    if (Object.keys(e).length) entry = { at: now, ...e };
  }
  if (entry) entries.push(entry);
  const kept = entries.slice(-NEWS_KEEP);
  const text = JSON.stringify({ prints, rows, boards, entries: kept }, null, 1) + "\n";
  if (text !== raw) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); }
  return { entries: kept, entry };
}
/** One line for the build's output: what this build recorded as news. */
export function newsLine(entry) {
  if (!entry) return "";
  const n = (k) => (entry[k] || []).length, parts = [];
  if (n("changed")) parts.push(plural(n("changed"), "feature") + " changed on the design");
  if (n("bound")) parts.push(n("bound") + " now on the design");
  if (n("unbound")) parts.push(n("unbound") + " off the design");
  if (n("added")) parts.push(n("added") + " added");
  if (n("removed")) parts.push(n("removed") + " removed");
  if (n("moved")) parts.push(n("moved") + " moved to another phase");
  if (n("edited")) parts.push(n("edited") + " edited in the list");
  if (n("boards")) parts.push(plural(n("boards"), "board") + " changed");
  return parts.join(", ");
}

const BUILD_ID_SLOT = "__feature_map_build_id__";

// ---------- views for reading outside the map: FEATURES.md and DESIGNS.md, generated at each build ----------

const mdCell = (t) => String(t == null ? "" : t).replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
/** Writes FEATURES.md and DESIGNS.md beside the config: the same data as the map, as tables; never edited by hand. */
export function writeViews(cfg, res, entries) {
  if (cfg.views === false) return [];
  const project = loadProject(cfg) || {}, name = project.name || "Project", map = /^https:\/\//.test(project.url || "") ? project.url : "";
  const snap = fs.existsSync(snapshotPath(cfg)) ? JSON.parse(fs.readFileSync(snapshotPath(cfg), "utf8")) : {}, pmF = snap.pmFeatures || {};
  const checks = fs.existsSync(checksPath(cfg)) ? JSON.parse(fs.readFileSync(checksPath(cfg), "utf8")).status || {} : {};
  const issues = fs.existsSync(issuesPath(cfg)) ? JSON.parse(fs.readFileSync(issuesPath(cfg), "utf8")).byFeature || {} : {};
  const plats = project.platforms || [], phases = Object.fromEntries((project.phases || []).map((p) => [String(p.k), p.short || p.t])), statuses = Object.fromEntries((project.statuses || []).map((x) => [x.k, x.t]));
  const head = (title) => `# ${name}: ${title}\n\nGenerated by the feature-map tool at each build from the files in this folder; do not edit it here${map ? ` (work in [the map](${map}))` : ""}.\n`;
  const link = (f) => map ? `[${mdCell(f.name)}](${map}#f-${f.id})` : mdCell(f.name);
  const byArea = new Map();
  for (const f of res.features) { if (!byArea.has(f.area)) byArea.set(f.area, []); byArea.get(f.area).push(f); }
  const walk = (id) => (res.bindings[id] || []).filter((b) => b.step != null).length;
  let F = head("features") + `\n${res.features.length} features · ${res.bound.length} on the design · ${res.features.filter((f) => walk(f.id)).length} with a walkthrough\n`;
  for (const [area, list] of byArea) {
    F += `\n## ${area || "No area"}\n\n| Feature | Phase | Status | Priority | On the design |${plats.length ? " Checks |" : ""} Issues |\n|---|---|---|---|---|${plats.length ? "---|" : ""}---|\n`;
    for (const f of list) {
      const d = pmF[f.id] || {}, n = (res.bindings[f.id] || []).length, w = walk(f.id), open = (issues[f.id] || []).filter((x) => x.state === "open").length;
      const design = f.quality ? "a quality, no screen" : w ? `${w}-step walkthrough` : n ? `${n} outlined` : "not on the design";
      const ck = plats.map((p) => { const c = (checks[f.id] || {})[p.k]; return `${p.t} ${c ? { works: "✓", differs: "≈", fails: "✗" }[c.v] : "—"}`; }).join(" ");
      F += `| ${link(f)}${f.retired ? " (no longer in the checklist)" : ""}${d.confirmed ? "" : " ·draft"} | ${mdCell(phases[d.phase || f.phase] || d.phase || f.phase)} | ${mdCell(statuses[f.status] || f.status)} | ${mdCell(d.priority || "")} | ${design} |${plats.length ? ` ${ck} |` : ""} ${open ? open + " open" : ""} |\n`;
    }
  }
  F += "\n·draft: drafted by Claude, not yet confirmed in the map.\n";
  const lastChange = {};
  for (const e of entries || []) for (const b of e.boards || []) lastChange[b.canvas + "/" + b.board] = String(e.at || "").slice(0, 10);
  let D = head("designs");
  for (const c of res.canvases) {
    D += `\n## ${mdCell(c.title)}${/^https:\/\//.test(c.url || "") ? ` · [open in Claude](${c.url})` : ""}\n\n| Board | Features on it | Last changed |\n|---|---|---|\n`;
    for (const b of c.boards.filter((x) => !x.missing)) {
      const on = res.features.filter((f) => (res.bindings[f.id] || []).some((x) => x.canvas === c.id && x.board === b.file)).map((f) => f.name);
      D += `| ${mdCell(b.title)} (\`${mdCell(b.file)}\`) | ${mdCell(on.join(", ")) || "none"} | ${lastChange[c.id + "/" + b.file] || ""} |\n`;
    }
  }
  const out = [];
  for (const [file, text] of [["FEATURES.md", F], ["DESIGNS.md", D]]) {
    const f = path.join(cfg.__dir, file);
    if (!fs.existsSync(f) || fs.readFileSync(f, "utf8") !== text) fs.writeFileSync(f, text);
    out.push(f);
  }
  return out;
}

/**
 * What a build changed, in feature names, written by code: the change log's entry for this build and the
 * binding problems now open. It is what the plugin shows and reports, so no model rewrites it.
 */
export function summaryOf(res, entry) {
  const names = Object.fromEntries(res.features.map((f) => [f.id, f.name]));
  const name = (x) => (typeof x === "string" ? names[x] || x : x.name || names[x.id] || x.id);
  const ofToken = (t) => name(String(t).split(/\s+/)[0].split(/[:~]/)[0]);
  const out = [];
  if (entry) {
    const list = (k, label) => { if ((entry[k] || []).length) out.push(label + ": " + entry[k].map(name).join(", ")); };
    list("changed", "Changed on the design");
    list("bound", "Now on the design");
    list("unbound", "No longer on the design");
    list("added", "Added to the list");
    list("removed", "Removed from the list");
    if ((entry.moved || []).length) out.push("Moved to another phase: " + entry.moved.map((m) => `${name(m.id)} (${m.from} → ${m.to})`).join(", "));
    list("edited", "Edited in the list");
    if ((entry.boards || []).length) out.push("Boards changed: " + entry.boards.map((b) => b.title + (b.new ? " (new)" : b.added != null ? ` (+${b.added} / −${b.removed} elements)` : "")).join(", "));
  }
  const kinds = [["broken", "Bindings lost"], ["shifted", "Bindings that may point elsewhere"], ["variant-gone", "Ways no longer on the design"], ["unknown", "Bindings to features not in the list"]];
  for (const [k, label] of kinds) {
    const ps = res.problems.filter((p) => p.kind === k);
    if (ps.length) out.push(label + ": " + ps.map((p) => `${ofToken(p.id)} (${p.detail || (p.where || []).join(", ")})`).join("; "));
  }
  return out.length ? out : ["No change to any feature."];
}

/** Copy of a board with data-fb-key="<n>" on every bound element (n = its order in scan()), so the viewer can find it at runtime. */
export function withKeys(src) {
  const list = boundElements(src).map((b, order) => ({ el: b.el, order }));
  let out = src;
  for (const { el, order } of list.reverse()) {
    const tag = setAttr(out.slice(el.start, el.openEnd), "data-fb-key", String(order));
    out = out.slice(0, el.start) + tag + out.slice(el.openEnd);
  }
  return out;
}

export function build(cfg) {
  const res = check(cfg);
  const out = rel(cfg, cfg.out || "dist");
  fs.mkdirSync(path.join(out, "boards"), { recursive: true });
  const files = {}, changes = [], unbound = [];
  const heal = healProposals(cfg, res.variantsGone);
  const vg = variantGroups(cfg, res);
  const screens = [], seenCode = new Set();
  const healFile = rel(cfg, cfg.heal || "heal.json");
  if (heal.length) { fs.mkdirSync(path.dirname(healFile), { recursive: true }); fs.writeFileSync(healFile, JSON.stringify(heal, null, 1) + "\n"); } else if (fs.existsSync(healFile)) fs.unlinkSync(healFile);
  let runtimeName = null;
  for (const c of res.canvases) {
    const ctx = { rules: loadRules(cfg) };
    const hdir = path.join(historyDir(cfg), c.id);
    const meta = fs.existsSync(path.join(hdir, ".meta.json")) ? JSON.parse(fs.readFileSync(path.join(hdir, ".meta.json"), "utf8")) : {};
    const payload = { id: c.id, boards: c.boards.filter((b) => !b.missing).map((b) => {
      const entry = { file: b.file, html: collectBoard(c, b, { build: true, ctx }).html };
      const relFile = path.relative(c.dir, b.path).split(path.sep).join("/");
      const hf = path.join(hdir, relFile);
      if (fs.existsSync(hf) && !b.image) {
        const prevSrc = fs.readFileSync(hf, "utf8"), curSrc = fs.readFileSync(b.path, "utf8");
        if (prevSrc !== curSrc) {
          entry.prev = collectBoard(c, b, { build: true, src: prevSrc }).html;
          entry.prevAt = (meta[relFile] || {}).replacedAt || "";
          changes.push({ canvas: c.id, board: b.file, title: b.title, at: entry.prevAt, ...elementChanges(prevSrc, curSrc) });
        }
      }
      unbound.push({ canvas: c.id, board: b.file, title: b.title, items: b.image ? [] : unboundOf(boundSource(c, b.path, ctx)) });
      if (fs.existsSync(b.path) && !b.image) for (const sc of screensOf(c, b, fs.readFileSync(b.path, "utf8"))) if (!seenCode.has(sc.code)) { seenCode.add(sc.code); screens.push(sc); }
      return entry;
    }) };
    const name = "boards/" + c.id + ".json";
    fs.writeFileSync(path.join(out, name), JSON.stringify(payload));
    for (const b of c.boards.filter((x) => x.image && !x.missing)) {
      const pub = `img/${c.id}/${b.file}`;
      fs.mkdirSync(path.dirname(path.join(out, pub)), { recursive: true });
      fs.copyFileSync(b.path, path.join(out, pub));
      files[pub] = path.relative(process.cwd(), path.join(out, pub));
    }
    files[name] = path.relative(process.cwd(), path.join(out, name));
    if (c.runtime && !runtimeName) {
      runtimeName = "dc-runtime.js";
      fs.copyFileSync(c.runtime, path.join(out, runtimeName));
      files[runtimeName] = path.relative(process.cwd(), path.join(out, runtimeName));
    }
  }
  const featureMeta = {};
  for (const f of res.features) featureMeta[f.id] = { name: f.name, area: f.area, phase: f.phase };
  const news = recordNews(cfg, res, changes);
  // Element prints only serve the change log; the page does not need them.
  const pageBindings = {};
  for (const [id, list] of Object.entries(res.bindings)) pageBindings[id] = list.map(({ sig, ...b }) => b);
  const data = {
    // Filled in once the page and its files are written: a hash of all of them, so the published map can be checked.
    buildId: BUILD_ID_SLOT,
    runtime: runtimeName,
    canvases: res.canvases.map((c) => ({ id: c.id, title: c.title, url: c.url, kind: c.kind === "images" ? "html" : c.kind, clearStorage: c.clearStorage, src: "boards/" + c.id + ".json", runtimeRef: c.kind === "dc" ? "support.js" : null, boards: c.boards.filter((b) => !b.missing).map((b) => ({ file: b.file, title: b.title, w: b.w, h: b.h, live: b.live || undefined, views: b.views || undefined })) })),
    features: featureMeta,
    variants: vg.groups,
    variantsGone: res.variantsGone,
    screens,
    bindings: pageBindings,
    problems: res.problems,
    rules: res.rules ? res.rules.length : 0,
    changes,
    unbound,
    heal,
    news: news.entries,
    checks: fs.existsSync(checksPath(cfg)) ? JSON.parse(fs.readFileSync(checksPath(cfg), "utf8")) : null,
    issues: fs.existsSync(issuesPath(cfg)) ? JSON.parse(fs.readFileSync(issuesPath(cfg), "utf8")).byFeature : null,
    parity: fs.existsSync(parityPath(cfg)) ? JSON.parse(fs.readFileSync(parityPath(cfg), "utf8")).byFeature : null,
    sync: readSync(cfg)
  };
  const page = rel(cfg, cfg.page);
  let html = fs.readFileSync(page, "utf8");
  // A shared panel template takes the project's name, logo and intro text, then its settings, rows and notes below.
  const project = loadProject(cfg) || {};
  const escHtml = (t) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  html = html.replace(/__PROJECT_NAME__/g, escHtml(project.name || "Project"))
    .replace(/__PROJECT_LOGO__/g, escHtml(project.logo || String(project.name || "Project").toUpperCase()))
    .replace(/__BOARDS_INTRO__/g, () => project.boardsIntro || "Where each feature is drawn, and which screens open inside this page.");
  html = html.replace(/<!--\s*@inline\s+(\S+)\s*-->/g, (_, p) => {
    const f = path.resolve(path.dirname(page), p);
    const body = fs.readFileSync(f, "utf8");
    if (f.endsWith(".css")) return "<style>\n" + body + "\n</style>";
    return "<script>\n" + body.replace(/<\/script/gi, "<\\/script") + "\n</script>";
  });
  html = html.replace(/<!--\s*@feature-bind-data\s*-->/, () => "<script>window.FEATURE_BIND = " + JSON.stringify(data).replace(/<\/script/gi, "<\\/script") + ";</script>");
  const script = (code) => "<script>\n" + code.replace(/<\/script/gi, "<\\/script") + "\n</script>";
  const rows = res.features.map(({ i, ...row }) => row);
  html = html.replace(/<!--\s*@project\s*-->/, () => [
    cfg.project && fs.existsSync(rel(cfg, cfg.project)) ? script(cfg.project.endsWith(".json") ? "window.PROJECT = " + JSON.stringify(loadProject(cfg)) + ";" : fs.readFileSync(rel(cfg, cfg.project), "utf8")) : script("window.PROJECT = {};"),
    script("window.FEATURE_ROWS = " + JSON.stringify(rows) + ";"),
    cfg.plan ? script("window.PM_DATA = " + JSON.stringify(loadPlan(cfg)) + ";") : cfg.pmData ? script(fs.readFileSync(rel(cfg, cfg.pmData), "utf8")) : script("window.PM_DATA = {};")
  ].join("\n"));
  // The interface in the project's language, when the template has a dictionary for it; English otherwise.
  html = html.replace(/<!--\s*@i18n\s*-->/, () => {
    const dict = project.language && path.join(path.dirname(page), "i18n", project.language + ".json");
    if (!dict || !fs.existsSync(dict)) return "";
    return script("window.FEATURE_MAP_I18N = " + fs.readFileSync(dict, "utf8").trim() + ";") + "\n" + script(fs.readFileSync(path.join(path.dirname(page), "i18n", "translate.js"), "utf8"));
  });
  html = html.replace(/<!--\s*@project-reference\s*-->/, () => cfg.reference && fs.existsSync(rel(cfg, cfg.reference))
    ? fs.readFileSync(rel(cfg, cfg.reference), "utf8")
    : '<section class="view" id="v-product" hidden aria-labelledby="prod-h"><div class="vhead"><h1 id="prod-h">Reference</h1><p>Product rules and notes go in reference.html, next to the feature list.</p></div></section>');
  // The build's id: a hash of the page and every file published with it. Same inputs, same id; the plugin finds it in
  // the published page and compares the other files by hash, so a publish can be checked rather than trusted.
  const fileHashes = {};
  for (const k of Object.keys(files).sort()) fileHashes[k] = crypto.createHash("sha256").update(fs.readFileSync(path.resolve(process.cwd(), files[k]))).digest("hex");
  const buildId = crypto.createHash("sha256").update(html + "\n" + JSON.stringify(fileHashes)).digest("hex").slice(0, 16);
  html = html.replace(BUILD_ID_SLOT, buildId);
  fs.writeFileSync(path.join(out, "index.html"), html);
  const summary = summaryOf(res, news.entry);
  writeViews(cfg, res, news.entries);
  fs.writeFileSync(path.join(out, "build.json"), JSON.stringify({ buildId, page: "index.html", files: fileHashes, summary }, null, 1) + "\n");
  return { ...res, out, files, changes, unbound, heal, variants: vg, screens, news: news.entry, buildId, summary, page: path.join(out, "index.html") };
}

// ---------- CLI ----------

function parseArgs(argv) {
  const opts = {}, pos = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const k = a.slice(2);
      if (["dry", "json", "record", "force", "write", "auto", "all", "prune"].includes(k)) opts[k] = true;
      else { const v = argv[++i]; opts[k] = k in opts ? [].concat(opts[k], v) : v; }
    } else pos.push(a);
  }
  return { opts, pos };
}

const HELP = `feature-bind: bind design elements to features and build a feature map that shows them.

  node bind.mjs tag <file> (--attr "<text in the start tag>" | --text "<visible text>")
                [--nth N] [--up N] [--label "..."] [--note "..."]
                [--do click|select|none] [--dry] <feature[:step]>...
      Adds data-feature="feature:step" to one element. --text picks the element that directly
      holds the text; --up climbs to a parent. A step number puts the element in the
      feature's walkthrough; a button or link with a step is pressed during playback.
      --do forces the step's action: click any element, select text in it, or none.

  node bind.mjs untag <file> <feature>          Removes a feature from every element in a file.
  node bind.mjs list  <config> [--json]         Lists bindings per feature.
  node bind.mjs check <config>                  Unknown feature ids, step gaps, coverage.
  node bind.mjs build <config>                  Writes the page, boards and runtime to the out folder.
  node bind.mjs extract <config> [--dry]        Turns tags in the design files into rules (bindings.json)
                                                and leaves the files exactly as the design has them.
  node bind.mjs init [folder] --name "Product" [--map <map url>] --canvas id=<design url>[,kind=html] ...
                [--phases "MVP, Beta, Launch"] [--current MVP]
                                                Creates a feature map (config, lists, settings, sync marker).
  node bind.mjs inventory <config> [--board <file>] [--json]
                                                Every button, link, field and heading, with a ready rule.
  node bind.mjs bind <config> <board file> (--text ... | --attr ...) [--nth N] [--label ...] [--variant <name>] <feature[:step]>...
                                                Adds a rule for one element, checked against the design as it is.
  node bind.mjs variants <config> [--json]      Features drawn more than one way, and proposals for features bound
                                                on several designs without a variant mark.
  node bind.mjs variants <config> --mark <feature> (--canvas <id> | --board <file>) --as <name> [--title "..."]
                                                Marks that feature's bindings on one design as a variant.
  node bind.mjs variants <config> --prune       Removes rules of rejected variants that have left the design.
  node bind.mjs heal <config> [--accept <key,...> | --all]
                                                Lists, or applies, the closest-match fixes offered for lost bindings.
  node bind.mjs unbind <config> <feature> [--board <file>] [--variant <name>]
  node bind.mjs fold <config> --pm <export.json> [--write]
                                                Folds phase moves and accepted additions into the feature list,
                                                and variant choices into bindings.json.
  node bind.mjs pull <config> --canvas <id> --path <published path> --from <file> [--sha <listed sha256>]
                                                Puts a file read from the design in place and keeps the copy
                                                it replaces (history/), for before/after and element changes.
                                                With --sha, a file that does not match the listing is refused.
  node bind.mjs status <config> --live <file> [--record]
                                                Compares local copies with the design in Claude (see SYNC.md);
                                                --record writes sync.json once nothing is left to pull.
  node bind.mjs version                         This copy's version.
  node <newer copy>/bind.mjs upgrade [project root] [--force]
                                                Replaces the project's tools/feature-bind with this copy;
                                                the feature map's own files are not touched.
`;

async function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  const { opts, pos } = parseArgs(rest);
  if (!cmd || cmd === "help" || cmd === "--help") { process.stdout.write(HELP); return; }
  if (cmd === "tag") {
    const [file, ...tokens] = pos;
    if (!file || !tokens.length) throw new Error("usage: tag <file> --attr|--text ... <feature[:step]>");
    const src = fs.readFileSync(file, "utf8");
    const { out, el, label } = tagSource(src, opts, tokens);
    if (!opts.dry) fs.writeFileSync(file, out);
    console.log(`${opts.dry ? "would tag" : "tagged"} ${path.basename(file)}  <${el.tag}> "${label}"  ← ${tokens.join(" ")}`);
    return;
  }
  if (cmd === "untag") {
    const [file, id] = pos;
    const { out, count } = untagSource(fs.readFileSync(file, "utf8"), id);
    if (!opts.dry) fs.writeFileSync(file, out);
    console.log(`removed ${id} from ${count} element(s) in ${path.basename(file)}`);
    return;
  }
  if (cmd === "version") { console.log(VERSION); return; }
  if (cmd === "upgrade") {
    // Run from the newer copy (the plugin's): node <plugin>/tool/bind.mjs upgrade [project root]
    const root = path.resolve(pos[0] || ".");
    const here = versionAt(path.join(root, "tools", "feature-bind"));
    if (!here) throw new Error(`no tools/feature-bind in ${root}: run init there first`);
    if (compareVersions(here, VERSION) > 0 && !opts.force) throw new Error(`the project's tool (${here}) is newer than this one (${VERSION}); add --force to replace it anyway`);
    const r = vendor(root);
    console.log(r.copied ? `tools/feature-bind: ${r.from} → ${r.to}. Your feature map's data was not touched; rebuild to see the change.` : `tools/feature-bind is this copy (${VERSION}); nothing to do.`);
    return;
  }
  if (cmd === "init") {
    const folder = pos[0] || "feature-map";
    const canvases = [].concat(opts.canvas || []).filter(Boolean).map((v) => {
      const [head, ...rest] = String(v).split(",");
      const eq = head.indexOf("=");
      const c = { id: head.slice(0, eq), url: head.slice(eq + 1) };
      for (const kv of rest) { const [k, val] = kv.split("="); if (k) c[k] = val; }
      if (!c.id || !c.url) throw new Error("--canvas takes id=<design url>[,kind=html][,title=...]");
      return c;
    });
    const phases = opts.phases ? String(opts.phases).split(",").map((x) => x.trim()).filter(Boolean) : [];
    const r = init(folder, { name: opts.name, map: opts.map || "", canvases, phases, current: opts.current || "" });
    console.log(`created ${path.relative(process.cwd(), r.dir)}/: config.json, product/, plan/, bindings/, README.md; and .feature-map.json`);
    console.log("next: /designs in Claude Code pulls the designs; add features to features.json; then bind (see README).");
    return;
  }
  const cfg = loadConfig(pos[0] || (fs.existsSync("feature-map/config.json") ? "feature-map/config.json" : "feature-bind.config.json"));
  if (cmd === "render-check") {
    const r = await renderCheck(cfg, { runtime: opts.runtime || null });
    if (!r.chrome) { console.log("no Chrome found (set CHROME_PATH): nothing checked"); return; }
    for (const b of r.boards) console.log(`  ${RENDERS(b) ? "✓" : "✗"} ${b.canvas} · ${b.board}: ${b.rendered} of ${b.expected} bound elements appear`);
    const bad = r.boards.filter((b) => !RENDERS(b));
    console.log(bad.length ? `${bad.length} board(s) do not render their elements` : `every board renders (${r.boards.length} checked)`);
    if (bad.length) process.exitCode = 1;
    return;
  }
  if (cmd === "runtime") {
    if (!opts.try) { for (const c of (readSync(cfg) || { canvases: [] }).canvases) if (c.runtime) console.log(`${c.title || c.id}: the canvas ships ${c.runtime.path} (${c.runtime.sha.slice(0, 12)}); the map uses ${(cfg.canvases.find((x) => x.id === c.id) || {}).runtime || "no runtime"}`); return; }
    // A candidate runtime is adopted only if every board renders at least as many bound elements as with the current one.
    const now = await renderCheck(cfg), cand = await renderCheck(cfg, { runtime: opts.try });
    if (!now.chrome) throw new Error("no Chrome found (set CHROME_PATH): a runtime is never switched unchecked");
    const worse = cand.boards.filter((b) => { const o = now.boards.find((x) => x.canvas === b.canvas && x.board === b.board); return o && b.rendered < o.rendered; });
    for (const b of worse) console.log(`  ✗ ${b.canvas} · ${b.board}: ${b.rendered} bound elements appear with it, ${now.boards.find((x) => x.canvas === b.canvas && x.board === b.board).rendered} with the current one`);
    if (worse.length) { console.log("not adopted: the boards render worse with it"); process.exitCode = 1; return; }
    const canvasId = opts.canvas || (cfg.canvases.find((c) => (c.kind || "dc") === "dc") || {}).id;
    const dest = rel(cfg, path.join(cfg.runtimeDir || "runtime", canvasId + ".js"));
    fs.mkdirSync(path.dirname(dest), { recursive: true }); fs.copyFileSync(opts.try, dest);
    const raw = JSON.parse(fs.readFileSync(cfg.__file, "utf8"));
    for (const c of raw.canvases) if (c.id === canvasId) c.runtime = path.relative(cfg.__dir, dest).split(path.sep).join("/");
    fs.writeFileSync(cfg.__file, JSON.stringify(raw, null, 2) + "\n");
    console.log(`adopted: every board renders at least as well (${cand.boards.length} checked); ${canvasId} now uses ${path.relative(process.cwd(), dest)}`);
    return;
  }
  if (cmd === "impact") {
    if (!pos[1] || !pos[2]) throw new Error("usage: impact <config> <board file> <draft of that board>");
    const r = impactOf(cfg, pos[1], fs.readFileSync(pos[2], "utf8"));
    for (const x of r.breaks) console.log(`  ✗ ${x.status === "broken" ? "breaks" : "may move"} ${x.features.join(", ")} (“${x.label}”)`);
    r.changes.added.forEach((x) => console.log(`  + ${x.tag} “${x.label}”`));
    r.changes.removed.forEach((x) => console.log(`  − ${x.tag} “${x.label}”`));
    console.log(r.breaks.length ? `${r.breaks.length} binding(s) on ${r.board} would break: rebind after publishing, or keep their words` : `no binding on ${r.board} would break`);
    if (r.breaks.length) process.exitCode = 1;
    return;
  }
  if (cmd === "import") {
    // import <config> [checklist <file> | runs <dir> | tests <report> --platform <k> | issues <gh.json> | parity <file>];
    // with none, the sources named in the config's "import" (paths relative to the config).
    const I = cfg.import || {};
    const what = pos[1] ? { [pos[1]]: pos[2] } : { checklist: I.checklist && rel(cfg, I.checklist), runs: I.runs && rel(cfg, I.runs), tests: I.tests, parity: I.parity && rel(cfg, I.parity), issues: opts.issues || null };
    if (pos[1] === "tests") { what.tests = [{ path: path.relative(cfg.__dir, path.resolve(pos[2])), platform: opts.platform }]; what.runs = I.runs && rel(cfg, I.runs); }
    if (!what.checklist && !what.runs && !what.tests && !what.parity && !what.issues) throw new Error('usage: import <config> checklist <file.md> | runs <folder> | tests <junit.xml> --platform <k> | issues <gh.json> | parity <file.md>, or set "import" in the config');
    let changed = false;
    if (what.checklist) {
      const r = importChecklist(cfg, what.checklist, { write: !!opts.write });
      const c = r.changes;
      for (const [k, t] of [["added", "added"], ["updated", "updated"], ["retired", "no longer in the checklist"], ["back", "back in the checklist"]]) if (c[k].length) console.log(`  ${t}: ${c[k].join(", ")}`);
      changed = changed || Object.values(c).some((x) => x.length);
      console.log(`checklist: ${r.count} items · ${c.added.length} added, ${c.updated.length} updated, ${c.retired.length} retired${opts.write ? "" : " (dry run: add --write)"}`);
    }
    const changedFile = (f, fn) => { const b = fs.existsSync(f) ? fs.readFileSync(f, "utf8") : ""; const r = fn(); if (opts.write && fs.existsSync(f) && fs.readFileSync(f, "utf8") !== b) changed = true; return r; };
    if (what.issues) {
      const r = changedFile(issuesPath(cfg), () => importIssues(cfg, JSON.parse(fs.readFileSync(what.issues, "utf8")), { write: !!opts.write }));
      console.log(`issues: ${r.matched} of ${r.total} name a feature · ${Object.keys(r.byFeature).length} features have issues${opts.write ? "" : " (dry run: add --write)"}`);
    }
    if (what.parity) {
      const r = changedFile(parityPath(cfg), () => importParity(cfg, what.parity, { write: !!opts.write }));
      console.log(`parity: ${r.baseline} baseline entries · ${r.different} features intentionally different${opts.write ? "" : " (dry run: add --write)"}`);
    }
    if ((what.runs && fs.existsSync(what.runs)) || (what.tests && what.tests.length)) {
      const before = fs.existsSync(checksPath(cfg)) ? fs.readFileSync(checksPath(cfg), "utf8") : "";
      const r = importRuns(cfg, what.runs, { write: !!opts.write, tests: what.tests || [] });
      for (const u of r.unmapped) console.log(`  ! ${u}: no platform in project.js matches its device line`);
      if (opts.write && fs.readFileSync(checksPath(cfg), "utf8") !== before) changed = true;
      console.log(`runs: ${r.runs.length} · ${Object.keys(r.status).length} features checked${opts.write ? "" : " (dry run: add --write)"}`);
    }
    console.log(changed ? "the feature map's data changed: rebuild" : "nothing changed");
    return;
  }
  if (cmd === "migrate") {
    const r = migrate(cfg, { write: !!opts.write });
    if (r.already) { console.log("already in the layout"); return; }
    for (const m of r.moves) console.log(`  move  ${path.relative(process.cwd(), m.from)} → ${path.relative(process.cwd(), m.to)}`);
    for (const f of r.planFiles) console.log(`  plan  ${path.relative(process.cwd(), f)}`);
    for (const c of r.converts) console.log(`  as JSON  ${path.relative(process.cwd(), c.from)} → ${path.relative(process.cwd(), c.to)}`);
    console.log(`  config  ${path.relative(process.cwd(), r.config.from)} → ${path.relative(process.cwd(), r.config.to)}`);
    console.log(r.written ? "moved; everything reads back the same (checked)" : "dry run: add --write");
    return;
  }
  if (cmd === "doctor") {
    const ps = doctor(cfg);
    for (const p of ps) console.log("  ✗ " + p);
    console.log(ps.length ? `${ps.length} problem(s)` : "the structure and every reference check out");
    if (ps.length) process.exitCode = 1;
    return;
  }
  if (cmd === "extract") {
    const { rules, files } = extract(cfg, { write: !opts.dry });
    const target = rel(cfg, cfg.rules || "bindings.json");
    const kept = loadRules(cfg) || [];
    if (!opts.dry) fs.writeFileSync(target, JSON.stringify({ about: "feature-bind rules: each finds one element in the design as it is now and binds it to a feature. Made by bind.mjs extract; edit by hand or with bind.mjs.", rules: kept.concat(rules) }, null, 1) + "\n");
    for (const f of files) console.log(`${opts.dry ? "would strip" : "stripped"} ${path.relative(process.cwd(), f.path)} · ${f.rules} rule(s)`);
    console.log(`${rules.length} new rule(s) ${opts.dry ? "(dry run)" : "added to " + path.relative(process.cwd(), target) + " (" + (kept.length + rules.length) + " in all)"}`);
    return;
  }
  if (cmd === "inventory") {
    const inv = inventory(cfg, { board: opts.board });
    if (opts.json) { console.log(JSON.stringify(inv, null, 1)); return; }
    for (const b of inv) {
      console.log(`${b.title}  (${b.canvas} · ${b.board})`);
      for (const x of b.items) console.log(`  ${x.bound ? "[" + x.bound.join(" ") + "]" : "[ ]"} ${x.kind === "heading" ? "heading" : x.tag} “${x.label}”  ${x.find.text != null ? "--text " + JSON.stringify(x.find.text) : x.find.attr ? "--attr " + JSON.stringify(x.find.attr) : ""}${x.find.of > 1 ? " --nth " + x.find.nth : ""}`);
    }
    return;
  }
  if (cmd === "bind") {
    const [file, ...tokens] = pos.slice(1);
    if (!file || !tokens.length || (!opts.text && !opts.attr)) throw new Error("usage: bind <config> <board file> (--text ... | --attr ...) [--nth N] [--up N] [--label ...] [--do click|select|none] <feature[:step]>...");
    const r = bindRule(cfg, file, opts, tokens);
    console.log(`${r.merged ? "added to" : "bound"} <${r.rule.find.tag}> "${r.label}" ← ${r.rule.feature}${r.unknown.length ? "   (not in the feature list: " + r.unknown.join(", ") + ")" : ""}`);
    return;
  }
  if (cmd === "heal") {
    if (opts.auto) {
      // The rule alone: same kind of element, near-identical words, no close second (AUTO_FIX). Anything else waits for a person.
      const moved = boardRenames(cfg).filter((x) => x.auto);
      for (const x of moved) { const n = applyRenames(cfg, [x]); console.log(`  moved by rule  ${n} rule(s) from ${x.from} to ${x.to} (${x.found} of ${x.rules} found there)`); }
      const keys = healProposals(cfg).filter((x) => x.auto).map((x) => x.key);
      const r = keys.length ? applyHeal(cfg, keys) : { applied: [] };
      for (const x of r.applied) console.log(`  fixed by rule  ${x.feature} on ${x.file}: now <${x.tag}> “${x.to}”`);
      console.log(r.applied.length || moved.length ? `${r.applied.length} fix(es) applied by rule${moved.length ? `, ${moved.length} board rename(s) followed` : ""}` : "no fix met the rule");
    } else if (opts.accept || opts.all) {
      const keys = opts.all ? "all" : String(opts.accept).split(",").map((k) => k.trim()).filter(Boolean);
      const r = applyHeal(cfg, keys);
      for (const x of r.applied) console.log(`  fixed  ${x.feature} on ${x.file}: now <${x.tag}> “${x.to}”`);
      console.log(r.applied.length ? `${r.applied.length} rule(s) updated in ${cfg.rules || "bindings.json"}` : "nothing to fix");
    } else for (const x of healProposals(cfg)) console.log(`${x.key}\n  “${x.label}” → <${x.tag}> “${x.to}” (${x.score})`);
    return;
  }
  if (cmd === "unbind") {
    const r = unbindRule(cfg, pos[1], { board: opts.board, variant: opts.variant });
    console.log(`removed ${pos[1]}${opts.variant ? "~" + opts.variant : ""} from ${r.removed} binding(s)`);
    return;
  }
  if (cmd === "variants") {
    if (opts.mark) {
      const r = markVariant(cfg, opts.mark, { canvas: opts.canvas, board: opts.board, variant: opts.as, title: opts.title });
      console.log(`marked ${r.marked} binding(s) of ${opts.mark} as variant "${r.name}"`);
      return;
    }
    if (opts.prune) {
      const r = pruneVariants(cfg);
      for (const x of r.removed) console.log(`  removed ${x.feature || "script rule"} on ${x.file}`);
      console.log(r.removed.length ? `${r.removed.length} rule(s) of rejected variants removed` : "nothing to prune: no rejected variant has left the design");
      return;
    }
    const v = variantGroups(cfg);
    if (opts.json) { console.log(JSON.stringify(v, null, 1)); return; }
    for (const [id, g] of Object.entries(v.groups)) {
      const c = g.chosen && g.chosen.chosen;
      console.log(`${id}: ${g.variants.map((x) => x.title + (x.name === c ? " (chosen)" : (g.chosen && (g.chosen.rejected || []).includes(x.name)) || (c && x.name !== c) ? " (rejected)" : "")).join(" · ")}${g.shared ? " · " + g.shared + " shared element(s)" : ""}`);
    }
    if (v.proposals.length) console.log("\nBound in more than one design, not marked as variants:");
    for (const x of v.proposals) {
      console.log(`  ${x.id}${x.reuse ? "   (same elements: probably reused, not a variant)" : ""}`);
      for (const f of x.families) console.log(`    ${f.title}: ${f.labels.slice(0, 4).map((l) => "“" + l + "”").join(", ")}${f.labels.length > 4 ? " …" : ""}   → variants --mark ${x.id} ${f.whole ? "--canvas " + f.canvas : "--board " + JSON.stringify(f.boards[0])} --as ${f.name} --title ${JSON.stringify(f.title)}`);
    }
    return;
  }
  if (cmd === "fold") {
    if (!opts.pm) throw new Error("usage: fold <config> --pm <export.json> [--write]");
    const r = fold(cfg, JSON.parse(fs.readFileSync(opts.pm, "utf8")), { write: !!opts.write });
    for (const c of r.changes) console.log(c.kind === "phase" ? `  phase  ${c.id}: ${c.from} → ${c.to}` : c.kind === "variant" ? `  variant ${c.id}: ${c.chosen ? "chose " + c.chosen : "no choice"}${c.rejected.length ? ", rejected " + c.rejected.join(", ") : ""}` : `  add    ${c.id} (${c.area}, phase ${c.phase})`);
    console.log(r.changes.length ? `${r.changes.length} change(s) ${opts.write ? "written to " + path.relative(process.cwd(), r.file) : "(dry run: add --write)"}` : "nothing to fold");
    if (r.snapshot) console.log(`snapshot of the map's calls written to ${path.relative(process.cwd(), snapshotPath(cfg))}`);
    return;
  }
  if (cmd === "pull") {
    if (!opts.canvas || !opts.path || !opts.from) throw new Error("usage: pull <config> --canvas <id> --path <published path> --from <downloaded file> [--sha <listed sha256>]");
    const r = pull(cfg, opts.canvas, opts.path, opts.from, opts.sha);
    console.log(r.changed ? `pulled ${r.relPath}${r.kept ? " (previous copy kept for before/after)" : " (new file)"}` : `unchanged ${r.relPath}`);
    return;
  }
  if (cmd === "status") {
    const live = opts.live ? JSON.parse(fs.readFileSync(opts.live, "utf8")) : null;
    const st = status(cfg, live);
    let pending = 0;
    for (const s of st) {
      const same = s.version && s.version === s.lastVersion;
      console.log(`${s.title}: version ${s.version || "?"}${s.lastVersion ? (same ? " (unchanged since the last sync)" : " (last synced " + s.lastVersion + ")") : " (never synced)"}`);
      s.pull.forEach((f) => console.log("  pull  " + f));
      s.newBoards.forEach((f) => console.log("  new   " + f));
      s.gone.forEach((f) => console.log("  gone  " + f));
      if (s.runtimeChanged) console.log("  runtime changed  " + s.runtime.path);
      if (!s.pull.length && !s.newBoards.length && !s.gone.length && live) console.log("  local copies match the design");
      pending += s.pull.length + s.newBoards.length;
    }
    if (opts.record) {
      if (pending && !opts.force) { console.log("not recorded: pull the files above first"); process.exitCode = 2; return; }
      const prev = readSync(cfg) || {};
      const out = { syncedAt: new Date().toISOString(), checkedAt: new Date().toISOString(), canvases: st.map((s) => ({ id: s.id, title: s.title, url: s.url, version: s.version, files: s.files, runtime: s.runtime || undefined, changedInLastSync: s.changedSinceLast.length ? s.changedSinceLast : (((prev.canvases || []).find((x) => x.id === s.id) || {}).changedInLastSync || []), gone: s.gone })) };
      if (!st.some((s) => s.changedSinceLast.length) && prev.syncedAt) out.syncedAt = prev.syncedAt;
      fs.mkdirSync(path.dirname(rel(cfg, cfg.syncFile || "sync.json")), { recursive: true });
      fs.writeFileSync(rel(cfg, cfg.syncFile || "sync.json"), JSON.stringify(out, null, 1) + "\n");
      console.log("recorded " + path.relative(process.cwd(), rel(cfg, cfg.syncFile || "sync.json")));
    }
    return;
  }
  if (cmd === "list") {
    const { bindings, features } = check(cfg);
    if (opts.json) { console.log(JSON.stringify(bindings, null, 2)); return; }
    for (const f of features) {
      const b = bindings[f.id];
      if (!b) continue;
      console.log(`${f.id}  (${f.name})`);
      for (const x of b) console.log(`   ${x.step != null ? String(x.step).padStart(2) : " ·"}  ${x.board.padEnd(34)} <${x.tag}> ${x.label}${x.variant ? "   ~" + x.variant : ""}`);
    }
    return;
  }
  if (cmd === "check" || cmd === "build") {
    const r = cmd === "build" ? build(cfg) : check(cfg);
    const walk = r.bound.filter((f) => r.bindings[f.id].some((b) => b.step != null)).length;
    const els = Object.values(r.bindings).reduce((n, l) => n + l.length, 0);
    const nq = r.features.filter((f) => f.quality && !r.bindings[f.id]).length;
    console.log(`${r.bound.length} of ${r.features.length - nq} features bound${nq ? ` (${nq} more ${nq === 1 ? "is a quality" : "are qualities"} with no screen)` : ""} · ${walk} with a walkthrough · ${els} bindings on ${r.canvases.reduce((n, c) => n + c.boards.length, 0)} boards`);
    for (const p of r.problems) {
      if (p.kind === "broken") console.log(`  ✗ binding lost: ${p.id} on ${p.detail}`);
      else if (p.kind === "variant-gone") console.log(`  ◦ variant no longer on the design: ${p.id} on ${p.detail}`);
      else if (p.kind === "shifted") console.log(`  ! binding may point elsewhere: ${p.id} on ${p.detail}`);
      else if (p.kind === "unknown") console.log(`  ✗ unknown feature "${p.id}" on ${p.where.join(", ")}${p.hint.length ? ` (did you mean ${p.hint.join(", ")}?)` : ""}`);
      else console.log(`  ! ${p.id}: ${p.detail}`);
    }
    if (cmd === "build") {
      for (const ch of r.changes) {
        ch.added.forEach((x) => console.log(`  + ${ch.board}: ${x.kind === "heading" ? "heading" : x.tag} “${x.label}”`));
        ch.removed.forEach((x) => console.log(`  − ${ch.board}: ${x.kind === "heading" ? "heading" : x.tag} “${x.label}”`));
      }
      for (const x of boardRenames(cfg)) console.log(`  ↪ board renamed? ${x.from} → ${x.to}: ${x.found} of ${x.rules} rules find their element there${x.auto ? " · meets the rule" : ""}`);
      for (const x of r.heal) console.log(`  ~ fix offered: ${x.feature} on ${x.file}: “${x.label}” → <${x.tag}> “${x.to}” (${x.score})${x.auto ? " · meets the rule" : ""}`);
      const nUnbound = r.unbound.reduce((n, b) => n + b.items.length, 0);
      if (nUnbound) console.log(`${nUnbound} controls on ${r.unbound.filter((b) => b.items.length).length} boards are not bound to any feature (Boards view)`);
      if (r.news) {
        console.log(`news recorded: ${newsLine(r.news)}`);
        const ids = (k) => (r.news[k] || []).map((x) => (typeof x === "string" ? x : x.id));
        for (const [k, t] of [["changed", "changed on the design"], ["bound", "now on the design"], ["unbound", "no longer on the design"], ["added", "added"], ["removed", "removed"], ["moved", "moved to another phase"], ["edited", "edited in the list"]])
          if (ids(k).length) console.log(`  · ${t}: ${ids(k).join(", ")}`);
      }
      console.log("summary:");
      for (const l of r.summary) console.log("  » " + l);
      console.log(`build id: ${r.buildId}`);
      console.log(`wrote ${path.relative(process.cwd(), r.page)}`);
      console.log("publish files: " + JSON.stringify(r.files));
    }
    if (r.problems.some((p) => p.kind === "unknown" || p.kind === "broken")) process.exitCode = 1;
    return;
  }
  throw new Error(`unknown command "${cmd}"\n\n${HELP}`);
}

if (import.meta.url === "file://" + process.argv[1] || process.argv[1]?.endsWith("bind.mjs")) {
  main().catch((e) => { console.error("feature-bind: " + e.message); process.exit(1); });
}
