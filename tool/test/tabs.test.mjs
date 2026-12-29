// The five tabs beside Features (Roadmap, Flows, Decisions, Boards, Reference) on a map whose app was checked, in a
// headless Chrome: a small project set up with this copy of the tool, with what an app check records added to its page.
// Run: node --test tool/test/tabs.test.mjs   (skipped when no Chrome is found; set CHROME_PATH)
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import * as B from "../bind.mjs";
import { findChrome, launch, serve } from "../cdp.mjs";

const CHROME = findChrome();
const skip = !CHROME && "no Chrome or Chromium found (set CHROME_PATH)";

const idOf = (name) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
const LONG =
  "Drafts written without a network are sent as soon as the phone finds one";

/** Fourteen features of the first phase, ten of them in the app, and two of the next one. */
const FEATURES = [
  ...Array.from({ length: 10 }, (_, i) => ({
    name: `Finished part ${i + 1} of the editor`,
    app: { s: "code", v: { state: "code" } },
  })),
  { name: "Export to a sheet", app: { s: "partial", v: { state: "partial" } } },
  { name: "Share by link", app: { s: "missing", v: { state: "missing" } } },
  { name: LONG, app: { s: "code" } },
  { name: "Version history", app: null },
  { name: "Comments", phase: "P1", app: null },
  { name: "Mentions", phase: "P1", app: null },
];
const FLOWS = [
  {
    id: "fl-share",
    title: "Share a finished note",
    persona: "A person who writes on a phone",
    goal: "Send it to someone",
    steps: [
      {
        title: "Finish the note",
        does: "Edits it one last time.",
        features: ["finished-part-1-of-the-editor", idOf(LONG)],
      },
      {
        title: "Send it",
        does: "Chooses who gets it.",
        features: ["share-by-link", "export-to-a-sheet"],
      },
    ],
  },
  ...Array.from({ length: 9 }, (_, i) => ({
    id: `fl-more-${i + 1}`,
    title: `Another way through the editor ${i + 1}`,
    persona: "A person who writes on a phone",
    goal: "Get things done",
    steps: [
      {
        title: "Open it",
        does: "Opens the editor.",
        features: [`finished-part-${i + 1}-of-the-editor`],
      },
    ],
  })),
];
/** What waits for a call, and what the project's materials already settled. */
const CALLS = {
  decisions: [
    {
      id: "q-settled",
      question: "Do drafts keep their history?",
      assumption: "They do.",
      why: "People go back.",
      features: ["version-history"],
      outcome: "decided",
      outcomeFrom: "the design notes",
      answer: "Thirty days.",
    },
    {
      id: "q-small",
      question: "Which sheet format comes first?",
      assumption: "A plain one.",
      why: "It opens everywhere.",
      features: ["export-to-a-sheet"],
    },
    {
      id: "q-large",
      question: "Who may open a shared note?",
      assumption: "Anyone with the link.",
      why: "It decides what sharing means.",
      features: ["share-by-link", "comments", "mentions"],
    },
  ],
  conflicts: [
    {
      id: "c-settled",
      title: "Two names for one button",
      quote: "Send",
      where: "Share",
      resolution: "Call it Share.",
      features: ["share-by-link"],
      outcome: "resolved",
    },
  ],
  suggestions: [
    {
      id: "s-first",
      kind: "improve",
      title: "Say when a draft was sent",
      problem: "Nobody knows whether it left the phone.",
      proposal: "Show the time beside the title.",
      features: [idOf(LONG)],
      phase: "P0",
    },
  ],
};

let srv, browser;
const roots = [];

/** The map of the synthetic project, built with its interface in the given language. */
function fixture(language) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "feature-tabs-"));
  roots.push(root);
  B.init("feature-map", {
    name: "Acme",
    canvases: [{ id: "app", url: "https://example.invalid/app", kind: "html" }],
    root,
    phases: ["P0"],
    current: "P0",
  });
  const dir = path.join(root, "feature-map");
  const cfgFile = path.join(dir, "config.json");
  const read = (file) => JSON.parse(fs.readFileSync(file, "utf8"));
  const write = (file, value) => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(value, null, 1));
  };
  const cfg = read(cfgFile);
  cfg.canvases[0].dir = "../design";
  cfg.canvases[0].boards = [
    { file: "Editor.html", title: "Editor", w: 400, h: 300 },
    { file: "Share.html", title: "Share", w: 400, h: 300 },
    { file: "Empty.html", title: "Empty", w: 400, h: 300 },
  ];
  write(cfgFile, cfg);
  fs.mkdirSync(path.join(root, "design"));
  for (const [file, words] of [
    ["Editor.html", FEATURES.slice(0, 11).map((f) => f.name)],
    ["Share.html", ["Share by link"]],
    ["Empty.html", []],
  ])
    fs.writeFileSync(
      path.join(root, "design", file),
      `<!doctype html><html><head><title>b</title></head><body>${words.map((w) => `<p>${w}.</p>`).join("")}</body></html>`,
    );
  write(
    path.join(dir, cfg.features.file),
    FEATURES.map((f, i) => ({
      name: f.name,
      area: ["Editing and formatting", "Sharing"][i % 2],
      phase: f.phase || "P0",
      status: "drawn",
    })),
  );
  const projFile = path.join(dir, "product", "project.json");
  write(projFile, {
    ...read(projFile),
    phases: [
      { k: "P0", t: "P0", s: "Measurements and what exists" },
      { k: "P1", t: "P1", s: "Working together" },
    ],
    currentPhase: "P0",
    rules: ["A note is never lost"],
    language,
    platforms: [
      { k: "ios", t: "iOS" },
      { k: "android", t: "Android" },
    ],
  });
  write(path.join(dir, "plan", "flows.json"), FLOWS);
  for (const [kind, items] of Object.entries(CALLS))
    write(path.join(dir, "plan", `${kind}.json`), items);
  // The way a project sorts what it drew: by files, with no word about their canvas.
  write(path.join(dir, "plan", "boards.json"), [
    { id: "b-write", title: "Writing", files: ["Editor.html"] },
    { id: "b-share", title: "Sending", files: ["Share.html", "Empty.html"] },
  ]);
  const load = () => ({ ...read(cfgFile), __dir: dir, __file: cfgFile });
  for (const [board, list] of [
    ["Editor.html", FEATURES.slice(0, 11)],
    ["Share.html", [FEATURES[11]]],
  ])
    for (const f of list)
      B.bindRule(load(), board, { text: `${f.name}.` }, [idOf(f.name)]);
  B.build(load());
  const dist = path.join(dir, "dist");
  // What the app check writes beside the bindings, for the features it looked for.
  const by = Object.fromEntries(
    FEATURES.map((f) => [idOf(f.name), f.app || { s: "none" }]),
  );
  fs.appendFileSync(
    path.join(dist, "data", "feature-bind.js"),
    `\nwindow.FEATURE_BIND.app = ${JSON.stringify({ by })};\n`,
  );
  return dist;
}

before(async () => {
  if (!CHROME) return;
  srv = await serve(fixture());
  browser = await launch(CHROME);
});
after(async () => {
  await browser?.close();
  srv?.close();
  for (const root of roots) fs.rmSync(root, { recursive: true, force: true });
});

async function until(read, timeout = 8000) {
  for (const end = Date.now() + timeout; ; ) {
    const value = await read();
    if (value || Date.now() > end) return value;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

let loads = 0;
/** Opens a tab afresh in a window of the given width, with nothing remembered from an earlier visit. */
async function open(tab, width = 1440, ready = "main", at = srv) {
  await browser.viewport(width, 900);
  await browser.goto(`${at.url}/index.html?l=${++loads}#${tab}`);
  await browser.eval("localStorage.clear()");
  await browser.goto(`${at.url}/index.html?l=${++loads}#${tab}`);
  assert.ok(
    await until(() =>
      browser.eval(`!!document.querySelector(${JSON.stringify(ready)})`),
    ),
    `${tab} is drawn`,
  );
}

const tabTest = (name, body) =>
  test(name, { skip, timeout: 60000 }, async () => {
    browser.errors.length = 0;
    await body();
    assert.deepEqual(
      browser.errors.filter((e) => !/ResizeObserver/.test(e)),
      [],
      "no errors in the page",
    );
  });

tabTest(
  "Roadmap: every phase has a column of the same width, and no card is wider than its column",
  async () => {
    for (const width of [1440, 1100, 760, 390, 320]) {
      await open("roadmap", width, "#rm .rc");
      const seen = await browser.eval(`(() => {
        const box = (e) => e.getBoundingClientRect();
        const cols = [...document.querySelectorAll('#rm .col')];
        const over = [];
        for (const col of cols)
          for (const e of col.querySelectorAll('.rc, .rc *'))
            if (box(e).right > box(col).right + 0.5) over.push(e.className || e.tagName);
        const board = box(document.querySelector('#rm').parentElement);
        return {
          over,
          widths: cols.map((c) => Math.round(box(c).width)),
          free: Math.round(board.right - Math.max(...cols.map((c) => box(c).right))),
          sideways: document.documentElement.scrollWidth - innerWidth,
        };
      })()`);
      assert.deepEqual(seen.over, [], `nothing sticks out at ${width} px`);
      assert.equal(new Set(seen.widths).size, 1, `alike at ${width} px`);
      assert.ok(
        seen.free < 4,
        `the columns take the whole width at ${width} px: ${seen.free} px left`,
      );
      assert.ok(seen.sideways <= 0, `the page fits at ${width} px`);
    }
  },
);

const cardsIn = (phase) =>
  browser.eval(
    `[...document.querySelectorAll('#rm [data-phase-id="${phase}"] .rc .rname')].map((e) => e.textContent)`,
  );

tabTest(
  "Roadmap: what is left comes first, and what the app has waits behind one button",
  async () => {
    await open("roadmap", 1440, "#rm .rc");
    const left = [
      LONG,
      "Export to a sheet",
      "Share by link",
      "Version history",
    ];
    assert.deepEqual(
      (await cardsIn("P0")).sort(),
      left,
      "words found in the code are no proof, so those cards stay",
    );
    const head = (phase) =>
      browser.eval(
        `document.querySelector('#rm [data-phase-id="${phase}"] .colh').textContent`,
      );
    assert.match(await head("P0"), /10 of 14 built/);
    assert.match(await head("P1"), /0 of 2 built/);
    assert.equal((await cardsIn("P1")).length, 2);
    const fold = `document.querySelector('#rm [data-fkey="rb:P0"]')`;
    assert.deepEqual(
      await browser.eval(
        `[${fold}.textContent, ${fold}.getAttribute('aria-expanded')]`,
      ),
      ["10 built", "false"],
    );
    await browser.eval(`${fold}.click()`);
    assert.ok(await until(async () => (await cardsIn("P0")).length === 14));
    assert.equal(
      await browser.eval(`${fold}.getAttribute('aria-expanded')`),
      "true",
    );
    await browser.eval(`${fold}.click()`);
    assert.ok(await until(async () => (await cardsIn("P0")).length === 4));

    // A search looks through all of them: nothing it finds stays behind the button.
    await browser.eval(
      `(q => { q.value = 'Finished part 3'; q.dispatchEvent(new Event('input', { bubbles: true })); })(document.getElementById('q'))`,
    );
    assert.ok(
      await until(async () =>
        (await cardsIn("P0")).includes("Finished part 3 of the editor"),
      ),
      "a card the search finds is shown",
    );
  },
);

tabTest(
  "Roadmap: a card names a platform only once somebody checked it there",
  async () => {
    await open("roadmap", 1440, "#rm .rc");
    assert.equal(
      await browser.eval("document.querySelectorAll('#rm .plat').length"),
      0,
    );
  },
);

tabTest(
  "Flows: a step names the phase of its features, and says which of them the app lacks",
  async () => {
    await open("fl-share", 1440, "#flowDetail .fchip");
    assert.deepEqual(
      await browser.eval(
        "[...document.querySelectorAll('#flowDetail .fchip')].map((e) => e.innerText.replace(/\\s+/g, ' ').trim())",
      ),
      [
        "Finished part 1 of the editor P0",
        `${LONG} P0 · Found in the code`,
        "Share by link P0 · Not built",
        "Export to a sheet P0 · Partly built",
      ],
    );
    const cards = await browser.eval(
      "[...document.querySelectorAll('#flowList .fl-item')].map((e) => e.innerText)",
    );
    assert.match(cards[0], /1 of 4 features built/);
    assert.match(cards[1], /1 of 1 features? built/);
    assert.ok(
      cards.every((text) => !text.includes("A person who writes")),
      "one person for every flow is said once, above the open flow",
    );
    assert.match(
      await browser.eval("document.getElementById('flowDetail').innerText"),
      /a person who writes on a phone/i,
    );
  },
);

tabTest(
  "Flows on a phone: a chosen flow comes into view, the list is one press away, and nothing runs off the side",
  async () => {
    for (const width of [390, 320]) {
      await open("flows", width, "#flowDetail .fchip");
      assert.ok(
        await browser.eval(
          "document.documentElement.scrollWidth <= innerWidth",
        ),
        `the page fits at ${width} px`,
      );
      const top = () =>
        browser.eval(
          "Math.round(document.querySelector('#flowDetail h2').getBoundingClientRect().top)",
        );
      assert.ok((await top()) > 900, "the flow is far below the list");
      await browser.eval(
        "document.querySelector('[data-fkey=\"fl:fl-more-2\"]').click()",
      );
      assert.ok(
        await until(async () => {
          const at = await top();
          return at > 100 && at < 300;
        }),
        `the chosen flow is in view at ${width} px`,
      );
      await browser.eval(
        "document.querySelector('[data-fkey=\"fl-all\"]').click()",
      );
      assert.ok(
        await until(() =>
          browser.eval(
            "(() => { const r = document.querySelector('.fl-item[aria-current]').getBoundingClientRect(); return r.top > 0 && r.bottom < innerHeight && document.activeElement.dataset.fkey === 'fl:fl-more-2'; })()",
          ),
        ),
        "back at the flow in the list",
      );
    }
    await open("flows", 1440, "#flowDetail .fchip");
    assert.equal(
      await browser.eval(
        "document.querySelector('[data-fkey=\"fl-all\"]').offsetHeight",
      ),
      0,
      "beside the list there is no need for a way back",
    );
  },
);

const cardIds = (list) =>
  browser.eval(
    `[...document.querySelectorAll('#${list} .dcard')].map((e) => e.id)`,
  );

tabTest(
  "Decisions: what waits comes first, most awaited on top, and what is settled is folded away",
  async () => {
    await open("decisions", 1440, "#decList .dcard");
    assert.deepEqual(await cardIds("decList"), ["d-q-large", "d-q-small"]);
    assert.deepEqual(await cardIds("confList"), []);
    const fold = (kind) => `document.querySelector('[data-fkey="dd:${kind}"]')`;
    assert.deepEqual(
      await browser.eval(
        `[${fold("dec")}.textContent, ${fold("dec")}.getAttribute('aria-expanded'), ${fold("conf")}.textContent]`,
      ),
      ["1 settled", "false", "1 settled"],
    );
    await browser.eval(`${fold("dec")}.click()`);
    assert.ok(
      await until(
        async () =>
          (await cardIds("decList")).join() ===
          "d-q-large,d-q-small,d-q-settled",
      ),
    );

    // The numbers on top lead down the page in its own order, and the record of past calls comes last.
    const order = await browser.eval(`(() => {
      const tiles = [...document.querySelectorAll('#dtiles .kpi .k')].map((e) => e.textContent);
      const parts = [...document.querySelectorAll('#v-decisions .dsec')].filter((e) => !e.hidden).map((e) => e.id);
      return { tiles, parts };
    })()`);
    assert.deepEqual(order.tiles, [
      "Open questions",
      "Open conflicts",
      "Suggestions to triage",
    ]);
    assert.deepEqual(order.parts, [
      "sec-decisions",
      "sec-conflicts",
      "sec-suggestions",
      "sec-activity",
    ]);
  },
);

tabTest(
  "Decisions: a link to a settled question unfolds it, and that nothing can be recorded is said once",
  async () => {
    await open("f-version-history", 1440, "#drawer .dr-tabs");
    const link = `[...document.querySelectorAll('#drawer button')].find((b) => b.textContent.includes('Do drafts keep their history?'))`;
    if (!(await browser.eval(`!!${link}`)))
      await browser.eval(
        `[...document.querySelectorAll('#drawer .dr-tabs button')].at(-1).click()`,
      );
    assert.ok(
      await until(() => browser.eval(`!!${link}`)),
      "the question is linked",
    );
    await browser.eval(`${link}.click()`);
    assert.ok(
      await until(() =>
        browser.eval(
          "(() => { const r = document.getElementById('d-q-settled')?.getBoundingClientRect(); return !!r && r.top > 0 && r.top < innerHeight; })()",
        ),
      ),
      "the settled question is in view",
    );
    assert.equal(
      await browser.eval(
        "[...document.querySelectorAll('#v-decisions .ro-note')].filter((e) => e.offsetHeight).length",
      ),
      1,
    );
  },
);

tabTest(
  "Decisions on a phone: a suggestion is read from top to bottom, not sideways",
  async () => {
    for (const width of [390, 320]) {
      await open("decisions", width, "#sugTable tbody tr");
      const seen = await browser.eval(`(() => {
        const row = document.querySelector('#sugTable tbody tr');
        return {
          page: document.documentElement.scrollWidth <= innerWidth,
          table: [...row.querySelectorAll('td *')].every((e) => e.getBoundingClientRect().right <= innerWidth),
        };
      })()`);
      assert.ok(seen.page, `the page fits at ${width} px`);
      assert.ok(seen.table, `the row fits at ${width} px`);
    }
  },
);

tabTest(
  "Decisions: the three answers to a suggestion stand in one line, in both languages",
  async () => {
    const russian = await serve(fixture("ru"));
    try {
      for (const at of [srv, russian]) {
        await open("decisions", 1440, "#sugTable .seg", at);
        const said = await browser.eval(
          "document.querySelector('#sugTable .seg').innerText.replace(/\\s+/g, ' ')",
        );
        assert.equal(said.includes("Accept"), at === srv, said);
        assert.ok(
          await browser.eval(`(() => {
            const seg = document.querySelector('#sugTable .seg');
            const cell = seg.closest('td').getBoundingClientRect();
            const tops = new Set([...seg.children].map((e) => e.offsetTop));
            return tops.size === 1 && seg.getBoundingClientRect().right <= cell.right;
          })()`),
          said,
        );
      }
    } finally {
      russian.close?.();
    }
  },
);

tabTest(
  "Boards: a board that names its files counts what is bound on them, and its number leads to those features",
  async () => {
    await open("boards", 1440, "#boardTable tbody tr");
    assert.deepEqual(
      await browser.eval(`[...document.querySelectorAll('#boardTable tbody tr')].map((row) => [
        row.querySelector('.tt').textContent,
        row.cells[3].innerText.trim(),
        row.cells[4].innerText.trim(),
      ])`),
      [
        ["Writing", "11", "11 bound"],
        ["Sending", "1", "1 bound"],
      ],
    );
    await browser.eval(
      "document.querySelector('#boardTable tbody .linkbtn').click()",
    );
    assert.ok(
      await until(() =>
        browser.eval(
          "document.querySelectorAll('#v-work .ft tr.fr').length === 11",
        ),
      ),
      "the eleven features of the board",
    );
  },
);

tabTest(
  "Boards: a screen takes one line, and the ones without features wait behind one button",
  async () => {
    await open("boards", 1440, "#covTable tbody tr");
    const rows = () =>
      browser.eval(`[...document.querySelectorAll('#covTable tbody tr')].map((row) => ({
        text: row.innerText.replace(/\\s+/g, ' ').trim(),
        height: row.offsetHeight,
      }))`);
    const [editor, share, rest, ...more] = await rows();
    assert.match(editor.text, /^Editor .*11 features/);
    assert.match(share.text, /^Share .*Share by link/);
    assert.match(rest.text, /^1 screen without features$/);
    assert.equal(more.length, 0);
    assert.ok(editor.height < 80, `one line, not ${editor.height} px`);

    await browser.eval(
      "document.querySelector('#covTable tr:first-child summary').click()",
    );
    assert.equal(
      await browser.eval(
        "[...document.querySelectorAll('#covTable tr:first-child .fchip')].filter((e) => e.offsetHeight >= 24).length",
      ),
      11,
      "every feature is there, large enough to press",
    );
    await browser.eval(
      "document.querySelector('[data-fkey=\"cov:rest\"]').click()",
    );
    assert.ok(
      await until(async () =>
        (await rows()).some((x) => /^Empty /.test(x.text)),
      ),
    );
  },
);

tabTest("Boards on a phone: nothing is read sideways", async () => {
  for (const width of [390, 320]) {
    await open("boards", width, "#covTable tbody tr");
    assert.deepEqual(
      await browser.eval(`['covTable', 'boardTable'].filter((id) => {
        const table = document.getElementById(id);
        return [table, ...table.querySelectorAll('td, td *')].some((e) => e.getBoundingClientRect().right > innerWidth);
      })`),
      [],
      `at ${width} px`,
    );
  }
});

tabTest(
  "Reference: the map explains its own phases and marks, and says what it was made from",
  async () => {
    for (const width of [1440, 390, 320]) {
      await open("reference", width, "#v-map h2");
      const said = await browser.eval(`(() => {
        const part = document.getElementById('v-map');
        return {
          parts: Object.fromEntries([...part.querySelectorAll('.prose-sec')].map((sec) => [
            sec.querySelector('h2').textContent,
            [...sec.querySelectorAll('.srcs > div')].map((row) => row.innerText.replace(/\\s+/g, ' ').trim()),
          ])),
          fits: document.documentElement.scrollWidth <= innerWidth,
          own: !document.getElementById('v-product').hidden,
        };
      })()`);
      assert.ok(said.fits, `the page fits at ${width} px`);
      assert.ok(said.own, "what the project wrote stands above");
      assert.deepEqual(said.parts.Phases, [
        "P0 · now Measurements and what exists · 14 features",
        "P1 Working together · 2 features",
      ]);
      assert.ok(
        said.parts["In the app"].includes(
          "Built Seen in the running app, or confirmed by reading its code · 10 features",
        ),
        said.parts["In the app"].join("\\n"),
      );
      assert.match(said.parts.Design.join("\n"), / · 16 features$/);
      assert.ok(said.parts.Rules.includes("A note is never lost"));
      assert.match(said.parts["Made from"].join("\\n"), /16 features/);
    }
    await open("boards", 1440, "#covTable tbody tr");
    assert.equal(
      await browser.eval("document.getElementById('v-map').hidden"),
      true,
    );
  },
);

tabTest(
  "The header keeps the tab you are on in view, and stays two rows on a phone",
  async () => {
    for (const width of [1440, 390, 320])
      for (const tab of ["features", "decisions", "boards", "reference"]) {
        await open(
          tab,
          width,
          `#nav a[data-view="${tab}"][aria-current="page"]`,
        );
        const seen = await browser.eval(`(() => {
          const nav = document.getElementById('nav').getBoundingClientRect();
          const tab = document.querySelector('#nav a[aria-current="page"]').getBoundingClientRect();
          const middle = (n) => { const r = document.querySelector(n).getBoundingClientRect(); return (r.top + r.bottom) / 2; };
          return {
            whole: tab.left >= nav.left - 1 && tab.right <= nav.right + 1,
            rows: new Set(['.brand', '.search', '#sync', '#nav'].map((n) => Math.round(middle(n) / 20))).size,
            scrolled: scrollY,
          };
        })()`);
        assert.ok(seen.whole, `${tab} is whole in the header at ${width} px`);
        assert.ok(seen.rows <= (width < 881 ? 2 : 1), `${width}: ${seen.rows}`);
        assert.equal(seen.scrolled, 0);
      }
  },
);
