/* feature-bind viewer
 * Shows the design elements bound to one feature on the design itself, and plays
 * them as a walkthrough. Boards render in same-origin srcdoc frames, so the viewer
 * can measure bound elements and press their buttons. No dependencies.
 *
 *   FeatureBind.init(window.FEATURE_BIND)   reads #design-<feature-id> from the URL
 *   FeatureBind.open("export")              opens the design view for one feature
 *   FeatureBind.count("export")             bound elements for a feature (0 if none)
 *   FeatureBind.open("export", { variant })  one way of drawing it; { compare: true } shows two side by side
 *   FeatureBind.configure({ phaseName, variantOf })   host hooks: a phase's name, a feature's variant choice
 */
(function () {
  "use strict";

  var DATA = null;
  var RM = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  var HASH = "design-";
  var runtimeText = null;
  var canvasCache = {};
  var ui = null;
  var cur = null;
  var runId = 0;
  var SEQ = null; // optional ordered list of feature ids the host page is showing; enables previous/next feature
  var maskSeq = 0;
  var OPTS = {};

  // ---------- small helpers ----------

  function slug(name) {
    return String(name).replace(/\s*\([^)]*\)/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  }
  function h(tag, attrs, kids) {
    var el = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      if (k === "text") el.textContent = attrs[k];
      else if (k === "class") el.className = attrs[k];
      else if (attrs[k] != null) el.setAttribute(k, attrs[k]);
    });
    (kids || []).forEach(function (c) { if (c) el.appendChild(typeof c === "string" ? document.createTextNode(c) : c); });
    return el;
  }
  var SVGNS = "http://www.w3.org/2000/svg";
  function s(tag, attrs) {
    var el = document.createElementNS(SVGNS, tag);
    Object.keys(attrs || {}).forEach(function (k) { el.setAttribute(k, attrs[k]); });
    return el;
  }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function canvasDef(cid) { return DATA.canvases.filter(function (c) { return c.id === cid; })[0]; }
  function boardDef(cid, file) { var c = canvasDef(cid); return c && c.boards.filter(function (b) { return b.file === file; })[0]; }
  function boardRank(cid, file) {
    var ci = DATA.canvases.indexOf(canvasDef(cid)), c = canvasDef(cid);
    return ci * 1000 + c.boards.indexOf(boardDef(cid, file));
  }
  function shortTitle(cid, file) { var b = boardDef(cid, file); return b ? b.title : file; }

  // ---------- data ----------

  function count(id) { return DATA && DATA.bindings[id] ? DATA.bindings[id].length : 0; }
  function steps(id) {
    var b = DATA && DATA.bindings[id];
    if (!b) return 0;
    var set = {};
    b.forEach(function (r) { if (r.step != null) set[r.step] = 1; });
    return Object.keys(set).length;
  }
  function variantsOf(id) { return (DATA && DATA.variants && DATA.variants[id] && DATA.variants[id].variants) || []; }
  function choiceOf(id) {
    if (OPTS.variantOf) return OPTS.variantOf(id) || {};
    return (DATA.variants && DATA.variants[id] && DATA.variants[id].chosen) || {};
  }
  function variantState(id, name) {
    var c = choiceOf(id);
    if (c.chosen === name) return "chosen";
    if ((c.rejected || []).indexOf(name) >= 0 || (c.chosen && c.chosen !== name)) return "rejected";
    return "";
  }
  /** The way of drawing a feature to show first: the chosen one, else the first not rejected. */
  function defaultVariant(id) {
    var vs = variantsOf(id);
    if (!vs.length) return "";
    var c = choiceOf(id);
    if (c.chosen && vs.some(function (v) { return v.name === c.chosen; })) return c.chosen;
    var open = vs.filter(function (v) { return (c.rejected || []).indexOf(v.name) < 0; });
    return (open[0] || vs[0]).name;
  }
  function variantTitle(id, name) { var v = variantsOf(id).filter(function (x) { return x.name === name; })[0]; return v ? v.title : name; }
  /** Records of one way of drawing the feature, plus the elements every way shares. */
  function recsFor(id, variant) { return (DATA.bindings[id] || []).filter(function (r) { return !variant || !r.variant || r.variant === variant; }); }
  function boardsFor(id, variant) {
    var seen = {}, out = [];
    recsFor(id, variant).forEach(function (r) {
      var k = r.canvas + "/" + r.board;
      if (!seen[k]) { seen[k] = 1; out.push({ canvas: r.canvas, board: r.board }); }
    });
    return out.sort(function (a, b) { return boardRank(a.canvas, a.board) - boardRank(b.canvas, b.board); });
  }

  /** Records grouped into what the rail lists: one item per step on a board, one per unstepped element. */
  function itemsFor(id, variant) {
    var recs = recsFor(id, variant);
    var groups = {}, items = [];
    recs.forEach(function (r) {
      if (r.step == null) { items.push({ step: null, canvas: r.canvas, board: r.board, variant: r.variant || "", recs: [r] }); return; }
      var k = r.step + "|" + r.canvas + "|" + r.board + "|" + (r.variant || "");
      if (!groups[k]) { groups[k] = { step: r.step, canvas: r.canvas, board: r.board, variant: r.variant || "", recs: [] }; items.push(groups[k]); }
      groups[k].recs.push(r);
    });
    items.sort(function (a, b) {
      var sa = a.step == null ? 1e6 : a.step, sb = b.step == null ? 1e6 : b.step;
      if (sa !== sb) return sa - sb;
      var ra = boardRank(a.canvas, a.board), rb = boardRank(b.canvas, b.board);
      return ra !== rb ? ra - rb : a.recs[0].order - b.recs[0].order;
    });
    items.forEach(function (it, i) {
      it.i = i;
      it.prefix = it.recs[0].prefix || "";
      it.label = it.recs[0].label;
      it.note = (it.recs.filter(function (r) { return r.note; })[0] || {}).note || "";
    });
    return items;
  }

  // ---------- loading boards ----------

  function getCanvas(cid) {
    if (!canvasCache[cid]) {
      canvasCache[cid] = fetch(canvasDef(cid).src).then(function (r) {
        if (!r.ok) throw new Error("boards file " + r.status);
        return r.json();
      });
      canvasCache[cid].catch(function () { delete canvasCache[cid]; });
    }
    return canvasCache[cid];
  }
  function getRuntime() {
    if (!DATA.runtime) return Promise.resolve("");
    if (!runtimeText) {
      runtimeText = fetch(DATA.runtime).then(function (r) { if (!r.ok) throw new Error("runtime " + r.status); return r.text(); });
      runtimeText.catch(function () { runtimeText = null; });
    }
    return runtimeText;
  }
  function withRuntime(html, rt, ref) {
    if (!rt) return html;
    var tag = "<script>" + rt.replace(/<\/script/gi, "<\\/script") + "</" + "script>";
    var name = String(ref || "support.js").replace(/^\.?\//, "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    var re = new RegExp("<script\\s+src=[\"']\\.?/?" + name + "[\"']\\s*>\\s*</script>", "i");
    if (re.test(html)) return html.replace(re, function () { return tag; });
    return html.replace(/<head[^>]*>/i, function (m) { return m + tag; });
  }

  function makeFrame(cid, file, host, prefix) {
    var key = (prefix || "") + cid + "/" + file;
    if (cur.frames[key]) return cur.frames[key];
    var b = boardDef(cid, file), c = canvasDef(cid);
    var wrap = h("div", { class: "fb-board" });
    wrap.style.width = b.w + "px";
    wrap.style.height = b.h + "px";
    var ifr = h("iframe", { title: b.title + " · " + c.title, scrolling: "no" });
    ifr.style.width = b.w + "px";
    ifr.style.height = b.h + "px";
    var svg = s("svg", { class: "fb-ov", width: b.w, height: b.h, viewBox: "0 0 " + b.w + " " + b.h, "aria-hidden": "true" });
    wrap.appendChild(ifr);
    wrap.appendChild(svg);
    wrap.hidden = true;
    (host || ui.fit).appendChild(wrap);
    var fr = { key: key, cid: cid, file: file, b: b, wrap: wrap, ifr: ifr, svg: svg, doc: null, rects: {}, failed: false, timers: [] };
    cur.frames[key] = fr;
    fr.ready = new Promise(function (resolve) {
      var done = false;
      var pollTimer = null;
      var polling = false;
      function finish(ok) {
        if (done) return;
        done = true;
        fr.failed = !ok;
        if (pollTimer) clearTimeout(pollTimer);
        window.removeEventListener("message", onMsg);
        ifr.removeEventListener("load", waitForElements);
        resolve(ok);
      }
      fr.cancelReady = function () { finish(false); };
      function onMsg(e) { if (e.source === ifr.contentWindow && e.data && e.data.type === "__dc_booted") waitForElements(); }
      function waitForElements() {
        if (done || polling) return;
        polling = true;
        var t0 = Date.now();
        (function poll() {
          if (done) return;
          if (!cur || cur.frames[key] !== fr) { finish(false); return; }
          try { fr.doc = ifr.contentDocument; } catch (err) { finish(false); return; }
          // Loaded once a bound element is visible; on a board with views, once one exists (it may wait on a closed tab).
          if (fr.doc && (visibleBound(fr.doc) || (b && b.views && b.views.length && fr.doc.querySelector("[data-fb-key]")))) { hookDoc(fr); finish(true); return; }
          if (Date.now() - t0 > 9000) { finish(false); return; }
          pollTimer = setTimeout(poll, 120);
        })();
      }
      window.addEventListener("message", onMsg);
      ifr.addEventListener("load", waitForElements);
      // Boards share this page's storage; clear what a board remembers so every run starts the same.
      (c.clearStorage || []).forEach(function (k) { try { window.localStorage.removeItem(k); } catch (err) { /* storage blocked */ } });
      Promise.all([getCanvas(cid), c.kind === "html" ? Promise.resolve("") : getRuntime()]).then(function (res) {
        if (done || !cur || cur.frames[key] !== fr) return;
        var entry = res[0].boards.filter(function (x) { return x.file === file; })[0];
        if (!entry) throw new Error("board missing");
        ifr.srcdoc = withRuntime(entry.html, res[1], c.runtimeRef);
      }).catch(function () { finish(false); });
    });
    return fr;
  }
  function visibleBound(doc) {
    var els = doc.querySelectorAll("[data-fb-key]");
    for (var i = 0; i < els.length; i++) { var r = els[i].getBoundingClientRect(); if (r.width > 0 && r.height > 0) return true; }
    return false;
  }
  function hookDoc(fr) {
    var doc = fr.doc;
    if (!doc || fr.hooked) return;
    fr.hooked = true;
    doc.addEventListener("click", function (e) {
      var a = e.target && e.target.closest ? e.target.closest("a[href]") : null;
      if (!a) return;
      e.preventDefault();
      if (fr.variant) return;
      var href = (a.getAttribute("href") || "").split("#")[0].replace(/^\.\//, "");
      if (href && boardDef(fr.cid, href)) showBoard(fr.cid, href);
    }, true);
    var pending = false;
    function soon() {
      if (pending) return;
      pending = true;
      requestAnimationFrame(function () { pending = false; if (cur && isShown(fr)) measure(fr); });
    }
    try { new MutationObserver(soon).observe(doc.body || doc.documentElement, { subtree: true, childList: true, attributes: true, characterData: true }); } catch (err) { /* measure on demand */ }
    doc.addEventListener("scroll", soon, true);
    if (doc.fonts && doc.fonts.ready) doc.fonts.ready.then(soon);
    [250, 900, 2200].forEach(function (ms) { fr.timers.push(setTimeout(soon, ms)); });
  }

  // ---------- measuring and drawing ----------

  // ---------- compare: zoom and pan ----------

  /** The area a pane zooms to: this way's own bound elements on the board (else the shared ones), with room around them. */
  function focusBox(f) {
    var mine = function (shared) { return cur.items.filter(function (it) { return it.canvas === f.cid && it.board === f.file && (shared ? !it.variant : it.variant === f.variant); }); };
    var its = mine(false);
    if (!its.length) its = mine(true);
    var x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
    its.forEach(function (it) {
      it.recs.forEach(function (rec) {
        var q = pickInstance(f, rec);
        if (!q || !inBoard(f, q)) return;
        x1 = Math.min(x1, q.x); y1 = Math.min(y1, q.y); x2 = Math.max(x2, q.x + q.w); y2 = Math.max(y2, q.y + q.h);
      });
    });
    if (!isFinite(x1)) return null;
    var m = Math.max(140, Math.max(x2 - x1, y2 - y1) * 0.6);
    x1 = Math.max(0, x1 - m); y1 = Math.max(0, y1 - m); x2 = Math.min(f.b.w, x2 + m); y2 = Math.min(f.b.h, y2 + m);
    return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
  }
  var ZOOM_MAX = 1.25; // a little over the design's own size: close enough to read, with its surroundings
  /** The step's element with room around it, in board pixels; null when it is not on the board. */
  function stepBox(fr, it) {
    var q = it && it.recs && pickInstance(fr, it.recs[0]);
    if (!q || !inBoard(fr, q)) return null;
    var m = Math.max(120, Math.max(q.w, q.h) * 0.8);
    var x1 = Math.max(0, q.x - m), y1 = Math.max(0, q.y - m), x2 = Math.min(fr.b.w, q.x + q.w + m), y2 = Math.min(fr.b.h, q.y + q.h + m);
    return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
  }
  /** Scales and moves one compare pane's board: t = 0 shows the whole board, t = 1 fits the feature; f.pan moves it by hand. */
  function placePane(f) {
    var vp = f.fitEl, W = vp.clientWidth, H = vp.clientHeight;
    if (!W || !H) return;
    var whole = Math.min(1, W / f.b.w, H / f.b.h);
    var box = focusBox(f);
    var feat = box ? Math.max(whole, Math.min(ZOOM_MAX, W / box.w, H / box.h)) : whole;
    var t = cur.cmp.t, k = whole * Math.pow(feat / whole, t);
    var cx = f.b.w / 2 + ((box ? box.x + box.w / 2 : f.b.w / 2) - f.b.w / 2) * Math.min(1, t * 1.5);
    var cy = f.b.h / 2 + ((box ? box.y + box.h / 2 : f.b.h / 2) - f.b.h / 2) * Math.min(1, t * 1.5);
    var base = { x: W / 2 - cx * k, y: H / 2 - cy * k }, p = f.pan || { x: 0, y: 0 };
    var clamp = function (v, size, view) { return size <= view ? (view - size) / 2 : Math.min(0, Math.max(view - size, v)); };
    var tx = clamp(base.x + p.x, f.b.w * k, W), ty = clamp(base.y + p.y, f.b.h * k, H);
    f.pan = { x: tx - base.x, y: ty - base.y };
    f.scale = k;
    f.wrap.style.transform = "translate(" + tx + "px, " + ty + "px) scale(" + k + ")";
    draw(f);
  }
  /** Zooms both compare panes together; a new zoom level re-centres each on its feature. */
  function setZoom(t) {
    if (!cur || !cur.cmp) return;
    cur.cmp.t = Math.max(0, Math.min(1, Math.round(t * 100) / 100));
    (cur.cmp.frames || []).forEach(function (f) { f.pan = null; f.userPanned = false; });
    fit();
  }
  function renderZoom() {
    if (!ui || !cur || !cur.cmp) return;
    var t = cur.cmp.t;
    ui.zoomOut.disabled = t <= 0; ui.zoomIn.disabled = t >= 1;
    ui.zoomWhole.setAttribute("aria-pressed", String(t <= 0));
    ui.zoomFeat.setAttribute("aria-pressed", String(t >= 1));
  }
  /** Drag to move a pane's board; scroll moves it too; pinch or Ctrl/⌘ + scroll zooms both panes. */
  function panLayer(fr) {
    var layer = h("div", { class: "fb-panlayer", "aria-hidden": "true" });
    var drag = null;
    layer.addEventListener("pointerdown", function (e) { drag = { x: e.clientX, y: e.clientY }; layer.setPointerCapture(e.pointerId); layer.classList.add("is-dragging"); });
    layer.addEventListener("pointermove", function (e) {
      if (!drag) return;
      var p = fr.pan || { x: 0, y: 0 };
      fr.pan = { x: p.x + e.clientX - drag.x, y: p.y + e.clientY - drag.y };
      fr.userPanned = true;
      drag = { x: e.clientX, y: e.clientY };
      placePane(fr);
    });
    var end = function () { drag = null; layer.classList.remove("is-dragging"); };
    layer.addEventListener("pointerup", end);
    layer.addEventListener("pointercancel", end);
    layer.addEventListener("wheel", function (e) {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) { setZoom(cur.cmp.t - e.deltaY / 400); return; }
      var p = fr.pan || { x: 0, y: 0 };
      fr.pan = { x: p.x - e.deltaX, y: p.y - e.deltaY };
      fr.userPanned = true;
      placePane(fr);
    }, { passive: false });
    return layer;
  }

  function isShown(fr) { return !!cur && (cur.active === fr || (!!cur.cmp && (cur.cmp.frames || []).indexOf(fr) >= 0)); }
  function redraw() { if (!cur) return; if (cur.cmp) (cur.cmp.frames || []).forEach(draw); else if (cur.active) draw(cur.active); }
  function measure(fr) {
    fr.rects = {};
    if (!fr.doc) return draw(fr);
    var els = fr.doc.querySelectorAll("[data-fb-key]");
    for (var i = 0; i < els.length; i++) {
      var r = els[i].getBoundingClientRect();
      if (r.width < 1 || r.height < 1) continue;
      var k = els[i].getAttribute("data-fb-key");
      (fr.rects[k] = fr.rects[k] || []).push({ x: r.left, y: r.top, w: r.width, h: r.height, el: els[i] });
    }
    if (cur && cur.cmp && fr.fitEl && !fr.userPanned) { placePane(fr); return; }
    draw(fr);
  }

  // One binding can render many times (a tag in a template that draws every turn), so a
  // record has instances. A step acts on one instance: the visible one nearest the middle.
  function instances(fr, rec) { return fr.rects[rec.order] || []; }
  function inBoard(fr, q) { return q.x + q.w > 0 && q.y + q.h > 0 && q.x < fr.b.w && q.y < fr.b.h; }
  function hits(fr, q) {
    var cx = q.x + q.w / 2, cy = q.y + q.h / 2;
    if (cx < 0 || cy < 0 || cx > fr.b.w || cy > fr.b.h) return false;
    try {
      var t = fr.doc.elementFromPoint(cx, cy);
      return !!t && (t === q.el || q.el.contains(t) || t.contains(q.el));
    } catch (err) { return false; }
  }
  function pickInstance(fr, rec) {
    var list = instances(fr, rec);
    if (list.length < 2) return list[0] || null;
    var vis = list.filter(function (q) { return hits(fr, q); });
    if (!vis.length) return list.filter(function (q) { return inBoard(fr, q); })[0] || list[0];
    var mid = fr.b.h / 2;
    return vis.sort(function (a, b) { return Math.abs(a.y + a.h / 2 - mid) - Math.abs(b.y + b.h / 2 - mid); })[0];
  }
  function clickable(el) {
    return el.matches("button, a[href], [role=button], input[type=checkbox], input[type=radio], summary") || typeof el.onclick === "function";
  }
  /** What a step does: "click", "select" or null. data-feature-do overrides the guess. */
  function actionOf(it, fr) {
    if (it.step == null || it.recs.length !== 1) return null;
    var rec = it.recs[0];
    if (rec.do === "none") return null;
    if (rec.do === "select" || rec.do === "click") return rec.do;
    var q = fr && pickInstance(fr, rec);
    return q && clickable(q.el) ? "click" : null;
  }
  function padded(fr, q) {
    var pad = 5;
    var x1 = Math.max(0, q.x - pad), y1 = Math.max(0, q.y - pad);
    var x2 = Math.min(fr.b.w, q.x + q.w + pad), y2 = Math.min(fr.b.h, q.y + q.h + pad);
    return x2 > x1 && y2 > y1 ? { x: x1, y: y1, w: x2 - x1, h: y2 - y1 } : null;
  }
  /** Boxes for an item: a group of elements is one box; one repeated element is a box per visible instance. */
  function boxesFor(fr, it, acting) {
    if (it.recs.length > 1) {
      var x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity, n = 0;
      it.recs.forEach(function (rec) {
        var q = pickInstance(fr, rec);
        if (!q || !inBoard(fr, q)) return;
        n++;
        x1 = Math.min(x1, q.x); y1 = Math.min(y1, q.y); x2 = Math.max(x2, q.x + q.w); y2 = Math.max(y2, q.y + q.h);
      });
      var u = n ? padded(fr, { x: x1, y: y1, w: x2 - x1, h: y2 - y1 }) : null;
      return u ? [u] : [];
    }
    var rec = it.recs[0], list = instances(fr, rec);
    if (list.length <= 1 || acting) {
      var one = pickInstance(fr, rec);
      var b = one && inBoard(fr, one) ? padded(fr, one) : null;
      return b ? [b] : [];
    }
    return list.filter(function (q) { return hits(fr, q); }).slice(0, 12).map(function (q) { return padded(fr, q); }).filter(Boolean);
  }
  function draw(fr) {
    var svg = fr.svg, sc = fr.scale || (cur ? cur.scale || 1 : 1);
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    if (!cur || fr.failed) return;
    var mine = cur.items.filter(function (it) { return it.canvas === fr.cid && it.board === fr.file && (!fr.variant || !it.variant || it.variant === fr.variant); });
    var focus = cur.focus;
    var shown = [];
    mine.forEach(function (it) {
      var focused = !!focus && focus.indexOf(it.i) >= 0;
      // While a step is focused, other items show one box each, so repeated elements do not crowd the board.
      boxesFor(fr, it, (focused && !!actionOf(it, fr)) || (!!focus && !focused && cur.hover !== it.i)).forEach(function (box, k) { shown.push({ it: it, box: box, first: k === 0 }); });
    });
    var holes = shown.filter(function (x) { return !focus || focus.indexOf(x.it.i) >= 0 || cur.hover === x.it.i; });
    var id = "fbm" + (++maskSeq);
    var defs = s("defs"), mask = s("mask", { id: id, maskUnits: "userSpaceOnUse", x: 0, y: 0, width: fr.b.w, height: fr.b.h });
    mask.appendChild(s("rect", { x: 0, y: 0, width: fr.b.w, height: fr.b.h, fill: "#fff" }));
    holes.forEach(function (x) { mask.appendChild(s("rect", { x: x.box.x, y: x.box.y, width: x.box.w, height: x.box.h, rx: 6, fill: "#000" })); });
    defs.appendChild(mask);
    svg.appendChild(defs);
    svg.appendChild(s("rect", { class: "fb-dim" + (focus ? " is-focus" : ""), x: 0, y: 0, width: fr.b.w, height: fr.b.h, mask: "url(#" + id + ")" }));
    var sw = Math.max(1.5, 2 / sc);
    shown.forEach(function (x) {
      var on = focus ? focus.indexOf(x.it.i) >= 0 : true;
      var hov = cur.hover === x.it.i;
      svg.appendChild(s("rect", { class: "fb-box" + (on ? " is-on" : "") + (hov ? " is-hover" : "") + (focus && on ? " is-focus" : ""), x: x.box.x, y: x.box.y, width: x.box.w, height: x.box.h, rx: 6, "stroke-width": sw }));
    });
    var r = Math.max(9, 11 / sc), fs = Math.max(10, 12 / sc);
    shown.forEach(function (x) {
      if (x.it.step == null || !x.first) return;
      var on = focus ? focus.indexOf(x.it.i) >= 0 : true;
      var g = s("g", { class: "fb-badge" + (on ? " is-on" : "") });
      var cx = Math.max(r, x.box.x), cy = Math.max(r, x.box.y);
      g.appendChild(s("circle", { cx: cx, cy: cy, r: r }));
      var t = s("text", { x: cx, y: cy, "font-size": fs, "text-anchor": "middle", "dominant-baseline": "central" });
      t.textContent = String(x.it.step);
      g.appendChild(t);
      svg.appendChild(g);
    });
    if (cur.press && cur.press.fr === fr) {
      var p = cur.press;
      svg.appendChild(s("circle", { class: "fb-press", cx: p.x, cy: p.y, r: Math.max(14, 22 / sc) }));
    }
  }

  function fit() {
    if (!cur) return;
    if (cur.cmp) { (cur.cmp.frames || []).forEach(placePane); renderZoom(); return; }
    if (!cur.active) return;
    var fr = cur.active, b = fr.b;
    var W = ui.stage.clientWidth - 24, H = ui.stage.clientHeight - 24;
    var sc = Math.min(1, W / b.w, H > 160 ? H / b.h : Infinity);
    if (!isFinite(sc) || sc <= 0) sc = Math.min(1, W / b.w);
    // A walkthrough step on a board shown much smaller than its size: zoom to the step's element, as compare does.
    var z = cur.zoomTo && cur.zoomTo.fr === fr ? stepBox(fr, cur.zoomTo.it) : null;
    var k = z && sc < 0.6 ? Math.max(sc, Math.min(ZOOM_MAX, W / z.w, H / z.h)) : sc;
    if (k > sc * 1.15) {
      var vw = Math.min(W, b.w * k), vh = Math.min(H, b.h * k);
      var clampTo = function (v, size, view) { return size <= view ? (view - size) / 2 : Math.min(0, Math.max(view - size, v)); };
      var tx = clampTo(vw / 2 - (z.x + z.w / 2) * k, b.w * k, vw), ty = clampTo(vh / 2 - (z.y + z.h / 2) * k, b.h * k, vh);
      cur.scale = k; fr.scale = k; cur.zoomed = true;
      fr.wrap.style.transform = "translate(" + tx + "px, " + ty + "px) scale(" + k + ")";
      if (fr.prevWrap) fr.prevWrap.style.transform = fr.wrap.style.transform;
      ui.fit.style.width = Math.round(vw) + "px";
      ui.fit.style.height = Math.round(vh) + "px";
      draw(fr);
      return;
    }
    cur.zoomed = false;
    cur.scale = sc;
    fr.scale = sc;
    fr.wrap.style.transform = "scale(" + sc + ")";
    if (fr.prevWrap) fr.prevWrap.style.transform = fr.wrap.style.transform;
    ui.fit.style.width = Math.round(b.w * sc) + "px";
    ui.fit.style.height = Math.round(b.h * sc) + "px";
    draw(fr);
  }

  // ---------- navigation ----------

  function showBoard(cid, file) {
    if (!cur) return Promise.resolve();
    var fr = makeFrame(cid, file);
    cur.before = false;
    cur.zoomTo = null;
    Object.keys(cur.frames).forEach(function (k) { var f = cur.frames[k]; f.wrap.hidden = f !== fr; if (f.prevWrap) f.prevWrap.hidden = true; });
    cur.active = fr;
    renderTabs();
    fit();
    ui.loading.hidden = false;
    ui.loading.textContent = "Loading " + fr.b.title + "…";
    ui.failed.hidden = true;
    return fr.ready.then(function (ok) {
      if (!cur || cur.active !== fr) return;
      ui.loading.hidden = true;
      syncBeforeBtn();
      if (!ok) {
        ui.failed.hidden = false;
        return;
      }
      measure(fr);
      // Every element of this feature on this board is in one view: open it, so the outlines show.
      var views = (cur.items || []).filter(function (it) { return it.canvas === cid && it.board === file; }).map(function (it) { return it.recs[0].view || ""; });
      if (views.length && views[0] && views.every(function (v) { return v === views[0]; })) return openView(fr, { recs: [{ view: views[0] }] });
    });
  }

  function setFocus(list) {
    cur.focus = list;
    renderRail();
    redraw();
  }

  function captionFor(it, action, el) {
    var c = it.note ? it.note
      : action === "select" ? it.label
      : action === "click" ? (el && el.matches("a[href]") ? "Open" : "Press") + " “" + it.label + "”"
      : it.recs[0].tag === "textarea" ? "Write in “" + it.label + "”"
      : it.label;
    return it.prefix ? it.prefix + " — " + c : c;
  }

  /**
   * A board with views (tabs of one page, say): an element that belongs to a view needs that view open first. The view's
   * `click` selector is pressed inside the board, once; then the board is measured again.
   */
  function openView(fr, it) {
    var view = it && it.recs && it.recs[0] && it.recs[0].view;
    if (!view || !fr || !fr.doc || fr.view === view) return Promise.resolve();
    var b = boardDef(fr.cid, fr.file), v = b && (b.views || []).filter(function (x) { return x.id === view; })[0];
    var el = null;
    try { el = v && v.click ? fr.doc.querySelector(v.click) : null; } catch (err) { el = null; }
    if (!el) return Promise.resolve();
    el.dispatchEvent(new fr.ifr.contentWindow.MouseEvent("click", { bubbles: true, cancelable: true, view: fr.ifr.contentWindow }));
    fr.view = view;
    return sleep(RM ? 60 : 250).then(function () { if (cur && isShown(fr)) measure(fr); });
  }
  /** Scrolls the item's element into view when it is off screen inside a scrolling board. */
  function reveal(fr, it) {
    var rec = it.recs[0], q = fr && pickInstance(fr, rec);
    if (!q || hits(fr, q)) return Promise.resolve();
    if (instances(fr, rec).length === 1 && q.x >= 0 && q.y >= 0 && q.x + q.w <= fr.b.w && q.y + q.h <= fr.b.h) return Promise.resolve();
    try { q.el.scrollIntoView({ block: "center", inline: "nearest", behavior: RM ? "auto" : "smooth" }); } catch (err) { return Promise.resolve(); }
    return sleep(RM ? 80 : 550).then(function () { if (cur && isShown(fr)) measure(fr); });
  }

  function perform(fr, q, action) {
    var win = fr.ifr.contentWindow, el = q.el;
    var x = q.x + q.w / 2, y = q.y + q.h / 2;
    if (action === "click") {
      el.dispatchEvent(new win.MouseEvent("click", { bubbles: true, cancelable: true, view: win, clientX: x, clientY: y, button: 0 }));
      return;
    }
    if (action === "select") {
      var doc = fr.doc, walker = doc.createTreeWalker(el, 4), node, found = null;
      while ((node = walker.nextNode())) { if (/\S{2,}\s+\S{2,}/.test(node.nodeValue)) { found = node; break; } }
      if (!found) return;
      var text = found.nodeValue, start = text.search(/\S/);
      var m = /^(?:\S+\s+){0,4}\S+/.exec(text.slice(start));
      var range = doc.createRange();
      range.setStart(found, start);
      range.setEnd(found, start + (m ? m[0].length : Math.min(30, text.length - start)));
      var sel = win.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
      var r = range.getBoundingClientRect();
      el.dispatchEvent(new win.MouseEvent("mouseup", { bubbles: true, cancelable: true, view: win, clientX: r.right, clientY: r.bottom, button: 0 }));
    }
  }

  function goStep(i, act, my) {
    var list = cur.steps, it = list[i];
    if (!it) return Promise.resolve();
    if (cur.before) showBefore(false);
    cur.stepIdx = i;
    return showBoard(it.canvas, it.board).then(function () {
      if (my !== runId || !cur) return;
      var fr = cur.active;
      return openView(fr, it).then(function () { return reveal(fr, it); }).then(function () {
        if (my !== runId || !cur) return;
        cur.zoomTo = { fr: fr, it: it };
        fit();
        var action = act ? actionOf(it, fr) : null;
        var q = action ? pickInstance(fr, it.recs[0]) : null;
        if (!q) action = null;
        setFocus([it.i]);
        caption(it, action, q && q.el);
        renderPlayer();
        var item = ui.list.querySelector('[data-i="' + it.i + '"]');
        if (item && item.scrollIntoView) item.scrollIntoView({ block: "nearest" });
        if (!action) return;
        return sleep(RM ? 500 : 1100).then(function () {
          if (my !== runId || !cur) return;
          q = pickInstance(fr, it.recs[0]) || q;
          cur.press = { fr: fr, x: q.x + q.w / 2, y: q.y + q.h / 2 };
          draw(fr);
          perform(fr, q, action);
          return sleep(RM ? 150 : 500).then(function () {
            if (!cur) return;
            cur.press = null;
            if (cur.active) measure(cur.active);
          });
        });
      });
    });
  }

  function play() {
    if (!cur) return;
    if (cur.playing) { pause(); return; }
    var my = ++runId;
    cur.playing = true;
    renderPlayer();
    var start = cur.stepIdx == null || cur.stepIdx >= cur.steps.length - 1 ? -1 : cur.stepIdx;
    var ready = start === -1 && cur.stepIdx != null ? resetFrames() : Promise.resolve();
    ready.then(function () {
      var i = start + 1;
      (function next() {
        if (my !== runId || !cur) return;
        if (i >= cur.steps.length) {
          cur.playing = false;
          ui.cap.textContent = "Done · " + cur.steps.length + (cur.steps.length === 1 ? " step" : " steps") + ". Play again, or click any element on the right.";
          renderPlayer();
          return;
        }
        goStep(i, true, my).then(function () { return sleep(RM ? 1600 : 1500); }).then(function () { i++; next(); });
      })();
    });
  }
  function pause() { runId++; if (cur) { cur.playing = false; renderPlayer(); } }
  function stepBy(d) {
    if (!cur) return;
    pause();
    var i = cur.stepIdx == null ? 0 : cur.stepIdx + d;
    if (i < 0 || i >= cur.steps.length) return;
    goStep(i, d > 0, runId);
  }
  function resetFrames() {
    Object.keys(cur.frames).forEach(function (k) { destroyFrame(cur.frames[k]); });
    cur.frames = {};
    cur.active = null;
    cur.stepIdx = null;
    var first = cur.steps[0] || cur.items[0];
    return first ? showBoard(first.canvas, first.board) : Promise.resolve();
  }
  function destroyFrame(fr) {
    if (fr.cancelReady) fr.cancelReady();
    fr.timers.forEach(clearTimeout);
    if (fr.wrap.parentNode) fr.wrap.parentNode.removeChild(fr.wrap);
    if (fr.prevWrap && fr.prevWrap.parentNode) fr.prevWrap.parentNode.removeChild(fr.prevWrap);
    if (fr.panLayer && fr.panLayer.parentNode) fr.panLayer.parentNode.removeChild(fr.panLayer);
  }

  // ---------- before the last design change ----------
  function prevOf(fr) {
    return getCanvas(fr.cid).then(function (d) {
      var e = d.boards.filter(function (x) { return x.file === fr.file; })[0];
      return e && e.prev ? { html: e.prev, at: e.prevAt || "" } : null;
    }).catch(function () { return null; });
  }
  function syncBeforeBtn() {
    if (!cur || !cur.active) return;
    var fr = cur.active;
    prevOf(fr).then(function (p) {
      if (!cur || cur.active !== fr) return;
      ui.before.hidden = !p;
      ui.before.setAttribute("aria-pressed", String(!!cur.before));
      ui.before.textContent = cur.before ? "Back to the current design" : "Before the last change";
    });
  }
  function showBefore(on) {
    if (!cur || !cur.active) return;
    var fr = cur.active;
    if (!on) {
      cur.before = false;
      if (fr.prevWrap) fr.prevWrap.hidden = true;
      fr.wrap.hidden = false;
      fit(); overviewCaption(); syncBeforeBtn();
      return;
    }
    pause();
    prevOf(fr).then(function (p) {
      if (!p || !cur || cur.active !== fr) return;
      if (!fr.prevWrap) {
        var c = canvasDef(fr.cid), w = h("div", { class: "fb-board" }), i = h("iframe", { title: "Before the last change: " + fr.b.title, scrolling: "no" });
        w.style.width = i.style.width = fr.b.w + "px";
        w.style.height = i.style.height = fr.b.h + "px";
        w.appendChild(i); ui.fit.appendChild(w); fr.prevWrap = w;
        (c.kind === "html" ? Promise.resolve("") : getRuntime()).then(function (rt) { i.srcdoc = withRuntime(p.html, rt, c.runtimeRef); });
      }
      cur.before = true; fr.wrap.hidden = true; fr.prevWrap.hidden = false; fit();
      ui.capMeta.textContent = "Before the last design change" + (p.at ? " · replaced " + p.at.slice(0, 10) : "");
      ui.cap.textContent = "The board as it was before the last change. Outlines show on the current design only.";
      syncBeforeBtn();
    });
  }

  // ---------- rendering the chrome ----------

  function caption(it, action, el) {
    var n = cur.steps.indexOf(it);
    var where = shortTitle(it.canvas, it.board) + (it.variant && variantsOf(cur.fid).length > 1 ? " · " + variantTitle(cur.fid, it.variant) : "");
    var pos = n < 0 ? (it.step != null ? "Step " + it.step : "Bound element") : (it.step != null ? "Step " : "Element ") + (n + 1) + " of " + cur.steps.length;
    ui.capMeta.textContent = pos + " · " + where;
    ui.cap.textContent = captionFor(it, action, el);
  }
  function renderPlayer() {
    var hasSteps = cur.steps.some(function (x) { return x.step != null; });
    ui.play.textContent = cur.playing ? "Pause" : cur.stepIdx == null ? (hasSteps ? "Play walkthrough" : "Tour elements") : cur.stepIdx >= cur.steps.length - 1 ? "Play again" : "Resume";
    ui.play.setAttribute("aria-pressed", String(!!cur.playing));
    ui.prev.disabled = cur.stepIdx == null || cur.stepIdx <= 0;
    ui.next.disabled = cur.stepIdx != null && cur.stepIdx >= cur.steps.length - 1;
  }
  /** The ways a feature is drawn, as switches above the boards, and the compare toggle. */
  function renderVbar() {
    var vs = variantsOf(cur.fid);
    ui.vbar.textContent = "";
    ui.vbar.hidden = vs.length < 2;
    if (vs.length < 2) return;
    ui.vbar.appendChild(h("span", { class: "fb-vlab", text: "Ways drawn" }));
    vs.forEach(function (v) {
      var stt = variantState(cur.fid, v.name);
      var on = cur.cmp ? (v.name === cur.cmp.a || v.name === cur.cmp.b) : v.name === cur.variant;
      var b = h("button", { type: "button", class: "fb-vchip" + (stt === "rejected" ? " is-rejected" : ""), "aria-pressed": String(on) },
        [v.title, stt ? h("small", { text: stt === "chosen" ? "chosen" : "not chosen" }) : null]);
      b.addEventListener("click", function () {
        if (cur.cmp) { if (v.name !== cur.cmp.a) open(cur.fid, { compare: [cur.cmp.a, v.name] }); }
        else if (v.name !== cur.variant) open(cur.fid, { variant: v.name });
      });
      ui.vbar.appendChild(b);
    });
    var cmpBtn = h("button", { type: "button", class: "fb-btn fb-cmp", "aria-pressed": String(!!cur.cmp), text: cur.cmp ? "Show one" : "Compare side by side" });
    cmpBtn.addEventListener("click", function () { if (cur.cmp) open(cur.fid, { variant: cur.cmp.a }); else open(cur.fid, { compare: true }); });
    ui.vbar.appendChild(cmpBtn);
  }

  /** Two ways of drawing the feature, each on its first board, outlined, side by side. */
  function showCompare() {
    ui.fit.hidden = true; ui.loading.hidden = true; ui.failed.hidden = true;
    ui.split.hidden = false; ui.split.textContent = "";
    cur.cmp.frames = [];
    var names = [cur.cmp.a, cur.cmp.b];
    var paneHosts = null;
    var islands = window.FeatureMapIslands;
    if (islands && typeof islands.mountFeatureComparison === "function") {
      try {
        var mounted = islands.mountFeatureComparison(ui.split, {
          panes: names.map(function (name) {
            return { name: name, title: variantTitle(cur.fid, name), state: variantState(cur.fid, name) };
          }),
          onPlay: function (name) { if (cur && cur.cmp) open(cur.fid, { variant: name }); }
        });
        if (mounted && Array.isArray(mounted.panes) && mounted.panes.length === 2 &&
            mounted.panes.every(function (pane) { return pane && pane.fitHost && pane.errorHost; }) &&
            typeof mounted.unmount === "function") {
          cur.compareUnmount = mounted.unmount;
          paneHosts = mounted.panes;
        } else if (mounted && typeof mounted.unmount === "function") mounted.unmount();
      } catch (err) {
        console.warn("Could not mount React comparison panes; using the legacy renderer.", err);
      }
    }
    if (!paneHosts) {
      ui.split.textContent = "";
      paneHosts = names.map(function (name) {
        var stt = variantState(cur.fid, name);
        var playBtn = h("button", { type: "button", class: "fb-btn fb-ghost", text: "Play this one" });
        playBtn.addEventListener("click", function () { open(cur.fid, { variant: name }); });
        var fitEl = h("div", { class: "fb-fit fb-vp" });
        var errorHost = h("div", { class: "fb-pfail-host" });
        var pane = h("section", { class: "fb-pane", "aria-label": variantTitle(cur.fid, name) }, [
          h("div", { class: "fb-phead" }, [h("b", { text: variantTitle(cur.fid, name) }), stt ? h("span", { class: "fb-vst " + stt, text: stt === "chosen" ? "chosen" : "not chosen" }) : null, playBtn]),
          h("div", { class: "fb-pstage" }, [fitEl, errorHost])]);
        ui.split.appendChild(pane);
        return { name: name, fitHost: fitEl, errorHost: errorHost };
      });
    }
    paneHosts.forEach(function (pane, k) {
      var name = pane.name || names[k];
      var fitEl = pane.fitHost;
      var errorHost = pane.errorHost;
      var boards = boardsFor(cur.fid, name), variantItems = itemsFor(cur.fid, name);
      var b0 = boards.filter(function (x) { return variantItems.some(function (it) { return it.variant === name && it.canvas === x.canvas && it.board === x.board; }); })[0] || boards[0];
      if (!b0) { errorHost.appendChild(h("p", { class: "fb-pfail", text: "No design board is bound to this way." })); return; }
      var fr = makeFrame(b0.canvas, b0.board, fitEl, "v" + k + ":");
      fr.variant = name; fr.fitEl = fitEl; fr.wrap.hidden = false;
      fr.panLayer = panLayer(fr);
      fitEl.appendChild(fr.panLayer);
      cur.cmp.frames.push(fr);
      fr.ready.then(function (ok) {
        if (!cur || !cur.cmp || cur.cmp.frames.indexOf(fr) < 0) return;
        if (!ok) { errorHost.appendChild(h("p", { class: "fb-pfail", text: "This board did not render here." })); fit(); return; }
        measure(fr);
        // Bring this way's own first element into view, as a walkthrough step would.
        var first = cur.items.filter(function (it) { return it.variant === name && it.canvas === fr.cid && it.board === fr.file; })[0];
        (first ? reveal(fr, first) : Promise.resolve()).then(function () { if (cur && cur.cmp) fit(); });
      });
    });
    requestAnimationFrame(fit);
    ui.capMeta.textContent = "Comparing " + variantTitle(cur.fid, cur.cmp.a) + " and " + variantTitle(cur.fid, cur.cmp.b);
    ui.cap.textContent = "Each way is zoomed to its own elements. Zoom out to see both whole boards; drag or scroll to move one. Play one to walk through it.";
  }

  function renderTabs() {
    ui.tabs.textContent = "";
    var bs = cur.cmp ? [] : boardsFor(cur.fid, cur.variant);
    ui.tabs.hidden = bs.length < 2;
    bs.forEach(function (x) {
      var n = cur.items.filter(function (it) { return it.canvas === x.canvas && it.board === x.board; }).length;
      var on = cur.active && cur.active.cid === x.canvas && cur.active.file === x.board;
      var b = h("button", { type: "button", class: "fb-tab", role: "tab", "aria-selected": String(!!on) }, [shortTitle(x.canvas, x.board), h("span", { class: "fb-n", text: String(n) })]);
      b.addEventListener("click", function () { pause(); setFocus(null); showBoard(x.canvas, x.board); });
      ui.tabs.appendChild(b);
    });
  }
  function renderRail() {
    ui.list.textContent = "";
    cur.items.forEach(function (it) {
      var on = cur.focus && cur.focus.indexOf(it.i) >= 0;
      var btn = h("button", { type: "button", class: "fb-item", "data-i": it.i, "aria-current": on ? "step" : null }, [
        h("span", { class: "fb-step" + (it.step == null ? " is-plain" : ""), text: it.step == null ? "·" : String(it.step) }),
        h("span", { class: "fb-lab" }, [h("span", { text: it.label }), h("small", { text: (it.prefix ? it.prefix + " · " : "") + (cur.cmp && it.variant ? variantTitle(cur.fid, it.variant) + " · " : "") + shortTitle(it.canvas, it.board) + (it.recs.length > 1 ? " · " + it.recs.length + " parts" : "") })])
      ]);
      btn.addEventListener("click", function () {
        pause();
        if (cur.cmp) { setFocus([it.i]); caption(it, null, null); return; }
        cur.stepIdx = cur.steps.indexOf(it) >= 0 ? cur.steps.indexOf(it) : cur.stepIdx;
        showBoard(it.canvas, it.board).then(function () { return reveal(cur.active, it); }).then(function () {
          if (!cur) return;
          setFocus([it.i]); caption(it, null, null); renderPlayer();
        });
      });
      btn.addEventListener("mouseenter", function () { cur.hover = it.i; redraw(); });
      btn.addEventListener("mouseleave", function () { cur.hover = null; redraw(); });
      ui.list.appendChild(h("li", null, [btn]));
    });
  }

  function build() {
    if (ui) return;
    var root = h("div", { class: "fb", role: "dialog", "aria-modal": "true", "aria-labelledby": "fb-title", hidden: "" });
    var close = h("button", { type: "button", class: "fb-close", "aria-label": "Close design view (Esc)" }, [svgIcon("M15 18l-6-6 6-6")]);
    var eyebrow = h("div", { class: "fb-eyebrow" });
    var title = h("h2", { id: "fb-title", class: "fb-title" });
    var meta = h("div", { class: "fb-meta" });
    var open = h("a", { class: "fb-open", target: "_blank", rel: "noopener" }, ["Open canvas in Claude ", h("span", { "aria-hidden": "true", text: "↗" })]);
    var seqPrev = h("button", { type: "button", class: "fb-btn", "aria-label": "Previous feature ([)" }, [svgIcon("M15 18l-6-6 6-6")]);
    var seqNext = h("button", { type: "button", class: "fb-btn", "aria-label": "Next feature (])" }, [svgIcon("M9 18l6-6-6-6")]);
    var seqPos = h("span", { class: "fb-seqpos" });
    var seq = h("div", { class: "fb-seqnav", role: "group", "aria-label": "Features in the list", hidden: "" }, [seqPrev, seqPos, seqNext]);
    var bar = h("header", { class: "fb-bar" }, [close, h("div", { class: "fb-head" }, [eyebrow, title]), meta, open, seq]);
    var vbar = h("div", { class: "fb-vbar", role: "group", "aria-label": "Ways this feature is drawn", hidden: "" });
    var tabs = h("div", { class: "fb-tabs", role: "tablist", "aria-label": "Boards" });
    var fitEl = h("div", { class: "fb-fit" });
    var split = h("div", { class: "fb-split", hidden: "" });
    var loading = h("div", { class: "fb-loading", role: "status" });
    var failed = h("div", { class: "fb-failed", hidden: "" }, [h("strong", { text: "This board did not render here." }), h("span", { text: "Its runtime could not start inside this page. The list on the right still shows what is bound; open the canvas in Claude to see it." })]);
    var stage = h("div", { class: "fb-stage" }, [fitEl, split, loading, failed]);
    var play = h("button", { type: "button", class: "fb-btn fb-primary" });
    var prev = h("button", { type: "button", class: "fb-btn", "aria-label": "Previous step" }, [svgIcon("M15 18l-6-6 6-6")]);
    var next = h("button", { type: "button", class: "fb-btn", "aria-label": "Next step" }, [svgIcon("M9 18l6-6-6-6")]);
    var reset = h("button", { type: "button", class: "fb-btn fb-ghost", text: "Reset boards" });
    var before = h("button", { type: "button", class: "fb-btn fb-ghost", "aria-pressed": "false", hidden: "", text: "Before the last change" });
    var zoomWhole = h("button", { type: "button", class: "fb-btn", "aria-pressed": "false", text: "Whole boards", title: "Zoom both out to the whole board (0)" });
    var zoomOut = h("button", { type: "button", class: "fb-btn", "aria-label": "Zoom both out (−)", title: "Zoom both out (−)", text: "−" });
    var zoomIn = h("button", { type: "button", class: "fb-btn", "aria-label": "Zoom both in (+)", title: "Zoom both in (+)", text: "+" });
    var zoomFeat = h("button", { type: "button", class: "fb-btn", "aria-pressed": "true", text: "Fit the feature", title: "Zoom both to the feature (F)" });
    var zoom = h("div", { class: "fb-zoom", role: "group", "aria-label": "Zoom both boards", hidden: "" }, [zoomWhole, zoomOut, zoomIn, zoomFeat]);
    var capMeta = h("div", { class: "fb-capmeta" });
    var cap = h("p", { class: "fb-cap", "aria-live": "polite" });
    var player = h("div", { class: "fb-player" }, [h("div", { class: "fb-ctl" }, [play, prev, next, reset, before, zoom]), h("div", { class: "fb-capwrap" }, [capMeta, cap])]);
    var list = h("ol", { class: "fb-list" });
    var rail = h("aside", { class: "fb-rail", "aria-label": "Bound elements" }, [h("div", { class: "fb-eyebrow", text: "Bound elements" }), list,
      h("p", { class: "fb-how", text: "Numbered elements form the walkthrough; buttons and links with a number are pressed during playback. Elements marked · are bound without a step. You can also click the board itself. The element names here were written by Claude when binding; the boards are the designers'." })]);
    var main = h("div", { class: "fb-main" }, [vbar, tabs, stage, player]);
    root.appendChild(bar);
    root.appendChild(h("div", { class: "fb-body" }, [main, rail]));
    document.body.appendChild(root);
    ui = { root: root, close: close, eyebrow: eyebrow, title: title, meta: meta, open: open, seq: seq, seqPrev: seqPrev, seqNext: seqNext, seqPos: seqPos, vbar: vbar, tabs: tabs, fit: fitEl, split: split, stage: stage, loading: loading, failed: failed, play: play, prev: prev, next: next, reset: reset, before: before, zoom: zoom, zoomWhole: zoomWhole, zoomOut: zoomOut, zoomIn: zoomIn, zoomFeat: zoomFeat, cap: cap, capMeta: capMeta, list: list };
    close.addEventListener("click", function () { closeView(); });
    seqPrev.addEventListener("click", function () { seqGo(-1, seqPrev); });
    before.addEventListener("click", function () { showBefore(!cur.before); });
    seqNext.addEventListener("click", function () { seqGo(1, seqNext); });
    zoomWhole.addEventListener("click", function () { setZoom(0); });
    zoomOut.addEventListener("click", function () { setZoom(cur.cmp.t - 0.25); });
    zoomIn.addEventListener("click", function () { setZoom(cur.cmp.t + 0.25); });
    zoomFeat.addEventListener("click", function () { setZoom(1); });
    play.addEventListener("click", play_);
    prev.addEventListener("click", function () { stepBy(-1); });
    next.addEventListener("click", function () { stepBy(1); });
    reset.addEventListener("click", function () { if (cur.cmp) return; pause(); cur.focus = null; resetFrames().then(function () { overviewCaption(); renderRail(); renderPlayer(); }); });
    root.addEventListener("keydown", function (e) {
      if (e.key === "Escape") { e.preventDefault(); closeView(); }
      else if (e.key === "ArrowRight" && !isField(e.target) && !cur.cmp) { e.preventDefault(); stepBy(1); }
      else if (e.key === "ArrowLeft" && !isField(e.target) && !cur.cmp) { e.preventDefault(); stepBy(-1); }
      else if (cur && cur.cmp && !isField(e.target) && (e.key === "-" || e.key === "_")) { e.preventDefault(); setZoom(cur.cmp.t - 0.25); }
      else if (cur && cur.cmp && !isField(e.target) && (e.key === "=" || e.key === "+")) { e.preventDefault(); setZoom(cur.cmp.t + 0.25); }
      else if (cur && cur.cmp && !isField(e.target) && e.key === "0") { e.preventDefault(); setZoom(0); }
      else if (cur && cur.cmp && !isField(e.target) && (e.key === "f" || e.key === "F")) { e.preventDefault(); setZoom(1); }
      else if (e.key === "]" && !isField(e.target)) { e.preventDefault(); seqGo(1); }
      else if (e.key === "[" && !isField(e.target)) { e.preventDefault(); seqGo(-1); }
      else if (e.key === "Tab") trap(e);
    });
    window.addEventListener("resize", function () { if (cur) fit(); });
  }
  function play_() { play(); }
  function isField(t) { return t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT"); }
  function trap(e) {
    var f = Array.prototype.filter.call(ui.root.querySelectorAll("button:not([disabled]), a[href], iframe"), function (x) { return x.offsetParent !== null; });
    if (!f.length) return;
    var first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }
  function svgIcon(d) {
    var el = s("svg", { viewBox: "0 0 24 24", class: "fb-icon", "aria-hidden": "true" });
    el.appendChild(s("path", { d: d }));
    return el;
  }
  function overviewCaption() {
    var st = cur.steps.filter(function (x) { return x.step != null; }).length ? new Set(cur.steps.map(function (x) { return x.step; })).size : 0;
    ui.capMeta.textContent = "Overview";
    ui.cap.textContent = st ? "Every bound element is outlined. Press Play to walk through " + st + (st === 1 ? " step" : " steps") + "." : "Every bound element is outlined. This feature has no walkthrough steps; Tour visits each element.";
  }

  // ---------- open / close ----------

  function open(id, o) {
    o = o || {};
    if (!DATA || !DATA.bindings[id]) return false;
    build();
    // Switching features inside the view keeps where the person came from, so closing returns there.
    var keep = cur ? { lastFocus: cur.lastFocus, scrollY: cur.scrollY, prevHash: cur.prevHash, zoom: cur.cmp ? cur.cmp.t : null } : null;
    if (cur) teardown();
    var f = DATA.features[id] || { name: id, area: "", phase: "" };
    var vs = variantsOf(id), names = vs.map(function (v) { return v.name; });
    var variant = vs.length ? (o.variant && names.indexOf(o.variant) >= 0 ? o.variant : defaultVariant(id)) : "";
    var cmp = null;
    if (o.compare && vs.length >= 2) {
      var other = names.filter(function (n) { return n !== variant && variantState(id, n) !== "rejected"; })[0] || names.filter(function (n) { return n !== variant; })[0];
      var pair = Array.isArray(o.compare) ? o.compare.slice(0, 2) : [variant, other];
      if (pair.length !== 2 || names.indexOf(pair[0]) < 0 || names.indexOf(pair[1]) < 0 || pair[0] === pair[1]) pair = [variant, other];
      if (pair[1]) cmp = { a: pair[0], b: pair[1], frames: [], t: keep && keep.zoom != null ? keep.zoom : 1 };
    }
    var items = cmp ? itemsFor(id, "").filter(function (it) { return !it.variant || it.variant === cmp.a || it.variant === cmp.b; }) : itemsFor(id, variant);
    items.forEach(function (it, k) { it.i = k; });
    var stepped = items.filter(function (it) { return it.step != null; });
    var hashNow = location.hash.slice(1);
    cur = { fid: id, variant: variant, cmp: cmp, items: items, steps: stepped.length ? stepped : items, frames: {}, active: null, focus: null, hover: null, stepIdx: null, playing: false, scale: 1,
      lastFocus: keep ? keep.lastFocus : document.activeElement, scrollY: keep ? keep.scrollY : window.scrollY,
      prevHash: keep ? keep.prevHash : (hashNow.indexOf(HASH) === 0 ? "" : hashNow) };
    renderSeq();
    ui.eyebrow.textContent = [f.area, OPTS.phaseName ? OPTS.phaseName(f.phase) : f.phase === "-" ? "not phased" : f.phase ? "Phase " + f.phase : ""].filter(Boolean).join(" · ");
    ui.title.textContent = f.name;
    var bs = boardsFor(id, cmp ? "" : variant);
    ui.meta.textContent = count(id) + (count(id) === 1 ? " element" : " elements") + " · " + bs.length + (bs.length === 1 ? " board" : " boards");
    var c = canvasDef(bs[0].canvas);
    ui.open.hidden = !c.url;
    if (c.url) ui.open.href = c.url;
    ui.root.hidden = false;
    document.documentElement.classList.add("fb-lock");
    renderVbar();
    renderRail();
    renderPlayer();
    [ui.play, ui.prev, ui.next, ui.reset].forEach(function (b) { b.hidden = !!cmp; });
    ui.zoom.hidden = !cmp;
    ui.split.hidden = !cmp; ui.fit.hidden = !!cmp;
    if (cmp) { ui.before.hidden = true; renderTabs(); showCompare(); }
    else { overviewCaption(); showBoard(bs[0].canvas, bs[0].board); }
    ui.close.focus();
    if (location.hash.slice(1) !== HASH + id) { try { location.hash = HASH + id; } catch (err) { /* ignore */ } }
    return true;
  }
  function teardown() {
    runId++;
    Object.keys(cur.frames).forEach(function (k) { destroyFrame(cur.frames[k]); });
    if (cur.compareUnmount) cur.compareUnmount();
    ui.split.textContent = "";
    cur = null;
  }
  function seqGo(d, btn) {
    if (!SEQ || !cur) return;
    var j = SEQ.indexOf(cur.fid) + d;
    if (j < 0 || j >= SEQ.length) return;
    open(SEQ[j]);
    if (btn && !btn.disabled) btn.focus();
  }
  function renderSeq() {
    if (!ui || !cur) return;
    var i = SEQ ? SEQ.indexOf(cur.fid) : -1;
    ui.seq.hidden = !(SEQ && SEQ.length > 1 && i >= 0);
    if (ui.seq.hidden) return;
    ui.seqPos.textContent = (i + 1) + " / " + SEQ.length;
    ui.seqPrev.disabled = i <= 0;
    ui.seqNext.disabled = i >= SEQ.length - 1;
  }
  function closeView(fromHash) {
    if (!cur) return;
    var back = cur.lastFocus, y = cur.scrollY, prevHash = cur.prevHash;
    teardown();
    ui.root.hidden = true;
    document.documentElement.classList.remove("fb-lock");
    if (!fromHash && location.hash.slice(1).indexOf(HASH) === 0) {
      // Put back the host page's own hash (a view or a selected feature) without firing hashchange.
      try { history.replaceState(null, "", location.href.split("#")[0] + (prevHash ? "#" + prevHash : "")); } catch (err) { /* ignore */ }
    }
    window.scrollTo(0, y);
    if (back && back.focus) back.focus();
  }
  function fromHash() {
    var hsh = location.hash.slice(1);
    if (hsh.indexOf(HASH) === 0) {
      var id = hsh.slice(HASH.length);
      if (!cur || cur.fid !== id) open(id);
    } else if (cur) closeView(true);
  }

  function init(data) {
    DATA = data;
    if (!DATA) return;
    window.addEventListener("hashchange", fromHash);
    fromHash();
  }

  /** Optional: the ordered feature ids the host page lists now. The view then offers previous and next feature. */
  function sequence(ids) {
    SEQ = ids && ids.length ? ids.filter(function (x) { return DATA && DATA.bindings[x]; }) : null;
    renderSeq();
  }

  /**
   * Optional: add a walkthrough the host page composes itself, such as a user flow stitched from several features.
   * `records` are copies of binding records (same canvas, board and order) with their own `step`, and optionally a
   * `prefix` that is put before each caption. `meta` is { name, area, phase } for the header.
   */
  function register(id, meta, records) {
    if (!DATA || !records || !records.length) return false;
    DATA.bindings[id] = records;
    DATA.features[id] = meta || { name: id, area: "", phase: "" };
    return true;
  }

  /** Host hooks: phaseName(key) → text for the header; variantOf(id) → { chosen, rejected } as the host records it. */
  // ---------- a still preview ----------
  // How a feature looks, without opening the viewer: the board with most of its elements (the chosen way, else the
  // first not rejected), zoomed to them and outlined. Nothing in it can be pressed. Returns { destroy } or null.
  function preview(id, host, o) {
    if (!DATA || !count(id) || !host) return null;
    o = o || {};
    var recs = recsFor(id, defaultVariant(id)), by = {};
    recs.forEach(function (r) { var k = r.canvas + "\n" + r.board; (by[k] = by[k] || []).push(r); });
    var keys = Object.keys(by).sort(function (a, b) {
      var x = by[a][0], y = by[b][0];
      return by[b].length - by[a].length || boardRank(x.canvas, x.board) - boardRank(y.canvas, y.board);
    });
    var mine = by[keys[0]], cid = mine[0].canvas, file = mine[0].board, b = boardDef(cid, file), c = canvasDef(cid);
    if (!b || !c) return null;
    var dead = false, H = o.height || 220;
    var stage = h("div", { class: "fb-prev-stage" });
    var ifr = h("iframe", { title: "", scrolling: "no", tabindex: "-1", "aria-hidden": "true" });
    ifr.style.width = b.w + "px"; ifr.style.height = b.h + "px";
    var svg = s("svg", { class: "fb-prev-ov", width: b.w, height: b.h, viewBox: "0 0 " + b.w + " " + b.h, "aria-hidden": "true" });
    stage.appendChild(ifr); stage.appendChild(svg);
    var frame = h("div", { class: "fb-prev-frame" }, [stage, h("div", { class: "fb-prev-wait" }, ["Loading the design…"])]);
    frame.style.height = H + "px";
    var box = h("figure", { class: "fb-prev", role: "img", "aria-label": "How it looks on " + b.title }, [frame,
      h("figcaption", { class: "fb-prev-cap" }, [b.title + (keys.length > 1 ? " · and " + (keys.length - 1) + " more" : "")])]);
    host.appendChild(box);
    function place(x1, y1, x2, y2) {
      var W = frame.clientWidth || 320, m = Math.max(40, Math.max(x2 - x1, y2 - y1) * 0.35);
      x1 = Math.max(0, x1 - m); y1 = Math.max(0, y1 - m); x2 = Math.min(b.w, x2 + m); y2 = Math.min(b.h, y2 + m);
      var sc = Math.min(W / (x2 - x1), H / (y2 - y1), 1);
      var cx = (x1 + x2) / 2, cy = (y1 + y2) / 2;
      var tx = Math.min(0, Math.max(W - b.w * sc, W / 2 - cx * sc)), ty = Math.min(0, Math.max(H - b.h * sc, H / 2 - cy * sc));
      stage.style.transform = "translate(" + tx + "px," + ty + "px) scale(" + sc + ")";
      svg.setAttribute("stroke-width", String(Math.max(2, 2.5 / sc)));
    }
    function show(doc) {
      while (svg.firstChild) svg.removeChild(svg.firstChild);
      var want = {}; mine.forEach(function (r) { want[r.order] = 1; });
      var els = doc.querySelectorAll("[data-fb-key]"), x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
      for (var i = 0; i < els.length; i++) {
        if (!want[els[i].getAttribute("data-fb-key")]) continue;
        var q = els[i].getBoundingClientRect();
        if (q.width < 1 || q.height < 1 || q.right < 0 || q.bottom < 0 || q.left > b.w || q.top > b.h) continue;
        svg.appendChild(s("rect", { class: "fb-prev-box", x: q.left - 4, y: q.top - 4, width: q.width + 8, height: q.height + 8, rx: 6 }));
        x1 = Math.min(x1, q.left); y1 = Math.min(y1, q.top); x2 = Math.max(x2, q.right); y2 = Math.max(y2, q.bottom);
      }
      if (!isFinite(x1)) { x1 = 0; y1 = 0; x2 = b.w; y2 = b.h; }
      place(x1, y1, x2, y2);
      box.classList.add("is-ready");
    }
    var t0 = Date.now(), viewed = false;
    function poll() {
      if (dead) return;
      var doc = null; try { doc = ifr.contentDocument; } catch (err) { doc = null; }
      var view = mine[0].view, vd = view && (b.views || []).filter(function (x) { return x.id === view; })[0];
      if (doc && vd && !viewed) {
        var t = null; try { t = vd.click ? doc.querySelector(vd.click) : null; } catch (err) { t = null; }
        if (t) { viewed = true; t.dispatchEvent(new ifr.contentWindow.MouseEvent("click", { bubbles: true, cancelable: true, view: ifr.contentWindow })); }
      }
      if (doc && visibleBound(doc)) { setTimeout(function () { if (!dead) show(doc); }, 250); return; }
      if (Date.now() - t0 > 9000) { box.classList.add("is-failed"); frame.lastChild.textContent = "The design did not load here; open it on the design."; return; }
      setTimeout(poll, 150);
    }
    ifr.addEventListener("load", poll);
    (c.clearStorage || []).forEach(function (k) { try { window.localStorage.removeItem(k); } catch (err) { /* storage blocked */ } });
    Promise.all([getCanvas(cid), c.kind === "html" ? Promise.resolve("") : getRuntime()]).then(function (res) {
      var entry = res[0].boards.filter(function (x) { return x.file === file; })[0];
      if (!entry || dead) return;
      ifr.srcdoc = withRuntime(entry.html, res[1], c.runtimeRef);
    }).catch(function () { box.classList.add("is-failed"); frame.lastChild.textContent = "The design did not load here."; });
    return { board: b.title, destroy: function () { dead = true; ifr.srcdoc = ""; if (box.parentNode) box.parentNode.removeChild(box); } };
  }
  function configure(o) { OPTS = Object.assign({}, OPTS, o || {}); }

  window.FeatureBind = { init: init, open: open, register: register, configure: configure, variants: function (id) { return variantsOf(id); }, close: function () { closeView(); }, isOpen: function () { return !!cur; },
    /** A board's HTML with the design runtime inlined, as the viewer renders it (used by the render check too). */
    withRuntime: withRuntime,
    /** What the viewer shows now, for tests and tools to wait on instead of waiting for time. */
    preview: preview,
    state: function () { return cur ? { id: cur.fid, playing: !!cur.playing, step: cur.stepIdx, steps: cur.steps.length, board: cur.active ? cur.active.file : null, ready: !!(cur.active && cur.active.doc), scale: cur.active ? cur.active.scale : null, zoomed: !!cur.zoomed, compare: !!cur.cmp } : null; }, sequence: sequence, count: count, steps: steps, boardsFor: boardsFor, slug: slug };
})();
