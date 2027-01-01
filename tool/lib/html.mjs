// @ts-check
// feature-bind · Reading design files: ids, a forgiving HTML scanner, bindings inside scripts, tagging.

import fs from "node:fs";
import path from "node:path";

/** @typedef {import("./types.js").FeatureToken} FeatureToken */
/** @typedef {import("./types.js").HtmlNode} HtmlNode */
/** @typedef {import("./types.js").HtmlAttributes} HtmlAttributes */
/** @typedef {import("./types.js").BoundElement} BoundElement */
/** @typedef {import("./types.js").ScriptBinding} ScriptBinding */
/** @typedef {import("./types.js").LocalAsset} LocalAsset */
/** @typedef {import("./types.js").LoadedCanvas} LoadedCanvas */
/** @typedef {import("./types.js").LoadedBoard} LoadedBoard */
/** @typedef {import("./types.js").BindingContext} BindingContext */
/** @typedef {import("./types.js").BoardRecord} BoardRecord */
/** @typedef {import("./types.js").ScriptAsset} ScriptAsset */
/** @typedef {import("./types.js").CollectBoardOptions} CollectBoardOptions */
/** @typedef {import("./types.js").CollectBoardResult} CollectBoardResult */
/** @typedef {import("./types.js").FindTargetOptions} FindTargetOptions */
/** @typedef {import("./types.js").TagOptions} TagOptions */

export const VOID = new Set([
  "area",
  "base",
  "br",
  "col",
  "embed",
  "hr",
  "img",
  "input",
  "link",
  "meta",
  "source",
  "track",
  "wbr",
]);
export const RAW = new Set(["script", "style", "textarea", "title"]);
export const ATTR_RE =
  /([^\s=\/>"']+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>"']+)))?/g;
export const TAG_RE =
  /<!--[\s\S]*?-->|<\/([a-zA-Z][\w:-]*)\s*>|<([a-zA-Z][\w:-]*)((?:\s+[^\s=\/>"']+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>"']+))?)*)\s*(\/?)>/g;

// ---------- ids ----------

/** Feature id from its name: parentheses dropped, lowercase, hyphens. "Mark a moment (⚑, M)" -> "mark-a-moment". */
/** @param {unknown} name */
export function slug(name) {
  return String(name)
    .replace(/\s*\([^)]*\)/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/**
 * The id of an accepted addition: made from its title, or the suggestion's own when the title has letters
 * outside a–z. What is left of such a title names nothing: "Тур из 4 шагов" -> "4". The page does the same
 * (apps/panel/src/app/dom.ts).
 */
/** @param {{ id?: unknown, title?: unknown }} suggestion */
export function additionId({ id, title }) {
  const named = slug(title || ""),
    foreign = /(?![a-z])\p{L}/iu.test(String(title || ""));
  return (!foreign && named) || slug(id || "") || named;
}

/**
 * "export:2 audit-log export:1~compact" -> [{ id: "export", step: 2 }, { id: "audit-log", step: null },
 * { id: "export", step: 1, variant: "compact" }]. A variant names one of several ways a feature is drawn.
 */
/** @param {string | null | undefined} value @returns {FeatureToken[]} */
export function parseTokens(value) {
  return String(value || "")
    .split(/\s+/)
    .filter(Boolean)
    .map((t) => {
      const [head, variant] = t.split("~");
      const [id, step] = head.split(":");
      /** @type {FeatureToken} */
      const o = { id, step: step && /^\d+$/.test(step) ? Number(step) : null };
      if (variant) o.variant = variant;
      return o;
    });
}
/** @param {FeatureToken} t */
export function tokenString(t) {
  return (
    t.id +
    (t.step != null ? ":" + t.step : "") +
    (t.variant ? "~" + t.variant : "")
  );
}
/** @param {FeatureToken} a @param {FeatureToken} b */
export const sameSlot = (a, b) =>
  a.id === b.id && (a.variant || "") === (b.variant || "");

// ---------- a forgiving HTML scanner (enough for design files; not a full parser) ----------

/** @param {string} src @returns {HtmlAttributes} */
export function parseAttrs(src) {
  /** @type {HtmlAttributes} */
  const out = {};
  if (!src) return out;
  ATTR_RE.lastIndex = 0;
  let m;
  while ((m = ATTR_RE.exec(src)))
    out[m[1].toLowerCase()] = m[2] ?? m[3] ?? m[4] ?? "";
  return out;
}

/** @param {string} src @returns {HtmlNode} */
export function parseHtml(src) {
  /** @type {HtmlNode} */
  const root = {
    tag: "#root",
    start: 0,
    openEnd: 0,
    closeStart: src.length,
    end: src.length,
    children: [],
    parent: null,
    attrsSrc: "",
  };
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
        while (stack.length > i + 1) {
          const inner = stack.pop();
          if (inner) inner.closeStart = inner.end = m.index;
        }
        const el = stack.pop();
        if (el) {
          el.closeStart = m.index;
          el.end = TAG_RE.lastIndex;
        }
        break;
      }
      continue;
    }
    const name = m[2].toLowerCase();
    const parent = stack[stack.length - 1];
    /** @type {HtmlNode} */
    const el = {
      tag: name,
      start: m.index,
      openEnd: TAG_RE.lastIndex,
      attrsSrc: m[3] || "",
      children: [],
      parent,
    };
    parent.children.push(el);
    if (m[4] || VOID.has(name)) {
      el.closeStart = el.end = el.openEnd;
      continue;
    }
    if (RAW.has(name)) {
      const close = lower.indexOf("</" + name, el.openEnd);
      el.closeStart = close < 0 ? src.length : close;
      el.end = close < 0 ? src.length : src.indexOf(">", close) + 1;
      TAG_RE.lastIndex = el.end ?? src.length;
      continue;
    }
    stack.push(el);
  }
  while (stack.length > 1) {
    const el = stack.pop();
    if (el) el.closeStart = el.end = src.length;
  }
  return root;
}

/** @param {HtmlNode} node @param {(node: HtmlNode) => void} fn */
export function walk(node, fn) {
  for (const c of node.children) {
    fn(c);
    walk(c, fn);
  }
}

/** @param {string} s */
export function decode(s) {
  return s
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d));
}

/** @param {string} src @param {HtmlNode} el */
export function textOf(src, el) {
  if (RAW.has(el.tag) && el.tag !== "textarea") return "";
  let inner = src.slice(el.openEnd, el.closeStart);
  inner = inner
    .replace(/<(script|style)\b[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(/<[^>]*>/g, " ");
  return decode(inner)
    .replace(/\{\{[^}]*\}\}/g, "…")
    .replace(/\s+/g, " ")
    .trim();
}

/** @param {string} src @param {HtmlNode} el */
export function labelOf(src, el) {
  const a = parseAttrs(el.attrsSrc);
  const raw =
    a["data-feature-label"] ||
    a["aria-label"] ||
    textOf(src, el) ||
    a.placeholder ||
    a.title ||
    "<" + el.tag + ">";
  const t = raw
    .replace(/\{\{[^}]*\}\}/g, "…")
    .replace(/\s+/g, " ")
    .trim();
  return t.length > 72 ? t.slice(0, 71).trimEnd() + "…" : t;
}

/** @param {HtmlNode} root @param {number} i @returns {HtmlNode} */
export function innermostAt(root, i) {
  let node = root;
  for (;;) {
    const next = node.children.find(
      (c) => c.closeStart != null && c.openEnd <= i && i < c.closeStart,
    );
    if (!next) return node;
    node = next;
  }
}

/** @param {string} src */
export function bodyStart(src) {
  const i = src.search(/<x-dc[\s>]/i);
  if (i >= 0) return i;
  const b = src.search(/<body[\s>]/i);
  return b >= 0 ? b : 0;
}

/** Elements in a file that carry data-feature, in document order. */
/** @param {string} src @returns {BoundElement[]} */
export function boundElements(src) {
  const root = parseHtml(src);
  /** @type {BoundElement[]} */
  const out = [];
  walk(root, (el) => {
    const a = parseAttrs(el.attrsSrc);
    if (!("data-feature" in a)) return;
    out.push({
      el,
      tokens: parseTokens(a["data-feature"]),
      label: labelOf(src, el),
      note: a["data-feature-note"] || "",
      do: a["data-feature-do"] || "",
      view: a["data-feature-view"] || "",
      tag: el.tag,
    });
  });
  return out;
}

// ---------- bindings inside scripts (for screens a script renders) ----------

export const JS_ATTR_RE = /data-feature="([^"$`<>]*)"/g;
export const JS_SET_RE =
  /([\w$.]+)\.setAttribute\(\s*(['"])data-feature\2\s*,\s*(['"])([^'"]*)\3\s*\)/g;

/**
 * Bindings a script writes into the DOM: `data-feature="…"` inside a template string, or
 * `el.setAttribute('data-feature', '…')`. Put data-feature-label (and -do, -note) right after it.
 */
/** @param {string} src @returns {ScriptBinding[]} */
export function scriptBindings(src) {
  /** @type {ScriptBinding[]} */
  const out = [];
  /** @param {number} from @param {string} name */
  const near = (from, name) => {
    const tail = src.slice(from, from + 400);
    const stop = tail.search(
      /data-feature=|setAttribute\(\s*['"]data-feature['"]/,
    );
    const scope = stop > 0 ? tail.slice(0, stop) : tail;
    const m =
      scope.match(new RegExp("data-feature-" + name + '="([^"]*)"')) ||
      scope.match(
        new RegExp(
          "setAttribute\\(\\s*['\"]data-feature-" +
            name +
            "['\"]\\s*,\\s*['\"]([^'\"]*)['\"]",
        ),
      );
    return m ? m[1] : "";
  };
  let m;
  JS_ATTR_RE.lastIndex = 0;
  while ((m = JS_ATTR_RE.exec(src))) {
    const lt = src.lastIndexOf("<", m.index);
    const tag =
      (lt >= 0 && /^<([a-zA-Z][\w-]*)/.exec(src.slice(lt, lt + 40))?.[1]) ||
      "element";
    const end = m.index + m[0].length;
    out.push({
      pos: end,
      kind: "attr",
      tokens: parseTokens(m[1]),
      tag: tag.toLowerCase(),
      label: near(end, "label") || "<" + tag.toLowerCase() + ">",
      note: near(end, "note"),
      do: near(end, "do"),
    });
  }
  JS_SET_RE.lastIndex = 0;
  while ((m = JS_SET_RE.exec(src))) {
    const end = m.index + m[0].length;
    out.push({
      pos: end,
      kind: "set",
      target: m[1],
      tokens: parseTokens(m[4]),
      tag: "element",
      label: near(end, "label") || "<element>",
      note: near(end, "note"),
      do: near(end, "do"),
    });
  }
  return out.sort((a, b) => a.pos - b.pos);
}

/** Copy of a script with data-fb-key added next to each binding, numbered from `first`. */
/** @param {string} src @param {ScriptBinding[]} list @param {number} first */
export function scriptWithKeys(src, list, first) {
  let out = src;
  list
    .map((b, i) => ({ b, key: first + i }))
    .reverse()
    .forEach(({ b, key }) => {
      const add =
        b.kind === "attr"
          ? ' data-fb-key="' + key + '"'
          : "," + b.target + ".setAttribute('data-fb-key','" + key + "')";
      out = out.slice(0, b.pos) + add + out.slice(b.pos);
    });
  return out;
}

/** @param {string | undefined} u */
export const isLocalRef = (u) =>
  !!u &&
  !/^(?:[a-z][a-z0-9+.-]*:)?\/\//i.test(u) &&
  !/^(data|blob|javascript):/i.test(u) &&
  !u.startsWith("#");

/** Local stylesheets and scripts a plain HTML board loads, in document order. */
/** @param {string} src @param {string} dir @returns {LocalAsset[]} */
export function localAssets(src, dir) {
  /** @type {LocalAsset[]} */
  const out = [];
  walk(parseHtml(src), (el) => {
    const a = parseAttrs(el.attrsSrc);
    if (
      el.tag === "link" &&
      /\bstylesheet\b/i.test(a.rel || "") &&
      isLocalRef(a.href)
    )
      out.push({ el, kind: "css", path: path.resolve(dir, decodeURI(a.href)) });
    if (el.tag === "script" && isLocalRef(a.src))
      out.push({ el, kind: "js", path: path.resolve(dir, decodeURI(a.src)) });
  });
  return out;
}

/** Copy of a board with data-fb-key="<n>" on every bound element (n = its order in scan()), so the viewer can find it at runtime. */
/** @param {string} src @returns {string} */
export function withKeys(src) {
  const list = boundElements(src).map((b, order) => ({ el: b.el, order }));
  let out = src;
  for (const { el, order } of list.reverse()) {
    const tag = setAttr(
      out.slice(el.start, el.openEnd),
      "data-fb-key",
      String(order),
    );
    out = out.slice(0, el.start) + tag + out.slice(el.openEnd);
  }
  return out;
}

// ---------- tagging ----------

/** @param {string} startTag @param {string} name @param {string | null} value */
export function setAttr(startTag, name, value) {
  const esc = String(value).replace(/&/g, "&amp;").replace(/"/g, "&quot;");
  const re = new RegExp(
    "\\s" + name + "\\s*=\\s*(\"[^\"]*\"|'[^']*'|[^\\s>]+)",
  );
  if (re.test(startTag))
    return value === null
      ? startTag.replace(re, "")
      : startTag.replace(re, " " + name + '="' + esc + '"');
  if (value === null) return startTag;
  return startTag.replace(
    /^<([a-zA-Z][\w:-]*)/,
    "<$1 " + name + '="' + esc + '"',
  );
}

/** @param {string} src @param {FindTargetOptions} opts @returns {HtmlNode} */
export function findTarget(src, opts) {
  const root = parseHtml(src);
  const from = bodyStart(src);
  const nth = Math.max(1, Number(opts.nth || 1));
  /** @type {HtmlNode | null} */
  let el = null;
  const attr = opts.attr;
  if (attr) {
    /** @type {HtmlNode[]} */
    const hits = [];
    walk(root, (e) => {
      if (e.start >= from && src.slice(e.start, e.openEnd).includes(attr))
        hits.push(e);
    });
    el = hits[nth - 1] || null;
    if (!el)
      throw new Error(
        `no start tag contains ${JSON.stringify(opts.attr)} (found ${hits.length}, wanted #${nth})`,
      );
  } else if (opts.text) {
    let i = from,
      seen = 0;
    for (;;) {
      i = src.indexOf(opts.text, i);
      if (i < 0)
        throw new Error(
          `text ${JSON.stringify(opts.text)} not found (wanted #${nth})`,
        );
      const e = innermostAt(root, i);
      // skip hits inside a start tag (the element's own or a child's), a script or a style
      const inTag =
        (e.tag !== "#root" && i < e.openEnd) ||
        e.children.some((c) => c.start <= i && i < c.openEnd);
      if (
        !inTag &&
        !(RAW.has(e.tag) && e.tag !== "textarea") &&
        ++seen === nth
      ) {
        el = e;
        break;
      }
      i += opts.text.length;
    }
  } else throw new Error("give --attr or --text to pick the element");
  for (let k = 0; k < Number(opts.up || 0); k++) {
    if (!el.parent || el.parent.tag === "#root") break;
    el = el.parent;
  }
  if (el.tag === "#root") throw new Error("matched outside any element");
  return el;
}

/** @param {string} src @param {TagOptions} opts @param {string[]} tokens */
export function tagSource(src, opts, tokens) {
  const el = findTarget(src, opts);
  const a = parseAttrs(el.attrsSrc);
  let list = parseTokens(a["data-feature"]);
  for (const t of parseTokens(tokens.join(" "))) {
    list = list.filter((x) => !sameSlot(x, t));
    list.push(t);
  }
  let tag = src.slice(el.start, el.openEnd);
  tag = setAttr(tag, "data-feature", list.map(tokenString).join(" "));
  if (opts.label) tag = setAttr(tag, "data-feature-label", opts.label);
  if (opts.note) tag = setAttr(tag, "data-feature-note", opts.note);
  if (opts.do) tag = setAttr(tag, "data-feature-do", opts.do);
  const out = src.slice(0, el.start) + tag + src.slice(el.openEnd);
  return {
    out,
    el,
    label: labelOf(out, /** @type {HtmlNode} */ (parseFirstAt(out, el.start))),
  };
}

/** @param {string} src @param {number} start @returns {HtmlNode | null} */
export function parseFirstAt(src, start) {
  /** @type {HtmlNode | null} */
  let found = null;
  walk(parseHtml(src), (e) => {
    if (!found && e.start === start) found = e;
  });
  return found;
}

/** @param {string} src @param {string} featureId */
export function untagSource(src, featureId) {
  const hits = boundElements(src).filter((b) =>
    b.tokens.some((t) => t.id === featureId),
  );
  let out = src;
  for (const b of hits.reverse()) {
    const rest = b.tokens
      .filter((t) => t.id !== featureId)
      .map((t) => t.id + (t.step != null ? ":" + t.step : ""))
      .join(" ");
    let tag = out.slice(b.el.start, b.el.openEnd);
    tag = setAttr(tag, "data-feature", rest || null);
    if (!rest) {
      tag = setAttr(tag, "data-feature-label", null);
      tag = setAttr(tag, "data-feature-note", null);
    }
    out = out.slice(0, b.el.start) + tag + out.slice(b.el.openEnd);
  }
  return { out, count: hits.length };
}

// ---------- text rules: elements a script renders, found by the words they show ----------

/**
 * Text as a text rule compares it: lower case, ё as е, punctuation and quotes as spaces, spaces collapsed. Kept free
 * of outside names: the same function runs inside each board (see liveScript), so build and page never disagree.
 * @param {unknown} s
 * @returns {string}
 */
export function liveNorm(s) {
  return String(s == null ? "" : s)
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[«»“”„"'`.,:;!?()[\]{}…·•→←↑↓⋯|/\\]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * A script for a board's page that puts data-fb-key on the rendered element showing each rule's text, and again
 * whenever the board re-renders, so the viewer finds it as it finds any bound element. The element is the deepest
 * one whose label (aria-label, else its text) is the rule's text, lifted to the control around it when that control
 * says little more. An element bound by the board's own rules is left alone.
 * @param {Array<{ key: number, text: string, tag?: string }>} list
 * @returns {string}
 */
export function liveScript(list) {
  if (!list.length) return "";
  const data = JSON.stringify(
    list.map((x) => [String(x.key), liveNorm(x.text), x.tag || ""]),
  ).replace(/</g, "\\u003c");
  return (
    "<script>(function(){var L=" +
    data +
    ";var norm=" +
    liveNorm.toString() +
    ";var CTRL='button,a[href],[role=button],[role=tab],[role=switch],[role=checkbox],[role=radio],[role=menuitem],[role=option],input,select,textarea,label,summary';" +
    "function own(e){return norm(e.getAttribute('aria-label')||e.textContent||'');}" +
    "function find(t,tag){var all=document.body?document.body.querySelectorAll(tag||'*'):[],out=[];" +
    "for(var i=0;i<all.length;i++){var e=all[i];if(/^(SCRIPT|STYLE|TEMPLATE|HTML|BODY)$/.test(e.tagName))continue;if(own(e)!==t)continue;" +
    "var deeper=false;for(var c=e.firstElementChild;c;c=c.nextElementSibling)if(own(c)===t){deeper=true;break;}if(deeper)continue;" +
    "var up=e.closest&&e.closest(CTRL);if(up&&up!==e&&own(up).length<=t.length*2+40)e=up;if(out.indexOf(e)<0)out.push(e);}return out;}" +
    "function run(){for(var i=0;i<L.length;i++){var k=L[i][0],hit=find(L[i][1],L[i][2]);" +
    "for(var j=0;j<hit.length;j++){var cur=hit[j].getAttribute('data-fb-key');if(cur==null||(' '+cur+' ').indexOf(' '+k+' ')<0)hit[j].setAttribute('data-fb-key',cur==null?k:cur+' '+k);}}}" +
    "var p=false;function soon(){if(p)return;p=true;(window.requestAnimationFrame||setTimeout)(function(){p=false;run();});}" +
    "function start(){run();try{new MutationObserver(soon).observe(document.body||document.documentElement,{subtree:true,childList:true,characterData:true});}catch(e){}}" +
    "if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start);else start();[300,1000,2500].forEach(function(ms){setTimeout(run,ms);});})();</script>"
  );
}

/**
 * Every whole text a board can show, normalized as liveNorm does: its text nodes, quoted attribute values and the
 * strings of its script. A text rule's words must be one of them, not just a part of a longer sentence.
 * @param {string} src
 * @returns {Set<string>}
 */
export function shownTexts(src) {
  /** @type {Set<string>} */
  const out = new Set();
  /** @param {string} t */
  const add = (t) => {
    if (!t || /\{\{|\$\{/.test(t)) return;
    const n = liveNorm(t);
    if (n.length >= 2 && n.length <= 160) out.add(n);
  };
  let m;
  const text = />([^<>]{1,240})</g;
  while ((m = text.exec(src))) add(m[1].trim());
  const str =
    /'((?:[^'\\\n]|\\.){1,200})'|"((?:[^"\\\n]|\\.){1,200})"|`([^`\n]{1,200})`/g;
  while ((m = str.exec(src))) add(m[1] || m[2] || m[3] || "");
  return out;
}
