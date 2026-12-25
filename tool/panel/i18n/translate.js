// The map's interface in another language (project.json "language"): the build adds the dictionary as
// window.FEATURE_MAP_I18N and this script. Components translate UI strings at render time through
// window.FeatureMapI18n.tr: whole phrases first, then patterns of a whole sentence (^…$), then count patterns
// (with plural forms), then fragments, longest first. In a whole sentence the words of the project ($1) stay as they
// are written; {t $1} marks a part that is the interface's own. The designs inside boards are never touched.
(function () {
  var L = window.FEATURE_MAP_I18N;
  if (!L) return;
  var exact = L.exact || {}, frag = L.phrases || {};
  var frags = Object.keys(frag).sort(function (a, b) { return b.length - a.length; });
  var whole = [], pats = [];
  (L.patterns || []).forEach(function (p) { if (/^\^.*\$$/.test(p[0])) whole.push([new RegExp(p[0]), p[1]]); else pats.push([new RegExp(p[0], "g"), p[1]]); });
  // Russian-style plurals: one (1, 21), few (2–4, 22–24), many (the rest).
  function plural(n, one, few, many) { n = Math.abs(n) % 100; var d = n % 10; if (n > 10 && n < 20) return many; if (d > 1 && d < 5) return few; if (d === 1) return one; return many; }
  function fill(text, m) {
    return text.replace(/\{plural \$(\d)\|([^|}]*)\|([^|}]*)\|([^|}]*)\}|\{t \$(\d)\}|\$(\d)/g, function (_, n, a, b, c, part, plain) {
      if (n) return plural(+m[n], a, b, c);
      return part ? tr(m[part] || "") : m[plain] || "";
    });
  }
  function tr(t) {
    if (!t || !/[A-Za-z]/.test(t)) return t;
    var core = t.trim(), i, m;
    if (Object.prototype.hasOwnProperty.call(exact, core)) return t.replace(core, function () { return exact[core]; });
    for (i = 0; i < whole.length; i++) {
      if ((m = whole[i][0].exec(t))) return fill(whole[i][1], m);
      if (core !== t && (m = whole[i][0].exec(core))) { m = fill(whole[i][1], m); return t.replace(core, function () { return m; }); }
    }
    var s = t;
    for (i = 0; i < pats.length; i++) s = s.replace(pats[i][0], pats[i][1]);
    s = s.replace(/\{plural (\d+)\|([^|}]*)\|([^|}]*)\|([^|}]*)\}/g, function (m, n, a, b, c) { return plural(+n, a, b, c); });
    for (var j = 0; j < frags.length; j++) if (s.indexOf(frags[j]) >= 0) s = s.split(frags[j]).join(frag[frags[j]]);
    return s;
  }
  window.FeatureMapI18n = { tr: tr };
  if (L.lang) document.documentElement.lang = L.lang;
})();
