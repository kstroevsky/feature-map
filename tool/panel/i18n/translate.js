// The map's interface in another language (project.json "language"): the build adds the dictionary as
// window.FEATURE_MAP_I18N and this script. Text and the title, aria-label and placeholder attributes are translated
// as the page renders them: whole phrases first, then count patterns (with plural forms), then fragments, longest
// first. The designs inside boards are separate documents and are never touched.
(function () {
  var L = window.FEATURE_MAP_I18N;
  if (!L) return;
  var exact = L.exact || {}, frag = L.phrases || {};
  var frags = Object.keys(frag).sort(function (a, b) { return b.length - a.length; });
  var pats = (L.patterns || []).map(function (p) { return [new RegExp(p[0], "g"), p[1]]; });
  // Russian-style plurals: one (1, 21), few (2–4, 22–24), many (the rest).
  function plural(n, one, few, many) { n = Math.abs(n) % 100; var d = n % 10; if (n > 10 && n < 20) return many; if (d > 1 && d < 5) return few; if (d === 1) return one; return many; }
  function tr(t) {
    if (!t || !/[A-Za-z]/.test(t)) return t;
    var core = t.trim();
    if (Object.prototype.hasOwnProperty.call(exact, core)) return t.replace(core, exact[core]);
    var s = t;
    for (var i = 0; i < pats.length; i++) s = s.replace(pats[i][0], pats[i][1]);
    s = s.replace(/\{plural (\d+)\|([^|}]*)\|([^|}]*)\|([^|}]*)\}/g, function (m, n, a, b, c) { return plural(+n, a, b, c); });
    for (var j = 0; j < frags.length; j++) if (s.indexOf(frags[j]) >= 0) s = s.split(frags[j]).join(frag[frags[j]]);
    return s;
  }
  var ATTRS = ["title", "aria-label", "placeholder"];
  function skip(node) { var p = node.nodeType === 1 ? node : node.parentNode; return !p || p.tagName === "SCRIPT" || p.tagName === "STYLE" || (p.closest && p.closest("[data-i18n-skip]")); }
  function text(n) { if (skip(n)) return; var v = tr(n.nodeValue); if (v !== n.nodeValue) n.nodeValue = v; }
  function attrs(el) { ATTRS.forEach(function (a) { var v = el.getAttribute && el.getAttribute(a); if (v) { var t = tr(v); if (t !== v) el.setAttribute(a, t); } }); }
  function walk(root) {
    if (root.nodeType === 3) { text(root); return; }
    if (root.nodeType !== 1 || skip(root)) return;
    attrs(root);
    var w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null), n;
    while ((n = w.nextNode())) text(n);
    root.querySelectorAll("[title],[aria-label],[placeholder]").forEach(attrs);
  }
  window.FeatureMapI18n = { tr: tr };
  function start() {
    document.documentElement.lang = L.lang || document.documentElement.lang;
    walk(document.body);
    new MutationObserver(function (list) {
      list.forEach(function (m) {
        if (m.type === "characterData") text(m.target);
        else if (m.type === "attributes") attrs(m.target);
        else m.addedNodes.forEach(walk);
      });
    }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
