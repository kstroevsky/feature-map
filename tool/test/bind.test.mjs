// Tests for feature-bind. Run: node --test tools/feature-bind/test/bind.test.mjs
// In a project, the last tests also check the project's own feature map: the one named by
// FEATURE_MAP_CONFIG, or by .feature-map.json at the project root. Elsewhere they are skipped.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import * as B from "../bind.mjs";
import { builtData, dataScripts } from "./helpers/page-data.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "feature-bind-"));

/** The feature map of the project this copy of the tool lives in, if any. */
function projectConfig() {
  if (process.env.FEATURE_MAP_CONFIG)
    return path.resolve(process.env.FEATURE_MAP_CONFIG);
  const marker = path.join(here, "../../../.feature-map.json");
  if (!fs.existsSync(marker)) return null;
  const f = path.join(
    path.dirname(marker),
    JSON.parse(fs.readFileSync(marker, "utf8")).config || "",
  );
  return fs.existsSync(f) ? f : null;
}
const PROJECT = projectConfig();
const loadProject = () => {
  const c = JSON.parse(fs.readFileSync(PROJECT, "utf8"));
  c.__dir = path.dirname(PROJECT);
  c.__file = PROJECT;
  return c;
};

const BOARD = `<!doctype html><html><head><title>t</title><style>.a{}</style></head><body>
<nav aria-label="Breadcrumb">Library / Session</nav>
<h2>Export</h2>
<div class="opts">
  <button class="opt" onClick="{{ fmt1.pick }}">Summary <small>one page</small></button>
  <button class="opt" onClick="{{ fmt2.pick }}">Transcript <small>with timestamps</small></button>
  <button aria-label="Your private notes" role="switch"></button>
</div>
<a href="#cancel">Cancel</a>
<input placeholder="File name">
<script>var x = "<button>not real</button>";</script>
</body></html>`;

test("CLI rejects missing values and repeated options", async () => {
  const { spawnSync } = await import("node:child_process");
  const cli = path.join(here, "../bind.mjs");
  const cases = [
    { args: ["version", "--name"], error: /missing value for --name/ },
    {
      args: ["version", "--name", "--dry"],
      error: /missing value for --name/,
    },
    {
      args: ["version", "--name", "first", "--name", "second"],
      error: /--name may only be specified once/,
    },
    {
      args: ["version", "--dry", "--dry"],
      error: /--dry may only be specified once/,
    },
    {
      args: ["version", "--canvas", "first", "--canvas", "second"],
      error: /--canvas may only be specified once/,
    },
  ];
  for (const { args, error } of cases) {
    const result = spawnSync(process.execPath, [cli, ...args], {
      encoding: "utf8",
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, error);
  }
});

test("CLI init accepts multiple canvas options", async () => {
  const { spawnSync } = await import("node:child_process");
  const cli = path.join(here, "../bind.mjs");
  const root = tmp();
  const result = spawnSync(
    process.execPath,
    [
      cli,
      "init",
      "feature-map",
      "--name",
      "Acme",
      "--canvas",
      "app=https://example.invalid/app",
      "--canvas",
      "proto=https://example.invalid/proto,kind=html",
    ],
    { cwd: root, encoding: "utf8" },
  );
  assert.equal(result.status, 0, result.stderr);
  const config = JSON.parse(
    fs.readFileSync(path.join(root, "feature-map", "config.json"), "utf8"),
  );
  assert.deepEqual(
    config.canvases.map(({ id, url, kind }) => ({ id, url, kind })),
    [
      { id: "app", url: "https://example.invalid/app", kind: "dc" },
      { id: "proto", url: "https://example.invalid/proto", kind: "html" },
    ],
  );
  fs.rmSync(root, { recursive: true, force: true });
});

test("slug drops the bracketed part and hyphenates", () => {
  assert.equal(B.slug("Mark a moment (⚑, M)"), "mark-a-moment");
  assert.equal(B.slug("Face ≠ words card"), "face-words-card");
});

test("parseHtml nests elements and skips script content", () => {
  const root = B.parseHtml(BOARD);
  const tags = [];
  (function walk(n) {
    for (const c of n.children) {
      tags.push(c.tag);
      walk(c);
    }
  })(root);
  assert.ok(tags.includes("button"));
  assert.equal(
    tags.filter((t) => t === "button").length,
    3,
    "the button inside the script string is not an element",
  );
});

test("tag and untag by text and by attribute", () => {
  let { out } = B.tagSource(BOARD, { text: "Transcript" }, ["export:2"]);
  ({ out } = B.tagSource(
    out,
    { attr: 'aria-label="Your private notes"', label: "Private notes switch" },
    ["export:3", "private-notes"],
  ));
  const bound = B.boundElements(out);
  assert.deepEqual(
    bound.map((b) => b.tokens.map((t) => t.id + ":" + t.step).join(" ")),
    ["export:2", "export:3 private-notes:null"],
  );
  assert.equal(bound[1].label, "Private notes switch");
  const back = B.untagSource(out, "export");
  assert.equal(back.count, 2);
});

test("rules round trip: stripping gives the original back, applying gives the same bindings", () => {
  let tagged = BOARD;
  tagged = B.tagSource(tagged, { text: "Transcript" }, ["export:2"]).out;
  tagged = B.tagSource(
    tagged,
    {
      attr: 'aria-label="Your private notes"',
      label: "Private notes",
      do: "click",
    },
    ["export:3"],
  ).out;
  tagged = B.tagSource(tagged, { text: "Library / Session" }, [
    "breadcrumbs",
  ]).out;
  const { stripped, rules } = B.extractHtmlRules(tagged);
  assert.equal(stripped, BOARD);
  assert.equal(rules.length, 3);
  assert.ok(
    rules.every((r) => r.find.of === 1),
    "each rule matches one element",
  );
  const { out, report } = B.applyHtmlRules(stripped, rules);
  assert.ok(report.every((x) => x.status === "ok"));
  const key = (s) =>
    B.boundElements(s).map((b) => [
      b.tag,
      b.label,
      b.tokens.map((t) => t.id + ":" + t.step).join(" "),
      b.do,
    ]);
  assert.deepEqual(key(out), key(tagged));
});

test("locator prefers unique text, then an attribute, then position", () => {
  const els = [];
  (function walk(n) {
    for (const c of n.children) {
      els.push(c);
      walk(c);
    }
  })(B.parseHtml(BOARD));
  const sw = els.find((e) => /role="switch"/.test(e.attrsSrc));
  const f = B.locatorFor(BOARD, els, sw);
  assert.equal(f.attr, 'aria-label="Your private notes"');
  const tr = els.find((e) => e.tag === "button" && /fmt2/.test(e.attrsSrc));
  assert.equal(B.locatorFor(BOARD, els, tr).text, "Transcript with timestamps");
});

test("drift: a reworded element is broken, a duplicated one is shifted", () => {
  const tagged = B.tagSource(BOARD, { text: "Transcript" }, ["export:2"]).out;
  const { stripped, rules } = B.extractHtmlRules(tagged);
  const reworded = stripped.replace("with timestamps", "PDF");
  assert.equal(B.applyHtmlRules(reworded, rules).report[0].status, "broken");
  const doubled = stripped.replace(
    "<a href",
    `<button class="opt">Transcript <small>with timestamps</small></button><a href`,
  );
  assert.equal(B.applyHtmlRules(doubled, rules).report[0].status, "shifted");
  const unrelated = stripped.replace(
    "<h2>Export</h2>",
    "<h2>Export</h2><p>New banner</p>",
  );
  assert.equal(B.applyHtmlRules(unrelated, rules).report[0].status, "ok");
});

test("script rules insert after a unique anchor and report a missing one", () => {
  const original =
    "function row(u){ return `<div class=\"turn\" data-t=\"${u.t}\">` + u.text + `</div>`; }\nconst s=document.createElement('div'); s.className='audit'; host.append(s);";
  const tagged = original
    .replace(
      'class="turn"',
      'class="turn" data-feature="transcript:2" data-feature-label="A turn"',
    )
    .replace(
      "s.className='audit';",
      "s.className='audit'; s.setAttribute('data-feature','audit-log');",
    );
  const { stripped, rules } = B.extractJsRules(tagged);
  assert.equal(stripped, original);
  assert.equal(rules.length, 2);
  const { out, report } = B.applyJsRules(stripped, rules);
  assert.equal(out, tagged);
  assert.ok(report.every((x) => x.status === "ok"));
  assert.equal(
    B.applyJsRules(original.replace('class="turn"', 'class="row"'), rules)
      .report[0].status,
    "broken",
  );
});

test("inventory, element changes and unbound controls", () => {
  const inv = B.inventoryOf(BOARD);
  assert.deepEqual(
    inv.filter((x) => x.kind === "control").map((x) => x.tag),
    ["button", "button", "button", "a", "input"],
  );
  const next = BOARD.replace("Cancel", "Close").replace(
    "<input",
    `<button>Print</button><input`,
  );
  const ch = B.elementChanges(BOARD, next);
  assert.deepEqual(ch.added.map((x) => x.label).sort(), ["Close", "Print"]);
  assert.deepEqual(
    ch.removed.map((x) => x.label),
    ["Cancel"],
  );
  const tagged = B.tagSource(BOARD, { attr: 'class="opts"' }, ["export"]).out;
  assert.deepEqual(
    B.unboundOf(tagged).map((x) => x.label),
    ["Cancel", "File name"],
    "buttons inside a bound container are covered",
  );
});

function project() {
  const dir = tmp();
  fs.mkdirSync(path.join(dir, "design"), { recursive: true });
  fs.writeFileSync(path.join(dir, "design", "Board.html"), BOARD);
  fs.writeFileSync(
    path.join(dir, "features.json"),
    JSON.stringify([
      { name: "Export", area: "Share", phase: "1" },
      { name: "Breadcrumbs", area: "Nav", phase: "1" },
    ]),
  );
  fs.writeFileSync(
    path.join(dir, "page.html"),
    "<title>t</title><!-- @feature-bind-data --><p>page</p>",
  );
  const cfg = {
    features: { file: "features.json" },
    rules: "bindings.json",
    page: "page.html",
    out: "dist",
    canvases: [
      {
        id: "c",
        title: "Canvas",
        kind: "html",
        dir: "design",
        url: "https://example.invalid/c",
        artifact: { root: "project/" },
        boards: [{ file: "Board.html", title: "Board", w: 800, h: 600 }],
      },
    ],
  };
  fs.writeFileSync(path.join(dir, "config.json"), JSON.stringify(cfg));
  const rules = [
    {
      canvas: "c",
      file: "Board.html",
      find: {
        tag: "button",
        text: "Transcript with timestamps",
        nth: 1,
        of: 1,
      },
      feature: "export:1",
    },
    {
      canvas: "c",
      file: "Board.html",
      find: { tag: "nav", text: "Library / Session", nth: 1, of: 1 },
      feature: "breadcrumbs",
    },
  ];
  fs.writeFileSync(path.join(dir, "bindings.json"), JSON.stringify({ rules }));
  const load = () => {
    const c = JSON.parse(
      fs.readFileSync(path.join(dir, "config.json"), "utf8"),
    );
    c.__dir = dir;
    c.__file = path.join(dir, "config.json");
    return c;
  };
  return { dir, load };
}

test("build requires an explicit page template", () => {
  const { dir, load } = project();
  const cfg = load();
  delete cfg.page;
  assert.throws(() => B.build(cfg), /missing 'page'/);
  assert.equal(fs.existsSync(path.join(dir, "dist")), false);
});

test("build applies rules, writes the page data, and reports drift", () => {
  const { dir, load } = project();
  const r = B.build(load());
  assert.equal(r.problems.length, 0);
  assert.deepEqual(Object.keys(r.bindings).sort(), ["breadcrumbs", "export"]);
  assert.ok(builtData(path.join(dir, "dist")).FEATURE_BIND.bindings.export);
  const boards = JSON.parse(
    fs.readFileSync(path.join(dir, "dist", "boards", "c.json"), "utf8"),
  );
  assert.match(boards.boards[0].html, /data-fb-key="0"/);
  assert.equal(
    fs.readFileSync(path.join(dir, "design", "Board.html"), "utf8"),
    BOARD,
    "the design file is never changed",
  );
  fs.writeFileSync(
    path.join(dir, "design", "Board.html"),
    BOARD.replace("with timestamps", "PDF"),
  );
  const r2 = B.build(load());
  assert.ok(
    r2.problems.some((p) => p.kind === "broken" && p.id === "export:1"),
  );
});

test("project JSON is safely embedded without changing its values", () => {
  const { dir, load } = project();
  const attack = "</script><script>window.injection=1</script><!-- <script";
  const cfg = load();
  cfg.project = "project.json";
  cfg.plan = "plan";
  fs.mkdirSync(path.join(dir, "plan"));
  fs.writeFileSync(
    path.join(dir, "project.json"),
    JSON.stringify({ name: attack }),
  );
  fs.writeFileSync(
    path.join(dir, "plan", "decisions.json"),
    JSON.stringify([{ id: "d", question: attack }]),
  );
  fs.writeFileSync(
    path.join(dir, "features.json"),
    JSON.stringify([{ name: attack, area: "Share" }]),
  );
  fs.writeFileSync(
    path.join(dir, "page.html"),
    "<!-- @project --><!-- @feature-bind-data -->",
  );
  fs.writeFileSync(path.join(dir, "config.json"), JSON.stringify(cfg));
  const built = B.build(load());
  const html = fs.readFileSync(built.page, "utf8");
  const scripts = dataScripts(html, (k) =>
    fs.readFileSync(path.join(built.out, k), "utf8"),
  );
  assert.equal(
    scripts.filter(([served]) => served).length,
    4,
    "the settings, rows, plan and bindings are files beside the page",
  );
  // Each data file is also put inline in the single file to share, so it must be as safe inside HTML as the page.
  for (const text of [
    html,
    fs.readFileSync(built.standalone, "utf8"),
    ...scripts.map(([, code]) => code),
  ]) {
    assert.ok(
      !text.includes(attack),
      "the injected HTML cannot terminate a script",
    );
    assert.ok(
      !text.includes("<!-- <script"),
      "unescaped HTML comments cannot affect the script parser",
    );
  }
  assert.match(scripts.map(([, code]) => code).join("\n"), /\\u003c\/script>/);
  const context = { window: {} };
  for (const [, code] of scripts) vm.runInNewContext(code, context);
  assert.equal(context.window.PROJECT.name, attack);
  assert.equal(context.window.FEATURE_ROWS[0].name, attack);
  assert.equal(context.window.PM_DATA.decisions[0].question, attack);
  assert.equal(
    context.window.FEATURE_BIND.features[
      "script-window-injection-1-script-script"
    ],
    undefined,
  );
  assert.equal(context.window.injection, undefined);
});

test("pull keeps the replaced copy; build shows before/after and element changes", () => {
  const { dir, load } = project();
  const next = path.join(dir, "next.html");
  fs.writeFileSync(
    next,
    BOARD.replace("<input", "<button>Print</button><input"),
  );
  const r = B.pull(load(), "c", "project/Board.html", next);
  assert.ok(r.changed && r.kept);
  assert.equal(
    fs.readFileSync(path.join(dir, "history", "c", "Board.html"), "utf8"),
    BOARD,
  );
  assert.equal(B.pull(load(), "c", "project/Board.html", next).changed, false);
  const b = B.build(load());
  assert.deepEqual(
    b.changes[0].added.map((x) => x.label),
    ["Print"],
  );
  const payload = JSON.parse(
    fs.readFileSync(path.join(dir, "dist", "boards", "c.json"), "utf8"),
  );
  assert.ok(
    payload.boards[0].prev,
    "the previous version travels with the board",
  );
});

test("pull refuses a file whose hash does not match the listing", () => {
  const { dir, load } = project();
  const next = path.join(dir, "next.html");
  const body = BOARD.replace("<input", "<button>Print</button><input");
  fs.writeFileSync(next, body);
  assert.throws(
    () => B.pull(load(), "c", "project/Board.html", next, "0".repeat(16)),
    /does not match the listing/,
  );
  assert.throws(
    () => B.pull(load(), "c", "project/Board.html", next, "not-a-hash"),
    /does not match the listing/,
  );
  assert.equal(
    fs.readFileSync(path.join(dir, "design", "Board.html"), "utf8"),
    BOARD,
    "nothing replaced",
  );
  assert.ok(
    B.pull(load(), "c", "project/Board.html", next, require_sha(body)).changed,
    "a whole hash passes",
  );
  fs.writeFileSync(path.join(dir, "design", "Board.html"), BOARD);
  assert.ok(
    B.pull(
      load(),
      "c",
      "project/Board.html",
      next,
      require_sha(body).slice(0, 12).toUpperCase(),
    ).changed,
    "a prefix in any case passes",
  );
});

test("status finds files to pull, new boards and gone files", () => {
  const { load } = project();
  const cfg = load();
  const sha = (s) => require_sha(s);
  const live = {
    c: {
      version: "v2",
      files: { "project/Board.html": sha(BOARD).slice(0, 32) },
    },
  };
  let st = B.status(cfg, live)[0];
  assert.deepEqual(st.pull, []);
  live.c.files["project/Board.html"] = "0".repeat(32);
  st = B.status(cfg, live)[0];
  assert.deepEqual(st.pull, ["project/Board.html"]);
  delete live.c.files["project/Board.html"];
  st = B.status(cfg, live)[0];
  assert.deepEqual(st.gone, ["project/Board.html"]);
});

import crypto from "node:crypto";
function require_sha(s) {
  return crypto.createHash("sha256").update(s).digest("hex");
}

test(
  "this project: every rule finds its element in the current designs",
  { skip: !PROJECT && "no project feature map here" },
  () => {
    const r = B.check(loadProject());
    assert.deepEqual(
      r.drift.filter((d) => d.status !== "ok"),
      [],
    );
    assert.ok(r.rules.length > 0, "the project has rules");
  },
);

test("versions compare, and upgrade replaces only the tool's own files", () => {
  assert.equal(B.compareVersions("0.3.0", "0.10.0"), -1);
  assert.equal(B.compareVersions("1.0.0", "1.0"), 0);
  assert.equal(B.compareVersions("0.3.1", "0.3.0"), 1);
  const root = tmp();
  const tool = path.join(root, "tools", "feature-bind");
  fs.mkdirSync(path.join(tool, "panel"), { recursive: true });
  fs.writeFileSync(
    path.join(tool, "bind.mjs"),
    'export const VERSION = "0.1.0";\n',
  );
  fs.writeFileSync(path.join(tool, "panel", "stale.html"), "old");
  fs.mkdirSync(path.join(root, "feature-map"));
  fs.writeFileSync(path.join(root, "feature-map", "features.json"), "[1]\n");
  assert.equal(B.versionAt(tool), "0.1.0");
  const r = B.vendor(root, { force: true });
  assert.deepEqual([r.from, r.to, r.copied], ["0.1.0", B.VERSION, true]);
  assert.equal(B.versionAt(tool), B.VERSION);
  assert.ok(fs.existsSync(path.join(tool, "panel", "panel.html")));
  assert.ok(
    fs.existsSync(path.join(tool, "panel", "fm-host.js")),
    "the page host adapter travels with the tool",
  );
  for (const m of fs.readdirSync(
    path.join(path.dirname(new URL(import.meta.url).pathname), "..", "lib"),
  ))
    assert.ok(fs.existsSync(path.join(tool, "lib", m)), "lib/" + m);
  assert.ok(
    !fs.existsSync(path.join(tool, "panel", "stale.html")),
    "files the new version dropped are gone",
  );
  assert.equal(
    fs.readFileSync(path.join(root, "feature-map", "features.json"), "utf8"),
    "[1]\n",
    "project data untouched",
  );
});

test("vendor refuses changed or newly added panel files until explicitly forced", () => {
  const root = tmp();
  B.init("feature-map", { name: "Acme", root });
  const dir = path.join(root, "tools", "feature-bind");
  const panel = path.join(dir, "panel", "panel.html");
  const baseline = fs.readFileSync(panel, "utf8");
  const manifest = JSON.parse(
    fs.readFileSync(path.join(dir, ".feature-map-vendor.json"), "utf8"),
  );
  assert.equal(manifest.files["panel/panel.html"], require_sha(baseline));
  fs.appendFileSync(panel, "\n<!-- local custom changes -->");
  const changed = fs.readFileSync(panel, "utf8");
  assert.throws(() => B.vendor(root), /local changes.*panel\/panel\.html/);
  assert.equal(
    fs.readFileSync(panel, "utf8"),
    changed,
    "a refused upgrade leaves the edit intact",
  );
  B.vendor(root, { force: true });
  assert.equal(
    fs.readFileSync(panel, "utf8"),
    baseline,
    "force replaces an edited panel",
  );
  const custom = path.join(dir, "panel", "local.css");
  fs.writeFileSync(custom, ".custom { color: red }");
  assert.throws(() => B.vendor(root), /panel\/local\.css/);
  fs.writeFileSync(path.join(dir, "my-project-notes.txt"), "keep");
  B.vendor(root, { force: true });
  assert.equal(
    fs.existsSync(custom),
    false,
    "force removes a file in a managed directory",
  );
  assert.equal(
    fs.readFileSync(path.join(dir, "my-project-notes.txt"), "utf8"),
    "keep",
    "unmanaged root files survive",
  );
});

test("vendor refuses symlinked managed files and symlinked tool roots", () => {
  const root = tmp();
  B.vendor(root);
  const managed = path.join(root, "tools", "feature-bind");
  const outside = path.join(root, "outside.txt");
  fs.writeFileSync(outside, "outside contents");
  const original = path.join(managed, "panel", "panel.html");
  fs.unlinkSync(original);
  fs.symlinkSync(outside, original);
  assert.throws(() => B.vendor(root), /symlink in managed tool files/);
  assert.equal(fs.readFileSync(outside, "utf8"), "outside contents");
  fs.unlinkSync(original);
  B.vendor(root, { force: true });
  const externalTool = path.join(root, "external-tool");
  fs.renameSync(managed, externalTool);
  fs.symlinkSync(externalTool, managed, "dir");
  assert.throws(() => B.vendor(root, { force: true }), /is a symlink/);
  assert.ok(fs.existsSync(path.join(externalTool, "panel", "panel.html")));
});

test("init creates a project and copies the tool in", () => {
  const root = tmp();
  const r = B.init("feature-map", {
    name: "Acme",
    map: "https://example.invalid/map",
    canvases: [
      { id: "app", url: "https://example.invalid/app" },
      { id: "proto", url: "https://example.invalid/p", kind: "html" },
    ],
    root,
  });
  for (const f of [
    "config.json",
    "product/features.json",
    "product/project.json",
    "product/reference.html",
    "plan/flows.json",
    "plan/suggestions.json",
    "bindings/bindings.json",
    "README.md",
  ])
    assert.ok(fs.existsSync(path.join(r.dir, f)), f);
  const marker = JSON.parse(
    fs.readFileSync(path.join(root, ".feature-map.json"), "utf8"),
  );
  assert.equal(marker.config, "feature-map/config.json");
  assert.equal(r.cfg.layout, 3);
  assert.match(r.cfg.$schema, /schemas\/config\.schema\.json$/);
  assert.ok(
    fs.existsSync(
      path.join(root, "tools", "feature-bind", "panel", "panel.html"),
    ),
    "the panel template travels with the tool",
  );
  assert.equal(
    r.cfg.canvases[0].runtime,
    "../tools/feature-bind/runtime/dc-support.js",
  );
  assert.throws(
    () => B.init("feature-map", { name: "Acme", root }),
    /already has/,
  );
});

test("bind adds a checked rule, merges a second feature, unbind removes it", () => {
  const { dir, load } = project();
  const r1 = B.bindRule(load(), "Board.html", { text: "Cancel" }, ["export:3"]);
  assert.equal(r1.merged, false);
  assert.deepEqual(r1.rule.find, { tag: "a", text: "Cancel", nth: 1, of: 1 });
  const r2 = B.bindRule(load(), "Board.html", { text: "Cancel" }, [
    "breadcrumbs",
  ]);
  assert.equal(r2.merged, true);
  assert.equal(r2.rule.feature, "export:3 breadcrumbs");
  assert.deepEqual(
    B.check(load()).drift.filter((d) => d.status !== "ok"),
    [],
  );
  assert.equal(B.unbindRule(load(), "export").removed, 2);
  const left = JSON.parse(
    fs.readFileSync(path.join(dir, "bindings.json"), "utf8"),
  ).rules;
  assert.deepEqual(
    left.map((r) => r.feature),
    ["breadcrumbs", "breadcrumbs"],
  );
  assert.throws(
    () => B.bindRule(load(), "Board.html", { text: "Nowhere" }, ["x"]),
    /not found/,
  );
});

test("fold moves phases and adds accepted suggestions, keeping the file's format", () => {
  // The project's own feature list when it is a script file in the column format below, so the round trip is checked on real data.
  const pc = PROJECT && loadProject();
  const real =
    pc &&
    pc.features &&
    /\.js$/.test(pc.features.file || "") &&
    pc.features.global === "FEATURES" &&
    pc.features.columns &&
    pc.features.columns.name === 1
      ? path.join(pc.__dir, pc.features.file)
      : "";
  const dir = tmp();
  const src =
    real && fs.existsSync(real)
      ? fs.readFileSync(real, "utf8")
      : '// test\nwindow.FEATURES = [\n  ["A","One","d","1",0,"drawn","",""],\n  ["A","Two","d","1",1,"none","",""],\n\n  ["B","Three","d","2",0,"live","",""]\n];\n';
  fs.writeFileSync(path.join(dir, "features.js"), src);
  fs.writeFileSync(
    path.join(dir, "pm-data.js"),
    'window.PM_DATA = { suggestions: [{ id: "add-x", kind: "add", title: "Brand new thing", area: "B", phase: "1", proposal: "Does it." }] };',
  );
  const cfg = {
    __dir: dir,
    features: {
      file: "features.js",
      global: "FEATURES",
      columns: {
        area: 0,
        name: 1,
        desc: 2,
        phase: 3,
        inferred: 4,
        proto: 5,
        pnote: 6,
        src: 7,
      },
    },
    pmData: "pm-data.js",
  };
  const first = B.loadFeatures(cfg)[0];
  const to = first.phase === "1" ? "2" : "1";
  let r = B.fold(
    cfg,
    { pmFeatures: { [first.id]: { phase: to } } },
    { write: true },
  );
  assert.deepEqual(
    r.changes.map((c) => c.kind),
    ["phase"],
  );
  r = B.fold(
    cfg,
    { pmFeatures: { [first.id]: { phase: first.phase } } },
    { write: true },
  );
  if (!first.inferred)
    assert.equal(
      fs.readFileSync(path.join(dir, "features.js"), "utf8"),
      src,
      "a round trip leaves the file byte-identical",
    );
  r = B.fold(
    cfg,
    { pmSuggestions: { "add-x": { status: "accepted" } } },
    { write: true },
  );
  assert.equal(r.changes[0].kind, "added");
  assert.ok(
    B.loadFeatures(cfg).some(
      (f) =>
        f.id === "brand-new-thing" && f.phase === "1" && f.status === "none",
    ),
  );
  assert.equal(
    B.fold(
      cfg,
      { pmSuggestions: { "add-x": { status: "accepted" } } },
      { write: true },
    ).changes.length,
    0,
    "folding twice adds nothing",
  );
});

test("an accepted suggestion whose name has no Latin letters gets the suggestion's id, and the list still loads", () => {
  const dir = tmp();
  fs.writeFileSync(
    path.join(dir, "features.json"),
    '[\n {"name":"Export","area":"Share","phase":"1"}\n]\n',
  );
  const add = (id, title) => ({ id, kind: "add", title, area: "Share" });
  fs.writeFileSync(
    path.join(dir, "pm-data.js"),
    `window.PM_DATA = ${JSON.stringify({ suggestions: [add("ux-loop", "Петля по тактам"), add("ux-stand", "Пюпитр")] })};`,
  );
  const cfg = {
    __dir: dir,
    features: { file: "features.json" },
    pmData: "pm-data.js",
  };
  const pm = {
    pmSuggestions: {
      "ux-loop": { status: "accepted" },
      "ux-stand": { status: "accepted" },
    },
  };
  assert.deepEqual(
    B.fold(cfg, pm, { write: true }).changes.map((c) => c.id),
    ["ux-loop", "ux-stand"],
  );
  assert.deepEqual(
    B.loadFeatures(cfg).map((f) => [f.id, f.name]),
    [
      ["export", "Export"],
      ["ux-loop", "Петля по тактам"],
      ["ux-stand", "Пюпитр"],
    ],
  );
  assert.deepEqual(B.fold(cfg, pm, { write: true }).changes, []);
});

/** A project with one feature and these suggestions, all accepted. */
function accepted(suggestions, rows = [{ name: "Export", area: "Share" }]) {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, "features.json"), JSON.stringify(rows));
  fs.writeFileSync(
    path.join(dir, "pm-data.js"),
    `window.PM_DATA = ${JSON.stringify({
      suggestions: suggestions.map(([id, title]) => ({
        id,
        kind: "add",
        title,
        area: "Share",
      })),
    })};`,
  );
  const cfg = {
    __dir: dir,
    features: { file: "features.json" },
    pmData: "pm-data.js",
  };
  const pm = {
    pmSuggestions: Object.fromEntries(
      suggestions.map(([id]) => [id, { status: "accepted" }]),
    ),
  };
  return { cfg, fold: () => B.fold(cfg, pm, { write: true }) };
}

test("accepted names that share their only digit get ids of their own, and the list still loads", () => {
  const { cfg, fold } = accepted([
    ["cv-tour", "Первый запуск и тур из 4 шагов"],
    ["cv-tips", "Ещё 4 подсказки"],
    ["ux-abc", "Форма A–B–A"],
  ]);
  fold();
  assert.deepEqual(
    B.loadFeatures(cfg).map((f) => f.id),
    ["export", "cv-tour", "cv-tips", "ux-abc"],
  );
  assert.deepEqual(fold().changes, [], "folding twice adds nothing");
});

test("a feature that an earlier version added as what was left of its name is not added again", () => {
  const { cfg, fold } = accepted(
    [
      ["cv-tour", "Тур из 4 шагов"],
      ["cv-tips", "Ещё 4 подсказки"],
    ],
    [{ name: "Тур из 4 шагов", area: "Share" }],
  );
  assert.deepEqual(
    fold().changes.map((c) => c.id),
    ["cv-tips"],
  );
  assert.deepEqual(
    B.loadFeatures(cfg).map((f) => f.id),
    ["4", "cv-tips"],
  );
});

test("two accepted names that differ only in brackets are both added, and the list still loads", () => {
  const { cfg, fold } = accepted([
    ["ux-click", "Metronome (click)"],
    ["ux-flash", "Metronome (flash)"],
  ]);
  fold();
  assert.deepEqual(
    B.loadFeatures(cfg).map((f) => [f.id, f.name]),
    [
      ["export", "Export"],
      ["metronome", "Metronome (click)"],
      ["ux-flash", "Metronome (flash)"],
    ],
  );
  assert.deepEqual(fold().changes, []);
});

test("a list in columns that has none for ids is left as it is when an accepted name makes no id, and the fold says so", () => {
  const dir = tmp();
  const src =
    'window.FEATURES = [\n  ["A","One","d","1",0,"drawn","",""]\n];\n';
  fs.writeFileSync(path.join(dir, "features.js"), src);
  fs.writeFileSync(
    path.join(dir, "pm-data.js"),
    'window.PM_DATA = { suggestions: [{ id: "ux-loop", kind: "add", title: "Петля", area: "A" }] };',
  );
  const cfg = {
    __dir: dir,
    features: {
      file: "features.js",
      columns: { area: 0, name: 1, desc: 2, phase: 3, inferred: 4 },
    },
    pmData: "pm-data.js",
  };
  const pm = { pmSuggestions: { "ux-loop": { status: "accepted" } } };
  const r = B.fold(cfg, pm, { write: true });
  assert.deepEqual(r.changes, []);
  assert.deepEqual(r.left, [{ id: "ux-loop", title: "Петля" }]);
  assert.equal(fs.readFileSync(path.join(dir, "features.js"), "utf8"), src);
  // What is left of a name is an id only while nothing else has it.
  fs.writeFileSync(
    path.join(dir, "pm-data.js"),
    `window.PM_DATA = { suggestions: [
      { id: "ux-loop", kind: "add", title: "Петля", area: "A" },
      { id: "cv-tour", kind: "add", title: "Тур из 4 шагов", area: "A" },
      { id: "cv-tips", kind: "add", title: "Ещё 4 подсказки", area: "A" }
    ] };`,
  );
  const both = {
    pmSuggestions: {
      "cv-tour": { status: "accepted" },
      "cv-tips": { status: "accepted" },
    },
  };
  for (const added of [1, 0]) {
    const again = B.fold(cfg, both, { write: true });
    assert.equal(again.changes.length, added);
    assert.deepEqual(again.left, [{ id: "cv-tips", title: "Ещё 4 подсказки" }]);
  }
  assert.deepEqual(
    B.loadFeatures(cfg).map((f) => f.id),
    ["one", "4"],
  );
  // With a column for ids there is a place for one.
  cfg.features.columns.id = 5;
  B.fold(cfg, pm, { write: true });
  assert.ok(B.loadFeatures(cfg).some((f) => f.id === "ux-loop"));
  assert.deepEqual(B.fold(cfg, pm, { write: true }).changes, []);
});

test("fold lists each answer the map holds once, and again only when it changes", () => {
  const { dir, load } = project();
  fs.writeFileSync(
    path.join(dir, "pm-data.js"),
    `window.PM_DATA = ${JSON.stringify({
      decisions: [
        { id: "q1", question: "One bar or all?", default: "One bar" },
        { id: "q2", question: "Which tab?" },
      ],
      conflicts: [{ id: "c1", title: "Two buttons", resolution: "Keep one" }],
      suggestions: [
        { id: "s1", kind: "improve", title: "Zoom", proposal: "Three steps" },
        { id: "s2", kind: "add", title: "Audit log", area: "Share" },
      ],
    })};`,
  );
  const cfg = () => ({ ...load(), pmData: "pm-data.js" });
  const pm = {
    pmDecisions: {
      q1: { status: "decided" },
      q2: { status: "open", text: "Still thinking" },
      c1: { status: "resolved", text: "Keep the menu" },
      gone: { status: "decided", text: "Not in the plan any more" },
    },
    pmSuggestions: { s1: { status: "accepted" }, s2: { status: "accepted" } },
  };
  const fold = () => B.fold(cfg(), pm, { write: true }).answers;
  assert.deepEqual(fold(), [
    {
      id: "q1",
      kind: "question",
      title: "One bar or all?",
      status: "decided",
      text: "",
      plan: "One bar",
    },
    {
      id: "c1",
      kind: "conflict",
      title: "Two buttons",
      status: "resolved",
      text: "Keep the menu",
      plan: "Keep one",
    },
    {
      id: "s1",
      kind: "suggestion",
      title: "Zoom",
      status: "accepted",
      text: "",
      plan: "Three steps",
    },
  ]);
  assert.deepEqual(fold(), [], "told once");
  pm.pmDecisions.q1.at = "2026-12-30T10:00:00Z";
  assert.deepEqual(fold(), [], "a new date is no new answer");
  pm.pmDecisions.q1.text = "All bars";
  pm.pmDecisions.c1.status = "open";
  pm.pmSuggestions.s1.status = "later";
  assert.deepEqual(
    fold().map((a) => [a.id, a.status, a.text]),
    [
      ["q1", "decided", "All bars"],
      ["c1", "open", "Keep the menu"],
      ["s1", "later", ""],
    ],
    "a reworded answer and one taken back are told too",
  );
  assert.deepEqual(
    B.fold(cfg(), { pmFeatures: {} }).answers,
    [],
    "an export without the answers takes none back",
  );
});

test("heal offers the closest element for a lost binding and applies it", () => {
  const { dir, load } = project();
  fs.writeFileSync(
    path.join(dir, "design", "Board.html"),
    BOARD.replace("with timestamps", "with time codes"),
  );
  const props = B.healProposals(load());
  assert.equal(props.length, 1);
  assert.equal(props[0].feature, "export:1");
  assert.equal(props[0].find.text, "Transcript with time codes");
  assert.ok(props[0].score >= 0.5);
  assert.equal(
    B.applyHeal(load(), [
      { key: props[0].key, proposalHash: props[0].proposalHash },
    ]).applied.length,
    1,
  );
  assert.deepEqual(
    B.check(load()).drift.filter((d) => d.status !== "ok"),
    [],
  );
  fs.writeFileSync(
    path.join(dir, "design", "Board.html"),
    BOARD.replace(
      /<button class="opt" onClick="\{\{ fmt2\.pick \}\}">[\s\S]*?<\/button>/,
      "",
    ),
  );
  assert.deepEqual(
    B.healProposals(load()).filter((x) => x.feature === "export:1"),
    [],
    "no guess when nothing similar is left",
  );
});

test("heal applies only the exact proposal that was approved", () => {
  const { dir, load } = project();
  const board = path.join(dir, "design", "Board.html");
  fs.writeFileSync(board, BOARD.replace("with timestamps", "with time codes"));
  const cfg = load();
  const approved = B.healProposals(cfg)[0];
  assert.match(approved.proposalHash, /^[a-f0-9]{64}$/);
  B.build(cfg);
  const persisted = JSON.parse(
    fs.readFileSync(path.join(dir, "heal.json"), "utf8"),
  );
  assert.equal(persisted[0].proposalHash, approved.proposalHash);

  fs.writeFileSync(board, BOARD.replace("with timestamps", "with timestampz"));
  const changedTarget = B.healProposals(cfg)[0];
  assert.ok(changedTarget);
  assert.notEqual(changedTarget.proposalHash, approved.proposalHash);
  const before = fs.readFileSync(path.join(dir, "bindings.json"), "utf8");
  assert.throws(
    () =>
      B.applyHeal(cfg, [
        { key: approved.key, proposalHash: approved.proposalHash },
      ]),
    /stale or missing heal proposal/,
  );
  assert.equal(
    fs.readFileSync(path.join(dir, "bindings.json"), "utf8"),
    before,
    "a stale approval leaves every binding unchanged",
  );
});

test("heal proposal fingerprints include the original locator", () => {
  const { dir, load } = project();
  fs.writeFileSync(
    path.join(dir, "design", "Board.html"),
    BOARD.replace("with timestamps", "with time codes"),
  );
  const cfg = load();
  const approved = B.healProposals(cfg)[0];
  const rulesFile = path.join(dir, "bindings.json");
  const bindings = JSON.parse(fs.readFileSync(rulesFile, "utf8"));
  bindings.rules[0].find.nth = 2;
  fs.writeFileSync(rulesFile, JSON.stringify(bindings));

  const changedLocator = B.healProposals(cfg)[0];
  assert.ok(changedLocator);
  assert.notEqual(changedLocator.proposalHash, approved.proposalHash);
  assert.throws(
    () =>
      B.applyHeal(cfg, [
        { key: approved.key, proposalHash: approved.proposalHash },
      ]),
    /stale or missing heal proposal/,
  );
});

test("heal applies multiple independently fingerprinted proposals", () => {
  const { dir, load } = project();
  fs.writeFileSync(
    path.join(dir, "design", "Board.html"),
    BOARD.replace("with timestamps", "with time codes").replace(
      "Library / Session",
      "Library / Sessions",
    ),
  );
  const cfg = load();
  const proposals = B.healProposals(cfg);
  assert.equal(proposals.length, 2);
  assert.notEqual(proposals[0].proposalHash, proposals[1].proposalHash);
  const applied = B.applyHeal(
    cfg,
    proposals.map(({ key, proposalHash }) => ({ key, proposalHash })),
  );
  assert.equal(applied.applied.length, 2);
  assert.deepEqual(
    B.check(cfg).drift.filter((x) => x.status !== "ok"),
    [],
  );
});

test("heal rejects approvals without proposal fingerprints", () => {
  const { dir, load } = project();
  fs.writeFileSync(
    path.join(dir, "design", "Board.html"),
    BOARD.replace("with timestamps", "with time codes"),
  );
  const cfg = load();
  const proposal = B.healProposals(cfg)[0];
  const rulesFile = path.join(dir, "bindings.json");
  const before = fs.readFileSync(rulesFile, "utf8");

  assert.throws(
    () => B.applyHeal(cfg, [proposal.key]),
    /invalid exact heal proposal approval/,
  );
  assert.equal(fs.readFileSync(rulesFile, "utf8"), before);
});

test("heal CLI accepts exact proposal fingerprints and rejects key-only approvals", async () => {
  const { spawnSync } = await import("node:child_process");
  const cli = path.join(here, "../bind.mjs");
  const { dir, load } = project();
  fs.writeFileSync(
    path.join(dir, "design", "Board.html"),
    BOARD.replace("with timestamps", "with time codes"),
  );
  const proposal = B.healProposals(load())[0];
  const configPath = path.join(dir, "config.json");
  const listed = spawnSync(process.execPath, [cli, "heal", configPath], {
    cwd: dir,
    encoding: "utf8",
  });
  assert.equal(listed.status, 0, listed.stderr);
  assert.match(listed.stdout, new RegExp(proposal.proposalHash));

  const exact = spawnSync(
    process.execPath,
    [
      cli,
      "heal",
      configPath,
      "--accept",
      `${proposal.key}=${proposal.proposalHash}`,
    ],
    { cwd: dir, encoding: "utf8" },
  );
  assert.equal(exact.status, 0, exact.stderr);
  assert.match(exact.stdout, /1 rule\(s\) updated/);
  assert.deepEqual(
    B.check(load()).drift.filter((x) => x.status !== "ok"),
    [],
  );

  const rejectedProject = project();
  fs.writeFileSync(
    path.join(rejectedProject.dir, "design", "Board.html"),
    BOARD.replace("with timestamps", "with time codes"),
  );
  const keyOnlyProposal = B.healProposals(rejectedProject.load())[0];
  const rejectedRules = path.join(rejectedProject.dir, "bindings.json");
  const before = fs.readFileSync(rejectedRules, "utf8");
  const keyOnly = spawnSync(
    process.execPath,
    [
      cli,
      "heal",
      path.join(rejectedProject.dir, "config.json"),
      "--accept",
      keyOnlyProposal.key,
    ],
    { cwd: rejectedProject.dir, encoding: "utf8" },
  );
  assert.equal(keyOnly.status, 1);
  assert.match(keyOnly.stderr, /exact heal approval required/);
  assert.equal(fs.readFileSync(rejectedRules, "utf8"), before);
});

test("heal CLI rejects a stale proposal hash without changing bindings", async () => {
  const { spawnSync } = await import("node:child_process");
  const cli = path.join(here, "../bind.mjs");
  const { dir, load } = project();
  const board = path.join(dir, "design", "Board.html");
  fs.writeFileSync(board, BOARD.replace("with timestamps", "with time codes"));
  const proposal = B.healProposals(load())[0];
  fs.writeFileSync(board, BOARD.replace("with timestamps", "with timestampz"));
  const rulesFile = path.join(dir, "bindings.json");
  const before = fs.readFileSync(rulesFile, "utf8");
  const result = spawnSync(
    process.execPath,
    [
      cli,
      "heal",
      path.join(dir, "config.json"),
      "--accept",
      `${proposal.key}=${proposal.proposalHash}`,
    ],
    { cwd: dir, encoding: "utf8" },
  );
  assert.equal(result.status, 1);
  assert.match(result.stderr, /stale or missing heal proposal/);
  assert.equal(fs.readFileSync(rulesFile, "utf8"), before);
});

// ---------- variants: several ways of drawing one feature ----------

function variantProject() {
  const p = project();
  const board2 = BOARD.replace(
    "Transcript <small>with timestamps</small>",
    "Plain text <small>no timestamps</small>",
  ).replace(
    "<h2>Export</h2>",
    '<h2 data-screen-label="P2 Export options">Export</h2>',
  );
  fs.writeFileSync(path.join(p.dir, "design", "Board2.html"), board2);
  const cfg = JSON.parse(
    fs.readFileSync(path.join(p.dir, "config.json"), "utf8"),
  );
  cfg.canvases[0].boards = [
    { file: "Board.html", title: "P1 · Export", w: 800, h: 600 },
    { file: "Board2.html", title: "Option B", w: 800, h: 600 },
  ];
  fs.writeFileSync(path.join(p.dir, "config.json"), JSON.stringify(cfg));
  const all = JSON.parse(
    fs.readFileSync(path.join(p.dir, "bindings.json"), "utf8"),
  );
  all.rules.push(
    {
      canvas: "c",
      file: "Board2.html",
      find: { tag: "button", text: "Plain text no timestamps", nth: 1, of: 1 },
      feature: "export:1",
    },
    {
      canvas: "c",
      file: "Board2.html",
      find: { tag: "nav", text: "Library / Session", nth: 1, of: 1 },
      feature: "breadcrumbs",
    },
  );
  fs.writeFileSync(path.join(p.dir, "bindings.json"), JSON.stringify(all));
  return p;
}

test("tokens carry an optional variant", () => {
  assert.deepEqual(B.parseTokens("export:2~compact audit-log export~wide"), [
    { id: "export", step: 2, variant: "compact" },
    { id: "audit-log", step: null },
    { id: "export", step: null, variant: "wide" },
  ]);
  assert.equal(
    B.tokenString({ id: "export", step: 2, variant: "compact" }),
    "export:2~compact",
  );
  assert.equal(B.tokenString({ id: "export", step: null }), "export");
});

test("variants: proposals, marking, build data and screens", () => {
  const { dir, load } = variantProject();
  const v0 = B.variantGroups(load());
  const byId = Object.fromEntries(v0.proposals.map((x) => [x.id, x]));
  assert.equal(
    byId.export.reuse,
    false,
    "different elements on two boards: a candidate",
  );
  assert.equal(
    byId.breadcrumbs.reuse,
    true,
    "the same element on two boards: reused",
  );
  assert.equal(
    B.markVariant(load(), "export", {
      board: "Board.html",
      variant: "Option A",
      title: "Option A",
    }).marked,
    1,
  );
  B.markVariant(load(), "export", {
    board: "Board2.html",
    variant: "option-b",
    title: "Option B",
  });
  const v1 = B.variantGroups(load());
  assert.deepEqual(
    v1.groups.export.variants.map((x) => [x.name, x.title, x.count, x.steps]),
    [
      ["option-a", "Option A", 1, 1],
      ["option-b", "Option B", 1, 1],
    ],
  );
  assert.ok(!v1.proposals.some((x) => x.id === "export"));
  assert.throws(
    () => B.markVariant(load(), "export", { variant: "x" }),
    /--canvas|--board/,
  );
  const r = B.build(load());
  const data = builtData(path.join(dir, "dist")).FEATURE_BIND;
  assert.deepEqual(Object.keys(data.variants), ["export"]);
  assert.deepEqual(data.bindings.export.map((x) => x.variant).sort(), [
    "option-a",
    "option-b",
  ]);
  assert.deepEqual(
    data.screens.map((x) => [x.code, x.label, x.board]),
    [
      ["P1", "Export", "Board.html"],
      ["P2", "Export options", "Board2.html"],
    ],
  );
  assert.equal(r.problems.length, 0);
  const bound = B.bindRule(
    load(),
    "Board2.html",
    { text: "Cancel", variant: "Option B" },
    ["export:2"],
  );
  assert.equal(bound.rule.feature, "export:2~option-b");
});

test("variant choices fold into the bindings; a rejected variant that left the design is pruned, not healed", () => {
  const { dir, load } = variantProject();
  B.markVariant(load(), "export", { board: "Board.html", variant: "a" });
  B.markVariant(load(), "export", { board: "Board2.html", variant: "b" });
  const pm = {
    pmVariants: {
      export: {
        chosen: "b",
        rejected: [],
        why: "Simpler",
        at: "2026-12-03T10:00:00Z",
      },
    },
  };
  let r = B.fold(load(), pm, { write: true });
  assert.deepEqual(r.changes, [
    { kind: "variant", id: "export", chosen: "b", rejected: [] },
  ]);
  assert.equal(
    JSON.parse(fs.readFileSync(path.join(dir, "bindings.json"), "utf8"))
      .variants.chosen.export.chosen,
    "b",
  );
  assert.equal(
    B.fold(load(), pm, { write: true }).changes.length,
    0,
    "folding twice changes nothing",
  );
  // The designer deletes option A from the design.
  fs.writeFileSync(
    path.join(dir, "design", "Board.html"),
    BOARD.replace(
      /<button class="opt" onClick="\{\{ fmt2\.pick \}\}">[\s\S]*?<\/button>/,
      "",
    ),
  );
  const c = B.check(load());
  assert.deepEqual(
    c.problems.map((p) => p.kind),
    ["variant-gone"],
  );
  assert.deepEqual(c.variantsGone, [{ id: "export", variant: "a" }]);
  assert.deepEqual(
    B.healProposals(load()),
    [],
    "no closest-match guess for a variant removed on purpose",
  );
  const pr = B.pruneVariants(load());
  assert.equal(pr.removed.length, 1);
  assert.equal(B.check(load()).problems.length, 0);
});

test("init takes the project's own phases and the current one", () => {
  const root = tmp();
  B.init("feature-map", {
    name: "Acme",
    canvases: [{ id: "app", url: "https://example.invalid/app" }],
    root,
    phases: ["MVP", "Beta", "Launch"],
    current: "Beta",
  });
  const ctx = { window: {} };
  ctx.window.PROJECT = JSON.parse(
    fs.readFileSync(
      path.join(root, "feature-map", "product", "project.json"),
      "utf8",
    ),
  );
  assert.equal(
    ctx.window.PROJECT.phases.map((p) => p.k).join(" "),
    "mvp beta launch -",
  );
  assert.equal(ctx.window.PROJECT.currentPhase, "beta");
  assert.throws(
    () =>
      B.init("other", {
        name: "Acme",
        root: tmp(),
        phases: ["MVP"],
        current: "GA",
      }),
    /not one of the phases/,
  );
});

test("news: the change log records what changed for each feature between builds", () => {
  const { dir, load } = project();
  const logFile = path.join(dir, "changelog.json");
  const pageData = () => builtData(path.join(dir, "dist")).FEATURE_BIND;
  const last = () => {
    const e = JSON.parse(fs.readFileSync(logFile, "utf8")).entries;
    return e[e.length - 1];
  };
  // The first build only records where things stand.
  assert.equal(B.build(load()).news, null);
  assert.deepEqual(JSON.parse(fs.readFileSync(logFile, "utf8")).entries, []);
  const before = fs.readFileSync(logFile, "utf8");
  assert.equal(
    B.build(load()).news,
    null,
    "a build that changes nothing records nothing",
  );
  assert.equal(
    fs.readFileSync(logFile, "utf8"),
    before,
    "and leaves the log file as it was",
  );
  // Binding the same element differently (a walkthrough step) is not a design change.
  const rules = JSON.parse(
    fs.readFileSync(path.join(dir, "bindings.json"), "utf8"),
  );
  rules.rules[1].feature = "breadcrumbs:1";
  fs.writeFileSync(path.join(dir, "bindings.json"), JSON.stringify(rules));
  assert.equal(B.build(load()).news, null);
  // The designer restyles the bound button: Export changed on the design, on that board.
  fs.writeFileSync(
    path.join(dir, "design", "Board.html"),
    BOARD.replace(
      '<button class="opt" onClick="{{ fmt2.pick }}">',
      '<button class="opt primary" onClick="{{ fmt2.pick }}">',
    ),
  );
  let n = B.build(load()).news;
  assert.deepEqual(n.changed, ["export"]);
  assert.deepEqual(
    n.boards.map((b) => b.board),
    ["Board.html"],
  );
  assert.equal(n.added, undefined, "empty kinds are left out");
  // The feature list changes: a phase move, an edit and a new feature.
  fs.writeFileSync(
    path.join(dir, "features.json"),
    JSON.stringify([
      { name: "Export", area: "Share", phase: "1", desc: "Now with PDF" },
      { name: "Breadcrumbs", area: "Nav", phase: "2" },
      { name: "Print", area: "Share", phase: "2" },
    ]),
  );
  const editedBuild = B.build(load());
  n = editedBuild.news;
  assert.deepEqual(n.moved, [{ id: "breadcrumbs", from: "1", to: "2" }]);
  assert.deepEqual(n.edited, ["export"]);
  assert.deepEqual(n.added, ["print"]);
  assert.ok(editedBuild.summary.includes("Edited in the list: Export"));
  assert.match(
    B.newsLine(n),
    /1 added, 1 moved to another phase, 1 edited in the list/,
  );
  // A feature taken off the design, and one removed from the list.
  rules.rules = rules.rules.filter((r) => !r.feature.startsWith("export"));
  fs.writeFileSync(path.join(dir, "bindings.json"), JSON.stringify(rules));
  fs.writeFileSync(
    path.join(dir, "features.json"),
    JSON.stringify([
      { name: "Export", area: "Share", phase: "1", desc: "Now with PDF" },
      { name: "Breadcrumbs", area: "Nav", phase: "2" },
    ]),
  );
  n = B.build(load()).news;
  assert.deepEqual(n.unbound, ["export"]);
  assert.deepEqual(n.removed, [{ id: "print", name: "Print" }]);
  assert.deepEqual(last(), JSON.parse(JSON.stringify(n)));
  // The page carries the log; element prints stay out of it.
  const data = pageData();
  assert.equal(data.news.length, 3);
  assert.ok(
    Object.values(data.bindings)
      .flat()
      .every((b) => !("sig" in b)),
  );
});

test("the build's printed lines keep the shapes the plugin reads (hooks/live.ts)", async () => {
  const { execFileSync } = await import("node:child_process");
  const { dir, load } = project();
  B.build(load()); // the change log's baseline
  // The designer rewords the bound button and adds one: a lost binding, a fix offered, element changes, news.
  const next = path.join(dir, "next.html");
  fs.writeFileSync(
    next,
    BOARD.replace("with timestamps", "with time stamps").replace(
      "<input",
      "<button>Print</button><input",
    ),
  );
  B.pull(load(), "c", "project/Board.html", next);
  let out = "",
    code = 0;
  try {
    out = execFileSync(
      process.execPath,
      [path.join(here, "../bind.mjs"), "build", path.join(dir, "config.json")],
      { cwd: dir, encoding: "utf8" },
    );
  } catch (e) {
    out = e.stdout;
    code = e.status;
  }
  const lines = out.split("\n");
  assert.equal(code, 1, "a lost binding makes build exit 1");
  assert.match(
    lines[0],
    /^\d+ of \d+ features bound/,
    "the summary comes first",
  );
  assert.ok(
    lines.some((l) => /^ {2}✗ binding lost: export:1 on Board\.html/.test(l)),
    out,
  );
  assert.ok(
    lines.some((l) =>
      /^ {2}~ fix offered: export:1 on Board\.html: “.+” → <button> “.+” \(\d/.test(
        l,
      ),
    ),
    out,
  );
  assert.ok(
    lines.some((l) => /^ {2}\+ Board\.html: button “Print”$/.test(l)),
    out,
  );
  assert.ok(
    lines.some((l) => /^news recorded: /.test(l)),
    out,
  );
  assert.ok(
    lines.some(
      (l) =>
        /^ {2}· no longer on the design: export$/.test(l) ||
        /^ {2}· changed on the design: /.test(l),
    ),
    out,
  );
  assert.ok(
    lines.some((l) => /^publish files: \{.*"boards\/c\.json".*\}$/.test(l)),
    out,
  );
  assert.ok(lines.includes("summary:"), out);
  assert.ok(
    lines.some((l) => /^ {2}» Bindings lost: Export \(/.test(l)),
    out,
  );
  assert.ok(
    lines.some((l) => /^build id: [0-9a-f]{16}$/.test(l)),
    out,
  );
});

test("a feature marked as a quality is not counted as missing from the design", async () => {
  const { execFileSync } = await import("node:child_process");
  const { dir, load } = project();
  fs.writeFileSync(
    path.join(dir, "features.json"),
    JSON.stringify([
      { name: "Export", area: "Share", phase: "1" },
      { name: "Breadcrumbs", area: "Nav", phase: "1" },
      {
        name: "Fast with long sessions",
        area: "Core",
        phase: "1",
        quality: true,
      },
    ]),
  );
  const f = B.loadFeatures(load()).find(
    (x) => x.id === "fast-with-long-sessions",
  );
  assert.equal(f.quality, true);
  assert.equal(
    B.loadFeatures(load()).find((x) => x.id === "export").quality,
    false,
  );
  const out = execFileSync(
    process.execPath,
    [path.join(here, "../bind.mjs"), "check", path.join(dir, "config.json")],
    { cwd: dir, encoding: "utf8" },
  );
  assert.match(
    out,
    /^2 of 2 features bound \(1 more is a quality with no screen\)/,
  );
  fs.writeFileSync(
    path.join(dir, "page.html"),
    "<title>t</title><!-- @feature-bind-data --><!-- @project --><p>page</p>",
  );
  B.build(load());
  const data = builtData(path.join(dir, "dist")).FEATURE_ROWS;
  assert.equal(
    data.find((r) => r.id === "fast-with-long-sessions")?.quality,
    true,
    "the page gets the mark",
  );
});

test("a build has an id from its content, a build.json of published hashes, and a summary in feature names", async () => {
  const crypto = await import("node:crypto");
  const { dir, load } = project();
  const a = B.build(load()),
    b = B.build(load());
  assert.match(a.buildId, /^[0-9a-f]{16}$/);
  assert.equal(a.buildId, b.buildId, "the same inputs give the same id");
  const bj = JSON.parse(
    fs.readFileSync(path.join(dir, "dist", "build.json"), "utf8"),
  );
  assert.equal(bj.buildId, a.buildId);
  const sha = (f) =>
    crypto
      .createHash("sha256")
      .update(fs.readFileSync(path.join(dir, "dist", f)))
      .digest("hex");
  const bindData = Object.keys(bj.files).find(
    (f) => f === "data/feature-bind.js",
  );
  assert.ok(bindData, "the bindings are published beside the page");
  assert.deepEqual(bj.files, {
    "boards/c.json": sha("boards/c.json"),
    [bindData]: sha(bindData),
  });
  assert.equal(bj.contentId, a.contentId);
  assert.match(a.contentId, /^[0-9a-f]{16}$/);
  assert.equal(a.contentId, b.contentId);
  const page = fs.readFileSync(path.join(dir, "dist", "index.html"), "utf8");
  assert.ok(
    page.includes(`"buildId":"${a.buildId}"`),
    "the page carries its id",
  );
  assert.ok(
    !/builtAt|__feature_map_build_id__/.test(page),
    "nothing dated, no placeholder left",
  );
  assert.deepEqual(bj.summary, ["No change to any feature."]);
  // The designer restyles the Export button and rewords the breadcrumb: a new id, and the summary says so by name.
  fs.writeFileSync(
    path.join(dir, "design", "Board.html"),
    BOARD.replace(
      '<button class="opt" onClick="{{ fmt2.pick }}">',
      '<button class="opt primary" onClick="{{ fmt2.pick }}">',
    ).replace("Library / Session", "Home / Session"),
  );
  const c = B.build(load());
  assert.notEqual(c.buildId, a.buildId);
  assert.notEqual(c.contentId, a.contentId, "a redrawn board is seen");
  assert.ok(
    c.summary.includes("Changed on the design: Export"),
    JSON.stringify(c.summary),
  );
  assert.ok(
    c.summary.includes("No longer on the design: Breadcrumbs"),
    JSON.stringify(c.summary),
  );
  assert.ok(
    c.summary.some((l) => /^Bindings lost: Breadcrumbs \(Board\.html/.test(l)),
    JSON.stringify(c.summary),
  );
  assert.ok(
    c.summary.includes("Boards changed: Board"),
    JSON.stringify(c.summary),
  );
});

test("a lost binding is fixed by rule only when the match is near-identical and has no close second", async () => {
  const { execFileSync } = await import("node:child_process");
  // One letter changed: same kind, near-identical, nothing else close. The rule applies it.
  let { dir, load } = project();
  fs.writeFileSync(
    path.join(dir, "design", "Board.html"),
    BOARD.replace("with timestamps", "with timestampz"),
  );
  let p = B.healProposals(load());
  assert.equal(p.length, 1);
  assert.equal(p[0].auto, true, JSON.stringify(p[0]));
  let out = execFileSync(
    process.execPath,
    [
      path.join(here, "../bind.mjs"),
      "heal",
      path.join(dir, "config.json"),
      "--auto",
    ],
    { cwd: dir, encoding: "utf8" },
  );
  assert.match(out, /1 fix\(es\) applied by rule/);
  assert.equal(B.check(load()).problems.length, 0);
  // Reworded, and a near twin beside it: offered, but left for a person.
  ({ dir, load } = project());
  fs.writeFileSync(
    path.join(dir, "design", "Board.html"),
    BOARD.replace("with timestamps", "with time stamps").replace(
      "<a href",
      '<button class="opt">Transcript <small>with time stamp</small></button><a href',
    ),
  );
  p = B.healProposals(load());
  assert.equal(p.length, 1);
  assert.equal(p[0].auto, false, JSON.stringify(p[0]));
  out = execFileSync(
    process.execPath,
    [
      path.join(here, "../bind.mjs"),
      "heal",
      path.join(dir, "config.json"),
      "--auto",
    ],
    { cwd: dir, encoding: "utf8" },
  );
  assert.match(out, /no fix met the rule/);
});

test("fold keeps a stable snapshot of every call in the map", () => {
  const { dir, load } = project();
  const pm = {
    pmFeatures: {
      export: {
        priority: "must",
        note: "Ask legal",
        by: "u1",
        at: "2026-12-03T10:00:00Z",
      },
    },
    pmDecisions: { q1: { status: "decided", text: "Yes" } },
    pmIdeas: {},
  };
  let r = B.fold(load(), pm, { write: true });
  assert.equal(r.snapshot, true);
  const f = path.join(dir, "pm-snapshot.json"),
    text = fs.readFileSync(f, "utf8");
  assert.deepEqual(JSON.parse(text), pm);
  assert.ok(
    text.indexOf('"note"') < text.indexOf('"priority"'),
    "keys are sorted, so the bytes do not depend on the order the database sent",
  );
  r = B.fold(
    load(),
    {
      pmIdeas: {},
      pmDecisions: { q1: { text: "Yes", status: "decided" } },
      pmFeatures: {
        export: {
          at: "2026-12-03T10:00:00Z",
          by: "u1",
          note: "Ask legal",
          priority: "must",
        },
      },
    },
    { write: true },
  );
  assert.equal(
    r.snapshot,
    false,
    "the same calls in another order change nothing",
  );
});

test("migrate moves an older project into the layout, and nothing reads differently afterwards", () => {
  const { dir, load } = project();
  fs.writeFileSync(
    path.join(dir, "pm-data.js"),
    '// drafts\nwindow.PM_DATA = { screens: { B1: ["c", "Board"] }, suggestions: [{ id: "s1", kind: "improve", title: "T", features: ["export"] }], flows: [{ id: "f1", title: "F", steps: [{ title: "S", screen: "B1", features: ["export"], play: ["export:1"] }] }] };',
  );
  fs.writeFileSync(
    path.join(dir, "project.js"),
    'window.PROJECT = { name: "Acme" };',
  );
  const cfg0 = JSON.parse(
    fs.readFileSync(path.join(dir, "config.json"), "utf8"),
  );
  cfg0.pmData = "pm-data.js";
  cfg0.project = "project.js";
  fs.writeFileSync(path.join(dir, "config.json"), JSON.stringify(cfg0));
  B.build(load());
  B.fold(
    load(),
    { pmFeatures: { export: { priority: "must" } } },
    { write: true },
  );
  const top = tmp();
  fs.writeFileSync(
    path.join(top, ".feature-map.json"),
    JSON.stringify({ config: "x/config.json" }),
  );
  const dry = B.migrate(load(), { root: top });
  assert.ok(
    dry.moves.some((m) => m.to.endsWith("bindings/bindings.json")),
    "a dry run lists the moves",
  );
  assert.ok(
    fs.existsSync(path.join(dir, "bindings.json")),
    "and moves nothing",
  );
  const before = B.build(load());
  const r = B.migrate(load(), { write: true, root: top });
  assert.equal(r.written, true);
  for (const f of [
    "config.json",
    "product/features.json",
    "product/project.json",
    "plan/flows.json",
    "plan/screens.json",
    "bindings/bindings.json",
    "decisions/snapshot.json",
    "log/changelog.json",
    "README.md",
  ])
    assert.ok(fs.existsSync(path.join(dir, f)), f);
  for (const f of [
    "bindings.json",
    "pm-data.js",
    "pm-snapshot.json",
    "changelog.json",
  ])
    assert.ok(!fs.existsSync(path.join(dir, f)), f + " is gone from the top");
  const load2 = () => {
    const c = JSON.parse(
      fs.readFileSync(path.join(dir, "config.json"), "utf8"),
    );
    c.__dir = dir;
    c.__file = path.join(dir, "config.json");
    return c;
  };
  assert.equal(load2().layout, 3);
  const after = B.build(load2());
  assert.deepEqual(
    after.features.map((f) => f.id),
    before.features.map((f) => f.id),
  );
  assert.equal(after.rules.length, before.rules.length);
  assert.equal(
    after.news,
    null,
    "the change log came along: the rebuild records nothing new",
  );
  assert.deepEqual(B.loadPlan(load2()).flows[0].steps[0].play, ["export:1"]);
  assert.deepEqual(B.doctor(load2()), []);
  assert.equal(
    B.migrate(load2(), { write: true, root: top }).already,
    true,
    "a second run changes nothing",
  );
});

test("doctor names unknown references and files outside the layout", () => {
  const root = tmp();
  const r = B.init("feature-map", {
    name: "Acme",
    canvases: [{ id: "app", url: "https://example.invalid/app" }],
    root,
  });
  fs.mkdirSync(path.join(root, "design", "app"), { recursive: true });
  const load = () => {
    const c = JSON.parse(
      fs.readFileSync(path.join(r.dir, "config.json"), "utf8"),
    );
    c.__dir = r.dir;
    c.__file = path.join(r.dir, "config.json");
    return c;
  };
  assert.deepEqual(B.doctor(load()), []);
  fs.writeFileSync(
    path.join(r.dir, "product", "features.json"),
    JSON.stringify([{ name: "Export", phase: "1" }]),
  );
  fs.writeFileSync(
    path.join(r.dir, "plan", "flows.json"),
    JSON.stringify([
      {
        id: "f1",
        steps: [
          { features: ["export", "imprt"], play: ["share:1"], screen: "Z9" },
        ],
      },
    ]),
  );
  fs.writeFileSync(
    path.join(r.dir, "plan", "screens.json"),
    JSON.stringify({ B1: ["app", "Board"] }),
  );
  fs.writeFileSync(path.join(r.dir, "notes.txt"), "stray");
  const ps = B.doctor(load());
  assert.ok(
    ps.some((p) => /flow "f1" step 1 names an unknown feature: imprt/.test(p)),
    ps.join("\n"),
  );
  assert.ok(ps.some((p) => /plays an unknown feature: share:1/.test(p)));
  assert.ok(ps.some((p) => /unknown screen: Z9/.test(p)));
  assert.ok(ps.some((p) => /outside the layout: notes\.txt/.test(p)));
});

const CHECKLIST = `# Чек-лист проверки функций

## Проверяемая сборка

- Версия / сборка: ____________________
- Платформа / устройство: ____________________

## Каркас приложения и навигация

- [ ] \`APP-01\` — Показывать заголовок бренда SpokoDrums и три быстрых действия: загрузка проекта, экспорт
- [ ] \`APP-02\` — Предоставлять девять вкладок верхнего уровня в базовом порядке.

## Вкладка редактора — Партия

- [ ] \`ED-01\` — Позволять ставить и снимать ноты на сетке.
`;

test("feature ids: a given code wins, in any row format; a name with no Latin letters needs one", () => {
  const dir = tmp();
  const cfg = { __dir: dir, features: { file: "f.json" } };
  fs.writeFileSync(
    path.join(dir, "f.json"),
    JSON.stringify([
      { id: "APP-02", name: "Вкладки верхнего уровня" },
      { name: "Export" },
    ]),
  );
  assert.deepEqual(
    B.loadFeatures(cfg).map((f) => f.id),
    ["app-02", "export"],
  );
  fs.writeFileSync(
    path.join(dir, "f.json"),
    JSON.stringify([{ name: "Вкладки верхнего уровня" }]),
  );
  assert.throws(
    () => B.loadFeatures(cfg),
    /“Вкладки верхнего уровня”\) has no id: .*give the row an "id"/,
  );
  const acfg = {
    __dir: dir,
    features: {
      file: "a.js",
      global: "FEATURES",
      columns: { id: 0, name: 1, phase: 2 },
    },
  };
  fs.writeFileSync(
    path.join(dir, "a.js"),
    'window.FEATURES = [["APP-01", "Заголовок", "1"]];',
  );
  assert.equal(B.loadFeatures(acfg)[0].id, "app-01");
});

test("a coded checklist becomes the feature list, exactly; importing again updates, adds and retires by code", () => {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, "list.md"), CHECKLIST);
  const cfg = { __dir: dir, features: { file: "product/features.json" } };
  let r = B.importChecklist(cfg, path.join(dir, "list.md"), {
    write: true,
    today: "2026-12-03",
  });
  assert.deepEqual(r.changes.added, ["app-01", "app-02", "ed-01"]);
  let f = B.loadFeatures(cfg);
  assert.deepEqual(
    f.map((x) => [x.id, x.area]),
    [
      ["app-01", "Каркас приложения и навигация"],
      ["app-02", "Каркас приложения и навигация"],
      ["ed-01", "Вкладка редактора — Партия"],
    ],
  );
  assert.equal(
    f[0].name,
    "Показывать заголовок бренда SpokoDrums и три быстрых действия",
    "the name runs to the first colon",
  );
  assert.match(f[0].desc, /загрузка проекта, экспорт$/);
  assert.equal(f[0].src, "list.md APP-01");
  // People set a phase; the checklist then changes: one item reworded, one removed, one added.
  const rows = JSON.parse(
    fs.readFileSync(path.join(dir, "product/features.json"), "utf8"),
  );
  rows[1].phase = "1";
  rows[1].note = "keep";
  fs.writeFileSync(
    path.join(dir, "product/features.json"),
    JSON.stringify(rows),
  );
  fs.writeFileSync(
    path.join(dir, "list.md"),
    CHECKLIST.replace("девять вкладок", "десять вкладок").replace(
      /- \[ \] `ED-01`.*\n/,
      "- [ ] `ED-02` — Позволять менять темп.\n",
    ),
  );
  r = B.importChecklist(cfg, path.join(dir, "list.md"), {
    write: true,
    today: "2026-12-04",
  });
  assert.deepEqual(r.changes, {
    added: ["ed-02"],
    updated: ["app-02"],
    retired: ["ed-01"],
    back: [],
  });
  f = B.loadFeatures(cfg);
  const app02 = f.find((x) => x.id === "app-02");
  assert.equal(app02.phase, "1", "what people set is kept");
  assert.equal(app02.note, "keep");
  assert.match(app02.name, /десять/);
  assert.equal(
    f.find((x) => x.id === "ed-01").retired,
    "2026-12-04",
    "a removed code is marked, not deleted",
  );
  assert.deepEqual(
    B.importChecklist(cfg, path.join(dir, "list.md"), { write: true }).changes,
    { added: [], updated: [], retired: [], back: [] },
    "importing again changes nothing",
  );
  assert.match(
    fs.readFileSync(path.join(dir, "product/features.json"), "utf8"),
    /^\[\n \{"id":"app-01"/,
    "one feature per line, for readable diffs",
  );
});

test("importing a checklist that changes nothing leaves the feature list's bytes alone", () => {
  const dir = tmp();
  const list = path.join(dir, "list.md");
  const file = path.join(dir, "features.json");
  fs.writeFileSync(list, CHECKLIST);
  const cfg = { __dir: dir, features: { file: "features.json" } };
  B.importChecklist(cfg, list, { write: true });
  // Somebody's editor formatted it.
  const theirs = JSON.stringify(
    JSON.parse(fs.readFileSync(file, "utf8")),
    null,
    2,
  );
  fs.writeFileSync(file, theirs);
  B.importChecklist(cfg, list, { write: true });
  assert.equal(fs.readFileSync(file, "utf8"), theirs);
});

test("filled checklist runs become a status per feature per platform; the latest run decides", () => {
  const dir = tmp(),
    runs = path.join(dir, "runs");
  fs.mkdirSync(runs);
  fs.writeFileSync(
    path.join(dir, "project.js"),
    'window.PROJECT = { platforms: [{ k: "ios", t: "iOS", match: "iphone|ios" }, { k: "android", t: "Android", match: "android|pixel" }] };',
  );
  const fill = (head, ticks) =>
    CHECKLIST.replace(
      "Версия / сборка: ____________________",
      "Версия / сборка: " + head.build,
    )
      .replace(
        "Платформа / устройство: ____________________",
        "Платформа / устройство: " + head.device,
      )
      .replace("## Каркас", "- Дата: " + head.date + "\n\n## Каркас")
      .replace(/- \[ \] `(APP-01|APP-02|ED-01)`(.*)/g, (m, code, rest) =>
        ticks[code]
          ? `- [${ticks[code][0]}] \`${code}\`${rest}${ticks[code][1] ? "\n  " + ticks[code][1] : ""}`
          : m,
      );
  fs.writeFileSync(
    path.join(runs, "2026-12-01-ios.md"),
    fill(
      { build: "141", device: "iPhone 15, iOS 18", date: "01.12.2026" },
      { "APP-01": ["x"], "APP-02": [" ", "Не открывается вкладка Грувы"] },
    ),
  );
  fs.writeFileSync(
    path.join(runs, "2026-12-03-ios.md"),
    fill(
      { build: "142", device: "iPhone 15", date: "2026-12-03" },
      { "APP-02": ["x", "Порядок отличается"] },
    ),
  );
  fs.writeFileSync(
    path.join(runs, "2026-12-02-android.md"),
    fill(
      { build: "141", device: "Pixel 8", date: "02.12.2026" },
      { "APP-01": ["x"] },
    ),
  );
  fs.writeFileSync(path.join(runs, "blank.md"), CHECKLIST);
  const cfg = {
    __dir: dir,
    project: "project.js",
    features: { file: "f.json" },
  };
  const r = B.importRuns(cfg, runs, { write: true });
  assert.equal(r.runs.length, 3, "a blank copy is not a run");
  assert.deepEqual(r.status["app-01"], {
    ios: {
      v: "works",
      run: "2026-12-01-ios.md",
      date: "2026-12-01",
      build: "141",
      note: undefined,
    },
    android: {
      v: "works",
      run: "2026-12-02-android.md",
      date: "2026-12-02",
      build: "141",
      note: undefined,
    },
  });
  assert.equal(
    r.status["app-02"].ios.v,
    "differs",
    "the later run (build 142) decides",
  );
  assert.equal(r.status["app-02"].ios.note, "Порядок отличается");
  assert.equal(r.status["ed-01"], undefined, "never checked");
  assert.ok(fs.existsSync(path.join(dir, "checks.json")));
});

test("a renamed board: its bindings are reported lost, then followed to the new file by rule", async () => {
  const { execFileSync } = await import("node:child_process");
  const { dir, load } = project();
  // The designer renames Board.html to Export.html in the canvas: the config's board list follows, the old file goes.
  fs.renameSync(
    path.join(dir, "design", "Board.html"),
    path.join(dir, "design", "Export.html"),
  );
  const cfg = JSON.parse(
    fs.readFileSync(path.join(dir, "config.json"), "utf8"),
  );
  cfg.canvases[0].boards = [
    { file: "Export.html", title: "Export", w: 800, h: 600 },
  ];
  fs.writeFileSync(path.join(dir, "config.json"), JSON.stringify(cfg));
  const c = B.check(load());
  assert.equal(
    c.problems.filter((p) => p.kind === "broken").length,
    2,
    "nothing goes silently",
  );
  assert.ok(
    c.problems.every((p) =>
      /the board is no longer in the design/.test(p.detail),
    ),
  );
  assert.deepEqual(B.boardRenames(load()), [
    {
      canvas: "c",
      from: "Board.html",
      to: "Export.html",
      rules: 2,
      found: 2,
      auto: true,
    },
  ]);
  const out = execFileSync(
    process.execPath,
    [
      path.join(here, "../bind.mjs"),
      "heal",
      path.join(dir, "config.json"),
      "--auto",
    ],
    { cwd: dir, encoding: "utf8" },
  );
  assert.match(
    out,
    /moved by rule {2}2 rule\(s\) from Board\.html to Export\.html/,
  );
  assert.equal(B.check(load()).problems.length, 0);
});

test("a board listed but missing is reported, not a crash", () => {
  const { dir, load } = project();
  const cfg = JSON.parse(
    fs.readFileSync(path.join(dir, "config.json"), "utf8"),
  );
  cfg.canvases[0].boards.push({ file: "Gone.html", title: "Gone" });
  fs.writeFileSync(path.join(dir, "config.json"), JSON.stringify(cfg));
  const r = B.build(load());
  assert.ok(
    r.problems.some(
      (p) => p.kind === "missing-board" && /Gone\.html/.test(p.detail),
    ),
  );
});

test("impact: what a draft of a board would break, by feature and step, before anything is published", () => {
  const { dir, load } = project();
  const ok = B.impactOf(
    load(),
    "Board.html",
    BOARD.replace("<h2>Export</h2>", "<h2>Export options</h2>"),
  );
  assert.deepEqual(ok.breaks, [], "a change elsewhere breaks nothing");
  const bad = B.impactOf(
    load(),
    "Board.html",
    BOARD.replace("with timestamps", "PDF"),
  );
  assert.deepEqual(
    bad.breaks.map((x) => [x.status, x.features]),
    [["broken", ["Export step 1"]]],
  );
  assert.deepEqual(
    bad.changes.added.map((x) => x.label),
    ["Transcript PDF"],
  );
});

test("the data files are checked against their schemas: typos, wrong types, phases and statuses the settings do not have", () => {
  const root = tmp();
  const r = B.init("feature-map", {
    name: "Acme",
    canvases: [{ id: "app", url: "https://example.invalid/app" }],
    root,
    phases: ["MVP"],
  });
  fs.mkdirSync(path.join(root, "design", "app"), { recursive: true });
  const load = () => {
    const c = JSON.parse(
      fs.readFileSync(path.join(r.dir, "config.json"), "utf8"),
    );
    c.__dir = r.dir;
    c.__file = path.join(r.dir, "config.json");
    return c;
  };
  assert.deepEqual(B.dataProblems(load()), []);
  fs.writeFileSync(
    path.join(r.dir, "product", "features.json"),
    JSON.stringify([
      { name: "Export", phase: "mvp", stauts: "drawn" },
      { name: "Share", phase: "beta", quality: "yes" },
    ]),
  );
  fs.writeFileSync(
    path.join(r.dir, "plan", "flows.json"),
    JSON.stringify([
      { id: "f1", title: "F", steps: [{ title: "S", feature: ["export"] }] },
    ]),
  );
  const ps = B.dataProblems(load());
  assert.ok(
    ps.includes(
      'feature "Export": unknown field "stauts" (did you mean "status"?)',
    ),
    ps.join("\n"),
  );
  assert.ok(
    ps.includes(
      'feature "Share".quality: expected boolean or number, found string',
    ),
    ps.join("\n"),
  );
  assert.ok(
    ps.includes(
      'feature "Share": phase "beta" is not one of the phases in the settings',
    ),
    ps.join("\n"),
  );
  assert.ok(
    ps.some((p) =>
      /flows\[0\]\.steps\[0\]: unknown field "feature" \(did you mean "features"\?\)/.test(
        p,
      ),
    ),
    ps.join("\n"),
  );
});

test("migrate turns positional rows and a script of settings into JSON with named fields, reading the same", () => {
  const dir = tmp();
  fs.mkdirSync(path.join(dir, "design"));
  fs.writeFileSync(path.join(dir, "design", "Board.html"), BOARD);
  fs.writeFileSync(
    path.join(dir, "features.js"),
    '// [area, name, desc, phase, inferred, proto, pnote, src, quality]\nwindow.FEATURES = [\n  ["Share","Export","Export the session.","1",1,"drawn","Opens a sheet","B1"],\n  ["Core","Fast with long sessions","","1",0,"none","","Spec",1]\n];\n',
  );
  fs.writeFileSync(
    path.join(dir, "project.js"),
    'window.PROJECT = { name: "Acme", phases: [{ k: "1", t: "Phase 1" }] };',
  );
  fs.writeFileSync(
    path.join(dir, "page.html"),
    "<title>t</title><!-- @feature-bind-data --><!-- @project --><p>page</p>",
  );
  fs.writeFileSync(
    path.join(dir, "config.json"),
    JSON.stringify({
      layout: 2,
      features: {
        file: "features.js",
        global: "FEATURES",
        columns: {
          area: 0,
          name: 1,
          desc: 2,
          phase: 3,
          inferred: 4,
          proto: 5,
          pnote: 6,
          src: 7,
          quality: 8,
        },
      },
      project: "project.js",
      page: "page.html",
      out: "dist",
      canvases: [
        {
          id: "c",
          title: "Canvas",
          kind: "html",
          dir: "design",
          boards: [{ file: "Board.html", title: "Board" }],
        },
      ],
    }),
  );
  const load = () => {
    const c = JSON.parse(
      fs.readFileSync(path.join(dir, "config.json"), "utf8"),
    );
    c.__dir = dir;
    c.__file = path.join(dir, "config.json");
    return c;
  };
  const before = B.loadFeatures(load());
  const r = B.migrate(load(), { write: true, root: tmp() });
  assert.deepEqual(
    r.converts.map((c) => c.kind),
    ["features", "project"],
  );
  const rows = JSON.parse(
    fs.readFileSync(path.join(dir, "product", "features.json"), "utf8"),
  );
  assert.deepEqual(rows[0], {
    area: "Share",
    name: "Export",
    desc: "Export the session.",
    phase: "1",
    inferred: true,
    status: "drawn",
    note: "Opens a sheet",
    src: "B1",
  });
  assert.equal(rows[1].quality, true);
  assert.deepEqual(
    B.loadFeatures(load()).map(({ i, ...f }) => f),
    before.map(({ i, ...f }) => f),
    "the list reads exactly as before",
  );
  assert.deepEqual(
    JSON.parse(
      fs.readFileSync(path.join(dir, "product", "project.json"), "utf8"),
    ).phases,
    [{ k: "1", t: "Phase 1" }],
  );
  assert.ok(
    !fs.existsSync(path.join(dir, "features.js")) &&
      !fs.existsSync(path.join(dir, "project.js")),
  );
  assert.equal(
    builtData(B.build(load()).out).PROJECT.name,
    "Acme",
    "the page gets the settings from JSON",
  );
});

test("the design's runtime is tracked by hash: recorded at a sync, its change said, never followed", () => {
  const { load } = project();
  const live = (sha) => ({
    c: {
      version: "v1",
      files: {
        "project/Board.html": "0".repeat(64),
        "artifact-type/dc-runtime.js": sha,
      },
    },
  });
  let st = B.status(load(), live("a".repeat(64)));
  assert.equal(
    st[0].runtimeChanged,
    false,
    "the first sighting is only recorded",
  );
  assert.equal(st[0].runtime.path, "artifact-type/dc-runtime.js");
  const cfg = load();
  fs.writeFileSync(
    path.join(cfg.__dir, "sync.json"),
    JSON.stringify({
      canvases: [
        {
          id: "c",
          runtime: { path: "artifact-type/dc-runtime.js", sha: "a".repeat(64) },
        },
      ],
    }),
  );
  assert.equal(B.status(load(), live("a".repeat(64)))[0].runtimeChanged, false);
  assert.equal(B.status(load(), live("b".repeat(64)))[0].runtimeChanged, true);
});

test("an automated test report is a run: test names carry feature codes; any failing test fails its feature", () => {
  const dir = tmp();
  fs.writeFileSync(
    path.join(dir, "project.json"),
    JSON.stringify({
      name: "A",
      platforms: [
        { k: "ios", t: "iOS" },
        { k: "android", t: "Android" },
      ],
    }),
  );
  fs.writeFileSync(
    path.join(dir, "ios.xml"),
    `<?xml version="1.0"?><testsuites><testsuite name="e2e" timestamp="2026-12-05T10:00:00">
<testcase classname="tabs" name="APP-01 shows the brand and three actions"/>
<testcase classname="tabs" name="APP-02 nine tabs in order"><failure message="expected 9 tabs, found 8">…</failure></testcase>
<testcase classname="tabs" name="APP-02 tabs keep their order"/>
<testcase classname="editor" name="ED-01 grid toggles"><skipped/></testcase></testsuite></testsuites>`,
  );
  fs.mkdirSync(path.join(dir, "runs"));
  fs.writeFileSync(
    path.join(dir, "runs", "manual.md"),
    CHECKLIST.replace(
      "Платформа / устройство: ____________________",
      "Платформа / устройство: iPhone",
    )
      .replace("## Каркас", "- Дата: 01.12.2026\n\n## Каркас")
      .replace("- [ ] `APP-02`", "- [x] `APP-02`"),
  );
  const cfg = {
    __dir: dir,
    project: "project.json",
    features: { file: "f.json" },
  };
  const r = B.importRuns(cfg, path.join(dir, "runs"), {
    tests: [{ path: "ios.xml", platform: "ios" }],
  });
  assert.equal(r.status["app-01"].ios.v, "works");
  assert.equal(
    r.status["app-02"].ios.v,
    "fails",
    "the report (5 Dec) is later than the manual run (1 Dec), and one of its two tests failed",
  );
  assert.match(r.status["app-02"].ios.note, /expected 9 tabs, found 8/);
  assert.equal(r.status["ed-01"], undefined, "a skipped test checks nothing");
  assert.throws(
    () =>
      B.importRuns(cfg, null, {
        tests: [{ path: "ios.xml", platform: "web" }],
      }),
    /platform "web" is not one of the platforms/,
  );
});

test("issues are matched to features by code or by a feature: label, open ones first", () => {
  const dir = tmp();
  fs.writeFileSync(
    path.join(dir, "f.json"),
    JSON.stringify([{ id: "APP-01", name: "Заголовок" }, { name: "Export" }]),
  );
  const cfg = { __dir: dir, features: { file: "f.json" } };
  const r = B.importIssues(cfg, [
    {
      number: 12,
      title: "APP-01: the brand is cut off on iPhone SE",
      state: "OPEN",
      url: "https://github.com/o/r/issues/12",
      labels: [],
    },
    {
      number: 7,
      title: "Header spacing",
      state: "CLOSED",
      url: "https://github.com/o/r/issues/7",
      labels: [{ name: "APP-01" }],
    },
    {
      number: 9,
      title: "Export is slow",
      state: "OPEN",
      url: "javascript:alert(1)",
      labels: [{ name: "feature:export" }],
    },
    {
      number: 3,
      title: "Unrelated",
      state: "OPEN",
      url: "https://github.com/o/r/issues/3",
      labels: [],
    },
  ]);
  assert.deepEqual(
    r.byFeature["app-01"].map((x) => [x.number, x.state]),
    [
      [12, "open"],
      [7, "closed"],
    ],
  );
  assert.equal(
    r.byFeature.export[0].url,
    undefined,
    "only https links are kept",
  );
  assert.equal(r.matched, 3);
});

test("parity: the original's behaviour per feature, and intentional deltas with their ranges", () => {
  const dir = tmp();
  fs.writeFileSync(
    path.join(dir, "f.json"),
    JSON.stringify(
      ["PR-08", "PR-09", "PR-10", "PR-11", "GR-05", "ED-01"].map((id) => ({
        id,
        name: id,
      })),
    ),
  );
  fs.writeFileSync(
    path.join(dir, "parity.md"),
    "# Editor\n\n| ID | Baseline capability |\n| --- | --- |\n| `ED-01` | Set BPM through a numeric field constrained to 40–250 BPM. |\n| `PR-09` | Save a project under a name. |\n\n# Intentional deltas\n\n| ID | Change |\n| --- | --- |\n| `PR-24` | Projects become the Project tab (changes `PR-09`…`PR-11`, `GR-05`). |\n",
  );
  const r = B.importParity(
    { __dir: dir, features: { file: "f.json" } },
    path.join(dir, "parity.md"),
  );
  assert.deepEqual(r.byFeature["ed-01"], {
    state: "matches",
    ref: "Set BPM through a numeric field constrained to 40–250 BPM.",
  });
  assert.equal(r.byFeature["pr-09"].state, "different");
  assert.equal(
    r.byFeature["pr-09"].ref,
    "Save a project under a name.",
    "the original's behaviour stays beside the change",
  );
  assert.deepEqual(
    ["pr-10", "pr-11", "gr-05"].map((id) => r.byFeature[id].state),
    ["different", "different", "different"],
    "the range is expanded",
  );
  assert.equal(r.byFeature["pr-08"], undefined);
  assert.match(
    r.byFeature["pr-10"].note,
    /^PR-24: Projects become the Project tab/,
  );
});

test("each build writes FEATURES.md and DESIGNS.md, the same data as the map, readable anywhere", () => {
  const { dir, load } = project();
  B.build(load());
  const F = fs.readFileSync(path.join(dir, "FEATURES.md"), "utf8"),
    D = fs.readFileSync(path.join(dir, "DESIGNS.md"), "utf8");
  assert.match(F, /^# Project: features/);
  assert.match(F, /\| Export ·draft \| 1 \| none \|  \| 1-step walkthrough \|/);
  assert.match(F, /\| Breadcrumbs ·draft \| 1 \| none \|  \| 1 outlined \|/);
  assert.match(D, /\| Board \(`Board\.html`\) \| Export, Breadcrumbs \|/);
  const before = fs.readFileSync(path.join(dir, "FEATURES.md"), "utf8");
  B.build(load());
  assert.equal(
    fs.readFileSync(path.join(dir, "FEATURES.md"), "utf8"),
    before,
    "the same data gives the same bytes",
  );
});

const PNG_1X1 = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);

test("screenshots are boards: regions from a sidecar file can be bound; the images travel with the page", () => {
  const { dir, load } = project();
  fs.mkdirSync(path.join(dir, "shots"));
  fs.writeFileSync(path.join(dir, "shots", "home.png"), PNG_1X1);
  fs.writeFileSync(
    path.join(dir, "shots", "regions.json"),
    JSON.stringify({
      "home.png": {
        title: "Home · iPhone",
        w: 390,
        h: 844,
        regions: [{ id: "save", label: "Save", x: 20, y: 700, w: 120, h: 44 }],
      },
    }),
  );
  const cfg = JSON.parse(
    fs.readFileSync(path.join(dir, "config.json"), "utf8"),
  );
  cfg.canvases.push({
    id: "ios",
    title: "iOS screens",
    kind: "images",
    dir: "shots",
  });
  fs.writeFileSync(path.join(dir, "config.json"), JSON.stringify(cfg));
  B.bindRule(load(), "home.png", { attr: 'data-region="save"' }, ["export:2"]);
  const r = B.build(load());
  assert.deepEqual(
    r.bindings.export
      .filter((b) => b.canvas === "ios")
      .map((b) => [b.board, b.step, b.label]),
    [["home.png", 2, "Save"]],
  );
  assert.equal(
    r.files["img/ios/home.png"] &&
      fs.existsSync(path.join(dir, "dist", "img", "ios", "home.png")),
    true,
  );
  const data = builtData(r.out).FEATURE_BIND;
  assert.equal(
    data.canvases.find((c) => c.id === "ios").kind,
    "html",
    "a screenshot board is plain HTML to the viewer",
  );
  const html = JSON.parse(
    fs.readFileSync(path.join(dir, "dist", "boards", "ios.json"), "utf8"),
  ).boards[0].html;
  assert.match(html, /<img src="img\/ios\/home\.png"/);
  assert.match(
    html,
    /data-region="save"[^>]*data-feature="export:2"|data-feature="export:2"[^>]*data-region="save"/,
  );
});

test("a board's views: a binding can belong to one (a tab of a single page), and the page knows how to open it", () => {
  const { dir, load } = project();
  const cfg = JSON.parse(
    fs.readFileSync(path.join(dir, "config.json"), "utf8"),
  );
  cfg.canvases[0].boards[0].views = [
    { id: "options", title: "Options", click: ".opts" },
  ];
  fs.writeFileSync(path.join(dir, "config.json"), JSON.stringify(cfg));
  const r0 = B.bindRule(
    load(),
    "Board.html",
    { text: "Cancel", view: "options" },
    ["export:3"],
  );
  assert.equal(r0.rule.view, "options");
  const r = B.build(load());
  assert.equal(r.bindings.export.find((b) => b.step === 3).view, "options");
  const data = builtData(r.out).FEATURE_BIND;
  assert.deepEqual(data.canvases[0].boards[0].views, [
    { id: "options", title: "Options", click: ".opts" },
  ]);
  assert.deepEqual(
    B.dataProblems(load()).filter((p) => /views/.test(p)),
    [],
  );
  assert.throws(
    () =>
      B.bindRule(load(), "Board.html", { text: "Cancel", view: "optoins" }, [
        "export:3",
      ]),
    /no view "optoins" \(its views: options\)/,
  );
  const raw = JSON.parse(
    fs.readFileSync(path.join(dir, "config.json"), "utf8"),
  );
  raw.canvases[0].boards[0].views = [];
  fs.writeFileSync(path.join(dir, "config.json"), JSON.stringify(raw));
  assert.ok(
    B.doctor(load()).some(
      (p) =>
        p === "a binding on Board.html belongs to an unknown view: options",
    ),
  );
});

test("a build for checking (dry, into its own folder) leaves the project's dist, change log and views as they are", () => {
  const { dir, load } = project();
  B.build(load());
  const snap = (f) => (fs.existsSync(f) ? fs.readFileSync(f, "utf8") : null);
  const cfg = load(),
    watched = [
      path.join(dir, "dist", "build.json"),
      path.join(dir, "dist", "index.html"),
      path.join(dir, cfg.changelog || "changelog.json"),
      path.join(dir, "FEATURES.md"),
      path.join(dir, "DESIGNS.md"),
    ];
  const before = watched.map(snap);
  fs.writeFileSync(
    path.join(dir, "design", "Board.html"),
    fs
      .readFileSync(path.join(dir, "design", "Board.html"), "utf8")
      .replace(
        "<h2>Export</h2>",
        "<h2>Export</h2><button>New control</button>",
      ),
  );
  const out = tmp(),
    r = B.build(load(), { out, dry: true });
  assert.ok(
    fs.existsSync(path.join(out, "index.html")) &&
      fs.existsSync(path.join(out, "build.json")),
    "the check's own build is complete",
  );
  assert.equal(r.page, path.join(out, "index.html"));
  assert.deepEqual(watched.map(snap), before);
});

test("the page's bindings are packed only where restoring them gives back exactly the same JSON", async () => {
  const { packBindings, unpackBindings } = await import("../lib/page-data.mjs");
  const usual = (canvas, board, step, label, order, more = {}) => ({
    canvas,
    board,
    step,
    label,
    note: "",
    tag: "button",
    order,
    ...more,
  });
  const data = {
    runtime: null,
    bindings: {
      export: [
        usual("app", "A.html", 1, "Export", 0),
        usual("app", "A.html", 2, "PDF", 1, { view: "options", do: "click" }),
        usual("web", "A.html", null, "Export", 0),
      ],
      odd: [
        {
          canvas: "app",
          board: "B.html",
          step: 1,
          label: "x",
          note: "Why",
          tag: "a",
          order: 0,
        },
        {
          board: "B.html",
          canvas: "app",
          step: 1,
          label: "y",
          note: "",
          tag: "a",
          order: 1,
        },
        {
          canvas: "app",
          board: "B.html",
          step: undefined,
          label: "z",
          note: "",
          tag: "a",
          order: 2,
        },
      ],
    },
    news: [],
  };
  const plain = JSON.stringify(data);
  const { data: packed, packed: done } = packBindings(data);
  assert.equal(done, true);
  assert.equal(JSON.stringify(data), plain, "the input is left as it was");
  assert.deepEqual(packed.bindingBoards, [
    ["app", "A.html"],
    ["web", "A.html"],
  ]);
  assert.deepEqual(packed.bindings.export[1], [
    0,
    2,
    "PDF",
    "button",
    1,
    { view: "options", do: "click" },
  ]);
  assert.equal(
    packed.bindings.odd.filter(Array.isArray).length,
    0,
    "unusual records stay records",
  );
  assert.ok(JSON.stringify(packed).length < plain.length);
  assert.equal(
    JSON.stringify(unpackBindings(JSON.parse(JSON.stringify(packed)))),
    plain,
  );
  // The same function runs in the page, from its own source text.
  const context = { window: {} };
  vm.runInNewContext(
    "window.FEATURE_BIND = (" +
      unpackBindings.toString() +
      ")(" +
      JSON.stringify(packed) +
      ");",
    context,
  );
  assert.equal(JSON.stringify(context.window.FEATURE_BIND), plain);
  assert.deepEqual(packBindings({ runtime: null }), {
    data: { runtime: null },
    packed: false,
  });
});
