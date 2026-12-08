// feature-bind · Binding rules: kept beside the design files, applied to the design as it is now.

import fs from "node:fs";
import path from "node:path";
import {
  bodyStart,
  decode,
  localAssets,
  parseAttrs,
  parseHtml,
  parseTokens,
  setAttr,
  textOf,
  tokenString,
  walk,
} from "./html.mjs";
import { loadCanvas, rel } from "./project.mjs";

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
export function stripHtml(src) {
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
export function stripJs(src) {
  return src.replace(JS_BIND_RE, "");
}

export function elementsFrom(src) {
  const from = bodyStart(src),
    els = [];
  walk(parseHtml(src), (e) => {
    if (e.start >= from) els.push(e);
  });
  return els;
}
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
export function locatorFor(src, els, e) {
  const text = textOf(src, e);
  const a = parseAttrs(e.attrsSrc);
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
  const tries = [
    ...strong,
    ...exact,
    ...weak,
    ...starts,
    ...(byText ? weak.map((x) => ({ ...byText, ...x })) : []),
    ...style,
  ];
  let best = null;
  for (const t of tries) {
    const f = { tag: e.tag, ...t },
      hits = findMatches(src, els, f),
      i = hits.indexOf(e);
    if (i < 0) continue;
    if (!best || hits.length < best.of)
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
export function extractHtmlRules(tagged) {
  const stripped = stripHtml(tagged);
  const elsT = [],
    elsS = [];
  walk(parseHtml(tagged), (e) => elsT.push(e));
  walk(parseHtml(stripped), (e) => elsS.push(e));
  if (elsT.length !== elsS.length)
    throw new Error("the element count changed when the tags were removed");
  const from = bodyStart(stripped),
    cand = elsS.filter((e) => e.start >= from),
    rules = [];
  elsT.forEach((e, k) => {
    const a = parseAttrs(e.attrsSrc);
    if (!("data-feature" in a)) return;
    const r = {
      find: locatorFor(stripped, cand, elsS[k]),
      feature: a["data-feature"],
    };
    if (a["data-feature-label"]) r.label = decode(a["data-feature-label"]);
    if (a["data-feature-note"]) r.note = decode(a["data-feature-note"]);
    if (a["data-feature-do"]) r.do = a["data-feature-do"];
    rules.push(r);
  });
  return { stripped, rules };
}

export function anchorFor(src, pos) {
  for (let k = 16; k <= 480; k += 8) {
    const a = src.slice(Math.max(0, pos - k), pos);
    if (src.indexOf(a) === src.lastIndexOf(a)) return a;
  }
  return src.slice(Math.max(0, pos - 480), pos);
}
/** Rules for the bindings a script writes, and the script without them. */
export function extractJsRules(tagged) {
  const stripped = stripJs(tagged),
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
export function applyHtmlRules(src, rules) {
  const els = elementsFrom(src),
    report = [],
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
  const report = [],
    ins = [];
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

/** A design file as the viewer should see it: the file on disk with its rules applied. */
/** A board's HTML as the tool reads it: the file itself, or for a screenshot the page made from its regions. */
export function readBoard(c, b) {
  if (!b.image) return fs.readFileSync(b.path, "utf8");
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
/** @param {any} canvas @param {string} absPath @param {any} ctx @param {string | null} [raw] */
export function boundSource(canvas, absPath, ctx, raw = null) {
  const src = raw != null ? raw : fs.readFileSync(absPath, "utf8");
  if (!ctx || !ctx.rules || !ctx.rules.length) return src;
  const file = path.relative(canvas.dir, absPath).split(path.sep).join("/");
  const rules = ctx.rules.filter(
    (r) => r.canvas === canvas.id && r.file === file,
  );
  if (!rules.length) return src;
  const res = /\.js$/i.test(absPath)
    ? applyJsRules(src, rules)
    : applyHtmlRules(src, rules);
  if (ctx.report)
    res.report.forEach((x) =>
      ctx.report.push({
        canvas: canvas.id,
        file,
        status: x.status,
        found: x.found,
        feature:
          x.rule.feature ||
          ((x.rule.insert || "").match(
            /data-feature['"]?\s*[=,]\s*['"]([^'"]*)/,
          ) || [])[1] ||
          "",
        label:
          x.rule.label ||
          ((x.rule.insert || "").match(
            /data-feature-label['"]?\s*[=,]\s*['"]([^'"]*)/,
          ) || [])[1] ||
          (x.rule.find && (x.rule.find.text || x.rule.find.textStarts)) ||
          "",
      }),
    );
  return res.out;
}

/** bindings.json as a whole: { rules, variants: { names: { <variant>: "<title>" }, chosen: { <feature>: { chosen, rejected, why, at } } } }. */
export function readBindings(cfg) {
  const f = rel(cfg, cfg.rules || "bindings.json");
  const all = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : {};
  all.rules = all.rules || [];
  all.variants = { names: {}, chosen: {}, ...(all.variants || {}) };
  return all;
}
export function writeBindings(cfg, all) {
  const v = all.variants || {};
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
export function ruleTokens(r) {
  if (r.find) return parseTokens(r.feature);
  const m = /data-feature(['"]?\s*[=,]\s*['"])([^'"]*)/.exec(r.insert || "");
  return m ? parseTokens(m[2]) : [];
}
export function setRuleTokens(r, toks) {
  if (r.find) {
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

export function loadRules(cfg) {
  if (!cfg.rules) return null;
  const f = rel(cfg, cfg.rules);
  return fs.existsSync(f)
    ? JSON.parse(fs.readFileSync(f, "utf8")).rules || []
    : [];
}

/** Turns the tags in a design's files into rules, and leaves the files exactly as the design had them. */
export function extract(cfg, { write = false } = {}) {
  const out = [],
    files = [];
  for (const c of (cfg.canvases || []).map((x) => loadCanvas(cfg, x))) {
    const seen = new Set();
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
