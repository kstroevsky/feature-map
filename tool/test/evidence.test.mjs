// Evidence: features found by their codes in a project's docs and code, bindings proposed from the labels the docs
// quote, and text rules that bind what a board's script renders. Run: node --test tool/test/evidence.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import * as B from "../bind.mjs";
import {
  applyEvidence,
  codePattern,
  codesIn,
  evidenceRoot,
  gatherEvidence,
  quotedLabels,
} from "../lib/evidence.mjs";
import { liveScript, shownTexts } from "../lib/html.mjs";
import { findChrome, launch, serve } from "../cdp.mjs";

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "feature-evidence-"));

// One board: a heading and a button written in the file, two buttons its script draws.
const BOARD = `<!doctype html><html><head><meta charset="utf-8"><title>b</title></head><body>
<h2>Export</h2><button id="go">Export now</button>
<div id="list"></div>
<script>document.getElementById("list").innerHTML = ["Copy link", "Share sheet"].map(function (t) { return "<button type=button>" + t + "</button>"; }).join("");</script>
</body></html>`;

/** A project: marker at the root, a feature map with one html board, docs and code that use feature codes. */
function project() {
  const root = tmp();
  B.init("feature-map", {
    name: "Acme",
    canvases: [{ id: "proto", url: "https://example.invalid/p", kind: "html" }],
    root,
  });
  const dir = path.join(root, "feature-map");
  const cfgFile = path.join(dir, "config.json");
  const cfg = JSON.parse(fs.readFileSync(cfgFile, "utf8"));
  cfg.canvases[0].boards = [
    { file: "Board.html", title: "Export screen · main", w: 400, h: 300 },
  ];
  fs.writeFileSync(cfgFile, JSON.stringify(cfg, null, 1));
  fs.mkdirSync(path.join(root, "design", "proto"), { recursive: true });
  fs.writeFileSync(path.join(root, "design", "proto", "Board.html"), BOARD);
  fs.writeFileSync(
    path.join(dir, "product", "features.json"),
    JSON.stringify([
      { id: "ex-01", area: "Export", name: "Export", src: "list.md EX-01" },
      {
        id: "ex-02",
        area: "Export",
        name: "Copy a link",
        src: "list.md EX-02",
      },
      { id: "ex-03", area: "Export", name: "Share", src: "list.md EX-03" },
    ]),
  );
  fs.mkdirSync(path.join(root, "docs"), { recursive: true });
  fs.writeFileSync(
    path.join(root, "docs", "map.md"),
    [
      "| ID | Place |",
      "| EX-01 | `Board` → «Export now» |",
      "| EX-02 | Export screen: «Copy link» |",
      "| EX-03 | Replaces `EX-02` for phones: «Share sheet» |",
      "| EX-09 | A code the list does not have |",
      "Index: EX-01…03 and more",
    ].join("\n"),
  );
  fs.mkdirSync(path.join(root, "src"), { recursive: true });
  fs.writeFileSync(
    path.join(root, "src", "app.ts"),
    "// EX-01: the export button\n",
  );
  fs.mkdirSync(path.join(root, "tests"), { recursive: true });
  fs.writeFileSync(
    path.join(root, "tests", "share.test.ts"),
    'it("EX-02 copies the link", () => {});\n',
  );
  // Hidden folders (other checkouts, caches) are never read.
  fs.mkdirSync(path.join(root, ".claude", "worktrees", "x"), {
    recursive: true,
  });
  fs.writeFileSync(
    path.join(root, ".claude", "worktrees", "x", "old.md"),
    "| EX-01 | `Board` → «Old label» |",
  );
  const load = () => {
    const c = JSON.parse(fs.readFileSync(cfgFile, "utf8"));
    c.__dir = dir;
    c.__file = cfgFile;
    return c;
  };
  return { root, dir, load };
}

test("codes on a line: ranges expand, other prefixes and long ranges do not", () => {
  const re = codePattern(["ED", "APP"]);
  assert.deepEqual(codesIn("ED-01…04 and APP-7", re), [
    "ED-1",
    "ED-2",
    "ED-3",
    "ED-4",
    "APP-7",
  ]);
  assert.deepEqual(codesIn("ED-01..03", re), ["ED-1", "ED-2", "ED-3"]);
  assert.deepEqual(codesIn("ED-1–ED-2, XX-3", re), ["ED-1", "ED-2"]);
  assert.deepEqual(
    codesIn("ED-01…99", re),
    ["ED-1"],
    "a range over 40 is not expanded",
  );
});

test("quoted labels: guillemets, curly and straight quotes, words in backticks only", () => {
  assert.deepEqual(
    quotedLabels(
      'Tap «Метроном» → “Click” then "Save as" in `Board`, `Темп` / x = "a=b"',
    ),
    ["Метроном", "Click", "Save as", "Темп"],
  );
  assert.deepEqual(quotedLabels("«Сетка / Ноты»"), ["Сетка", "Ноты"]);
});

test("whole shown texts: text nodes, attribute values and script strings, not parts of sentences", () => {
  const t = shownTexts(
    `<b>Клик во время игры</b><i aria-label="Темп, BPM">x</i><script>var a = ['Метроном', "{{x}}"];</script>`,
  );
  assert.ok(t.has("клик во время игры"));
  assert.ok(t.has("темп bpm"));
  assert.ok(t.has("метроном"));
  assert.ok(
    !t.has("клик"),
    "a word inside a longer text is not a text of its own",
  );
  assert.ok(![...t].some((x) => x.includes("{{")));
});

test("evidence reads docs and code by feature code and proposes bindings from quoted labels", () => {
  const { root, load } = project();
  const r = gatherEvidence(load());
  assert.equal(r.root, root);
  assert.deepEqual(
    r.scanned.docs,
    ["docs/map.md"],
    "hidden folders are skipped",
  );
  const e1 = r.byFeature["ex-01"];
  assert.deepEqual(
    e1.docs.map((d) => d.line),
    [2, 6],
    "its row and the index line (three codes)",
  );
  assert.deepEqual(e1.boards, [{ canvas: "proto", file: "Board.html" }]);
  assert.deepEqual(e1.code, [{ path: "src/app.ts", line: 1, test: false }]);
  assert.deepEqual(r.byFeature["ex-02"].code, [
    { path: "tests/share.test.ts", line: 1, test: true },
  ]);
  assert.deepEqual(
    r.byFeature["ex-03"].related,
    ["ex-02"],
    "a line that replaces another code relates them",
  );
  assert.deepEqual(
    r.unknownCodes.map((x) => x.code),
    ["EX-9"],
  );

  const by = (id) => r.proposals.filter((x) => x.feature === id);
  const [p1] = by("ex-01");
  assert.equal(p1.confidence, "high");
  assert.equal(
    p1.find?.tag,
    "button",
    "an element written in the file gets an element rule",
  );
  assert.equal(p1.step, 1);
  const [p2] = by("ex-02");
  assert.equal(
    p2.text,
    "Copy link",
    "an element the script draws gets a text rule",
  );
  assert.equal(p2.confidence, "high", "the line names the board by its title");
  assert.ok(
    by("ex-03").every((x) => x.confidence === "medium"),
    "a label without a named board is only a medium proposal",
  );
});

test("applying evidence marks its rules, replaces them on a rerun and leaves people's rules alone", () => {
  const { load } = project();
  const cfg = load();
  const first = applyEvidence(cfg, gatherEvidence(cfg).proposals);
  assert.deepEqual(
    first.features,
    ["ex-01", "ex-02"],
    "medium proposals wait for --all",
  );
  const rules = () => B.readBindings(load()).rules;
  assert.ok(rules().every((x) => String(x.note).startsWith("evidence: ")));
  assert.ok(rules().some((x) => "live" in x && x.live.text === "Copy link"));
  const again = applyEvidence(load(), gatherEvidence(load()).proposals);
  assert.equal(again.removed, first.added, "a rerun replaces its own rules");
  assert.equal(rules().length, first.added);
  // A person binds Export themselves: evidence no longer touches that feature.
  B.bindRule(load(), "Board.html", { text: "Export" }, ["ex-01"]);
  const third = applyEvidence(load(), gatherEvidence(load()).proposals);
  assert.deepEqual(third.features, ["ex-02"]);
  assert.ok(
    rules().some((x) => !String(x.note || "").startsWith("evidence: ")),
  );
  const r = B.check(load());
  assert.equal(r.problems.length, 0);
  assert.ok(r.bindings["ex-02"], "the text rule counts as a binding");
});

test("the build carries the evidence and a board script for text rules; a lost text is reported", () => {
  const { load, root } = project();
  applyEvidence(load(), gatherEvidence(load()).proposals);
  const out = tmp();
  B.build(load(), { out, dry: true });
  const html = fs.readFileSync(path.join(out, "index.html"), "utf8");
  assert.match(html, /"evidence":\{"ex-01":\{"d":\[\["docs\/map\.md",2,/);
  const board = JSON.parse(
    fs.readFileSync(path.join(out, "boards", "proto.json"), "utf8"),
  ).boards[0].html;
  assert.match(board, /var L=\[\["\d+","copy link",""\]\]/);
  fs.writeFileSync(
    path.join(root, "design", "proto", "Board.html"),
    BOARD.replace('"Copy link", ', ""),
  );
  const lost = B.check(load()).problems.filter((p) => p.kind === "broken");
  assert.deepEqual(
    lost.map((p) => p.id),
    ["ex-02:1"],
  );
});

test("bind --shows takes only a whole text the board shows", () => {
  const { load } = project();
  assert.throws(
    () => B.bindLiveRule(load(), "Board.html", "Copy", ["ex-02"]),
    /never shows "Copy" as a whole text/,
  );
  const r = B.bindLiveRule(load(), "Board.html", "Share sheet", ["ex-03"]);
  assert.equal(r.found, 1);
  assert.deepEqual(r.rule.live, { text: "Share sheet" });
  const merged = B.bindLiveRule(load(), "Board.html", "share  SHEET", [
    "ex-02",
  ]);
  assert.ok(merged.merged, "the same words on the same board are one rule");
  assert.equal(merged.rule.feature, "ex-03 ex-02");
});

test("no project root, no reading: a map without a marker or with evidence off reads nothing", () => {
  const { root, load } = project();
  const off = { ...load(), import: { evidence: /** @type {false} */ (false) } };
  assert.equal(evidenceRoot(off), null);
  fs.rmSync(path.join(root, ".feature-map.json"));
  assert.equal(evidenceRoot(load()), null);
  assert.deepEqual(gatherEvidence(load()).byFeature, {});
});

const chrome = findChrome();
test(
  "a text rule's script tags the element the board's script renders",
  { skip: !chrome && "no Chrome (set CHROME_PATH)", timeout: 60000 },
  async () => {
    const dir = tmp();
    fs.writeFileSync(
      path.join(dir, "index.html"),
      BOARD.replace(
        "</body>",
        liveScript([
          { key: 7, text: "Copy link" },
          { key: 8, text: "Later" },
        ]) + "</body>",
      ),
    );
    const srv = await serve(dir);
    const page = await launch(/** @type {string} */ (chrome));
    try {
      await page.goto(srv.url + "/index.html");
      const tagged = async () =>
        page.eval(
          `[...document.querySelectorAll("[data-fb-key]")].map((e) => e.getAttribute("data-fb-key") + " " + e.textContent)`,
        );
      let got = [];
      for (let i = 0; i < 30 && !got.length; i++) {
        got = await tagged();
        if (!got.length) await new Promise((r) => setTimeout(r, 100));
      }
      assert.deepEqual(got, ["7 Copy link"]);
      // Drawn later (a menu opening): tagged when it appears.
      await page.eval(
        `document.body.insertAdjacentHTML("beforeend", "<button>Later</button>")`,
      );
      let later = [];
      for (let i = 0; i < 30 && later.length < 2; i++) {
        later = await tagged();
        if (later.length < 2) await new Promise((r) => setTimeout(r, 100));
      }
      assert.deepEqual(later, ["7 Copy link", "8 Later"]);
      assert.deepEqual(page.errors, []);
    } finally {
      await page.close();
      srv.close();
    }
  },
);

test("text rules with the same words on a board are one binding; unbind removes a feature from a text rule", () => {
  const { load } = project();
  B.bindLiveRule(load(), "Board.html", "Share sheet", ["ex-03"], {
    note: "evidence: a",
  });
  // A second rule with the same words (another writer's) merges with the first when the board is read.
  const all = B.readBindings(load());
  all.rules.push({
    canvas: "proto",
    file: "Board.html",
    live: { text: "share sheet" },
    feature: "ex-02",
    note: "analyst: b",
  });
  fs.writeFileSync(
    path.join(load().__dir, "bindings", "bindings.json"),
    JSON.stringify(all),
  );
  const r = B.check(load());
  assert.equal(
    r.bindings["ex-03"][0].order,
    r.bindings["ex-02"][0].order,
    "one element key for both features",
  );
  const out = tmp();
  B.build(load(), { out, dry: true });
  const board = JSON.parse(
    fs.readFileSync(path.join(out, "boards", "proto.json"), "utf8"),
  ).boards[0].html;
  assert.equal(
    (board.match(/"share sheet"/g) || []).length,
    1,
    "the board script looks for the words once",
  );
  B.unbindRule(load(), "ex-02");
  assert.deepEqual(
    B.readBindings(load()).rules.map((x) => x.feature),
    ["ex-03"],
  );
});

test("bind never merges into an evidence rule, so a rerun of evidence keeps the person's binding", () => {
  const { load } = project();
  applyEvidence(load(), gatherEvidence(load()).proposals);
  B.bindLiveRule(load(), "Board.html", "Copy link", ["ex-03"]);
  B.bindRule(load(), "Board.html", { text: "Export now" }, ["ex-02"]);
  applyEvidence(load(), gatherEvidence(load()).proposals);
  const r = B.check(load());
  assert.ok(
    r.bindings["ex-03"] && r.bindings["ex-02"],
    "both survive the rerun",
  );
  assert.equal(r.problems.length, 0);
});
