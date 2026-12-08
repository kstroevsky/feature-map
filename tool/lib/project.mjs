// feature-bind · A project's config, features and canvases; what is on a board; pulling a design file.

import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import crypto from "node:crypto";
import {
  collectBoard,
  decode,
  localAssets,
  parseAttrs,
  parseTokens,
  slug,
  textOf,
  tokenString,
} from "./html.mjs";
import { elementsFrom, loadRules, ruleTokens } from "./rules.mjs";

// ---------- project config ----------

export function loadConfig(file) {
  const full = path.resolve(file);
  const cfg = JSON.parse(fs.readFileSync(full, "utf8"));
  cfg.__dir = path.dirname(full);
  cfg.__file = full;
  return cfg;
}
export const rel = (cfg, p) => path.resolve(cfg.__dir, p);
/** Runs a small settings script ("window.NAME = …") and returns window[NAME]. */
export function readWindow(file, name) {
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
      if (Array.isArray(r))
        return col[k] != null && r[col[k]] != null ? r[col[k]] : d;
      for (const a of [k, ...alts]) if (r[a] != null) return r[a];
      return d;
    };
    const name = pick("name", ["title"], "");
    // A given id (a checklist code, say) wins; otherwise the id is made from the name. Either way: a–z, 0–9, hyphens.
    const given = Array.isArray(r) ? (col.id != null ? r[col.id] : null) : r.id;
    return {
      i,
      id: slug(given || "") || slug(name),
      name,
      area: pick("area", [], ""),
      phase: String(pick("phase", [], "-")),
      desc: pick("desc", ["description"], ""),
      inferred: !!pick("inferred", [], 0),
      status: pick("proto", ["status"], "none"),
      note: pick("pnote", ["note"], ""),
      src: pick("src", ["source", "sources"], ""),
      // A quality (performance, say) has no element to show; it is not counted as missing from the design.
      quality: !!pick("quality", [], 0),
      retired: pick("retired", [], "") || undefined,
    };
  });
  const seen = new Map();
  for (const f of list) {
    if (!f.id)
      throw new Error(
        f.name
          ? `feature #${f.i + 1} (“${f.name.slice(0, 60)}”) has no id: its name has no Latin letters or digits to make one from, so give the row an "id" (a code such as APP-01 works)`
          : `feature #${f.i + 1} has no name`,
      );
    if (seen.has(f.id))
      throw new Error(
        `two features share the id "${f.id}": "${seen.get(f.id)}" and "${f.name}". Rename one.`,
      );
    seen.set(f.id, f.name);
  }
  return list;
}

export function loadCanvas(cfg, c) {
  const dir = rel(cfg, c.dir);
  let boards;
  const cj = path.join(dir, c.canvas || "canvas.json");
  const explicit =
    Array.isArray(c.boards) &&
    c.boards.length &&
    typeof c.boards[0] === "object";
  if (c.kind === "images") {
    // Screenshots: regions.json names each image's size and regions ({ "<image>": { title, w, h, regions: [{ id, label, x, y, w, h }] } }).
    const rf = path.join(dir, c.regions || "regions.json"),
      spec = fs.existsSync(rf) ? JSON.parse(fs.readFileSync(rf, "utf8")) : {};
    boards = Object.entries(spec).map(([file, v]) => ({
      file,
      title: v.title || file,
      w: v.w || 1170,
      h: v.h || 2532,
      image: true,
      regions: v.regions || [],
    }));
  } else if (explicit) {
    boards = c.boards.map((b) => ({
      file: b.file,
      title: b.title || b.file,
      w: b.w || 1440,
      h: b.h || 900,
      live: !!b.live,
      views: b.views || undefined,
    }));
  } else if (fs.existsSync(cj)) {
    const j = JSON.parse(fs.readFileSync(cj, "utf8"));
    const order = j.order || Object.keys(j.boards || {});
    boards = order.map((f) => ({
      file: f,
      title: (j.boards[f] && j.boards[f].title) || f,
      w: j.boards[f]?.w || 1440,
      h: j.boards[f]?.h || 900,
    }));
  } else {
    boards = fs
      .readdirSync(dir)
      .filter((f) => /\.html$/.test(f))
      .sort()
      .map((f) => ({
        file: f,
        title: f.replace(/(\.dc)?\.html$/, ""),
        w: 1440,
        h: 900,
      }));
  }
  if (c.boards && !explicit)
    boards = boards.filter((b) => c.boards.includes(b.file));
  for (const b of boards) {
    b.path = path.join(dir, b.file);
    b.missing = !fs.existsSync(b.path);
  }
  const kind =
    c.kind || (boards.every((b) => /\.dc\.html$/.test(b.file)) ? "dc" : "html");
  return {
    id: c.id,
    title: c.title || c.id,
    url: c.url || "",
    kind,
    dir,
    clearStorage: c.clearStorage || [],
    runtime: c.runtime ? rel(cfg, c.runtime) : null,
    boards,
  };
}

export function scan(cfg) {
  const canvases = (cfg.canvases || []).map((c) => loadCanvas(cfg, c));
  const bindings = {};
  /** @type {Array<{canvas: string, file: string, status: string, found: number, orphan?: boolean, feature: string, label?: string}>} */
  const report = [];
  const ctx = { rules: loadRules(cfg), report };
  for (const c of canvases) {
    for (const b of c.boards) {
      if (b.missing) continue;
      collectBoard(c, b, { ctx }).records.forEach((x, order) => {
        for (const t of x.tokens) {
          (bindings[t.id] ||= []).push({
            canvas: c.id,
            board: b.file,
            step: t.step,
            variant: t.variant || undefined,
            label: x.label,
            note: x.note,
            do: x.do || undefined,
            view: x.view || undefined,
            tag: x.tag,
            order,
            sig: x.sig,
          });
        }
      });
    }
  }
  const boardIndex = {};
  canvases.forEach((c, ci) =>
    c.boards.forEach((b, bi) => {
      boardIndex[c.id + "/" + b.file] = ci * 1000 + bi;
    }),
  );
  for (const id in bindings) {
    bindings[id].sort((a, b) => {
      const sa = a.step ?? 1e6,
        sb = b.step ?? 1e6;
      if (sa !== sb) return sa - sb;
      const ba = boardIndex[a.canvas + "/" + a.board],
        bb = boardIndex[b.canvas + "/" + b.board];
      return ba !== bb ? ba - bb : a.order - b.order;
    });
  }
  // A rule whose board left the design (renamed, removed) would otherwise just stop applying: report it as lost.
  const known = new Map(
    canvases.map((c) => [
      c.id,
      new Set(
        c.boards
          .filter((b) => !b.missing)
          .flatMap((b) => [
            b.file,
            ...(c.kind === "html"
              ? localAssets(
                  fs.readFileSync(b.path, "utf8"),
                  path.dirname(b.path),
                ).map((a) =>
                  path.relative(c.dir, a.path).split(path.sep).join("/"),
                )
              : []),
          ]),
      ),
    ]),
  );
  for (const r of ctx.rules || []) {
    const files = known.get(r.canvas);
    if (files && files.has(r.file)) continue;
    ctx.report.push({
      canvas: r.canvas,
      file: r.file,
      status: "broken",
      found: 0,
      orphan: true,
      feature: ruleTokens(r).map(tokenString).join(" "),
      label: r.label || (r.find && (r.find.text || r.find.textStarts)) || "",
    });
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
    const kind =
      d.status === "broken" &&
      toks.length &&
      toks.every((t) => t.variant && gone.has(t.id + "~" + t.variant))
        ? "variant-gone"
        : d.status;
    problems.push({
      kind,
      id: d.feature,
      detail:
        d.file +
        (d.label ? " · " + d.label : "") +
        (d.status === "shifted" ? " (" + d.found + " matches now)" : "") +
        (d.orphan ? " (the board is no longer in the design)" : ""),
    });
  }
  for (const id of Object.keys(bindings)) {
    if (!ids.has(id)) {
      const near = features
        .filter((f) => f.id.includes(id) || id.includes(f.id))
        .map((f) => f.id)
        .slice(0, 3);
      problems.push({
        kind: "unknown",
        id,
        where: [...new Set(bindings[id].map((b) => b.board))],
        hint: near,
      });
    }
    const steps = bindings[id].filter((b) => b.step != null).map((b) => b.step);
    const uniq = [...new Set(steps)].sort((a, b) => a - b);
    uniq.forEach((s, k) => {
      if (s !== k + 1)
        problems.push({
          kind: "step-gap",
          id,
          detail: `steps are ${uniq.join(", ")}`,
        });
    });
  }
  const unique = (arr) => [...new Set(arr)];
  for (const p of problems.filter((p) => p.kind === "step-gap"))
    p.detail = unique([p.detail])[0];
  for (const c of canvases)
    for (const b of c.boards)
      if (b.missing)
        problems.push({
          kind: "missing-board",
          id: c.id,
          detail: `${b.file} is listed but not on disk`,
        });
  const dedup = problems.filter(
    (p, i) =>
      problems.findIndex(
        (q) => q.kind === p.kind && q.id === p.id && q.detail === p.detail,
      ) === i,
  );
  const bound = features.filter((f) => bindings[f.id]);
  return {
    features,
    canvases,
    bindings,
    problems: dedup,
    bound,
    drift,
    rules,
    variantsGone: [...gone].map((k) => ({
      id: k.split("~")[0],
      variant: k.split("~")[1],
    })),
  };
}

/** "id~variant" keys of variants none of whose rules find their element, while another variant of the same feature still does. */
export function goneVariants(drift) {
  const per = new Map();
  for (const d of drift)
    for (const t of parseTokens(d.feature)) {
      const k = t.id + "~" + (t.variant || "");
      const x = per.get(k) || { id: t.id, variant: t.variant || "", ok: 0 };
      if (d.status !== "broken") x.ok++;
      per.set(k, x);
    }
  const all = [...per.values()];
  return new Set(
    all
      .filter(
        (x) =>
          x.variant &&
          !x.ok &&
          all.some((y) => y.id === x.id && y.ok && y.variant !== x.variant),
      )
      .map((x) => x.id + "~" + x.variant),
  );
}

// ---------- what is on a board: notable elements, changes between versions, unbound controls ----------

export const INTERACTIVE = new Set([
  "button",
  "a",
  "input",
  "select",
  "textarea",
  "summary",
]);
export const ROLES =
  /^(button|switch|tab|checkbox|radio|link|menuitem|option|slider)$/;
export function isInteractive(el) {
  if (INTERACTIVE.has(el.tag)) return true;
  const a = parseAttrs(el.attrsSrc);
  if (ROLES.test(a.role || "")) return true;
  return Object.keys(a).some((k) => /^on[a-z]+$/.test(k) || k.startsWith("@"));
}
export function shortLabel(src, el) {
  const a = parseAttrs(el.attrsSrc);
  const t = (
    decode(a["aria-label"] || "") ||
    textOf(src, el) ||
    a.placeholder ||
    a.title ||
    a.value ||
    a.name ||
    ""
  )
    .replace(/\{\{[^}]*\}\}/g, "…")
    .replace(/\s+/g, " ")
    .trim();
  return t.length > 60 ? t.slice(0, 59).trimEnd() + "…" : t;
}
/** Buttons, links, fields and headings on a board, each with a signature (tag and label) that survives unrelated edits. */
export function inventoryOf(src, els = elementsFrom(src)) {
  const out = [];
  for (const el of els) {
    const heading = /^h[1-4]$/.test(el.tag),
      inter = isInteractive(el);
    if (!heading && !inter) continue;
    const label = shortLabel(src, el);
    out.push({
      el,
      tag: el.tag,
      label,
      kind: heading ? "heading" : "control",
      sig: el.tag + "|" + label,
    });
  }
  return out;
}
/** Elements added and removed between two versions of a board, by signature: a reworded control counts as one of each. */
export function elementChanges(prevSrc, curSrc) {
  const a = inventoryOf(prevSrc),
    b = inventoryOf(curSrc);
  const tally = (list) =>
    list.reduce((m, x) => m.set(x.sig, (m.get(x.sig) || 0) + 1), new Map());
  const ca = tally(a),
    cb = tally(b),
    added = [],
    removed = [],
    seenA = new Map(),
    seenB = new Map();
  for (const x of b) {
    const n = (seenB.get(x.sig) || 0) + 1;
    seenB.set(x.sig, n);
    if (n > (ca.get(x.sig) || 0))
      added.push({ tag: x.tag, label: x.label, kind: x.kind });
  }
  for (const x of a) {
    const n = (seenA.get(x.sig) || 0) + 1;
    seenA.set(x.sig, n);
    if (n > (cb.get(x.sig) || 0))
      removed.push({ tag: x.tag, label: x.label, kind: x.kind });
  }
  return { added, removed };
}
/** Controls that no binding covers: neither the control nor anything around it carries data-feature. */
export function unboundOf(boundSrc) {
  return inventoryOf(boundSrc)
    .filter((x) => {
      if (x.kind !== "control") return false;
      for (let e = x.el; e && e.tag !== "#root"; e = e.parent)
        if (/\sdata-feature=/.test(" " + e.attrsSrc)) return false;
      return true;
    })
    .map((x) => ({ tag: x.tag, label: x.label }));
}

export function historyDir(cfg) {
  return rel(cfg, cfg.historyDir || "history");
}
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
  const relPath = publishedPath.startsWith(root)
    ? publishedPath.slice(root.length)
    : publishedPath;
  const dest = path.join(rel(cfg, raw.dir), relPath);
  const next = fs.readFileSync(fromFile);
  const want = String(expectSha || "").toLowerCase();
  if (want) {
    const got = crypto.createHash("sha256").update(next).digest("hex");
    if (!/^[0-9a-f]{8,64}$/.test(want) || !got.startsWith(want))
      throw new Error(
        `${relPath}: the file read (sha256 ${got.slice(0, 12)}) does not match the listing (${want.slice(0, 12)}); nothing replaced`,
      );
  }
  let kept = false;
  if (fs.existsSync(dest)) {
    const prev = fs.readFileSync(dest);
    if (Buffer.compare(prev, next) === 0)
      return { dest, relPath, changed: false, kept };
    const h = path.join(historyDir(cfg), canvasId, relPath);
    fs.mkdirSync(path.dirname(h), { recursive: true });
    fs.writeFileSync(h, prev);
    const metaF = path.join(historyDir(cfg), canvasId, ".meta.json");
    const meta = fs.existsSync(metaF)
      ? JSON.parse(fs.readFileSync(metaF, "utf8"))
      : {};
    meta[relPath] = { replacedAt: new Date().toISOString() };
    fs.writeFileSync(metaF, JSON.stringify(meta, null, 1) + "\n");
    kept = true;
  }
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, next);
  return { dest, relPath, changed: true, kept };
}
