import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import path from "node:path";
import { createServer } from "vite";
import { developmentFixture } from "../../packages/fixtures/development.mjs";
import { markVariant } from "../lib/heal.mjs";
import { loadConfig } from "../lib/project.mjs";
import { findChrome, launch } from "../cdp.mjs";

const chrome = findChrome();

async function until(read, timeout = 12000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const value = await read();
    if (value) return value;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  return null;
}

async function withPreview(
  scenario,
  check,
  {
    hostMode,
    variantChoices = false,
    language,
    referenceHtml,
    suggestions,
    decisions,
    conflicts,
    features,
  } = {},
) {
  const fixture = developmentFixture(scenario);
  for (const [kind, items] of [
    ["suggestions", suggestions],
    ["decisions", decisions],
    ["conflicts", conflicts],
  ]) {
    if (!items) continue;
    const config = JSON.parse(fs.readFileSync(fixture.configFile, "utf8"));
    const planDir = path.resolve(path.dirname(fixture.configFile), config.plan);
    const file = path.join(planDir, `${kind}.json`);
    const existing = fs.existsSync(file)
      ? JSON.parse(fs.readFileSync(file, "utf8"))
      : [];
    fs.writeFileSync(file, JSON.stringify([...existing, ...items], null, 2));
  }
  if (features) {
    const config = JSON.parse(fs.readFileSync(fixture.configFile, "utf8"));
    const file = path.resolve(
      path.dirname(fixture.configFile),
      config.features.file,
    );
    const rows = JSON.parse(fs.readFileSync(file, "utf8"));
    fs.writeFileSync(file, JSON.stringify([...rows, ...features], null, 2));
  }
  if (variantChoices) {
    const config = loadConfig(fixture.configFile);
    markVariant(config, "report-export", {
      board: "Summary.html",
      variant: "summary",
      title: "Summary",
    });
    markVariant(config, "report-export", {
      board: "Archive.html",
      variant: "archive",
      title: "Archive",
    });
  }
  if (referenceHtml !== undefined) {
    const config = JSON.parse(fs.readFileSync(fixture.configFile, "utf8"));
    const referenceFile = path.resolve(
      path.dirname(fixture.configFile),
      config.reference ?? "product/reference.html",
    );
    if (referenceHtml === null) {
      fs.rmSync(referenceFile, { force: true });
    } else {
      fs.mkdirSync(path.dirname(referenceFile), { recursive: true });
      fs.writeFileSync(referenceFile, referenceHtml);
    }
  }
  if (language) {
    const config = JSON.parse(fs.readFileSync(fixture.configFile, "utf8"));
    const projectFile = path.resolve(
      path.dirname(fixture.configFile),
      config.project,
    );
    const project = JSON.parse(fs.readFileSync(projectFile, "utf8"));
    project.language = language;
    fs.writeFileSync(projectFile, JSON.stringify(project, null, 2));
    if (scenario === "conflicting-designs" && language === "ru") {
      const planDir = path.resolve(
        path.dirname(fixture.configFile),
        config.plan,
      );
      const boardsFile = path.join(planDir, "boards.json");
      const linksFile = path.join(planDir, "links.json");
      const boards = JSON.parse(fs.readFileSync(boardsFile, "utf8"));
      boards.push({
        id: "unbound-board",
        title: "Unbound board",
        canvas: "unbound",
        url: "external-board",
      });
      fs.writeFileSync(boardsFile, JSON.stringify(boards, null, 2));
      const links = JSON.parse(fs.readFileSync(linksFile, "utf8"));
      links["external-board"] = "https://example.test/unbound";
      fs.writeFileSync(linksFile, JSON.stringify(links, null, 2));
    }
  }
  const originalConfig = process.env.FEATURE_MAP_DEV_CONFIG;
  const originalMode = process.env.FEATURE_MAP_DEV_HOST_MODE;
  let server;
  let page;
  try {
    process.env.FEATURE_MAP_DEV_CONFIG = fixture.configFile;
    if (hostMode) process.env.FEATURE_MAP_DEV_HOST_MODE = hostMode;
    else delete process.env.FEATURE_MAP_DEV_HOST_MODE;
    server = await createServer({
      configFile: path.resolve("apps/panel/vite.config.ts"),
      logLevel: "silent",
      server: { host: "127.0.0.1", port: 0 },
    });
    await server.listen();
    page = await launch(chrome);
    const port = server.httpServer.address().port;
    await check(page, `http://127.0.0.1:${port}/legacy/index.html#table`);
  } finally {
    if (page) await page.close();
    if (server) await server.close();
    if (originalConfig === undefined) delete process.env.FEATURE_MAP_DEV_CONFIG;
    else process.env.FEATURE_MAP_DEV_CONFIG = originalConfig;
    if (originalMode === undefined)
      delete process.env.FEATURE_MAP_DEV_HOST_MODE;
    else process.env.FEATURE_MAP_DEV_HOST_MODE = originalMode;
    fixture.dispose();
  }
}

test(
  "Facets mount on React by default in the dev preview",
  { skip: !chrome, timeout: 30000 },
  async () => {
    await withPreview("conflicting-designs", async (page, url) => {
      await page.goto(url);
      const rendered = await until(() =>
        page.eval(`(() => {
          const groups = document.querySelectorAll("#facets .facet").length;
          if (!groups) return null;
          return {
            mount: typeof window.FeatureMapIslands?.mountFeatureFacets,
            groups,
            options: document.querySelectorAll("#facets .fc input").length,
          };
        })()`),
      );
      assert.ok(rendered, "the React facet groups render");
      assert.equal(rendered.mount, "function");
      assert.ok(rendered.groups > 0);
      assert.ok(rendered.options > 0);
    });
  },
);

test(
  "React facets preserve legacy filtering, collapsing and focus behavior",
  { skip: !chrome, timeout: 60000 },
  async () => {
    const readSnapshot = (page) =>
      page.eval(`(() => ({
        groups: [...document.querySelectorAll("#facets .facet")].map(group => {
          const heading = group.querySelector(".fh-btn");
          return {
            id: heading.id,
            expanded: heading.getAttribute("aria-expanded"),
            selectedCount: group.querySelector(".fh-n")?.textContent ?? "",
            options: [...group.querySelectorAll("label.fc")].map(label => ({
              key: label.querySelector("input")?.dataset.fkey,
              checked: label.querySelector("input")?.checked,
              className: label.className,
              title: label.getAttribute("title"),
              label: label.querySelector(".lab")?.textContent,
              dotClass: label.querySelector(".lab .st")?.className ?? null,
              count: label.querySelector(".n")?.textContent,
            })),
          };
        }),
        active: [...document.querySelectorAll("#active .achip")].map(chip => chip.textContent.trim()),
        rows: [...document.querySelectorAll("#listView tr.fr")].map(row => row.dataset.id),
      }))()`);

    const exerciseFacets = async (page) => {
      const initial = await readSnapshot(page);
      const selection = await page.eval(`(() => {
        const label = [...document.querySelectorAll("#facets label.fc")].find(item => {
          const input = item.querySelector("input");
          return input && !input.checked && Number(item.querySelector(".n")?.textContent) > 0;
        });
        if (!label) return null;
        const input = label.querySelector("input");
        const key = input.dataset.fkey;
        input.focus();
        input.click();
        return {
          key,
          checked: document.querySelector('#facets input[data-fkey="' + key + '"]')?.checked,
          focused: document.activeElement?.dataset?.fkey,
        };
      })()`);
      assert.ok(
        selection,
        "a facet option with matching features is available",
      );
      assert.equal(selection.checked, true);
      assert.equal(selection.focused, selection.key);
      const filtered = await readSnapshot(page);
      assert.ok(
        filtered.active.length > 0,
        "the selected facet appears in active filters",
      );
      assert.ok(
        filtered.rows.length > 0,
        "matching feature rows remain visible",
      );

      const collapse = await page.eval(`(() => {
        const button = document.querySelector('#facets [data-fkey="fh:phase"]');
        if (!button || button.getAttribute("aria-expanded") !== "true") return null;
        button.focus();
        button.click();
        const updated = document.querySelector('#facets [data-fkey="fh:phase"]');
        return {
          expanded: updated?.getAttribute("aria-expanded"),
          focused: document.activeElement?.dataset?.fkey,
        };
      })()`);
      assert.ok(collapse, "the Phase group starts expanded");
      assert.equal(collapse.expanded, "false");
      assert.equal(collapse.focused, "fh:phase");
      return {
        initial,
        filtered,
        collapsed: await readSnapshot(page),
      };
    };

    await withPreview("conflicting-designs", async (page, url) => {
      await page.goto(url);
      const ready = await until(() =>
        page.eval(`typeof window.FeatureMapIslands?.mountFeatureFacets === "function" &&
          document.querySelectorAll("#facets .facet").length > 0`),
      );
      assert.ok(ready, "the React facet island mounts");
      const react = await exerciseFacets(page);
      assert.ok(react.initial.groups.length > 0);
      assert.ok(react.filtered.active.length > 0);
      assert.equal(
        react.collapsed.groups.find((g) => g.id === "fh-phase")?.expanded,
        "false",
      );
      assert.deepEqual(page.errors, []);
    });
  },
);

test(
  "React queue preserves legacy ordering, drag, removal and navigation behavior",
  { skip: !chrome, timeout: 30000 },
  async () => {
    const exerciseQueue = async (page, url, react) => {
      await page.goto(url.replace(/#.*$/, "#graph"));
      assert.ok(
        await until(() =>
          page.eval(`window.FeatureMapPanel?.pm?.canWrite === true &&
            !!window.__featureMapDevHost && !!document.querySelector(".g-q-empty")`),
        ),
        "the writable graph and empty queue are ready",
      );
      if (react) {
        assert.ok(
          await until(() =>
            page.eval(`typeof window.FeatureMapIslands?.mountFeatureQueue === "function" &&
              !!document.querySelector(".g-q[data-react-feature-queue]")`),
          ),
          "the React queue island mounts",
        );
        await page.eval(`(() => {
          const unmount = window.FeatureMapIslands.unmountIsland;
          window.__queueUnmounts = 0;
          window.FeatureMapIslands.unmountIsland = host => {
            if (host?.matches?.(".g-q")) window.__queueUnmounts++;
            return unmount(host);
          };
        })()`);
      }

      const empty = await page.eval(
        'document.querySelector(".g-q-empty")?.textContent.trim() ?? null',
      );
      await page.eval(`window.__featureMapDevHost.push("pmFeatures", {
        "report-export": { rank: 1 },
        breadcrumbs: { rank: 2 }
      })`);

      const readItems = () =>
        page.eval(`(() => [...document.querySelectorAll(".g-q li")].map(li => ({
          id: li.dataset.id,
          position: li.querySelector(".pos")?.textContent,
          condition: li.querySelector(".g-sw")?.className,
          label: li.querySelector(".nm")?.textContent.trim(),
          key: li.querySelector(".nm")?.dataset.fkey,
          draggable: li.getAttribute("draggable"),
          upDisabled: li.querySelector('[aria-label^="Up:"]')?.disabled,
          downDisabled: li.querySelector('[aria-label^="Down:"]')?.disabled
        })))()`);
      const initial = await until(() =>
        readItems().then((items) => (items.length === 2 ? items : null)),
      );
      assert.deepEqual(
        initial?.map((item) => item.id),
        ["report-export", "breadcrumbs"],
        "the saved ranks define the initial queue order",
      );

      await page.eval(
        'document.querySelector(\'.g-q li[data-id="breadcrumbs"] [aria-label="Up: Workspace navigation"]\').click()',
      );
      const moved = await until(() =>
        readItems().then((items) =>
          items[0]?.id === "breadcrumbs" ? items : null,
        ),
      );
      assert.ok(moved, "the Up action moves the feature one position");

      await page.eval(`(async () => {
        const source = document.querySelector('.g-q li[data-id="report-export"]');
        const target = document.querySelector('.g-q li[data-id="breadcrumbs"]');
        const dataTransfer = new DataTransfer();
        source.dispatchEvent(new DragEvent("dragstart", { bubbles: true, dataTransfer }));
        await new Promise(requestAnimationFrame);
        target.dispatchEvent(new DragEvent("dragover", { bubbles: true, cancelable: true, dataTransfer }));
        target.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer }));
        source.dispatchEvent(new DragEvent("dragend", { bubbles: true, dataTransfer }));
      })()`);
      const dragged = await until(() =>
        readItems().then((items) =>
          items[0]?.id === "report-export" ? items : null,
        ),
      );
      assert.ok(
        dragged,
        "dragging a feature before another reorders the queue",
      );

      await page.eval(
        'document.querySelector(\'.g-q li[data-id="report-export"] [aria-label="Take out of your queue: Export report"]\').click()',
      );
      const removed = await until(() =>
        readItems().then((items) =>
          items.length === 1 && items[0]?.id === "breadcrumbs" ? items : null,
        ),
      );
      assert.ok(removed, "the remove action takes a feature out of the queue");

      await page.eval(
        "document.querySelector('.g-q [data-fkey=\"q:breadcrumbs\"]').click()",
      );
      const opened = await until(() =>
        page.eval(`(() => {
          const peek = document.querySelector(".g-peek");
          return window.FeatureMapPanel?.state?.sel === "breadcrumbs" && peek
            ? { selected: window.FeatureMapPanel.state.sel, peek: peek.dataset.id,
                queueHosts: document.querySelectorAll(".g-q").length }
            : null;
        })()`),
      );
      assert.deepEqual(opened, {
        selected: "breadcrumbs",
        peek: "breadcrumbs",
        queueHosts: 1,
      });
      return {
        empty,
        initial,
        moved: moved.map((item) => item.id),
        dragged: dragged.map((item) => item.id),
        removed: removed.map((item) => item.id),
        opened,
        unmounts: react ? await page.eval("window.__queueUnmounts") : null,
      };
    };

    let react;
    await withPreview(
      "conflicting-designs",
      async (page, url) => {
        react = await exerciseQueue(page, url, true);
      },
      { hostMode: "concurrent-modification" },
    );

    assert.match(react.empty, /Nothing here yet/);
    assert.deepEqual(
      react.initial.map((item) => item.id),
      ["report-export", "breadcrumbs"],
    );
    assert.deepEqual(react.moved, ["breadcrumbs", "report-export"]);
    assert.deepEqual(react.dragged, ["report-export", "breadcrumbs"]);
    assert.deepEqual(react.removed, ["breadcrumbs"]);
    assert.ok(
      react.unmounts >= 3,
      "queue roots unmount before graph rerenders",
    );
  },
);

test(
  "React queue keeps reorder controls non-writing and disables dragging without edit access",
  { skip: !chrome, timeout: 30000 },
  async () => {
    await withPreview(
      "conflicting-designs",
      async (page, url) => {
        await page.goto(url.replace(/#.*$/, "#graph"));
        assert.ok(
          await until(() =>
            page.eval(`window.FeatureMapPanel?.pm?.canWrite === false &&
              !!window.__featureMapDevHost &&
              typeof window.FeatureMapIslands?.mountFeatureQueue === "function"`),
          ),
          "the read-only graph and React queue are ready",
        );
        await page.eval(`window.__featureMapDevHost.push("pmFeatures", {
          "report-export": { rank: 1 },
          breadcrumbs: { rank: 2 }
        })`);
        const before = await until(() =>
          page.eval(`(() => {
            const items = [...document.querySelectorAll(".g-q li")];
            return items.length === 2 ? {
              ids: items.map(item => item.dataset.id),
              draggable: items.map(item => item.getAttribute("draggable"))
            } : null;
          })()`),
        );
        assert.deepEqual(before, {
          ids: ["report-export", "breadcrumbs"],
          draggable: [null, null],
        });
        const writesBefore = await page.eval(
          "window.__featureMapDevHost.writes.length",
        );

        await page.eval(
          'document.querySelector(\'.g-q li[data-id="breadcrumbs"] [aria-label="Up: Workspace navigation"]\').click()',
        );
        await page.eval(
          'document.querySelector(\'.g-q li[data-id="report-export"] [aria-label="Take out of your queue: Export report"]\').click()',
        );
        assert.deepEqual(
          await page.eval(
            '[...document.querySelectorAll(".g-q li")].map(item => item.dataset.id)',
          ),
          before.ids,
        );
        assert.equal(
          await page.eval("window.__featureMapDevHost.writes.length"),
          writesBefore,
        );
        assert.deepEqual(page.errors, []);
      },
      { hostMode: "read-only" },
    );
  },
);

test(
  "Feature Table mounts on React by default in the dev preview",
  { skip: !chrome, timeout: 30000 },
  async () => {
    await withPreview("early", async (page, url) => {
      await page.goto(url);
      const ready = await until(() =>
        page.eval(
          '!!window.FeatureMapPanel && document.querySelectorAll("#ft tbody[data-react-feature-table] tr.fr").length > 0',
        ),
      );
      assert.ok(ready, "the default React feature table renders");
      const renderer = await page.eval(`({
        mount: typeof window.FeatureMapIslands?.mountFeatureTable,
        reactBody: !!document.querySelector("#ft tbody[data-react-feature-table]"),
        rows: document.querySelectorAll("#ft tbody tr.fr").length,
      })`);
      assert.equal(renderer.mount, "function");
      assert.equal(renderer.reactBody, true);
      assert.ok(renderer.rows > 0);
    });
  },
);

test(
  "React table copy menu delegates TSV and Markdown export",
  { skip: !chrome, timeout: 30000 },
  async () => {
    await withPreview("conflicting-designs", async (page, url) => {
      await page.goto(url);
      const mounted = await until(() =>
        page.eval(`(() => {
            const host = document.querySelector("#copyMenu [data-react-copy-menu-host]");
            return typeof window.FeatureMapIslands?.mountFeatureTableCopyMenu === "function" &&
              host && !host.hidden &&
              !!host.querySelector('[data-copy-format="tsv"]') &&
              !!host.querySelector('[data-copy-format="md"]');
          })()`),
      );
      assert.ok(
        mounted,
        "React renders the copy options beside the menu summary",
      );

      await page.eval(`(() => {
          window.__copiedText = "";
          Object.defineProperty(navigator, "clipboard", {
            configurable: true,
            value: { writeText: async (text) => { window.__copiedText = text; } },
          });
          document.querySelector("#copyMenu summary").click();
          document.querySelector('#copyMenu [data-copy-format="tsv"]').click();
        })()`);
      const copied = await until(() =>
        page.eval("window.__copiedText || null"),
      );
      assert.ok(copied?.startsWith("Feature\tArea\tPhase"));
      assert.equal(
        await page.eval('document.getElementById("copyMenu").open'),
        false,
        "copying closes the native details menu",
      );

      await page.eval(`(() => {
          window.__copiedText = "";
          document.querySelector("#copyMenu summary").click();
          document.querySelector('#copyMenu [data-copy-format="md"]').click();
        })()`);
      const markdownCopy = await until(() =>
        page.eval("window.__copiedText || null"),
      );
      assert.ok(markdownCopy?.startsWith("| Feature | Area | Phase |"));
      assert.equal(
        await page.eval('document.getElementById("copyMenu").open'),
        false,
        "Markdown copy also closes the native details menu",
      );
      assert.deepEqual(page.errors, []);
    });
  },
);

test(
  "React news island mounts the feed and delegates actions",
  { skip: !chrome, timeout: 30000 },
  async () => {
    await withPreview("conflicting-designs", async (page, url) => {
      await page.goto(url);
      assert.ok(
        await until(() =>
          page.eval(
            'typeof window.FeatureMapIslands?.mountFeatureNews === "function"',
          ),
        ),
        "the opt-in preview exposes the news island",
      );
      const mounted = await page.eval(`(() => {
          const host = document.createElement("div");
          document.body.append(host);
          const actions = [];
          const cleanup = window.FeatureMapIslands.mountFeatureNews(host, {
            title: "New since your last visit",
            seenAt: "15 Dec",
            summary: "1 feature changed",
            featureCount: 1,
            features: [{ id: "report-export", name: "Export report", what: "edited", when: "15 Dec" }],
            calls: [],
            showFeatures: false,
            showFeaturesLabel: "Show these features",
            markSeenLabel: "Mark as seen",
            whatChangedLabel: "What changed",
            moreFeaturesLabel: "More features",
            onOpenFeature: (id) => actions.push(["open", id]),
            onShowFeatures: () => actions.push(["show"]),
            onMarkSeen: () => actions.push(["seen"]),
          });
          window.__newsIslandTest = { host, actions, cleanup };
          return { text: host.textContent };
        })()`);
      assert.match(mounted.text, /New since your last visit/);
      assert.match(mounted.text, /Export report/);
      await page.eval(`(() => {
          const { host } = window.__newsIslandTest;
          host.querySelector(".news-more summary").click();
          host.querySelector(".news-more li button").click();
          host.querySelector('[data-fkey="news-show"]').click();
          host.querySelector('[data-fkey="news-seen"]').click();
        })()`);
      assert.deepEqual(await page.eval("window.__newsIslandTest.actions"), [
        ["open", "report-export"],
        ["show"],
        ["seen"],
      ]);
      await page.eval("window.__newsIslandTest.cleanup()");
      assert.equal(
        await page.eval("window.__newsIslandTest.host.childElementCount"),
        0,
        "unmounting clears the React feed",
      );
      assert.deepEqual(page.errors, []);
    });
  },
);

test(
  "React topbar owns search interactions and hash-based navigation",
  { skip: !chrome, timeout: 30000 },
  async () => {
    await withPreview("conflicting-designs", async (page, url) => {
      await page.goto(url);
      const mounted = await until(() =>
        page.eval(`(() => {
            const root = document.querySelector("header.top [data-react-panel-topbar]");
            const search = document.getElementById("q");
            return root && search ? {
              current: document.querySelector('#nav a[aria-current="page"]')?.dataset.view,
              searchPlaceholder: search.placeholder,
              featureBadge: !!document.getElementById("nb-features"),
              decisionBadge: !!document.getElementById("nb-decisions"),
            } : null;
          })()`),
      );
      assert.ok(mounted, "the React topbar mounts before legacy listeners");
      assert.equal(mounted.current, "features");
      assert.equal(mounted.searchPlaceholder, "Search features, boards, notes");
      assert.equal(mounted.featureBadge, true);
      assert.equal(mounted.decisionBadge, true);

      await page.eval(`(() => {
          const search = document.getElementById("q");
          const setValue = Object.getOwnPropertyDescriptor(
            HTMLInputElement.prototype,
            "value",
          ).set;
          setValue.call(search, "report");
          window.__topbarInputBubbled = false;
          document.addEventListener("input", () => {
            window.__topbarInputBubbled = true;
          }, { once: true });
          search.dispatchEvent(new Event("input", { bubbles: true }));
        })()`);
      const searchState = await page.eval(`({
          value: document.getElementById("q")?.value,
          query: window.FeatureMapPanel?.state?.q,
          panelReady: !!window.FeatureMapPanel,
        })`);
      assert.equal(
        searchState.query,
        "report",
        `the React search handler updates panel state (${JSON.stringify(searchState)})`,
      );
      assert.equal(
        await page.eval("window.__topbarInputBubbled"),
        false,
        "React handles search input before it reaches document-level fallback listeners",
      );

      await page.eval(
        "document.querySelector('#nav a[data-view=\"roadmap\"]').click()",
      );
      assert.ok(
        await until(() =>
          page.eval(`location.hash === "#roadmap" &&
              document.querySelector('#nav a[aria-current="page"]')?.dataset.view === "roadmap"`),
        ),
        "React navigation follows the existing hash route",
      );
      assert.equal(
        await page.eval('document.getElementById("q").value'),
        "report",
        "search text survives topbar rerenders during navigation",
      );
      await page.eval(`(() => {
          window.__topbarKeydownBubbled = false;
          document.addEventListener("keydown", () => {
            window.__topbarKeydownBubbled = true;
          }, { once: true });
          document.getElementById("q").focus();
        })()`);
      await page.key("Escape");
      assert.ok(
        await until(() =>
          page.eval(`window.FeatureMapPanel.state.q === "" &&
              document.getElementById("q").value === ""`),
        ),
        "the React Escape handler clears the search field and query",
      );
      assert.equal(
        await page.eval("window.__topbarKeydownBubbled"),
        false,
        "React handles Escape before it reaches document-level keyboard handlers",
      );
      assert.deepEqual(page.errors, []);
    });
  },
);

test(
  "KPI strip mounts on React by default in the dev preview",
  { skip: !chrome, timeout: 30000 },
  async () => {
    await withPreview("conflicting-designs", async (page, url) => {
      await page.goto(url);
      const rendered = await until(() =>
        page.eval(`(() => {
          const main = document.querySelector("#kpis .rd-main");
          if (!main) return null;
          return {
            mount: typeof window.FeatureMapIslands?.mountFeatureKpis,
            phaseButtons: document.querySelectorAll("#kpis .rd-seg button").length,
            main: main.textContent,
          };
        })()`),
      );
      assert.ok(rendered, "the React KPI strip renders");
      assert.equal(rendered.mount, "function");
      assert.ok(rendered.phaseButtons > 0);
      assert.match(
        rendered.main,
        /of \d+ (ready to build|verified everywhere)/,
      );
    });
  },
);

test(
  "React KPIs preserve markup and phase-selection focus behavior",
  { skip: !chrome, timeout: 60000 },
  async () => {
    await withPreview("early", async (page, url) => {
      await page.goto(url);
      const rendered = await until(() =>
        page.eval(`typeof window.FeatureMapIslands?.mountFeatureKpis === "function" &&
          !!document.querySelector("#kpis .rd-main")`),
      );
      assert.ok(rendered, "the React KPI island mounts");
      assert.ok(
        await page.eval(
          'document.querySelectorAll("#kpis .rd-seg button").length > 0',
        ),
        "phase selector buttons render",
      );

      const phaseChange = await page.eval(`(() => {
          const buttons = [...document.querySelectorAll("#kpis .rd-seg button")];
          const target = buttons.find(button => button.getAttribute("aria-pressed") !== "true");
          if (!target) return null;
          const key = target.getAttribute("data-fkey");
          target.focus();
          target.click();
          return {
            key,
            pressed: document.querySelector('#kpis [data-fkey="' + key + '"]').getAttribute("aria-pressed"),
            focused: document.activeElement?.getAttribute("data-fkey"),
          };
        })()`);
      assert.ok(phaseChange, "a different phase is available");
      assert.equal(phaseChange.pressed, "true");
      assert.equal(phaseChange.focused, phaseChange.key);

      const readyToggle = await page.eval(`(() => {
          const button = document.querySelector("#kpis .rd-main");
          const before = button.getAttribute("aria-pressed");
          button.click();
          return {
            before,
            after: document.querySelector("#kpis .rd-main").getAttribute("aria-pressed"),
          };
        })()`);
      assert.notEqual(readyToggle.after, readyToggle.before);

      const blockerToggle = await page.eval(`(() => {
          const button = [...document.querySelectorAll("#kpis .rd-chips button")]
            .find(candidate => !candidate.disabled);
          if (!button) return null;
          const key = button.getAttribute("data-fkey");
          const before = button.getAttribute("aria-pressed");
          button.click();
          return {
            key,
            before,
            after: document.querySelector('#kpis [data-fkey="' + key + '"]').getAttribute("aria-pressed"),
          };
        })()`);
      assert.ok(blockerToggle, "an enabled blocker filter is available");
      assert.notEqual(blockerToggle.after, blockerToggle.before);
      assert.deepEqual(page.errors, []);
    });
  },
);

test(
  "Graph mounts on React by default in the dev preview",
  { skip: !chrome, timeout: 30000 },
  async () => {
    await withPreview("conflicting-designs", async (page, url) => {
      await page.goto(url.replace("#table", "#graph"));
      const rendered = await until(() =>
        page.eval(`(() => {
          const svg = document.querySelector("#gView svg.g-svg");
          if (!svg || !svg.querySelectorAll(".g-n").length) return null;
          return {
            mount: typeof window.FeatureMapIslands?.mountFeatureGraph,
            react: svg.hasAttribute("data-react-feature-graph"),
            nodes: svg.querySelectorAll(".g-n").length,
          };
        })()`),
      );
      assert.ok(rendered, "the default React graph renders its features");
      assert.equal(rendered.mount, "function");
      assert.equal(rendered.react, true);
      assert.ok(rendered.nodes > 0);
    });
  },
);

test(
  "React Graph preserves SVG interactions and remounts cleanly across route transitions",
  { skip: !chrome, timeout: 60000 },
  async () => {
    await withPreview("conflicting-designs", async (page, url) => {
      await page.goto(url.replace("#table", "#graph"));
      const initial = await until(() =>
        page.eval(`(() => {
            const svg = document.querySelector("#gView svg.g-svg[data-react-feature-graph]");
            if (!svg || !svg.querySelectorAll(".g-n").length) return null;
            return {
              nodes: svg.querySelectorAll(".g-n").length,
              areas: svg.querySelectorAll(".g-alab[role=button]").length,
              edges: svg.querySelectorAll(".g-e").length,
              hits: svg.querySelectorAll(".g-hit").length,
              svgCount: document.querySelectorAll("#gView svg.g-svg").length,
              mount: typeof window.FeatureMapIslands?.mountFeatureGraph,
            };
          })()`),
      );
      assert.ok(initial, "the React graph mounts with its SVG projection");
      assert.equal(initial.mount, "function");
      assert.equal(initial.svgCount, 1);
      assert.ok(initial.nodes > 0);
      assert.ok(initial.areas > 0);

      const firstId = await page.eval(
        'document.querySelector("#gView .g-n")?.dataset.id',
      );
      assert.ok(firstId, "the graph contains a feature node");
      const firstPoint = await page.eval(`(() => {
          const rect = document.querySelector('#gView .g-n[data-id="${firstId}"]').getBoundingClientRect();
          return [rect.left + rect.width / 2, rect.top + rect.height / 2];
        })()`);
      await page.mouse("down", firstPoint[0], firstPoint[1]);
      await page.mouse("up", firstPoint[0], firstPoint[1]);
      assert.ok(
        await until(() =>
          page.eval(`(() => {
              const svg = document.querySelector("#gView svg.g-svg[data-react-feature-graph]");
              const node = svg?.querySelector('.g-n[data-id="${firstId}"]');
              return !!node?.classList.contains("is-peek") &&
                document.querySelectorAll("#gView svg.g-svg").length === 1;
            })()`),
        ),
        "node activation updates the graph and remounts one React SVG",
      );

      const direction = await page.eval(`(() => {
          const nodes = [...document.querySelectorAll("#gView .g-n")].map(node => {
            const matrix = node.transform.baseVal.consolidate().matrix;
            return { id: node.dataset.id, x: matrix.e, y: matrix.f };
          });
          for (const current of nodes) {
            const expected = window.FMCore.findDirectionalTarget(
              current, nodes, "ArrowRight"
            );
            if (expected) return { current: current.id, expected };
          }
          return null;
        })()`);
      assert.ok(direction, "the fixture has a right-hand graph neighbor");
      await page.eval(
        `document.querySelector('#gView .g-n[data-id="${direction.current}"]').focus()`,
      );
      await page.key("ArrowRight");
      assert.equal(
        await page.eval("document.activeElement.dataset.id"),
        direction.expected,
        "keyboard navigation still follows the shared directional target",
      );

      const layerBefore = await page.eval(
        'document.querySelector("#gView .g-layer[data-fkey=\\"gl:flows\\"]")?.getAttribute("aria-pressed")',
      );
      assert.ok(layerBefore !== null, "the flow layer control is present");
      await page.eval(
        'document.querySelector("#gView .g-layer[data-fkey=\\"gl:flows\\"]").click()',
      );
      assert.ok(
        await until(() =>
          page.eval(`(() => {
              const svg = document.querySelector("#gView svg.g-svg[data-react-feature-graph]");
              const layer = document.querySelector('#gView .g-layer[data-fkey="gl:flows"]');
              return !!svg && layer?.getAttribute("aria-pressed") !== ${JSON.stringify(layerBefore)} &&
                document.querySelectorAll("#gView svg.g-svg").length === 1;
            })()`),
        ),
        "layer changes rerender the React graph without duplicate SVGs",
      );

      await page.eval('location.hash = "#table"');
      await until(() => page.eval('location.hash === "#table"'));
      await page.eval('location.hash = "#graph"');
      assert.ok(
        await until(() =>
          page.eval(
            '!!document.querySelector("#gView svg.g-svg[data-react-feature-graph] .g-n") && document.querySelectorAll("#gView svg.g-svg").length === 1',
          ),
        ),
        "the React graph remounts cleanly after leaving and returning to #graph",
      );
      assert.deepEqual(page.errors, []);
    });
  },
);

test(
  "React Feature Table preserves row actions, grouping and priority writes",
  { skip: !chrome, timeout: 45000 },
  async () => {
    await withPreview(
      "conflicting-designs",
      async (page, url) => {
        await page.goto(url);
        const mounted = await until(() =>
          page.eval(`(() => {
            const body = document.querySelector("#ft tbody[data-react-feature-table]");
            const row = body?.querySelector('tr.fr[data-id="report-export"]');
            return !!window.FeatureMapIslands?.mountFeatureTable &&
              !!row && !!row.querySelector("button.dbtn") &&
              !!row.querySelector('select[data-fkey="p:report-export"]');
          })()`),
        );
        const diagnostics = await page.eval(`(() => ({
          islands: Object.keys(window.FeatureMapIslands || {}),
          bodyCount: document.querySelectorAll("#ft tbody").length,
          reactBody: !!document.querySelector("#ft tbody[data-react-feature-table]"),
          rows: [...document.querySelectorAll("#ft tbody tr")].map((row) => ({
            id: row.dataset.id || null,
            className: row.className,
            text: row.textContent.trim().slice(0, 100),
          })),
          hostMode: window.__FEATURE_MAP_DEV_HOST_MODE__ || null,
          panel: !!window.FeatureMapPanel,
          permission: window.FeatureMapPanel?.pm?.canWrite ?? null,
          scripts: [...document.scripts].map((script) => ({
            type: script.type,
            src: script.src || null,
            inline: script.src ? null : script.textContent.slice(0, 100),
          })),
        }))()`);
        assert.ok(
          mounted,
          `the opt-in Feature Table island mounts with editable rows; diagnostics=${JSON.stringify(diagnostics)} errors=${JSON.stringify(page.errors)}`,
        );
        assert.ok(
          await until(() =>
            page.eval(
              'window.FeatureMapPanel.pm.uid === "dev-user" && window.FeatureMapPanel.pm.canWrite === true',
            ),
          ),
          "the concurrent-modification host grants the editable permission state",
        );

        await page.eval(`(() => {
          window.__tableDesignOpens = [];
          FeatureBind.open = (...args) => {
            window.__tableDesignOpens.push(args);
            return true;
          };
          document.querySelector('#ft tbody[data-react-feature-table] tr.fr[data-id="report-export"] button.dbtn').click();
        })()`);
        assert.deepEqual(
          await page.eval("window.__tableDesignOpens"),
          [["report-export"]],
          "the design control delegates to the existing FeatureBind API",
        );
        assert.equal(
          await page.eval('document.getElementById("drawer").hidden'),
          true,
          "design activation does not also open the feature drawer",
        );

        const nextPriority = await page.eval(`(() => {
          const select = document.querySelector('#ft tbody[data-react-feature-table] select[data-fkey="p:report-export"]');
          const option = [...select.options].find((item) => item.value && item.value !== select.value);
          if (!option) return null;
          select.value = option.value;
          select.dispatchEvent(new Event("change", { bubbles: true }));
          return option.value;
        })()`);
        assert.ok(nextPriority, "the feature has an alternate priority option");
        assert.ok(
          await until(() =>
            page.eval(`window.FeatureMapPanel.exportBaseline().features.find(
              (feature) => feature.id === "report-export"
            )?.priority === ${JSON.stringify(nextPriority)}`),
          ),
          "priority changes are delegated through the existing feature command",
        );

        await page.eval(
          `document.querySelector('#ft tbody[data-react-feature-table] tr.fr[data-id="report-export"]').click()`,
        );
        assert.ok(
          await until(() =>
            page.eval('document.getElementById("drawer").hidden === false'),
          ),
          "row activation opens the existing feature drawer",
        );

        const beforeCollapse = await page.eval(
          'document.querySelectorAll("#ft tbody[data-react-feature-table] tr.fr").length',
        );
        await page.eval(
          'document.querySelector("#ft tbody[data-react-feature-table] .gh .gbtn").click()',
        );
        assert.ok(
          await until(() =>
            page.eval(
              'document.querySelector("#ft tbody[data-react-feature-table] .gh .gbtn")?.getAttribute("aria-expanded") === "false"',
            ),
          ),
          "group collapse updates the React table",
        );
        assert.ok(
          (await page.eval(
            'document.querySelectorAll("#ft tbody[data-react-feature-table] tr.fr").length',
          )) < beforeCollapse,
          "collapsed groups hide their feature rows",
        );
        await page.eval(
          'document.querySelector("#ft tbody[data-react-feature-table] .gh .gbtn").click()',
        );
        assert.ok(
          await until(() =>
            page.eval(
              'document.querySelector("#ft tbody[data-react-feature-table] .gh .gbtn")?.getAttribute("aria-expanded") === "true"',
            ),
          ),
          "group expansion restores its feature rows",
        );
        assert.deepEqual(page.errors, []);
      },
      { hostMode: "concurrent-modification" },
    );
  },
);

test(
  "React Feature Table renders priorities as read-only when the host denies writes",
  { skip: !chrome, timeout: 30000 },
  async () => {
    await withPreview(
      "conflicting-designs",
      async (page, url) => {
        await page.goto(url);
        const ready = await until(() =>
          page.eval(`window.__featureMapDevHost?.mode === "read-only" &&
              window.FeatureMapPanel?.pm?.uid === "dev-user" &&
              window.FeatureMapPanel.pm.canWrite === false &&
              !!document.querySelector("#ft tbody[data-react-feature-table]")`),
        );
        const priority = await page.eval(`(() => {
          const row = document.querySelector('#ft tbody[data-react-feature-table] tr.fr[data-id="report-export"]');
          return {
            select: !!row?.querySelector("select[data-fkey^='p:']"),
            text: row?.querySelector(".prio-t")?.textContent.trim() ?? null,
          };
        })()`);
        const diagnostics = await page.eval(`({
          islands: Object.keys(window.FeatureMapIslands || {}),
          hostMode: window.__FEATURE_MAP_DEV_HOST_MODE__ || null,
          panel: !!window.FeatureMapPanel,
          permission: window.FeatureMapPanel?.pm?.canWrite ?? null,
          reactBody: !!document.querySelector("#ft tbody[data-react-feature-table]"),
          rows: document.querySelectorAll("#ft tbody tr").length,
        })`);
        assert.ok(
          ready,
          `the read-only host has connected before the table is checked; diagnostics=${JSON.stringify(diagnostics)} errors=${JSON.stringify(page.errors)}`,
        );
        assert.equal(priority.select, false);
        assert.notEqual(priority.text, null);
        assert.deepEqual(page.errors, []);
      },
      { hostMode: "read-only" },
    );
  },
);

test(
  "React Roadmap delegates actions, supports pointer and keyboard moves, and remounts cleanly",
  { skip: !chrome, timeout: 60000 },
  async () => {
    await withPreview(
      "conflicting-designs",
      async (page, url) => {
        await page.goto(url.replace("#table", "#roadmap"));
        const mounted = await until(() =>
          page.eval(`(() => {
            const ready = document.querySelector('#rm [data-phase-id="ready"]');
            const later = document.querySelector('#rm [data-phase-id="later"]');
            return !!window.FeatureMapIslands?.mountFeatureRoadmap &&
              !!ready?.querySelector('[data-id="report-export"]') && !!later;
          })()`),
        );
        assert.ok(mounted, "the React roadmap mounts with both phase columns");
        assert.equal(
          await page.eval("window.FeatureMapPanel.pm.canWrite"),
          true,
          "the fixture grants write access",
        );
        const dragPoints = await page.eval(`(() => {
          const source = document.querySelector('#rm [data-phase-id="ready"] [data-id="report-export"]');
          const target = document.querySelector('#rm [data-phase-id="later"]');
          const a = source.getBoundingClientRect();
          const b = target.getBoundingClientRect();
          return [
            [a.left + a.width / 2, a.top + a.height / 2],
            [a.left + a.width / 2 + 4, a.top + a.height / 2 + 4],
            [b.left + b.width / 2, b.top + b.height / 2],
          ];
        })()`);
        await page.mouse("down", dragPoints[0][0], dragPoints[0][1]);
        for (const point of dragPoints.slice(1))
          await page.mouse("move", point[0], point[1]);
        // Give the browser time to dispatch dragover after entering the target.
        await new Promise((resolve) => setTimeout(resolve, 120));
        await page.mouse("move", dragPoints[2][0] + 2, dragPoints[2][1] + 2);
        await new Promise((resolve) => setTimeout(resolve, 120));
        await page.mouse("up", dragPoints[2][0] + 2, dragPoints[2][1] + 2);
        const pointerMoved = await until(() =>
          page.eval(`window.FeatureMapPanel.exportBaseline().features.find(
            (feature) => feature.id === "report-export"
          )?.phase === "later"`),
        );
        assert.ok(
          pointerMoved,
          "pointer drag persists the feature move through the workspace command",
        );

        await page.eval(`(() => {
          const name = document.querySelector('#rm [data-id="report-export"] .rname');
          name.focus();
        })()`);
        await page.key(" ", { code: "Space" });
        await page.key("ArrowLeft");
        await page.key("Enter");
        assert.ok(
          await until(() =>
            page.eval(`window.FeatureMapPanel.exportBaseline().features.find(
              (feature) => feature.id === "report-export"
            )?.phase === "ready"`),
          ),
          "keyboard movement returns the feature to its original phase",
        );

        assert.ok(
          await page.eval(
            "!!document.querySelector('#rm [data-id=\"report-export\"] button.dbtn')",
          ),
          "the bound design control is rendered",
        );
        await page.eval(`(() => {
          window.__roadmapDesignOpens = [];
          FeatureBind.open = (...args) => {
            window.__roadmapDesignOpens.push(args);
            return true;
          };
          document.querySelector('#rm [data-id="report-export"] button.dbtn').click();
        })()`);
        assert.deepEqual(
          await page.eval("window.__roadmapDesignOpens"),
          [["report-export"]],
          "the design control delegates to FeatureBind",
        );
        assert.equal(
          await page.eval('document.getElementById("drawer").hidden'),
          true,
          "opening a design does not also open the feature drawer",
        );

        await page.eval(
          `document.querySelector('#rm [data-id="report-export"] .rname').click()`,
        );
        assert.ok(
          await until(() =>
            page.eval('document.getElementById("drawer").hidden === false'),
          ),
          "feature activation opens the existing drawer",
        );

        await page.eval('window.location.hash = "#table"');
        await until(() => page.eval('window.location.hash === "#table"'));
        await page.eval('window.location.hash = "#roadmap"');
        assert.ok(
          await until(() =>
            page.eval(
              "!!document.querySelector('#rm [data-react-feature-roadmap] [data-id=\"report-export\"]')",
            ),
          ),
          "the React roadmap remounts cleanly after leaving and returning to #roadmap",
        );
      },
      { hostMode: "concurrent-modification" },
    );
  },
);

test(
  "React Roadmap respects read-only access and localized phase labels",
  { skip: !chrome, timeout: 45000 },
  async () => {
    await withPreview(
      "flow-preview",
      async (page, url) => {
        await page.goto(url.replace("#table", "#roadmap"));
        assert.ok(
          await until(() =>
            page.eval(
              '!!document.querySelector("#rm [data-react-feature-roadmap]")',
            ),
          ),
          "the read-only React roadmap mounts",
        );
        const readOnly = await page.eval(`(() => {
          const card = document.querySelector('#rm [data-id="report-export"]');
          const name = card.querySelector('.rname');
          return {
            canWrite: window.FeatureMapPanel.pm.canWrite,
            draggable: card.getAttribute("draggable"),
            keyboardShortcuts: name.getAttribute("aria-keyshortcuts"),
          };
        })()`);
        assert.equal(readOnly.canWrite, false);
        assert.equal(readOnly.draggable, null);
        assert.equal(readOnly.keyboardShortcuts, null);
      },
      { hostMode: "read-only" },
    );

    await withPreview("localized", async (page, url) => {
      await page.goto(url.replace("#table", "#roadmap"));
      const localizedMounted = await until(() =>
        page.eval(
          'document.querySelectorAll("#rm [data-react-feature-roadmap]").length === 3',
        ),
      );
      assert.ok(
        localizedMounted,
        "the localized React roadmap mounts with its unassigned phase",
      );
      const labels = await page.eval(
        'Array.from(document.querySelectorAll("#rm .colh b"), (node) => node.textContent)',
      );
      assert.deepEqual(labels, ["Готово", "Позже", "Без этапа"]);
    });
  },
);

test(
  "React Boards island renders and delegates navigation in the legacy preview",
  { skip: !chrome, timeout: 30000 },
  async () => {
    await withPreview(
      "conflicting-designs",
      async (page, url) => {
        await page.goto(url.replace("#table", "#boards"));
        const loaded = await until(() =>
          page.eval(`(() => {
            const table = document.querySelector("#boardTable tbody");
            return !!window.FeatureMapIslands?.mountBoardTable &&
              table?.querySelectorAll("tr").length > 0 &&
              !!table.querySelector("button.linkbtn")
          })()`),
        );
        const diagnostics = await page.eval(`({
          island: !!window.FeatureMapIslands,
          rows: document.querySelectorAll("#boardTable tbody tr").length,
          buttons: document.querySelectorAll("#boardTable tbody button.linkbtn").length,
          hash: location.hash,
          panel: !!window.FeatureMapPanel
        })`);
        assert.ok(
          loaded,
          `React board table has rendered in the legacy page ${JSON.stringify(diagnostics)} errors=${JSON.stringify(page.errors)}`,
        );
        const labels = await page.eval(`(() => {
          const rows = [...document.querySelectorAll("#boardTable tbody tr")];
          const featureRow = rows.find((row) => row.querySelector("button.linkbtn"));
          const unboundRow = rows.find((row) => row.querySelector(".tt")?.textContent === "Unbound board");
          return {
            ariaLabel: featureRow?.querySelector("button.linkbtn")?.getAttribute("aria-label"),
            bound: featureRow?.querySelector(".cov .num")?.textContent,
            walkthrough: featureRow?.querySelector(".cov .who")?.textContent,
            unbound: unboundRow?.querySelector("td:nth-child(5)")?.textContent.trim(),
            link: unboundRow?.querySelector("a.ext")?.textContent.trim(),
            linkHref: unboundRow?.querySelector("a.ext")?.href,
            boardTitle: unboundRow?.querySelector(".tt")?.textContent,
          };
        })()`);
        assert.match(
          labels.ariaLabel,
          /^Показать \d+ функц(?:ию|ии|ий) на макете /,
        );
        assert.match(labels.bound, /^\d+ привязанных элемента$/);
        // This board has no walkthroughs, and a zero is not worth a word.
        assert.equal(labels.walkthrough, undefined);
        assert.equal(
          await page.eval('FeatureMapI18n.tr("2 walkthroughs")'),
          "2 прохода по шагам",
        );
        assert.equal(labels.unbound, "Нет привязки");
        assert.equal(labels.link, "Открыть в Claude");
        assert.equal(labels.linkHref, "https://example.test/unbound");
        assert.equal(labels.boardTitle, "Unbound board");

        const rowCount = await page.eval(
          'document.querySelectorAll("#boardTable tbody tr").length',
        );
        const boardsCoverage = await page.eval(`({
          hasMirrorIsland: !!document.querySelector("#mirror [data-boards-mirror-island]"),
          covRows: document.querySelectorAll("#covTable tbody tr[data-boards-coverage-island]").length,
          covFeatureButtons: document.querySelectorAll("#covTable tbody button.fchip").length,
        })`);
        assert.equal(
          boardsCoverage.hasMirrorIsland,
          true,
          "React mirror island mounted in #mirror",
        );
        assert.ok(
          boardsCoverage.covRows > 0,
          "React coverage island rendered rows in #covTable",
        );
        assert.ok(
          boardsCoverage.covFeatureButtons > 0,
          "React coverage island rendered interactive feature chips",
        );
        const covOpenResult = await page.eval(`(() => {
          const opened = [];
          const origOpen = window.FeatureBind.open;
          window.FeatureBind.open = (id) => { opened.push(id); };
          try {
            document.querySelector("#covTable tbody button.fchip").click();
          } finally {
            window.FeatureBind.open = origOpen;
          }
          return opened;
        })()`);
        assert.equal(
          covOpenResult.length,
          1,
          "clicking a coverage feature chip delegates to FeatureBind.open",
        );
        assert.ok(covOpenResult[0], "FeatureBind.open received a feature ID");

        await page.eval(
          '(() => { window.dispatchEvent(new Event("hashchange")); window.dispatchEvent(new Event("hashchange")); return true; })()',
        );
        await new Promise((resolve) => setTimeout(resolve, 100));
        assert.equal(
          await page.eval(
            'document.querySelectorAll("#boardTable tbody tr").length',
          ),
          rowCount,
          "repeated React renders do not duplicate board rows",
        );
        assert.equal(
          await page.eval(
            'document.querySelectorAll("#covTable tbody tr").length',
          ),
          boardsCoverage.covRows,
          "repeated React renders do not duplicate coverage rows",
        );

        assert.ok(
          await until(() =>
            page.eval("window.FeatureMapPanel?.pm?.canWrite === true"),
          ),
          "writable dev host connected before testing heal acceptance",
        );

        const syncedDrift = await page.eval(`(() => {
          const fid = window.FEATURE_ROWS[0].id;
          const hash = "a".repeat(64);
          window.FEATURE_BIND.sync = {
            syncedAt: "2026-12-20T10:00:00.000Z",
            canvases: [
              {
                id: "sync-main",
                title: "Synced Canvas",
                url: "https://example.test/synced-canvas",
                version: "v9",
                files: { "Main.html": "h1", "Other.html": "h2" },
                changedInLastSync: ["Main.html"],
              },
            ],
          };
          window.FEATURE_BIND.unbound = [
            { canvas: "sync-main", board: "Main.html", items: [{ tag: "button", label: "Help" }] },
          ];
          window.FEATURE_BIND.variantsGone = [
            { id: fid, variant: "Compact" },
          ];
          window.FEATURE_BIND.problems = [
            { id: fid, kind: "broken", detail: "Button removed from board" },
            { id: "unmapped-rule", kind: "shifted", detail: "Moved to another card" },
          ];
          window.FEATURE_BIND.heal = [
            {
              key: "drift-heal-1",
              feature: fid,
              proposalHash: hash,
              label: "Export",
              file: "Main.html",
              tag: "button",
              to: "Download",
              score: 0.94,
            },
            {
              key: "drift-heal-invalid",
              feature: fid,
              proposalHash: "not-a-64-hex-hash",
              label: "Share",
              file: "Main.html",
              tag: "button",
              to: "Send",
              score: 0.81,
            },
          ];
          window.dispatchEvent(new Event("hashchange"));
          return {
            fid,
            mirrorCards: document.querySelectorAll("#mirror article.mcard[data-boards-mirror-island]").length,
            mirrorText: document.getElementById("mirror")?.textContent || "",
            driftItems: document.querySelectorAll("#driftList li[data-boards-drift-island]").length,
            hasHealButton: !!document.querySelector('#driftList [data-fkey="heal:drift-heal-1"]'),
            healDisabled: !!document.querySelector('#driftList [data-fkey="heal:drift-heal-1"]')?.disabled,
            invalidHealDisabled: !!document.querySelector('#driftList [data-fkey="heal:drift-heal-invalid"]')?.disabled,
          };
        })()`);
        assert.equal(
          syncedDrift.mirrorCards,
          1,
          "synced #mirror renders React canvas card",
        );
        assert.ok(syncedDrift.mirrorText.includes("Synced Canvas"));
        assert.ok(syncedDrift.mirrorText.includes("Main.html"));
        assert.equal(
          syncedDrift.driftItems,
          6,
          "#driftList renders unbound count, gone variant, broken & shifted problems, and heal items",
        );
        assert.equal(syncedDrift.hasHealButton, true);
        assert.equal(syncedDrift.healDisabled, false);
        assert.equal(
          syncedDrift.invalidHealDisabled,
          true,
          "heal proposals without a 64-hex hash remain disabled",
        );

        const drawerFromDrift = await page.eval(`(() => {
          const problemBtn = Array.from(document.querySelectorAll("#driftList li button"))
            .find((btn) => btn.textContent.includes("Button removed from board"));
          problemBtn?.click();
          const open = document.getElementById("drawer")?.hidden === false;
          const current = window.FeatureMapPanel.state.drawer;
          document.querySelector('#drawer [data-fkey="dr-close"]')?.click();
          return { open, current, closed: document.getElementById("drawer")?.hidden === true };
        })()`);
        assert.equal(
          drawerFromDrift.open,
          true,
          "clicking a drift problem opens the feature drawer",
        );
        assert.equal(drawerFromDrift.current, syncedDrift.fid);
        assert.equal(drawerFromDrift.closed, true);

        await page.eval(
          "document.querySelector('#driftList [data-fkey=\"heal:drift-heal-1\"]').click()",
        );
        assert.ok(
          await until(() =>
            page.eval(
              '!!window.FeatureMapPanel.pm.heal["drift-heal-1"]?.accepted && !document.querySelector(\'#driftList [data-fkey="heal:drift-heal-1"]\') && document.getElementById("driftList").textContent.includes("Принято")',
            ),
          ),
          "accepting a drift heal writes pmHeal and renders the accepted badge",
        );

        const result = await page.eval(`(() => {
          const button = document.querySelector("#boardTable tbody button.linkbtn");
          const row = button.closest("tr");
          const title = row.querySelector("span.tt").textContent;
          button.click();
          return { title, view: location.hash, source: window.FeatureMapPanel.state.source };
        })()`);
        assert.equal(result.view, "#table");
        assert.ok(
          result.source,
          "the owning controller updated the board filter",
        );
        assert.ok(
          result.title,
          "the React row contains the expected board title",
        );
        assert.deepEqual(page.errors, []);
      },
      {
        language: "ru",
        hostMode: "concurrent-modification",
      },
    );
  },
);

test(
  "React Decisions island preserves activity and navigation",
  { skip: !chrome, timeout: 30000 },
  async () => {
    await withPreview(
      "conflicting-designs",
      async (page, url) => {
        await page.goto(url.replace("#table", "#decisions"));
        const ready = await until(() =>
          page.eval(`(() =>
            !!window.FeatureMapIslands?.mountDecisionsOverview &&
            document.querySelectorAll("#dtiles .kpi").length >= 3 &&
            document.querySelector("#activity li.who")?.textContent.includes("Откройте эту страницу в Claude")
          )()`),
        );
        assert.ok(ready, "the Decisions overview island mounts");
        const labels = await page.eval(`Array.from(
          document.querySelectorAll("#dtiles .kpi .k"),
          (node) => node.textContent,
        )`);
        assert.ok(labels.includes("Предложения ждут решения"));
        assert.ok(labels.includes("Открытые вопросы"));
        assert.ok(labels.includes("Открытые противоречия"));
        assert.ok(
          await page.eval(
            '!!document.querySelector("#dtiles .k[data-i18n-skip]")',
          ),
          "React-rendered labels use the host translation function",
        );

        await page.eval(`(() => {
          const pm = window.FeatureMapPanel.pm;
          pm.names.teammate = "Teammate";
          pm.idea = Object.fromEntries(Array.from({ length: 7 }, (_, index) => [
            "decisions-island-" + index,
            {
              f: "report-export",
              kind: "idea",
              text: "Review export workflow " + (index + 1),
              at: "2099-01-01T00:00:" + String(index).padStart(2, "0") + ".000Z",
              by: "teammate",
            },
          ]));
          window.dispatchEvent(new Event("hashchange"));
        })()`);
        assert.ok(
          await until(() =>
            page.eval(
              'document.querySelectorAll("#activity li button").length === 6',
            ),
          ),
          "the collapsed feed shows five entries and its expansion control",
        );
        const collapsed = await page.eval(`({
          text: document.getElementById("activity").textContent,
          entries: Array.from(document.querySelectorAll("#activity li button"))
            .filter((button) => !button.matches("[data-fkey='act-all']")).length,
          toggle: document.querySelector("#activity [data-fkey='act-all']")?.textContent,
          reactMarkup: !!document.querySelector("#activity li button span[data-i18n-skip]"),
          byline: document.querySelector("#activity li button .who")?.textContent,
          isNew: !!document.querySelector("#activity li button .tag.new"),
        })`);
        assert.equal(collapsed.entries, 5);
        assert.equal(collapsed.toggle, "Показать все 7");
        assert.ok(collapsed.text.includes("Review export workflow 7"));
        assert.ok(!collapsed.text.includes("Review export workflow 1"));
        assert.equal(collapsed.reactMarkup, true);
        assert.ok(collapsed.byline.includes("Teammate"));
        assert.ok(collapsed.byline.includes("2099"));
        assert.equal(collapsed.isNew, true);

        await page.eval(
          'document.querySelector("#activity [data-fkey=\\"act-all\\"]").click()',
        );
        assert.ok(
          await until(() =>
            page.eval(
              'document.querySelector("#activity [data-fkey=\\"act-all\\"]")?.textContent === "Показать меньше"',
            ),
          ),
          "the activity feed expands through the owning disclosure state",
        );
        const expandedCount = await page.eval(
          'Array.from(document.querySelectorAll("#activity li button")).filter((button) => !button.matches("[data-fkey=\\"act-all\\"]")).length',
        );
        assert.equal(expandedCount, 7);

        await page.eval(`(() => {
          window.dispatchEvent(new Event("hashchange"));
          window.dispatchEvent(new Event("hashchange"));
        })()`);
        await new Promise((resolve) => setTimeout(resolve, 100));
        assert.equal(
          await page.eval('document.querySelectorAll("#activity li").length'),
          8,
          "repeated renders keep a single copy of each activity row",
        );

        const scrollCalls = await page.eval(`(() => {
          const target = document.getElementById("sec-suggestions");
          let calls = 0;
          let options;
          target.scrollIntoView = (value) => { calls += 1; options = value; };
          const button = Array.from(document.querySelectorAll("#dtiles .kpi"))
            .find((item) => item.querySelector(".k")?.textContent === "Предложения ждут решения");
          button.click();
          return { calls, block: options?.block };
        })()`);
        assert.deepEqual(scrollCalls, { calls: 1, block: "start" });
        assert.equal(
          await page.eval(`(() => {
            document.querySelector("#activity li button").click();
            return window.FeatureMapPanel.state.drawer;
          })()`),
          "report-export",
          "activity items delegate navigation to the owning panel",
        );
        assert.deepEqual(page.errors, []);
      },
      { language: "ru" },
    );
  },
);

test(
  "React Decisions suggestions island preserves filtering, triage writes and navigation",
  { skip: !chrome, timeout: 30000 },
  async () => {
    await withPreview(
      "conflicting-designs",
      async (page, url) => {
        await page.goto(url.replace("#table", "#decisions"));
        const ready = await until(() =>
          page.eval(`(() =>
            !!window.FeatureMapIslands?.mountDecisionsSuggestions &&
            window.FeatureMapPanel?.pm?.canWrite === true &&
            document.querySelectorAll("#sugFilter button[data-decisions-suggestions-island]").length === 5 &&
            document.querySelectorAll("#sugTable tbody tr[data-decisions-suggestions-island]").length === 2
          )()`),
        );
        assert.ok(
          ready,
          "the opt-in Decisions suggestions island mounts cleanly",
        );

        const initial = await page.eval(`({
          filterLabels: Array.from(
            document.querySelectorAll("#sugFilter button"),
            (button) => button.textContent,
          ),
          addTitle: document.querySelector("#s-sug-add-audit .linkbtn.tt")?.textContent,
          addSub: document.querySelector("#s-sug-add-audit .sub")?.textContent,
          impSub: document.querySelector("#s-sug-imp-export .sub")?.textContent,
          chipText: document.querySelector('#s-sug-imp-export [data-fkey="fc:report-export"]')?.textContent,
          triageLabels: Array.from(
            document.querySelectorAll('#s-sug-imp-export .seg button'),
            (button) => ({
              key: button.getAttribute("data-fkey"),
              text: button.textContent,
              disabled: button.disabled,
            }),
          ),
        })`);
        assert.deepEqual(initial.filterLabels, [
          "Ждёт вас2",
          "Принято0",
          "Позже0",
          "Отклонено0",
          "Все2",
        ]);
        assert.equal(initial.addTitle, "Add audit log");
        assert.equal(initial.addSub, "Новая функция · Reports · claude-code");
        assert.equal(initial.impSub, "Улучшение · Designer");
        assert.equal(initial.chipText, "Export report");
        assert.deepEqual(initial.triageLabels, [
          {
            key: "st:sug-imp-export:accepted",
            text: "Принять",
            disabled: false,
          },
          {
            key: "st:sug-imp-export:later",
            text: "Позже",
            disabled: false,
          },
          {
            key: "st:sug-imp-export:rejected",
            text: "Отклонить",
            disabled: false,
          },
        ]);

        // Switch to All so rows stay visible while triaging and toggling status.
        await page.eval(
          "document.querySelector('#sugFilter [data-fkey=\"sf:all\"]').click()",
        );
        assert.ok(
          await until(() =>
            page.eval(
              'window.FeatureMapPanel.state.sugFilter === "all" && document.querySelector(\'#sugFilter [data-fkey="sf:all"]\')?.getAttribute("aria-pressed") === "true"',
            ),
          ),
          "clicking a suggestion filter updates state and aria-pressed",
        );

        // Accept, toggle back to untriaged, then reject to verify .done styling and byline.
        await page.eval(
          "document.querySelector('#sugTable [data-fkey=\"st:sug-imp-export:accepted\"]').click()",
        );
        assert.ok(
          await until(() =>
            page.eval(
              'window.FeatureMapPanel.pm.sugg["sug-imp-export"]?.status === "accepted" && document.querySelector(\'#sugTable [data-fkey="st:sug-imp-export:accepted"]\')?.getAttribute("aria-pressed") === "true"',
            ),
          ),
          "accepting a suggestion persists to pmSuggestions",
        );
        await page.eval(
          "document.querySelector('#sugTable [data-fkey=\"st:sug-imp-export:accepted\"]').click()",
        );
        assert.ok(
          await until(() =>
            page.eval(
              'window.FeatureMapPanel.pm.sugg["sug-imp-export"]?.status === "" && document.querySelector(\'#sugTable [data-fkey="st:sug-imp-export:accepted"]\')?.getAttribute("aria-pressed") === "false"',
            ),
          ),
          "clicking an active triage button clears the suggestion call",
        );
        await page.eval(
          "document.querySelector('#sugTable [data-fkey=\"st:sug-imp-export:rejected\"]').click()",
        );
        const rejected = await until(() =>
          page.eval(`(() => {
            const row = document.getElementById("s-sug-imp-export");
            return row && row.classList.contains("done") && row.querySelector(".who")?.textContent
              ? {
                  className: row.className,
                  who: row.querySelector(".who").textContent,
                  rejectedCount: document.querySelector('#sugFilter [data-fkey="sf:rejected"] .n')?.textContent,
                }
              : null;
          })()`),
        );
        assert.ok(
          rejected,
          "rejected suggestion gets .done styling and whoLine",
        );
        assert.equal(rejected.rejectedCount, "1");

        // Filter to Accepted -> empty state; filter to All -> both rows return.
        await page.eval(
          "document.querySelector('#sugFilter [data-fkey=\"sf:accepted\"]').click()",
        );
        assert.ok(
          await until(() =>
            page.eval(
              'document.querySelector("#sugTable tbody td.t")?.textContent === "Здесь пусто."',
            ),
          ),
          "filtered empty state renders cleanly",
        );
        await page.eval(
          "document.querySelector('#sugFilter [data-fkey=\"sf:all\"]').click()",
        );
        assert.ok(
          await until(() =>
            page.eval(
              'document.querySelectorAll("#sugTable tbody tr").length === 2',
            ),
          ),
        );

        // Feature chip opens referenced feature drawer.
        await page.eval(
          "document.querySelector('#s-sug-imp-export [data-fkey=\"fc:report-export\"]').click()",
        );
        assert.equal(
          await page.eval("window.FeatureMapPanel.state.drawer"),
          "report-export",
          "feature chip opens the referenced feature drawer",
        );

        // Clicking an 'add' suggestion enables st.sugg and opens its drawer.
        await page.eval(`(() => {
          window.FeatureMapPanel.state.sugg = false;
          document.getElementById("showSugg").checked = false;
          document.querySelector("#s-sug-add-audit .linkbtn.tt").click();
        })()`);
        const addOpened = await page.eval(`({
          drawer: window.FeatureMapPanel.state.drawer,
          sugg: window.FeatureMapPanel.state.sugg,
          checked: document.getElementById("showSugg").checked,
        })`);
        assert.deepEqual(addOpened, {
          drawer: "sug-add-audit",
          sugg: true,
          checked: true,
        });

        // Return to Decisions and verify read-only mode disables triage buttons.
        await page.eval(`(() => {
          window.FeatureMapPanel.pm.canWrite = false;
          location.hash = "#decisions";
          window.dispatchEvent(new Event("hashchange"));
        })()`);
        assert.ok(
          await until(() =>
            page.eval(`(() => {
              const buttons = Array.from(document.querySelectorAll("#sugTable .seg button"));
              return buttons.length === 6 && buttons.every((button) => button.disabled);
            })()`),
          ),
          "read-only mode disables all six suggestion triage buttons",
        );
        assert.deepEqual(page.errors, []);
      },
      {
        hostMode: "concurrent-modification",
        language: "ru",
        suggestions: [
          {
            id: "sug-add-audit",
            kind: "add",
            title: "Add audit log",
            area: "Reports",
            proposedBy: "claude-code",
            phase: "later",
            features: [],
            problem: "Changes to exports are not traceable.",
            proposal: "Record an audit trail for each export.",
          },
          {
            id: "sug-imp-export",
            kind: "improve",
            title: "Clarify export defaults",
            proposedBy: "Designer",
            phase: "ready",
            features: ["report-export"],
            problem: "Default format is ambiguous.",
            proposal: "Highlight the active export format.",
          },
        ],
      },
    );
  },
);

test(
  "a question's recommended answer is accepted with one click and taken back with one undo",
  { skip: !chrome, timeout: 30000 },
  async () => {
    await withPreview(
      "conflicting-designs",
      async (page, url) => {
        await page.goto(url.replace("#table", "#decisions"));
        const accept = `document.querySelector('#d-q-scope [data-fkey="ar:q-scope"]')`;
        assert.ok(
          await until(() =>
            page.eval(
              `window.FeatureMapPanel?.pm?.canWrite === true && !!${accept}`,
            ),
          ),
          "the card offers to accept the recommendation",
        );
        assert.match(
          await page.eval('document.querySelector("#d-q-scope dl").innerText'),
          /Только в этом такте/,
        );
        await page.eval(`${accept}.click()`);
        assert.ok(
          await until(() =>
            page.eval(`(() => {
              const saved = window.FeatureMapPanel.pm.dec["q-scope"];
              return saved?.status === "decided" &&
                saved.text === "Только в этом такте" &&
                !${accept} &&
                document.querySelector("#d-q-scope .sts")?.classList.contains("done");
            })()`),
          ),
          "one click decides the question and writes the answer",
        );
        // Undo is a key of the Workspace.
        await page.eval('location.hash = "#ws"');
        assert.ok(
          await until(() =>
            page.eval(
              'window.FeatureMapPanel.state.view === "features" && window.FeatureMapPanel.state.mode === "ws"',
            ),
          ),
        );
        await page.eval(
          'void document.dispatchEvent(new KeyboardEvent("keydown", { key: "z", metaKey: true, bubbles: true }))',
        );
        assert.ok(
          await until(() =>
            page.eval(`(() => {
              const saved = window.FeatureMapPanel.pm.dec["q-scope"];
              return !saved?.text && saved?.status !== "decided";
            })()`),
          ),
          "one undo takes back both",
        );
        // A feature that the fold added under its suggestion's id is that suggestion, not a second, proposed one.
        await page.eval(`(() => {
          window.FeatureMapPanel.state.sugg = true;
          location.hash = "#table";
        })()`);
        const named = `Array.from(document.querySelectorAll("#ft tbody tr.fr"))
          .filter((row) => row.textContent.includes("Пюпитр")).length`;
        assert.ok(await until(() => page.eval(`${named} > 0`)));
        assert.equal(await page.eval(named), 1);
        // Sharing a digit with a feature does not make a suggestion that feature.
        assert.equal(
          await page.eval(`Array.from(document.querySelectorAll("#ft tbody tr.fr"))
            .filter((row) => /Тур из 4 шагов|Ещё 4 подсказки/.test(row.textContent)).length`),
          2,
        );
        assert.deepEqual(page.errors, []);
      },
      {
        hostMode: "concurrent-modification",
        language: "ru",
        decisions: [
          {
            id: "q-scope",
            question: "Один такт или все дальше?",
            default: "Только в этом такте",
            features: ["report-export"],
          },
        ],
        suggestions: [
          { id: "ux-stand", kind: "add", title: "Пюпитр", area: "Reports" },
          {
            id: "cv-tour",
            kind: "add",
            title: "Тур из 4 шагов",
            area: "Reports",
          },
          {
            id: "cv-tips",
            kind: "add",
            title: "Ещё 4 подсказки",
            area: "Reports",
          },
        ],
        features: [
          { id: "ux-stand", name: "Пюпитр", area: "Reports", phase: "-" },
          { id: "4", name: "Тур из 4 шагов", area: "Reports", phase: "-" },
        ],
      },
    );
  },
);

test(
  "React Decisions cards island preserves questions, conflicts, notes and links",
  { skip: !chrome, timeout: 30000 },
  async () => {
    await withPreview(
      "conflicting-designs",
      async (page, url) => {
        await page.goto(url.replace("#table", "#decisions"));
        const ready = await until(() =>
          page.eval(`(() =>
            !!window.FeatureMapIslands?.mountDecisionsCards &&
            window.FeatureMapPanel?.pm?.canWrite === true &&
            !!document.querySelector("#decList #d-q-format[data-decisions-cards-island]") &&
            !!document.querySelector("#confList #d-c-overlap[data-decisions-cards-island]")
          )()`),
        );
        assert.ok(ready, "the opt-in Decisions cards island mounts both lists");

        const initial = await page.eval(`({
          qBadge: document.querySelector("#d-q-format .sts")?.textContent,
          cBadge: document.querySelector("#d-c-overlap .sts")?.textContent,
          qStatusLabels: Array.from(
            document.querySelectorAll("#d-q-format .seg button"),
            (b) => ({ key: b.getAttribute("data-fkey"), text: b.textContent }),
          ),
          cQuote: document.querySelector("#d-c-overlap dd.q")?.textContent,
          hasDependsOn: document.querySelector("#d-c-overlap")?.textContent.includes("Which export format is default?"),
          hasSuggestion: document.querySelector("#d-c-overlap")?.textContent.includes("Clarify export defaults"),
          hasNoteCta: !!document.querySelector('#d-q-format [data-fkey="an:dec:q-format"]'),
        })`);
        assert.equal(initial.qBadge, "Открыто");
        assert.equal(initial.cBadge, "Открыто");
        assert.deepEqual(initial.qStatusLabels, [
          { key: "ds:q-format:open", text: "Открыто" },
          { key: "ds:q-format:decided", text: "Решено" },
        ]);
        assert.equal(initial.cQuote, "Download CSV now");
        assert.equal(initial.hasDependsOn, true);
        assert.equal(initial.hasSuggestion, true);
        assert.equal(initial.hasNoteCta, true);

        // Marking question Decided persists status, updates badge, and auto-opens the note textarea.
        await page.eval(
          "document.querySelector('#d-q-format [data-fkey=\"ds:q-format:decided\"]').click()",
        );
        assert.ok(
          await until(() =>
            page.eval(
              'window.FeatureMapPanel.pm.dec["q-format"]?.status === "decided" && !!document.querySelector(\'#d-q-format [data-fkey="ta:dec:q-format"]\') && document.querySelector("#d-q-format .sts")?.classList.contains("done")',
            ),
          ),
          "deciding a question persists status and opens its note editor",
        );

        // Focusing, typing, and blurring saves immediately (before the 900ms debounce timer).
        const blurStart = Date.now();
        await page.eval(`(() => {
          const field = document.querySelector('#d-q-format [data-fkey="ta:dec:q-format"]');
          field.focus();
          field.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
          const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set;
          setter.call(field, "CSV stays default.");
          field.dispatchEvent(new Event("input", { bubbles: true }));
          field.blur();
          field.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
        })()`);
        assert.ok(
          await until(
            () =>
              page.eval(
                'window.FeatureMapPanel.pm.dec["q-format"]?.text === "CSV stays default."',
              ),
            400,
          ),
          "decision note flushes immediately on blur (without waiting for debounce)",
        );
        assert.ok(
          Date.now() - blurStart < 800,
          "blur save completes well ahead of the 900ms debounce timer",
        );

        // Revoking write access before debounce retains the dirty draft so restoring access + blur persists it.
        await page.eval(`(() => {
          const field = document.querySelector('#d-q-format [data-fkey="ta:dec:q-format"]');
          field.focus();
          field.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
          const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set;
          setter.call(field, "Draft during revocation");
          field.dispatchEvent(new Event("input", { bubbles: true }));
          window.FeatureMapPanel.pm.canWrite = false;
          window.dispatchEvent(new Event("hashchange"));
        })()`);
        await new Promise((resolve) => setTimeout(resolve, 1000));
        assert.equal(
          await page.eval(
            'window.FeatureMapPanel.pm.dec["q-format"]?.text || ""',
          ),
          "CSV stays default.",
          "revoking write access prevents the debounced write from claiming persistence",
        );
        await page.eval(`(() => {
          window.FeatureMapPanel.pm.canWrite = true;
          window.dispatchEvent(new Event("hashchange"));
          const field = document.querySelector('#d-q-format [data-fkey="ta:dec:q-format"]');
          field.focus();
          field.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
          field.blur();
          field.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
        })()`);
        assert.ok(
          await until(
            () =>
              page.eval(
                'window.FeatureMapPanel.pm.dec["q-format"]?.text === "Draft during revocation"',
              ),
            500,
          ),
          "restoring write access and blurring persists the retained unsaved draft",
        );

        // Late revocation race: PM.canWrite turns false before debounce without re-rendering React first.
        // The debounced flush must keep dirty state when saveDecisionNote returns false, so restoring access + blur persists.
        await page.eval(`(() => {
          const field = document.querySelector('#d-q-format [data-fkey="ta:dec:q-format"]');
          field.focus();
          field.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
          const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set;
          setter.call(field, "Draft during late revocation");
          field.dispatchEvent(new Event("input", { bubbles: true }));
          window.FeatureMapPanel.pm.canWrite = false;
        })()`);
        await new Promise((resolve) => setTimeout(resolve, 1000));
        assert.equal(
          await page.eval(
            'window.FeatureMapPanel.pm.dec["q-format"]?.text || ""',
          ),
          "Draft during revocation",
          "late revocation before debounce preserves PM text without clearing dirty state",
        );
        await page.eval(`(() => {
          window.FeatureMapPanel.pm.canWrite = true;
          const field = document.querySelector('#d-q-format [data-fkey="ta:dec:q-format"]');
          field.focus();
          field.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
          field.blur();
          field.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
        })()`);
        assert.ok(
          await until(
            () =>
              page.eval(
                'window.FeatureMapPanel.pm.dec["q-format"]?.text === "Draft during late revocation"',
              ),
            500,
          ),
          "restoring write access and blurring after a late revocation race persists the retained draft",
        );

        // Externally clearing a populated note when openTA is false collapses back to CTA (writable) or hides (read-only).
        await page.eval(`(() => {
          window.FeatureMapPanel.pm.dec["c-overlap"] = {
            status: "open",
            text: "External note",
            at: "2026-01-01T00:00:00.000Z",
          };
          window.dispatchEvent(new Event("hashchange"));
        })()`);
        assert.ok(
          await until(() =>
            page.eval(
              'document.querySelector(\'#d-c-overlap [data-fkey="ta:dec:c-overlap"]\')?.value === "External note"',
            ),
          ),
          "externally populated note opens the textarea",
        );
        await page.eval(`(() => {
          window.FeatureMapPanel.pm.dec["c-overlap"] = {
            status: "open",
            text: "",
            at: "2026-01-01T00:00:01.000Z",
          };
          window.dispatchEvent(new Event("hashchange"));
        })()`);
        assert.ok(
          await until(() =>
            page.eval(
              "!document.querySelector('#d-c-overlap [data-fkey=\"ta:dec:c-overlap\"]') && !!document.querySelector('#d-c-overlap [data-fkey=\"an:dec:c-overlap\"]')",
            ),
          ),
          "clearing an externally populated note collapses back to CTA when writable",
        );
        await page.eval(`(() => {
          window.FeatureMapPanel.pm.dec["c-overlap"] = {
            status: "open",
            text: "Read-only external note",
            at: "2026-01-01T00:00:02.000Z",
          };
          window.FeatureMapPanel.pm.canWrite = false;
          window.dispatchEvent(new Event("hashchange"));
        })()`);
        assert.ok(
          await until(() =>
            page.eval(
              'document.querySelector(\'#d-c-overlap [data-fkey="ta:dec:c-overlap"]\')?.value === "Read-only external note"',
            ),
          ),
        );
        await page.eval(`(() => {
          window.FeatureMapPanel.pm.dec["c-overlap"] = {
            status: "open",
            text: "",
            at: "2026-01-01T00:00:03.000Z",
          };
          window.dispatchEvent(new Event("hashchange"));
        })()`);
        assert.ok(
          await until(() =>
            page.eval(
              "!document.querySelector('#d-c-overlap [data-fkey=\"ta:dec:c-overlap\"]') && !document.querySelector('#d-c-overlap [data-fkey=\"an:dec:c-overlap\"]')",
            ),
          ),
          "clearing an externally populated note hides the editor completely in read-only mode",
        );
        await page.eval(`(() => {
          delete window.FeatureMapPanel.pm.dec["c-overlap"];
          window.FeatureMapPanel.pm.canWrite = true;
          window.dispatchEvent(new Event("hashchange"));
        })()`);

        // Marking conflict Resolved persists conflict status cleanly.
        await page.eval(
          "document.querySelector('#d-c-overlap [data-fkey=\"ds:c-overlap:resolved\"]').click()",
        );
        assert.ok(
          await until(() =>
            page.eval(
              'window.FeatureMapPanel.pm.dec["c-overlap"]?.status === "resolved" && document.querySelector("#d-c-overlap .sts")?.classList.contains("done")',
            ),
          ),
          "resolving a conflict persists status",
        );

        // Suggestion link on conflict switches suggestion filter to 'all' and scrolls synchronously to #s-sug-imp-export.
        const scrolledSuggestion = await page.eval(`(() => {
          let scrolled = false;
          const orig = Element.prototype.scrollIntoView;
          Element.prototype.scrollIntoView = function (opts) {
            if (this.id === "s-sug-imp-export") scrolled = opts?.block === "center";
            return orig.call(this, opts);
          };
          try {
            const btn = Array.from(document.querySelectorAll("#d-c-overlap button.linkbtn"))
              .find((b) => b.textContent === "Clarify export defaults");
            btn.click();
          } finally {
            Element.prototype.scrollIntoView = orig;
          }
          return {
            sugFilter: window.FeatureMapPanel.state.sugFilter,
            scrolled,
          };
        })()`);
        assert.deepEqual(scrolledSuggestion, {
          sugFilter: "all",
          scrolled: true,
        });

        // Feature chip on question opens referenced feature drawer.
        await page.eval(
          "document.querySelector('#d-q-format [data-fkey=\"fc:report-export\"]').click()",
        );
        assert.equal(
          await page.eval("window.FeatureMapPanel.state.drawer"),
          "report-export",
          "feature chip on question card opens feature drawer",
        );

        // Return to Decisions and verify read-only mode disables controls and renders .ro-note.
        await page.eval(`(() => {
          window.FeatureMapPanel.pm.canWrite = false;
          location.hash = "#decisions";
          window.dispatchEvent(new Event("hashchange"));
        })()`);
        assert.ok(
          await until(() =>
            page.eval(`(() => {
              const buttons = Array.from(document.querySelectorAll("#decList .seg button, #confList .seg button"));
              return buttons.length === 4 && buttons.every((b) => b.disabled) && !!document.querySelector("#v-decisions .ro-note:not([hidden])");
            })()`),
          ),
          "read-only mode disables all decision status buttons and shows ro-note",
        );
        assert.deepEqual(page.errors, []);
      },
      {
        hostMode: "concurrent-modification",
        language: "ru",
        decisions: [
          {
            id: "q-format",
            question: "Which export format is default?",
            assumption: "CSV",
            why: "Spreadsheet compatibility.",
            features: ["report-export"],
          },
        ],
        conflicts: [
          {
            id: "c-overlap",
            title: "Two export buttons overlap",
            quote: "Download CSV now",
            where: "Header toolbar",
            resolution: "Keep one Export button.",
            decision: "q-format",
            suggestion: "sug-imp-export",
            features: ["report-export"],
          },
        ],
        suggestions: [
          {
            id: "sug-imp-export",
            kind: "improve",
            title: "Clarify export defaults",
            proposedBy: "Designer",
            phase: "ready",
            features: ["report-export"],
            problem: "Default format is ambiguous.",
            proposal: "Highlight the active export format.",
          },
        ],
      },
    );
  },
);

test(
  "React Overview island preserves matrix interactions and lifecycle in the dev preview",
  { skip: !chrome, timeout: 30000 },
  async () => {
    await withPreview("conflicting-designs", async (page, url) => {
      await page.goto(url.replace("#table", "#overview"));
      const mounted = await until(() =>
        page.eval(`(() =>
            !!window.FeatureMapIslands?.mountFeatureOverview &&
            document.querySelectorAll("#ovGrid .ot").length === 2 &&
            !!document.querySelector("#ovGrid [data-fkey='ova:Reports']")
          )()`),
      );
      assert.ok(mounted, "the Overview island mounts");

      const categoryKey = await page.eval(
        `document.querySelector(".ov-key[data-fkey^='ovk:']:not([disabled])")?.dataset.fkey`,
      );
      assert.ok(categoryKey);
      await page.eval(
        `document.querySelector('[data-fkey="${categoryKey}"]').click()`,
      );
      assert.ok(
        await until(() =>
          page.eval(
            `document.querySelector('[data-fkey="${categoryKey}"]')?.getAttribute("aria-pressed") === "true" && !!document.querySelector(".ov-note")`,
          ),
        ),
        "category selection updates the React legend and highlight summary",
      );

      await page.eval(`document.querySelector('.ot[data-id="report-export"]').dispatchEvent(
          new MouseEvent("mouseover", { bubbles: true })
        )`);
      await page.eval(
        `document.querySelector('.ot[data-id="report-export"]').dispatchEvent(new MouseEvent("mouseenter"))`,
      );
      assert.equal(
        await until(() =>
          page.eval(`document.querySelector(".ov-tip b")?.textContent`),
        ),
        "Export report",
        "the feature tooltip is projected by FMCore and rendered by React",
      );

      const ids = await page.eval(
        `Array.from(document.querySelectorAll("#ovGrid .ot"), (button) => button.dataset.id)`,
      );
      await page.eval(
        `document.querySelector("#ovGrid .ot[tabindex='0']").focus()`,
      );
      await page.eval(`document.activeElement.dispatchEvent(new KeyboardEvent(
          "keydown", { key: "End", bubbles: true }
        ))`);
      assert.equal(
        await page.eval("document.activeElement.dataset.id"),
        ids.at(-1),
        "End moves focus to the final feature",
      );
      await page.eval(`document.activeElement.dispatchEvent(new KeyboardEvent(
          "keydown", { key: "Home", bubbles: true }
        ))`);
      assert.equal(
        await page.eval("document.activeElement.dataset.id"),
        ids[0],
        "Home moves focus to the first feature",
      );
      await page.eval(`document.activeElement.dispatchEvent(new KeyboardEvent(
          "keydown", { key: "ArrowDown", bubbles: true }
        ))`);
      assert.equal(
        await page.eval("document.activeElement.dataset.id"),
        ids[1],
        "ArrowDown moves to the nearest feature in the next area row",
      );
      await page.eval(`document.activeElement.dispatchEvent(new KeyboardEvent(
          "keydown", { key: "ArrowLeft", bubbles: true }
        ))`);
      assert.equal(
        await page.eval("document.activeElement.dataset.id"),
        ids[0],
        "ArrowLeft moves to the preceding feature",
      );

      await page.eval(
        `document.querySelector('.ot[data-id="report-export"]').click()`,
      );
      assert.ok(
        await until(() =>
          page.eval("!document.getElementById('drawer').hidden"),
        ),
        "feature activation delegates to the existing drawer",
      );
      await page.eval(`document.dispatchEvent(new KeyboardEvent(
          "keydown", { key: "Escape", bubbles: true }
        ))`);
      assert.ok(
        await until(() =>
          page.eval("document.getElementById('drawer').hidden"),
        ),
      );

      await page.eval(`document.querySelector("#ovGrid .ov-ch").click()`);
      assert.ok(
        await until(() => page.eval("location.hash === '#table'")),
        "phase navigation uses the legacy table route",
      );
      assert.equal(
        await page.eval("document.querySelector('#ovGrid .ot') === null"),
        true,
        "leaving Overview unmounts its React root",
      );
      await page.eval(
        `document.querySelector('#fhead [data-mode="map"]').click()`,
      );
      assert.ok(
        await until(() =>
          page.eval("document.querySelectorAll('#ovGrid .ot').length === 2"),
        ),
        "returning to Overview mounts a fresh island",
      );

      await page.eval('location.hash = "#flows"');
      assert.ok(
        await until(() =>
          page.eval(
            "location.hash === '#flows' && document.querySelector('#ovGrid') === null",
          ),
        ),
        "leaving Features unmounts the Overview island",
      );
      await page.eval('location.hash = "#overview"');
      assert.ok(
        await until(() =>
          page.eval("document.querySelectorAll('#ovGrid .ot').length === 2"),
        ),
        "returning from another view mounts the Overview island again",
      );
      assert.deepEqual(page.errors, []);
    });
  },
);

test(
  "React Overview island keeps localized phase and area labels",
  { skip: !chrome, timeout: 30000 },
  async () => {
    await withPreview("localized", async (page, url) => {
      await page.goto(url.replace("#table", "#overview"));
      assert.ok(
        await until(() =>
          page.eval("document.querySelectorAll('#ovGrid .ot').length === 3"),
        ),
      );
      const labels = await page.eval(`({
          phase: document.querySelector("#ovGrid .ov-ch .ov-pn")?.textContent,
          area: document.querySelector("#ovGrid .ov-rh .ov-an")?.textContent,
          category: document.querySelector(".ov-key[data-fkey='ovk:drawn']")?.textContent,
        })`);
      assert.match(labels.phase, /Готово/);
      assert.match(labels.area, /Профиль/);
      assert.match(labels.category, /Нарисовано/);
      assert.deepEqual(page.errors, []);
    });
  },
);

test(
  "React Flows island renders steps and delegates navigation",
  { skip: !chrome, timeout: 30000 },
  async () => {
    await withPreview("flow-preview", async (page, url) => {
      await page.goto(url.replace("#table", "#flows"));
      const ready = await until(() =>
        page.eval(`(() =>
            !!window.FeatureMapIslands?.mountFlowOverview &&
            document.querySelectorAll("#flowList .fl-item").length === 2 &&
            document.querySelector("#flowDetail h2")?.textContent === "Export a report"
          )()`),
      );
      assert.ok(ready, "the Flows island mounts");

      const rendered = await page.eval(`(() => ({
          legend: document.getElementById("flowLegend").textContent,
          selected: document.querySelector("#flowList [data-fkey='fl:export-report']")?.getAttribute("aria-current"),
          stepTitles: Array.from(document.querySelectorAll("#flowDetail .fstep h3"), (node) => node.textContent),
          stepStates: Array.from(document.querySelectorAll("#flowDetail .fstep > .sn"), (node) => node.className),
          goal: document.querySelector("#flowDetail .goal")?.textContent,
          readOnly: document.querySelector("#flowDetail .ro-note")?.textContent,
          reviewControlsDisabled: Array.from(
            document.querySelectorAll("#flowDetail .seg button"),
          ).every((button) => button.disabled),
          addNoteVisible: !!document.querySelector("#flowDetail .addnote"),
          userContentSkipsTranslation: !!document.querySelector("#flowDetail h2[data-i18n-skip]")
        }))()`);
      assert.ok(rendered.legend.includes("1"));
      assert.equal(rendered.selected, "true");
      assert.deepEqual(rendered.stepTitles, [
        "Open Reports",
        "Choose a format",
      ]);
      assert.ok(rendered.stepStates[0].includes("drawn"));
      assert.ok(rendered.stepStates[1].includes("none"));
      assert.equal(
        rendered.goal,
        "Download a report and share it with teammates.",
      );
      assert.ok(rendered.readOnly.includes("Open this page in Claude"));
      assert.equal(rendered.reviewControlsDisabled, true);
      assert.equal(rendered.addNoteVisible, false);
      assert.equal(rendered.userContentSkipsTranslation, true);

      await page.eval(
        'document.querySelector("#flowList [data-fkey=\\"fl:share-report\\"]").click()',
      );
      assert.ok(
        await until(() =>
          page.eval(`(() =>
              window.FeatureMapPanel.state.flow === "share-report" &&
              document.querySelector("#flowDetail h2")?.textContent === "Share the report"
            )()`),
        ),
        "flow selection is delegated to the legacy navigation state",
      );

      await page.eval(
        'document.querySelector("#flowList [data-fkey=\\"fl:export-report\\"]").click()',
      );
      assert.ok(
        await until(() =>
          page.eval(`(() =>
              document.querySelector("#flowDetail h2")?.textContent === "Export a report" &&
              document.querySelectorAll("#flowDetail .stepper button").length === 2
            )()`),
        ),
        "the selected flow detail follows legacy navigation state",
      );
      const scroll = await page.eval(`(() => {
          const target = document.getElementById("fs-export-report-2");
          let calls = 0;
          let options;
          target.scrollIntoView = (value) => { calls += 1; options = value; };
          document.querySelector("#flowDetail .stepper li:nth-child(2) button").click();
          return { calls, block: options?.block };
        })()`);
      assert.deepEqual(scroll, { calls: 1, block: "center" });

      await page.eval(
        'document.querySelector("#flowDetail .fsteps li:nth-child(2) .fchip").click()',
      );
      assert.equal(
        await page.eval("window.FeatureMapPanel.state.drawer"),
        "share-report",
        "feature chips delegate to the owning panel drawer",
      );
      assert.deepEqual(page.errors, []);
    });
  },
);

test(
  "failed design runtime exposes the original viewer fallback",
  { skip: !chrome, timeout: 30000 },
  async () => {
    await withPreview("broken-preview", async (page, url) => {
      await page.goto(url);
      assert.ok(
        await until(() =>
          page.eval("!!window.FeatureBind && !!window.FeatureMapPanel"),
        ),
      );
      assert.equal(await page.eval("FeatureBind.open('broken-screen')"), true);
      assert.ok(
        await until(
          () =>
            page.eval("document.querySelector('.fb-failed')?.hidden === false"),
          14000,
        ),
        "the viewer explains that the design could not render",
      );
      assert.equal(await page.eval("FeatureBind.isOpen()"), true);
      await page.eval("FeatureBind.close()");
      assert.equal(await page.eval("FeatureBind.isOpen()"), false);
      assert.equal(
        await page.eval(
          "document.body.textContent.includes('Screen with failed preview')",
        ),
        true,
      );
      assert.deepEqual(page.errors, []);
    });
  },
);

test(
  "legacy panel state stays bidirectionally linked to its Zustand stores",
  { skip: !chrome, timeout: 20000 },
  async () => {
    await withPreview("mature", async (page, url) => {
      await page.goto(url);
      assert.ok(
        await until(() =>
          page.eval(
            "window.FeatureMapPanel?.stores?.length === 7 && !!window.FeatureMapPanel?.state?.rendered",
          ),
        ),
      );

      const result = await page.eval(`(() => {
        const { state, ws, stores, pm, databaseStore } = window.FeatureMapPanel;
        const [navigationStore, featureFilters, panelViewState, panelGraphInteraction, panelDisclosureState, workspaceSession, panelAssistantState] = stores;
        const fields = ["view", "mode", "drawer", "drTab", "sel", "q", "source", "sort", "dir", "group", "rphase", "flow", "flowStep"];
        const initialNavigationValues = {
          drTab: state.drTab,
          flow: state.flow,
          flowStep: state.flowStep
        };
        const legacyValues = {
          view: "decisions", mode: "graph", drawer: "export", drTab: "work", sel: "settings",
          q: "legacy-query", source: "legacy-board", sort: "name", dir: -1,
          group: "none", rphase: "legacy-phase", flow: "legacy-flow", flowStep: "legacy-flow-2"
        };
        for (const [field, value] of Object.entries(legacyValues)) state[field] = value;
        const storeValues = Object.fromEntries(fields.map((field) => [field, navigationStore.getState()[field]]));
        const nextValues = {
          view: "boards", mode: "table", drawer: "", drTab: "overview", sel: "", q: "store-query",
          source: "", sort: "priority", dir: 1, group: "area", rphase: "next-phase",
          flow: "store-flow", flowStep: 0
        };
        navigationStore.setState(nextValues);
        state.f = { ...state.f, area: ["legacy-area"] };
        state.only = { t: "legacy-only", ids: ["export"] };
        state.ovPick = "legacy-overview-pick";
        state.sugg = true;
        state.sugFilter = "all";
        const featureFilterStoreValues = {
          area: featureFilters.getState().f.area,
          only: featureFilters.getState().only,
          ovPick: featureFilters.getState().ovPick,
          sugg: featureFilters.getState().sugg,
          sugFilter: featureFilters.getState().sugFilter
        };
        featureFilters.setFacet("phase", ["store-phase"]);
        featureFilters.setState({ only: { t: "store-only", ids: ["settings"] } });
        featureFilters.setOverviewPick("store-overview-pick");
        featureFilters.setSuggestionsIncluded(false);
        featureFilters.setSuggestionFilter("accepted");
        const featureFilterStateValues = {
          area: state.f.area,
          phase: state.f.phase,
          only: state.only,
          ovPick: state.ovPick,
          sugg: state.sugg,
          sugFilter: state.sugFilter
        };
        state.fold = { flow: 1, area: 1 };
        state.collapsed = { "area:Share": 1 };
        state.flowsOff = { onboarding: 1 };
        state.layers = { flows: true, decisions: false, screens: false, links: true };
        state.ovColor = "design";
        state.ovNames = false;
        state.qOpen = true;
        const panelViewStoreValues = {
          fold: panelViewState.getState().fold,
          collapsed: panelViewState.getState().collapsed,
          flowsOff: panelViewState.getState().flowsOff,
          layers: panelViewState.getState().layers,
          ovColor: panelViewState.getState().ovColor,
          ovNames: panelViewState.getState().ovNames,
          qOpen: panelViewState.getState().qOpen
        };
        panelViewState.toggleFacetSection("flow");
        panelViewState.toggleFeatureGroup("area:Share");
        panelViewState.setFlowEnabled("onboarding", true);
        panelViewState.setFlowEnabled("sharing", false);
        panelViewState.toggleLayer("decisions");
        panelViewState.setLayerEnabled("flows", false);
        panelViewState.setOverviewColor("ready");
        panelViewState.setOverviewNames(true);
        panelViewState.toggleQueue();
        const panelViewStateValues = {
          fold: state.fold,
          collapsed: state.collapsed,
          flowsOff: state.flowsOff,
          layers: state.layers,
          ovColor: state.ovColor,
          ovNames: state.ovNames,
          qOpen: state.qOpen
        };
        const graphInteractionFields = ["gsel", "peek", "gpop", "listNew", "popFocus", "listDel", "qDrag", "linkKind"];
        const legacyGraphInteractionValues = {
          gsel: ["legacy-a", "legacy-b"], peek: "legacy-peek", gpop: "lists",
          listNew: true, popFocus: "lists", listDel: "legacy-list",
          qDrag: "legacy-drag", linkKind: "related"
        };
        for (const [field, value] of Object.entries(legacyGraphInteractionValues)) state[field] = value;
        const graphInteractionStoreValues = Object.fromEntries(graphInteractionFields.map((field) => [field, panelGraphInteraction.getState()[field]]));
        const nextGraphInteractionValues = {
          gsel: ["store-a"], peek: "store-peek", gpop: "filters", listNew: false,
          popFocus: "filters", listDel: "store-list", qDrag: "", linkKind: "needs"
        };
        panelGraphInteraction.setState(nextGraphInteractionValues);
        const graphInteractionStateValues = Object.fromEntries(graphInteractionFields.map((field) => [field, state[field]]));
        const disclosureFields = ["openTA", "allEls", "actAll"];
        const legacyDisclosureValues = {
          openTA: { "legacy-note": 1 }, allEls: { "legacy-feature": true }, actAll: true
        };
        for (const [field, value] of Object.entries(legacyDisclosureValues)) state[field] = value;
        const disclosureStoreValues = Object.fromEntries(disclosureFields.map((field) => [field, panelDisclosureState.getState()[field]]));
        const nextDisclosureValues = {
          openTA: { "store-note": 1 }, allEls: { "store-feature": false }, actAll: false
        };
        panelDisclosureState.setState(nextDisclosureValues);
        const disclosureStateValues = Object.fromEntries(disclosureFields.map((field) => [field, state[field]]));
        state.ws = {
          "legacy-feature": {
            kind: "risk", answer: "legacy answer", title: "Legacy title", saveKind: "risk",
            busy: true, err: "legacy error", can: "available", sending: false, sent: "", err2: "",
            taskNotice: "Legacy notice"
          }
        };
        const assistantStoreLegacyValues = panelAssistantState.getState().ws["legacy-feature"];
        panelAssistantState.setKind("legacy-feature", "question");
        panelAssistantState.beginAnswer("legacy-feature", "Store title", "criterion");
        panelAssistantState.setAnswer("legacy-feature", "Streamed answer");
        panelAssistantState.completeAnswer("legacy-feature", "Final answer");
        panelAssistantState.setPermissionStatus("legacy-feature", "available");
        panelAssistantState.beginSend("legacy-feature");
        panelAssistantState.completeSend("legacy-feature", "2026-12-13T18:00:00.000Z");
        const assistantStateValues = state.ws["legacy-feature"];
        panelAssistantState.setTaskNotice("legacy-feature", "Task task-1 saved.");
        const assistantTaskNoticeFromStore = state.ws["legacy-feature"].taskNotice;
        state.ws = {
          ...state.ws,
          "legacy-feature": {
            ...state.ws["legacy-feature"],
            taskNotice: "Legacy updated notice"
          }
        };
        const assistantTaskNoticeFromLegacy = panelAssistantState.getState().ws["legacy-feature"].taskNotice;
        const assistantDefaultValues = panelAssistantState.getFeature("new-feature");
        const legacySessionValues = {
          peek: "legacy-peek", focus: "legacy-focus", list: "legacy-list",
          menu: "legacy-menu", confirmDeleteList: "legacy-delete",
          listQuery: "legacy-query", menuFocus: true
        };
        for (const [field, value] of Object.entries(legacySessionValues)) ws[field] = value;
        const sessionStoreValues = Object.fromEntries(Object.keys(legacySessionValues).map((field) => [field, workspaceSession.getState()[field]]));
        const nextSessionValues = {
          peek: "store-peek", focus: "store-focus", list: "store-list",
          menu: "store-menu", confirmDeleteList: "store-delete",
          listQuery: "store-query", menuFocus: false
        };
        workspaceSession.setState(nextSessionValues);
        const legacyDatabaseValues = {
          mode: "live", canWrite: true, pending: 3,
          feat: { legacy: { note: "legacy update" } }
        };
        for (const [field, value] of Object.entries(legacyDatabaseValues)) pm[field] = value;
        const databaseStoreValues = {
          mode: databaseStore.getState().mode,
          canWrite: databaseStore.getState().canWrite,
          pending: databaseStore.getState().pending,
          feat: databaseStore.getState().feat
        };
        const nextDatabaseValues = {
          mode: "readonly", canWrite: false, pending: 1,
          feat: { store: { note: "store update" } }
        };
        databaseStore.setState(nextDatabaseValues);
        return {
          initialNavigationValues,
          storeValues,
          stateValues: Object.fromEntries(fields.map((field) => [field, state[field]])),
          featureFilterStoreValues,
          featureFilterStateValues,
          panelViewStoreValues,
          panelViewStateValues,
          graphInteractionStoreValues,
          graphInteractionStateValues,
          disclosureStoreValues,
          disclosureStateValues,
          assistantStoreLegacyValues,
          assistantStateValues,
          assistantTaskNoticeFromStore,
          assistantTaskNoticeFromLegacy,
          assistantDefaultValues,
          sessionStoreValues,
          sessionStateValues: Object.fromEntries(Object.keys(nextSessionValues).map((field) => [field, ws[field]])),
          assistantStoreRegistered: stores[6] === panelAssistantState,
          databaseStoreValues,
          databaseStateValues: {
            mode: pm.mode, canWrite: pm.canWrite, pending: pm.pending, feat: pm.feat
          },
          enumerable: [...fields, "ovPick", "ws", ...Object.keys(legacyGraphInteractionValues), ...Object.keys(legacyDisclosureValues)].every((field) => Object.keys(state).includes(field)) && Object.keys(legacySessionValues).every((field) => Object.keys(ws).includes(field))
        };
      })()`);

      assert.equal(result.initialNavigationValues.drTab, "");
      assert.equal(typeof result.initialNavigationValues.flow, "string");
      assert.equal(result.initialNavigationValues.flowStep, 0);
      assert.deepEqual(result.storeValues, {
        view: "decisions",
        mode: "graph",
        drawer: "export",
        drTab: "work",
        sel: "settings",
        q: "legacy-query",
        source: "legacy-board",
        sort: "name",
        dir: -1,
        group: "none",
        rphase: "legacy-phase",
        flow: "legacy-flow",
        flowStep: "legacy-flow-2",
      });
      assert.deepEqual(result.stateValues, {
        view: "boards",
        mode: "table",
        drawer: "",
        drTab: "overview",
        sel: "",
        q: "store-query",
        source: "",
        sort: "priority",
        dir: 1,
        group: "area",
        rphase: "next-phase",
        flow: "store-flow",
        flowStep: 0,
      });
      assert.deepEqual(result.featureFilterStoreValues, {
        area: ["legacy-area"],
        only: { t: "legacy-only", ids: ["export"] },
        ovPick: "legacy-overview-pick",
        sugg: true,
        sugFilter: "all",
      });
      assert.deepEqual(result.featureFilterStateValues, {
        area: ["legacy-area"],
        phase: ["store-phase"],
        only: { t: "store-only", ids: ["settings"] },
        ovPick: "store-overview-pick",
        sugg: false,
        sugFilter: "accepted",
      });
      assert.deepEqual(result.panelViewStoreValues, {
        fold: { flow: 1, area: 1 },
        collapsed: { "area:Share": 1 },
        flowsOff: { onboarding: 1 },
        layers: { flows: true, decisions: false, screens: false, links: true },
        ovColor: "design",
        ovNames: false,
        qOpen: true,
      });
      assert.deepEqual(result.panelViewStateValues, {
        fold: { area: 1 },
        collapsed: {},
        flowsOff: { sharing: 1 },
        layers: { flows: false, decisions: true, screens: false, links: true },
        ovColor: "ready",
        ovNames: true,
        qOpen: false,
      });
      assert.deepEqual(result.graphInteractionStoreValues, {
        gsel: ["legacy-a", "legacy-b"],
        peek: "legacy-peek",
        gpop: "lists",
        listNew: true,
        popFocus: "lists",
        listDel: "legacy-list",
        qDrag: "legacy-drag",
        linkKind: "related",
      });
      assert.deepEqual(result.graphInteractionStateValues, {
        gsel: ["store-a"],
        peek: "store-peek",
        gpop: "filters",
        listNew: false,
        popFocus: "filters",
        listDel: "store-list",
        qDrag: "",
        linkKind: "needs",
      });
      assert.deepEqual(result.disclosureStoreValues, {
        openTA: { "legacy-note": 1 },
        allEls: { "legacy-feature": true },
        actAll: true,
      });
      assert.deepEqual(result.disclosureStateValues, {
        openTA: { "store-note": 1 },
        allEls: { "store-feature": false },
        actAll: false,
      });
      assert.deepEqual(result.assistantStoreLegacyValues, {
        kind: "risk",
        answer: "legacy answer",
        title: "Legacy title",
        saveKind: "risk",
        busy: true,
        err: "legacy error",
        can: "available",
        sending: false,
        sent: "",
        err2: "",
        taskNotice: "Legacy notice",
      });
      assert.deepEqual(result.assistantStateValues, {
        kind: "question",
        answer: "Final answer",
        title: "Store title",
        saveKind: "criterion",
        busy: false,
        err: "",
        can: "available",
        sending: false,
        sent: "2026-12-13T18:00:00.000Z",
        err2: "",
        taskNotice: "",
      });
      assert.equal(result.assistantTaskNoticeFromStore, "Task task-1 saved.");
      assert.equal(
        result.assistantTaskNoticeFromLegacy,
        "Legacy updated notice",
      );
      assert.deepEqual(result.assistantDefaultValues, {
        kind: "idea",
        answer: "",
        title: "",
        saveKind: "idea",
        busy: false,
        err: "",
        can: "",
        sending: false,
        sent: "",
        err2: "",
        taskNotice: "",
      });
      assert.equal(result.assistantStoreRegistered, true);
      assert.deepEqual(result.sessionStoreValues, {
        peek: "legacy-peek",
        focus: "legacy-focus",
        list: "legacy-list",
        menu: "legacy-menu",
        confirmDeleteList: "legacy-delete",
        listQuery: "legacy-query",
        menuFocus: true,
      });
      assert.deepEqual(result.sessionStateValues, {
        peek: "store-peek",
        focus: "store-focus",
        list: "store-list",
        menu: "store-menu",
        confirmDeleteList: "store-delete",
        listQuery: "store-query",
        menuFocus: false,
      });
      assert.deepEqual(result.databaseStoreValues, {
        mode: "live",
        canWrite: true,
        pending: 3,
        feat: { legacy: { note: "legacy update" } },
      });
      assert.deepEqual(result.databaseStateValues, {
        mode: "readonly",
        canWrite: false,
        pending: 1,
        feat: { store: { note: "store update" } },
      });
      assert.equal(result.enumerable, true);
      assert.deepEqual(page.errors, []);
    });
  },
);

test(
  "localized labels remain usable at a narrow viewport",
  { skip: !chrome, timeout: 20000 },
  async () => {
    await withPreview("localized", async (page, url) => {
      await page.viewport(375, 812);
      await page.goto(url);
      const result = await until(async () => {
        const state = await page.eval(`({
        localized: document.body.textContent.includes("Настройки и параметры доступа"),
        rendered: !!window.FeatureMapPanel?.state?.rendered,
        width: window.innerWidth,
        scrollWidth: document.documentElement.scrollWidth,
        rows: document.querySelectorAll("tr.fr").length
      })`);
        return state.localized && state.rendered && state.rows > 0
          ? state
          : null;
      });
      assert.ok(result, "localized table is rendered");
      assert.equal(result.width, 375);
      assert.ok(
        result.scrollWidth <= result.width + 1,
        `page overflows by ${result.scrollWidth - result.width}px`,
      );
      assert.deepEqual(page.errors, []);
    });
  },
);

test(
  "Reference preserves project HTML, both sections, route aliases and themes",
  { skip: !chrome, timeout: 30000 },
  async () => {
    const referenceHtml = `
      <section class="view" id="v-product" hidden aria-labelledby="prod-h">
        <div class="vhead"><h1 id="prod-h">Reference fixture</h1></div>
        <div class="prose-sec" data-reference-marker="preserved">
          <p>Custom project reference content.</p>
          <svg viewBox="0 0 10 10" aria-label="Reference mark"><circle cx="5" cy="5" r="4"></circle></svg>
        </div>
      </section>
      <section class="view" id="v-about" hidden aria-labelledby="about-h">
        <h2 id="about-h" class="ref-h">About this map</h2>
        <p data-about-marker>Custom project background.</p>
      </section>
    `;

    await withPreview(
      "sample",
      async (page, url) => {
        await page.goto(url.replace("#table", "#reference"));
        const readReferenceState = () =>
          page.eval(`(() => {
            const product = document.getElementById("v-product");
            const about = document.getElementById("v-about");
            const nav = document.querySelector('#nav a[data-view="reference"]');
            return window.FeatureMapPanel?.state?.view === "reference" &&
              product && about && !product.hidden && !about.hidden &&
              nav?.getAttribute("aria-current") === "page"
              ? {
                  hash: location.hash,
                  productTitle: product.querySelector("h1")?.textContent,
                  productText: product.querySelector("[data-reference-marker]")?.textContent.trim(),
                  marker: product.querySelector("[data-reference-marker]")?.getAttribute("data-reference-marker"),
                  svg: !!product.querySelector('svg[aria-label="Reference mark"]'),
                  aboutTitle: about.querySelector("h2")?.textContent,
                  aboutText: about.querySelector("[data-about-marker]")?.textContent.trim(),
                  navCurrent: nav.getAttribute("aria-current"),
                }
              : null;
          })()`);

        const canonical = await until(readReferenceState);
        assert.ok(
          canonical,
          "the canonical Reference route shows both sections",
        );
        assert.equal(canonical.hash, "#reference");
        assert.equal(canonical.productTitle, "Reference fixture");
        assert.equal(
          canonical.productText,
          "Custom project reference content.",
        );
        assert.equal(canonical.marker, "preserved");
        assert.equal(canonical.svg, true);
        assert.equal(canonical.aboutTitle, "About this map");
        assert.equal(canonical.aboutText, "Custom project background.");
        assert.equal(canonical.navCurrent, "page");

        for (const alias of ["product", "about"]) {
          await page.eval(`location.hash = ${JSON.stringify(`#${alias}`)}`);
          const aliased = await until(async () => {
            const state = await readReferenceState();
            return state?.hash === `#${alias}` ? state : null;
          });
          assert.ok(aliased, `#${alias} remains an alias for Reference`);
          assert.equal(aliased.productTitle, "Reference fixture");
          assert.equal(aliased.aboutTitle, "About this map");
        }

        const themeState = await page.eval(`(() => {
          const root = document.documentElement;
          root.dataset.theme = "light";
          const light = getComputedStyle(root).getPropertyValue("--bg").trim();
          root.dataset.theme = "dark";
          const dark = getComputedStyle(root).getPropertyValue("--bg").trim();
          return {
            light,
            dark,
            productVisible: !document.getElementById("v-product").hidden,
            aboutVisible: !document.getElementById("v-about").hidden,
          };
        })()`);
        assert.notEqual(themeState.light, themeState.dark);
        assert.equal(themeState.productVisible, true);
        assert.equal(themeState.aboutVisible, true);
        assert.deepEqual(page.errors, []);
      },
      { referenceHtml },
    );
  },
);

test(
  "Reference fallback renders and remains reachable when project HTML is absent",
  { skip: !chrome, timeout: 30000 },
  async () => {
    await withPreview(
      "sample",
      async (page, url) => {
        await page.goto(url.replace("#table", "#reference"));
        const fallback = await until(() =>
          page.eval(`(() => {
            const product = document.getElementById("v-product");
            return window.FeatureMapPanel?.state?.view === "reference" &&
              product && !product.hidden &&
              product.textContent.includes("Product rules and notes go in reference.html")
              ? { title: product.querySelector("h1")?.textContent, about: !!document.getElementById("v-about") }
              : null;
          })()`),
        );
        assert.ok(fallback, "the generic Reference section is rendered");
        assert.equal(fallback.title, "Reference");
        assert.equal(fallback.about, false);

        await page.eval('location.hash = "#about"');
        const alias = await until(() =>
          page.eval(`(() => {
            const product = document.getElementById("v-product");
            return location.hash === "#about" &&
              window.FeatureMapPanel?.state?.view === "reference" &&
              product && !product.hidden;
          })()`),
        );
        assert.ok(alias, "the #about alias works with the fallback section");
        assert.deepEqual(page.errors, []);
      },
      { referenceHtml: null },
    );
  },
);

test(
  "React drawer header preserves navigation, copy and close behavior",
  { skip: !chrome, timeout: 30000 },
  async () => {
    await withPreview("conflicting-designs", async (page, url) => {
      await page.goto(url);
      const first = await until(() =>
        page.eval(`(() => {
            const row = document.querySelector("#ft tbody tr.fr");
            return row ? { id: row.dataset.id, name: row.querySelector(".fname")?.textContent } : null;
          })()`),
      );
      assert.ok(first, "the feature table has a row to open");
      await page.eval(
        'document.querySelector("#ft tbody tr.fr .fname").click()',
      );
      const header = await until(() =>
        page.eval(`(() => {
            const drawer = document.getElementById("drawer");
            const top = drawer.querySelector(":scope > .dr-top");
            const previous = top?.querySelector('[aria-label="Previous feature (k)"]');
            const next = top?.querySelector('[aria-label="Next feature (j)"]');
            const id = top?.querySelector(".dr-crumb .mono")?.textContent;
            return !drawer.hidden && top && previous && next && id
              ? { id, previousDisabled: previous.disabled, nextDisabled: next.disabled }
              : null;
          })()`),
      );
      assert.ok(
        header,
        "React renders the drawer header as a direct drawer child",
      );
      assert.equal(header.id, first.id);
      assert.equal(header.previousDisabled, true);
      assert.equal(header.nextDisabled, false);

      await page.eval(`(() => {
          window.__copiedLink = "";
          Object.defineProperty(navigator, "clipboard", {
            configurable: true,
            value: { writeText: async (text) => { window.__copiedLink = text; } },
          });
          document.querySelector('#drawer .dr-top [aria-label="Copy a link to this feature"]').click();
        })()`);
      const copiedLink = await until(() =>
        page.eval("window.__copiedLink || null"),
      );
      assert.ok(copiedLink?.endsWith("#f-" + first.id));

      await page.eval(
        "document.querySelector('#drawer .dr-top [aria-label=\"Next feature (j)\"]').click()",
      );
      const nextId = await until(() =>
        page.eval(`(() => {
            const id = document.querySelector("#drawer > .dr-top .dr-crumb .mono")?.textContent;
            return id && id !== ${JSON.stringify(first.id)} ? id : null;
          })()`),
      );
      assert.ok(nextId, "next navigation opens the following feature");
      await page.eval(
        "document.querySelector('#drawer .dr-top [aria-label=\"Close details (Esc)\"]').click()",
      );
      assert.equal(
        await page.eval('document.getElementById("drawer").hidden'),
        true,
        "the close action hides the drawer",
      );
      assert.deepEqual(page.errors, []);
    });
  },
);

test(
  "React drawer header translates accessible labels and tooltips",
  { skip: !chrome, timeout: 60000 },
  async () => {
    const expected = [
      ["Скопировать ссылку на функцию", "Скопировать ссылку"],
      ["Предыдущая функция (k)", "Предыдущая (k)"],
      ["Следующая функция (j)", "Следующая (j)"],
      ["Закрыть подробности (Esc)", "Закрыть (Esc)"],
    ];

    await withPreview(
      "localized",
      async (page, url) => {
        await page.goto(url);
        assert.ok(
          await until(() =>
            page.eval(
              "!!document.querySelector('tr.fr[data-id=\"profile-settings\"] .fname')",
            ),
          ),
          "the localized fixture exposes a feature to open",
        );
        await page.eval(
          "document.querySelector('tr.fr[data-id=\"profile-settings\"] .fname').click()",
        );
        assert.ok(
          await until(() =>
            page.eval(
              'document.querySelector("#drawer .dr-top button")?.title === "Скопировать ссылку"',
            ),
          ),
          "the drawer header finishes translating its tooltip",
        );
        const header = await page.eval(`(() => {
          const top = document.querySelector("#drawer > .dr-top");
          return top ? {
            labels: [...top.querySelectorAll("button")].map((button) => [
              button.getAttribute("aria-label"),
              button.title,
            ]),
            skipped: top.hasAttribute("data-i18n-skip"),
          } : null;
        })()`);
        assert.deepEqual(header?.labels, expected);
        assert.equal(header.skipped, true);
        assert.deepEqual(page.errors, []);
      },
      { language: "ru" },
    );
  },
);

test(
  "React feature drawer island renders plan controls in the legacy preview",
  { skip: !chrome, timeout: 30000 },
  async () => {
    await withPreview(
      "conflicting-designs",
      async (page, url) => {
        await page.goto(url);
        const row = await until(() =>
          page.eval(
            `!!window.FeatureMapIslands?.mountFeaturePlanControls && !!document.querySelector('tr.fr[data-id="report-export"] .fname')`,
          ),
        );
        assert.ok(
          row,
          "the drawer island is exposed and the feature is listed",
        );
        await page.eval(
          `document.querySelector('tr.fr[data-id="report-export"] .fname').click()`,
        );
        const controls = await until(() =>
          page.eval(`(() => {
            const drawer = document.getElementById("drawer");
            const phase = drawer.querySelector("#dr-phase");
            const plan = drawer.querySelector(".dr-sec .pmgrid");
            const priorities = drawer.querySelectorAll('[data-fkey^="dr-prio:"]');
            return !drawer.hidden && phase && priorities.length
              ? {
                  phase: phase.value,
                  phaseLabel: phase.selectedOptions[0]?.textContent,
                  priorityLabel: plan.querySelector(".seg")?.getAttribute("aria-label"),
                  priorityText: plan.querySelector(".l")?.textContent,
                  phaseText: plan.querySelector('label[for="dr-phase"]')?.textContent,
                  skipped: plan.hasAttribute("data-i18n-skip"),
                  disabled: phase.disabled && [...priorities].every((item) => item.disabled),
                }
              : null;
          })()`),
        );
        assert.ok(controls, "React renders the feature plan controls");
        assert.equal(controls.phase, "ready");
        assert.match(controls.phaseLabel, /по плану/);
        assert.equal(controls.priorityLabel, "Приоритет для Export report");
        assert.equal(controls.priorityText, "Приоритет");
        assert.equal(controls.phaseText, "Этап");
        assert.equal(controls.skipped, true);
        assert.equal(controls.disabled, true);
        assert.deepEqual(
          await page.eval(`(() => {
            const plan = document.querySelector('#drawer .dr-sec .pmgrid');
            return {
              priorityGroups: plan.querySelectorAll('.seg').length,
              phaseControls: plan.querySelectorAll('#dr-phase').length,
            };
          })()`),
          { priorityGroups: 1, phaseControls: 1 },
          "React owns the plan controls without leaving duplicate legacy controls",
        );

        await page.eval(
          "(() => { window.__initialPlanHost = document.querySelector('#drawer .dr-sec .pmgrid'); document.querySelector('#drawer [data-fkey=\"dt:work\"]').click(); })()",
        );
        assert.deepEqual(
          await until(() =>
            page.eval(`({
              removed: !window.__initialPlanHost.isConnected,
              unmounted: window.__initialPlanHost.childElementCount === 0,
              workspaceSelected: document.querySelector('#drawer [data-fkey="dt:work"]')?.getAttribute('aria-selected') === 'true',
            })`),
          ),
          { removed: true, unmounted: true, workspaceSelected: true },
          "switching drawer tabs unmounts the React plan controls",
        );

        await page.eval(
          "document.querySelector('#drawer [data-fkey=\"dt:overview\"]').click()",
        );
        await until(() => page.eval("!!document.getElementById('dr-phase')"));
        await page.eval(
          "(() => { window.__currentPlanHost = document.querySelector('#drawer .dr-sec .pmgrid'); document.querySelector('#drawer [data-fkey=dr-close]').click(); })()",
        );
        assert.deepEqual(
          await page.eval(`({
            hidden: document.getElementById('drawer').hidden,
            unmounted: window.__currentPlanHost.childElementCount === 0,
          })`),
          { hidden: true, unmounted: true },
          "closing the drawer unmounts the React plan controls",
        );
        await page.eval(
          `document.querySelector('tr.fr[data-id="report-export"] .fname').click()`,
        );
        await until(() => page.eval("!!document.getElementById('dr-phase')"));
        assert.equal(
          await page.eval(
            "document.querySelectorAll('#drawer .dr-sec .pmgrid .seg').length",
          ),
          1,
          "the drawer can mount the React controls again after closing",
        );
        assert.deepEqual(page.errors, []);
      },
      { language: "ru" },
    );
  },
);

test(
  "React feature note editor preserves drafts across drawer lifecycle and saves pending input",
  { skip: !chrome, timeout: 30000 },
  async () => {
    await withPreview(
      "conflicting-designs",
      async (page, url) => {
        await page.goto(url);
        assert.ok(
          await until(() =>
            page.eval(
              `!!window.FeatureMapIslands?.mountFeatureNoteEditor && window.FeatureMapPanel?.pm?.db && window.FeatureMapPanel.pm.canWrite === true && window.__featureMapDevHost && !!document.querySelector('tr.fr[data-id="report-export"] .fname')`,
            ),
          ),
          "the feature note editor and writable mock database are ready",
        );
        const originalNote = "Persisted starting note";
        await page.eval(`window.__featureMapDevHost.push("pmFeatures", {
          "report-export": {
            note: ${JSON.stringify(originalNote)},
            by: "dev-user",
            at: "2026-12-15T20:00:00.000Z",
            operationId: "seed-note"
          }
        })`);
        assert.equal(
          await until(() =>
            page.eval(
              `window.FeatureMapPanel.pm.feat["report-export"]?.note === ${JSON.stringify(originalNote)}`,
            ),
          ),
          true,
          "the initial note is loaded from the mock database",
        );
        await page.eval(
          `document.querySelector('tr.fr[data-id="report-export"] .fname').click()`,
        );
        assert.ok(
          await until(() =>
            page.eval(
              `!!document.querySelector('#drawer textarea[data-fkey="ta:feat:report-export"]')`,
            ),
          ),
          "the feature note editor mounts in the plan section",
        );

        const draft = "Draft survives drawer remounts";
        await page.eval(`(() => {
          const input = document.querySelector('#drawer textarea[data-fkey="ta:feat:report-export"]');
          const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set;
          setter.call(input, ${JSON.stringify(draft)});
          input.dispatchEvent(new Event("input", { bubbles: true }));
        })()`);

        await page.eval("window.dispatchEvent(new Event('hashchange'))");
        assert.equal(
          await until(() =>
            page.eval(
              `document.querySelector('#drawer textarea[data-fkey="ta:feat:report-export"]')?.value === ${JSON.stringify(draft)}`,
            ),
          ),
          true,
          "an ordinary drawer rerender restores the unsaved draft",
        );
        assert.equal(
          await page.eval(
            `window.__featureMapDevHost.documents.pmFeatures["report-export"]?.note || ""`,
          ),
          originalNote,
          "the database retains its saved value while the debounce is pending",
        );
        assert.equal(
          await page.eval(`window.__featureMapDevHost.writes.some(write =>
            write.name === "pmFeatures" && write.id === "report-export"
            && write.value.note === ${JSON.stringify(draft)}
          )`),
          false,
          "no database write occurs before the debounce expires",
        );

        await page.eval(
          `document.querySelector('#drawer [data-fkey="dt:work"]').click()`,
        );
        await page.eval(
          `document.querySelector('#drawer [data-fkey="dt:overview"]').click()`,
        );
        assert.equal(
          await until(() =>
            page.eval(
              `document.querySelector('#drawer textarea[data-fkey="ta:feat:report-export"]')?.value === ${JSON.stringify(draft)}`,
            ),
          ),
          true,
          "switching drawer tabs restores the draft when Overview is reopened",
        );

        await page.eval(
          `document.querySelector('#drawer [data-fkey="dr-close"]').click()`,
        );
        assert.equal(
          await page.eval(`document.getElementById("drawer").hidden`),
          true,
          "the drawer closes while the save remains pending",
        );
        await page.eval(
          `document.querySelector('tr.fr[data-id="report-export"] .fname').click()`,
        );
        assert.equal(
          await until(() =>
            page.eval(
              `document.querySelector('#drawer textarea[data-fkey="ta:feat:report-export"]')?.value === ${JSON.stringify(draft)}`,
            ),
          ),
          true,
          "closing and reopening the drawer restores the pending draft",
        );

        await page.eval(
          `document.querySelector('#drawer [data-fkey="dr-close"]').click()`,
        );
        assert.equal(
          await until(
            () =>
              page.eval(
                `window.__featureMapDevHost.documents.pmFeatures["report-export"]?.note === ${JSON.stringify(draft)} && window.__featureMapDevHost.writes.some(write => write.kind === "update" && write.name === "pmFeatures" && write.id === "report-export" && write.value.note === ${JSON.stringify(draft)})`,
              ),
            5000,
          ),
          true,
          "the host-owned debounce persists the note after the editor unmounts",
        );

        await page.eval(
          `document.querySelector('tr.fr[data-id="report-export"] .fname').click()`,
        );
        assert.equal(
          await until(() =>
            page.eval(
              `document.querySelector('#drawer textarea[data-fkey="ta:feat:report-export"]')?.value === ${JSON.stringify(draft)}`,
            ),
          ),
          true,
          "the saved note is restored when the feature is reopened",
        );
        assert.deepEqual(page.errors, []);
      },
      { hostMode: "concurrent-modification" },
    );
  },
);

test(
  "React feature relationship island preserves actions and drawer lifecycle",
  { skip: !chrome, timeout: 30000 },
  async () => {
    await withPreview(
      "conflicting-designs",
      async (page, url) => {
        await page.goto(url);
        assert.ok(
          await until(() =>
            page.eval(
              "window.FeatureMapPanel && document.getElementById('sync')?.dataset.s === 'local'",
            ),
          ),
          "the local panel connection finishes initializing before relationship data is prepared",
        );
        assert.ok(
          await until(() =>
            page.eval(
              `!!window.FeatureMapIslands?.mountFeatureRelationships && !!document.querySelector('tr.fr[data-id="report-export"] .fname')`,
            ),
          ),
          "the relationship island is available for the legacy drawer",
        );
        await page.eval(`(() => {
          window.FeatureMapPanel.pm.feat["report-export"] = {
            links: [{ kind: "needs", to: "breadcrumbs" }],
          };
          document.querySelector('tr.fr[data-id="report-export"] .fname').click();
        })()`);

        const relationship = await until(() =>
          page.eval(`(() => {
            const drawer = document.getElementById("drawer");
            const section = drawer.querySelector('section.dr-sec[data-i18n-skip]');
            const items = [...(section?.querySelectorAll(".g-conn li") || [])];
            const item = items.find((row) => row.querySelector(".g-ln.l-links"));
            const remove = item?.querySelector("button.ib");
            return !drawer.hidden && item && remove
              ? {
                  heading: section.querySelector("h3")?.childNodes[0]?.textContent.trim(),
                  title: item.querySelector("b")?.textContent,
                  description: item.querySelector("small")?.textContent,
                  count: section.querySelector("h3 .n")?.textContent,
                  rowCount: items.length,
                  removeLabel: remove.getAttribute("aria-label"),
                }
              : null;
          })()`),
        );
        assert.deepEqual(relationship, {
          heading: "Связи",
          title: "Нужна Workspace navigation",
          description: "Ваша связь",
          count: "3",
          rowCount: 3,
          removeLabel: "Убрать связь",
        });

        await page.eval(`(() => {
          window.__initialRelationshipHost = document.querySelector('#drawer section.dr-sec[data-i18n-skip]');
          document.querySelector('#drawer [data-fkey="dt:work"]').click();
        })()`);
        assert.deepEqual(
          await until(() =>
            page.eval(`({
              removed: !window.__initialRelationshipHost.isConnected,
              unmounted: window.__initialRelationshipHost.childElementCount === 0,
            })`),
          ),
          { removed: true, unmounted: true },
          "switching drawer tabs unmounts the previous relationship root",
        );

        await page.eval(
          "document.querySelector('#drawer [data-fkey=\"dt:overview\"]').click()",
        );
        assert.ok(
          await until(() =>
            page.eval('!!document.querySelector("#drawer .g-conn li")'),
          ),
          "the relationship presentation mounts again after switching tabs",
        );
        await page.eval(
          "document.querySelector('#drawer .g-ln.l-links')?.parentElement.querySelector('button.ib').click()",
        );
        assert.ok(
          await until(() =>
            page.eval('!!document.querySelector(".toast")?.textContent.trim()'),
          ),
          "the React remove action delegates to the legacy workspace command",
        );

        await page.eval(`(() => {
          window.__currentRelationshipHost = document.querySelector('#drawer section.dr-sec[data-i18n-skip]');
          document.querySelector('#drawer [data-fkey="dr-close"]').click();
        })()`);
        assert.deepEqual(
          await page.eval(`({
            hidden: document.getElementById("drawer").hidden,
            unmounted: window.__currentRelationshipHost.childElementCount === 0,
          })`),
          { hidden: true, unmounted: true },
          "closing the drawer unmounts the relationship root",
        );

        await page.eval(
          "document.querySelector('tr.fr[data-id=\"report-export\"] .fname').click()",
        );
        assert.ok(
          await until(() =>
            page.eval('!!document.querySelector("#drawer .g-conn li")'),
          ),
          "the relationship island mounts again when the drawer reopens",
        );
        assert.deepEqual(page.errors, []);
      },
      { language: "ru" },
    );
  },
);

test(
  "React feature details island preserves confirmation commands and drawer lifecycle",
  { skip: !chrome, timeout: 30000 },
  async () => {
    await withPreview(
      "conflicting-designs",
      async (page, url) => {
        await page.goto(url);
        assert.ok(
          await until(() =>
            page.eval(
              "window.FeatureMapPanel && document.getElementById('sync')?.dataset.s === 'local'",
            ),
          ),
          "the local panel connection finishes initializing before details are prepared",
        );
        await page.eval(
          `document.querySelector('tr.fr[data-id="report-export"] .fname').click()`,
        );

        const initial = await until(() =>
          page.eval(`(() => {
            const head = document.querySelector('#drawer .dr-head[data-i18n-skip]');
            return head?.querySelector('.dr-title')
              ? {
                  title: head.querySelector('.dr-title').textContent,
                  description: head.querySelector('.dr-desc')?.textContent,
                  provenance: head.querySelector('.prov')?.textContent,
                  confirm: !!head.querySelector('[data-fkey="confirm:report-export"]'),
                  hasPhase: !!head.querySelector('.dr-pills .ph'),
                  hasStatus: !!head.querySelector('.dr-pills .st'),
                }
              : null;
          })()`),
        );
        assert.equal(initial.title, "Export report");
        assert.ok(initial.description);
        assert.ok(initial.provenance.includes("Черновик Claude"));
        assert.ok(initial.provenance.includes("Статус из списка функций"));
        assert.equal(initial.confirm, false);
        assert.equal(initial.hasPhase, true);
        assert.equal(initial.hasStatus, true);

        await page.eval(`(() => {
          const pm = window.FeatureMapPanel.pm;
          const doc = { set: () => Promise.resolve() };
          pm.db = { collection: () => ({ doc: () => doc }) };
          pm.canWrite = true;
          window.dispatchEvent(new Event('hashchange'));
        })()`);
        assert.ok(
          await until(() =>
            page.eval(
              '!!document.querySelector("#drawer [data-fkey=\\"confirm:report-export\\"]")',
            ),
          ),
          "write access exposes the confirmation command through React",
        );

        await page.eval(
          'document.querySelector("#drawer [data-fkey=\\"confirm:report-export\\"]").click()',
        );
        assert.ok(
          await until(() =>
            page.eval(
              'window.FeatureMapPanel.pm.feat["report-export"]?.confirmed === true',
            ),
          ),
          "confirm delegates to the existing feature command and updates saved state",
        );
        assert.ok(
          await until(() =>
            page.eval(
              'document.querySelector("#drawer .prov")?.textContent.includes("Подтверждено")',
            ),
          ),
          "the confirmed provenance remains localized",
        );
        assert.ok(
          await until(() =>
            page.eval(
              '!!document.querySelector("#drawer [data-fkey=\\"unconfirm:report-export\\"]")',
            ),
          ),
          "confirmed details expose the existing undo action",
        );

        await page.eval(
          'document.querySelector("#drawer [data-fkey=\\"unconfirm:report-export\\"]").click()',
        );
        assert.ok(
          await until(() =>
            page.eval(
              'window.FeatureMapPanel.pm.feat["report-export"]?.confirmed === false',
            ),
          ),
          "undo delegates to the existing feature command",
        );

        await page.eval(`(() => {
          const pm = window.FeatureMapPanel.pm;
          pm.canWrite = false;
          window.dispatchEvent(new Event('hashchange'));
        })()`);
        assert.ok(
          await until(() =>
            page.eval(
              '!document.querySelector("#drawer [data-fkey=\\"confirm:report-export\\"]") && !document.querySelector("#drawer [data-fkey=\\"unconfirm:report-export\\"]")',
            ),
          ),
          "read-only details keep their content and hide confirmation actions",
        );

        await page.eval(`(() => {
          window.__oldDetailsHost = document.querySelector('#drawer .dr-head[data-i18n-skip]');
          window.dispatchEvent(new Event('hashchange'));
        })()`);
        assert.deepEqual(
          await until(() =>
            page.eval(`({
              removed: !window.__oldDetailsHost.isConnected,
              unmounted: window.__oldDetailsHost.childElementCount === 0,
              remounted: !!document.querySelector('#drawer .dr-head[data-i18n-skip] .dr-title'),
            })`),
          ),
          { removed: true, unmounted: true, remounted: true },
          "rerendering the drawer unmounts the previous details root before mounting a new one",
        );

        await page.eval(`(() => {
          window.__currentDetailsHost = document.querySelector('#drawer .dr-head[data-i18n-skip]');
          document.querySelector('#drawer [data-fkey="dr-close"]').click();
        })()`);
        assert.deepEqual(
          await page.eval(`({
            hidden: document.getElementById('drawer').hidden,
            unmounted: window.__currentDetailsHost.childElementCount === 0,
          })`),
          { hidden: true, unmounted: true },
          "closing the drawer unmounts the details root",
        );
        await page.eval(
          "document.querySelector('tr.fr[data-id=\"report-export\"] .fname').click()",
        );
        assert.ok(
          await until(() =>
            page.eval(
              '!!document.querySelector("#drawer .dr-head[data-i18n-skip] .dr-title")',
            ),
          ),
          "the details island mounts again when the drawer reopens",
        );
        assert.deepEqual(page.errors, []);
      },
      { language: "ru" },
    );
  },
);

test(
  "React feature Workspace island preserves commands, drafts and asynchronous work",
  { skip: !chrome, timeout: 30000 },
  async () => {
    await withPreview("conflicting-designs", async (page, url) => {
      await page.goto(url);
      assert.ok(
        await until(() =>
          page.eval(
            "window.FeatureMapPanel && document.getElementById('sync')?.dataset.s === 'local'",
          ),
        ),
        "the local panel connection finishes before Workspace setup",
      );

      await page.eval(`(() => {
          const pm = window.FeatureMapPanel.pm;
          const doc = {
            set: async () => ({}),
            delete: async () => ({}),
          };
          pm.db = { collection: () => ({ doc: () => doc }) };
          pm.uid = "workspace-test";
          pm.loaded.idea = true;
          pm.loaded.task = true;
          pm.canWrite = true;
          pm.sample = (messages, options) => new Promise((resolve) => {
            window.__workspaceSample = {
              messages,
              onText: options.onText,
            };
            window.__resolveWorkspaceSample = resolve;
          });
          window.__workspaceSubmittedTasks = [];
          window.__workspaceTaskFailure = false;
          pm.agentTasks = {
            label: "Local task log",
            description: "Requests are recorded in the local task log.",
            availability: async () => null,
            submit: async (request) => {
              window.__workspaceSubmittedTasks.push(request);
              if (window.__workspaceTaskFailure) {
                throw Object.assign(new Error("Authorization required"), {
                  code: "authorization_required",
                });
              }
              return { id: request.id };
            },
          };
          document.querySelector('tr.fr[data-id="report-export"] .fname').click();
        })()`);
      assert.ok(
        await until(() =>
          page.eval(
            '!!document.querySelector("#drawer [data-fkey=\\\"dt:work\\\"]")',
          ),
        ),
        "opening a feature exposes the Workspace tab",
      );
      await page.eval(
        'document.querySelector("#drawer [data-fkey=\\\"dt:work\\\"]").click()',
      );
      const mounted = await until(() =>
        page.eval(`(() => {
            const host = document.querySelector("#drawer [data-feature-workspace]");
            return host && {
              export: typeof window.FeatureMapIslands?.mountFeatureWorkspace === "function",
              sections: host.querySelectorAll(".dr-sec").length,
              ideasHeading: host.querySelector("#ws-ideas")?.textContent.trim(),
            };
          })()`),
      );
      assert.deepEqual(mounted, {
        export: true,
        sections: 3,
        ideasHeading: "Ideas and notes 0",
      });

      await page.eval(`(() => {
          const fill = (selector, value) => {
            const input = document.querySelector(selector);
            const setter = Object.getOwnPropertyDescriptor(
              HTMLTextAreaElement.prototype,
              "value",
            ).set;
            setter.call(input, value);
            input.dispatchEvent(new Event("input", { bubbles: true }));
          };
          fill('[data-fkey="ws:new:report-export"]', "Track export duration");
          document.querySelector('[data-fkey="ws-add"]').click();
        })()`);
      assert.ok(
        await until(() =>
          page.eval(`[...document.querySelectorAll("#drawer .ideas .itext")]
              .some((node) => node.textContent === "Track export duration")`),
        ),
        "adding an idea delegates to the legacy command and refreshes the React list",
      );
      await page.eval(`(() => {
          const row = [...document.querySelectorAll("#drawer .ideas li")]
            .find((item) => item.querySelector(".itext")?.textContent === "Track export duration");
          row.querySelector('[data-fkey^="id:"]').click();
        })()`);
      assert.ok(
        await until(() =>
          page.eval(`[...document.querySelectorAll("#drawer .ideas li")]
              .some((row) => row.classList.contains("done") &&
                row.querySelector(".itext")?.textContent === "Track export duration")`),
        ),
        "marking an idea done delegates to the legacy command",
      );
      await page.eval(`(() => {
          const pm = window.FeatureMapPanel.pm;
          pm.agentTasks.availability = async () => "unavailable";
          window.dispatchEvent(new Event("hashchange"));
        })()`);
      assert.ok(
        await until(() =>
          page.eval(
            'document.querySelector("[data-fkey=\\\"ws-send\\\"]")?.disabled',
          ),
        ),
        "the test can move the task destination into an unavailable state",
      );
      await page.eval(`(() => {
          window.FeatureMapPanel.pm.agentTasks.availability = () =>
            new Promise((resolve) => {
              window.__resolveWorkspaceAvailability = resolve;
            });
          window.dispatchEvent(new Event("hashchange"));
        })()`);
      assert.ok(
        await until(() =>
          page.eval(
            'typeof window.__resolveWorkspaceAvailability === "function"',
          ),
        ),
        "the next availability check remains pending during delete confirmation",
      );
      await page.eval(`(() => {
          const row = [...document.querySelectorAll("#drawer .ideas li")]
            .find((item) => item.querySelector(".itext")?.textContent === "Track export duration");
          row.querySelector("button.danger").click();
        })()`);
      assert.ok(
        await until(() =>
          page.eval(`[...document.querySelectorAll("#drawer .ideas li")]
              .some((row) => row.querySelector("button.danger")?.textContent === "Delete for good?")`),
        ),
        "deletion requires its existing confirmation step",
      );
      await page.eval("window.__resolveWorkspaceAvailability(null)");
      assert.ok(
        await until(() =>
          page.eval(`[...document.querySelectorAll("#drawer .ideas li")]
              .find((row) => row.querySelector(".itext")?.textContent === "Track export duration")
              ?.querySelector("button.danger")?.textContent === "Delete for good?"`),
        ),
        "an asynchronous availability update preserves the pending delete confirmation",
      );
      await page.eval(`(() => {
          const row = [...document.querySelectorAll("#drawer .ideas li")]
            .find((item) => item.querySelector(".itext")?.textContent === "Track export duration");
          row.querySelector("button.danger").click();
        })()`);
      assert.ok(
        await until(() =>
          page.eval(`![...document.querySelectorAll("#drawer .ideas .itext")]
              .some((node) => node.textContent === "Track export duration")`),
        ),
        "confirmed deletion removes the idea",
      );

      await page.eval(`(() => {
          const fill = (selector, value) => {
            const input = document.querySelector(selector);
            const setter = Object.getOwnPropertyDescriptor(
              HTMLTextAreaElement.prototype,
              "value",
            ).set;
            setter.call(input, value);
            input.dispatchEvent(new Event("input", { bubbles: true }));
          };
          fill('[data-fkey="ws:ask:report-export"]', "Which export format should we use?");
          fill('[data-fkey="ws:hand:report-export"]', "Implement a progress indicator.");
          document.querySelector('[data-fkey="dt:overview"]').click();
          document.querySelector('[data-fkey="dt:work"]').click();
        })()`);
      const restoredDrafts = await until(() =>
        page.eval(`(() => {
            const ask = document.querySelector('[data-fkey="ws:ask:report-export"]');
            const handoff = document.querySelector('[data-fkey="ws:hand:report-export"]');
            return ask?.value === "Which export format should we use?" &&
              handoff?.value === "Implement a progress indicator."
              ? { ask: ask.value, handoff: handoff.value }
              : null;
          })()`),
      );
      assert.deepEqual(restoredDrafts, {
        ask: "Which export format should we use?",
        handoff: "Implement a progress indicator.",
      });

      await page.eval(`(() => {
          window.FeatureMapPanel.pm.agentTasks.availability = async () => {
            throw new Error("Task destination unavailable");
          };
          window.dispatchEvent(new Event("hashchange"));
        })()`);
      const unavailable = await until(() =>
        page.eval(`(() => {
            const button = document.querySelector('[data-fkey="ws-send"]');
            const status = [...document.querySelectorAll("#drawer .who")]
              .find((node) => node.textContent === "Sending is not available in this view.");
            return button && status
              ? { disabled: button.disabled, status: status.textContent }
              : null;
          })()`),
      );
      assert.deepEqual(unavailable, {
        disabled: true,
        status: "Sending is not available in this view.",
      });
      await page.eval(`(() => {
          window.FeatureMapPanel.pm.agentTasks.availability = async () => null;
          window.dispatchEvent(new Event("hashchange"));
        })()`);
      assert.ok(
        await until(() =>
          page.eval(
            "!document.querySelector('[data-fkey=\"ws-send\"]')?.disabled",
          ),
        ),
        "the handoff control becomes available again after the destination recovers",
      );

      await page.eval(
        'document.querySelector("#drawer [data-fkey=\\\"ws-ask\\\"]").click()',
      );
      assert.ok(
        await until(() => page.eval("!!window.__workspaceSample")),
        "custom questions reach the existing Claude service",
      );
      await page.eval(
        'window.__workspaceSample.onText({ text: "Streaming answer" })',
      );
      assert.ok(
        await until(() =>
          page.eval(
            'document.querySelector("#drawer .answer")?.textContent === "Streaming answer"',
          ),
        ),
        "streamed Claude text updates through the assistant store",
      );

      await page.eval(
        "document.querySelector('tr.fr[data-id=\"breadcrumbs\"] .fname').click()",
      );
      assert.ok(
        await until(() =>
          page.eval(
            'document.getElementById("drawer")?.getAttribute("aria-label") === "Details: Workspace navigation"',
          ),
        ),
        "the user can switch features while a Claude response is pending",
      );
      await page.eval(
        'window.__resolveWorkspaceSample({ text: "Final answer" })',
      );
      await page.eval(
        "document.querySelector('tr.fr[data-id=\"report-export\"] .fname').click()",
      );
      await page.eval(
        'document.querySelector("#drawer [data-fkey=\\\"dt:work\\\"]").click()',
      );
      assert.ok(
        await until(() =>
          page.eval(
            'document.querySelector("#drawer .answer")?.textContent === "Final answer"',
          ),
        ),
        "the completed answer remains attached to its original feature",
      );
      assert.equal(
        await page.eval(
          "document.querySelector('[data-fkey=\"ws:ask:report-export\"]')?.value",
        ),
        "Which export format should we use?",
        "the question draft survives the asynchronous feature switch",
      );
      await page.eval(
        'document.querySelector("#drawer [data-fkey=\\\"ws-save\\\"]").click()',
      );
      assert.ok(
        await until(() =>
          page.eval(`[...document.querySelectorAll("#drawer .ideas .itext")]
              .some((node) => node.textContent.includes("Final answer"))`),
        ),
        "saving the answer creates an idea through the legacy command",
      );

      await page.eval(
        'document.querySelector("#drawer [data-fkey=\\\"ws-send\\\"]").click()',
      );
      const submitted = await until(() =>
        page.eval(`(() => {
            if (window.__workspaceSubmittedTasks.length !== 1) return null;
            const task = window.__workspaceSubmittedTasks[0];
            const persisted = window.FeatureMapPanel.pm.task[task.id];
            if (!persisted || persisted.status !== "accepted") return null;
            return {
              submissionCount: window.__workspaceSubmittedTasks.length,
              id: task.id,
              text: task.text,
              instruction: task.instruction,
              featureIds: task.featureIds,
              persistedStatus: persisted.status,
              persistedAssignee: persisted.assignee,
              persistedInstruction: persisted.instruction,
              taskNotice: window.FeatureMapPanel.state.ws["report-export"]?.taskNotice || "",
            };
          })()`),
      );
      assert.ok(
        submitted,
        `expected exactly one task submission persisting an accepted record, got count=${await page.eval(
          "window.__workspaceSubmittedTasks.length",
        )} assistant=${JSON.stringify(
          await page.eval(
            'window.FeatureMapPanel.state.ws["report-export"] || null',
          ),
        )}`,
      );
      assert.equal(submitted.submissionCount, 1);
      assert.ok(submitted.id, "submitted task carries a generated task ID");
      assert.ok(
        submitted.text.includes("Feature: Export report (report-export)"),
      );
      assert.ok(submitted.text.includes("#f-report-export"));
      assert.ok(submitted.text.includes("Implement a progress indicator."));
      assert.ok(submitted.text.length <= 3900);
      assert.equal(submitted.instruction, "Implement a progress indicator.");
      assert.deepEqual(submitted.featureIds, ["report-export"]);
      assert.equal(submitted.persistedStatus, "accepted");
      assert.equal(submitted.persistedAssignee, "Local task log");
      assert.equal(
        submitted.persistedInstruction,
        "Implement a progress indicator.",
      );
      assert.equal(submitted.taskNotice, `Task ${submitted.id} saved.`);
      assert.ok(
        await until(() =>
          page.eval(
            'document.querySelector(\'[data-fkey="ws:hand:report-export"]\')?.value === ""',
          ),
        ),
        "successful handoff clears its draft",
      );
      assert.ok(
        await until(() =>
          page.eval(
            `[...document.querySelectorAll('#drawer section[aria-labelledby="ws-hand"] .ideas .who')]
                .some((node) => node.textContent.startsWith("#" + ${JSON.stringify(submitted.id)} + " · Local task log ·"))`,
          ),
        ),
        "task history displays the accepted task ID and destination",
      );

      await page.eval(`(() => {
          window.__workspaceTaskFailure = true;
          const input = document.querySelector('[data-fkey="ws:hand:report-export"]');
          const setter = Object.getOwnPropertyDescriptor(
            HTMLTextAreaElement.prototype,
            "value",
          ).set;
          setter.call(input, "Keep this request if authorization fails.");
          input.dispatchEvent(new Event("input", { bubbles: true }));
          document.querySelector('[data-fkey="ws-send"]').click();
        })()`);
      assert.ok(
        await until(() =>
          page.eval(`(() => {
              const input = document.querySelector('[data-fkey="ws:hand:report-export"]');
              const error = document.querySelector("#drawer .ro-note");
              const failedTask = Object.values(window.FeatureMapPanel.pm.task)
                .find((task) => task.instruction === "Keep this request if authorization fails.");
              return input?.value === "Keep this request if authorization fails." &&
                error?.textContent === "Not sent: allow this page to submit tasks, then send again. Your text is kept." &&
                failedTask?.status === "failed";
            })()`),
        ),
        "failed handoff preserves the request, records a failed task, and shows the authorization error",
      );

      await page.eval(`(() => {
          window.FeatureMapPanel.pm.canWrite = false;
          window.dispatchEvent(new Event("hashchange"));
        })()`);
      const connectedReadOnly = await until(() =>
        page.eval(`(() => {
            const section = document.querySelector('#drawer section[aria-labelledby="ws-hand"]');
            const button = section?.querySelector('[data-fkey="ws-send"]');
            const status = [...(section?.querySelectorAll(".who") || [])]
              .map((node) => node.textContent)
              .find((text) => text === "Task tracking requires edit access.");
            return button?.disabled && status ? { disabled: button.disabled, status } : null;
          })()`),
      );
      assert.deepEqual(connectedReadOnly, {
        disabled: true,
        status: "Task tracking requires edit access.",
      });

      await page.eval(`(() => {
          const pm = window.FeatureMapPanel.pm;
          pm.canWrite = false;
          pm.sample = null;
          pm.agentTasks = null;
          window.dispatchEvent(new Event("hashchange"));
        })()`);
      const readOnly = await until(() =>
        page.eval(`(() => {
            const host = document.querySelector("#drawer [data-feature-workspace]");
            const mode = window.FeatureMapPanel.pm.mode;
            return host && {
              mode,
              textareas: host.querySelectorAll("textarea").length,
              note: host.querySelector(".ro-note")?.textContent,
              claudeMessage: [...host.querySelectorAll(".who")]
                .map((node) => node.textContent)
                .find((text) => text.includes("Claude")),
              handoffMessage: [...host.querySelectorAll(".who")]
                .map((node) => node.textContent)
                .find((text) => text.toLowerCase().includes("task")),
            };
          })()`),
      );
      assert.equal(readOnly.textareas, 0);
      assert.equal(
        readOnly.note,
        readOnly.mode === "local"
          ? "Open this page in Claude to record priorities, notes and decisions."
          : readOnly.mode === "connecting"
            ? "Connecting to saved decisions…"
            : "Recording decisions needs edit access to this page.",
      );
      assert.equal(
        readOnly.claudeMessage,
        readOnly.mode === "local"
          ? "Open this page in Claude to ask Claude about this feature here."
          : "Asking Claude is not available in this view.",
      );
      assert.equal(
        readOnly.handoffMessage,
        readOnly.mode === "local"
          ? "Open this page in a supported host to send a task."
          : "Task handoff is unavailable here.",
      );

      await page.eval(`(() => {
          window.__currentWorkspaceHost = document.querySelector("#drawer [data-feature-workspace]");
          document.querySelector('#drawer [data-fkey="dr-close"]').click();
        })()`);
      assert.deepEqual(
        await page.eval(`({
            hidden: document.getElementById("drawer").hidden,
            unmounted: window.__currentWorkspaceHost.childElementCount === 0,
          })`),
        { hidden: true, unmounted: true },
        "closing the drawer unmounts the Workspace root",
      );
      await page.eval(
        "document.querySelector('tr.fr[data-id=\"report-export\"] .fname').click()",
      );
      await page.eval(
        'document.querySelector("#drawer [data-fkey=\\\"dt:work\\\"]").click()',
      );
      assert.ok(
        await until(() =>
          page.eval(
            '!!document.querySelector("#drawer [data-feature-workspace]")',
          ),
        ),
        "the Workspace island mounts again when the drawer reopens",
      );
      assert.deepEqual(page.errors, []);
    });
  },
);

test(
  "React feature variants island preserves decisions, actions and rerender lifecycle",
  { skip: !chrome, timeout: 30000 },
  async () => {
    await withPreview(
      "conflicting-designs",
      async (page, url) => {
        await page.goto(url.replace("#table", "#decisions"));
        const ready = await until(() =>
          page.eval(`(() => {
            const rows = [...document.querySelectorAll("#varList .vrow")];
            return window.FeatureMapIslands?.mountFeatureVariants && rows.length === 2
              ? rows.map((row) => row.querySelector(".vname b")?.textContent)
              : null;
          })()`),
        );
        assert.deepEqual(ready, ["Summary", "Archive"]);
        assert.equal(
          await page.eval(
            'document.querySelectorAll("#varList [data-fkey^=\\"dvvc:\\"]").length',
          ),
          0,
          "local mode keeps variant decisions read-only",
        );
        assert.ok(
          await page.eval(
            '!!document.querySelector("#varList [data-fkey=\\"dvvcmp:report-export\\"]")',
          ),
          "comparison remains available in read-only mode",
        );

        await page.eval(`(() => {
          window.__variantOpens = [];
          window.FeatureBind.open = (...args) => window.__variantOpens.push(args);
          document.querySelector('#varList .vrow button.ib').click();
        })()`);
        assert.deepEqual(
          await page.eval("window.__variantOpens"),
          [["report-export", { variant: "summary" }]],
          "preview delegates to the existing FeatureBind command",
        );

        await page.eval(`(() => {
          const pm = window.FeatureMapPanel.pm;
          const doc = { set: () => Promise.resolve() };
          pm.db = { collection: () => ({ doc: () => doc }) };
          pm.canWrite = true;
          window.dispatchEvent(new Event('hashchange'));
        })()`);
        assert.ok(
          await until(() =>
            page.eval(
              '!!document.querySelector("#varList [data-fkey=\\"dvvr:report-export:summary\\"]")',
            ),
          ),
          "write access exposes the legacy variant commands through React",
        );

        await page.eval(
          'document.querySelector("#varList [data-fkey=\\"dvvr:report-export:summary\\"]").click()',
        );
        assert.ok(
          await until(() =>
            page.eval(
              'window.FeatureMapPanel.pm.vari["report-export"]?.rejected?.includes("summary")',
            ),
          ),
          "reject delegates to the existing variant command and updates saved state",
        );

        await page.eval(
          'document.querySelector("#varList [data-fkey=\\"dvvc:report-export:archive\\"]").click()',
        );
        assert.ok(
          await until(() =>
            page.eval(
              'window.FeatureMapPanel.pm.vari["report-export"]?.chosen === "archive"',
            ),
          ),
          "choose delegates to the existing variant command and updates saved state",
        );
        const hasClearAction = await until(() =>
          page.eval(`Array.from(
            document.querySelectorAll("#v-report-export .vblock .linkbtn"),
            (button) => button.textContent.trim(),
          ).includes("Clear the choice")`),
        );
        assert.ok(
          hasClearAction,
          "the React variant island exposes its clear action after the saved choice rerenders",
        );
        await page.eval(`Array.from(
          document.querySelectorAll("#v-report-export .vblock .linkbtn"),
        ).find((button) => button.textContent.trim() === "Clear the choice")?.click()`);
        assert.ok(
          await until(() =>
            page.eval(
              '!window.FeatureMapPanel.pm.vari["report-export"]?.chosen && !(window.FeatureMapPanel.pm.vari["report-export"]?.rejected || []).length',
            ),
          ),
          "clear choice delegates to the existing variant command",
        );

        await page.eval(`(() => {
          const pm = window.FeatureMapPanel.pm;
          pm.canWrite = false;
          window.dispatchEvent(new Event('hashchange'));
        })()`);
        assert.ok(
          await until(() =>
            page.eval(
              '!document.querySelector("#varList [data-fkey^=\\"dvvc:\\"]") && !!document.querySelector("#varList [data-fkey=\\"dvvcmp:report-export\\"]")',
            ),
          ),
          "the island returns to read-only presentation when write access is removed",
        );

        await page.eval(`(() => {
          window.__oldVariantHost = document.querySelector('#varList .vblock [data-i18n-skip]');
          window.dispatchEvent(new Event('hashchange'));
        })()`);
        assert.deepEqual(
          await until(() =>
            page.eval(`({
              removed: !window.__oldVariantHost.isConnected,
              unmounted: window.__oldVariantHost.childElementCount === 0,
              remounted: document.querySelectorAll('#varList .vrow').length === 2,
            })`),
          ),
          { removed: true, unmounted: true, remounted: true },
          "rerendering Decisions unmounts old roots before mounting fresh variant rows",
        );
        assert.deepEqual(page.errors, []);
      },
      { variantChoices: true },
    );
  },
);

test(
  "React feature variants island also renders inside the feature drawer",
  { skip: !chrome, timeout: 30000 },
  async () => {
    await withPreview(
      "conflicting-designs",
      async (page, url) => {
        await page.goto(url);
        assert.ok(
          await until(() =>
            page.eval(
              "!!document.querySelector('tr.fr[data-id=\"report-export\"] .fname')",
            ),
          ),
        );
        await page.eval(
          "document.querySelector('tr.fr[data-id=\"report-export\"] .fname').click()",
        );
        assert.deepEqual(
          await until(() =>
            page.eval(`(() => {
              const rows = [...document.querySelectorAll("#drawer .vrow")];
              return rows.length === 2
                ? rows.map((row) => row.querySelector(".vname b")?.textContent)
                : null;
            })()`),
          ),
          ["Summary", "Archive"],
        );
        assert.ok(
          await page.eval(
            '!!document.querySelector("#drawer [data-fkey=\\"drvcmp:report-export\\"]")',
          ),
        );
        await page.eval(`(() => {
          window.__drawerVariantHost = document.querySelector("#drawer .vblock > div[data-i18n-skip]");
          document.querySelector('#drawer [data-fkey="dr-close"]').click();
        })()`);
        assert.deepEqual(
          await page.eval(`({
            hidden: document.getElementById("drawer").hidden,
            unmounted: !!window.__drawerVariantHost && window.__drawerVariantHost.childElementCount === 0,
          })`),
          { hidden: true, unmounted: true },
          "closing the drawer unmounts the React drawer variants island",
        );
        assert.deepEqual(page.errors, []);
      },
      { variantChoices: true },
    );
  },
);

test(
  "React comparison island hosts legacy frames and unmounts on variant changes and close",
  { skip: !chrome, timeout: 30000 },
  async () => {
    await withPreview(
      "conflicting-designs",
      async (page, url) => {
        await page.goto(url.replace("#table", "#decisions"));
        assert.ok(
          await until(() =>
            page.eval(
              "!!window.FeatureBind?.open && !!window.FeatureMapIslands?.mountFeatureComparison",
            ),
          ),
          "the viewer and React comparison island are available",
        );

        await page.eval(`(() => {
          FeatureBind.open("report-export", { variant: "summary" });
          FeatureBind.close();
          document.querySelector(".fb-split").setAttribute("data-i18n-skip", "preserve-me");
        })()`);

        assert.equal(
          await page.eval(
            'window.FeatureBind.open("report-export", { compare: ["summary", "archive"] })',
          ),
          true,
        );
        const comparison = await until(() =>
          page.eval(`(() => {
            const split = document.querySelector(".fb-split");
            const panes = [...document.querySelectorAll(".fb-pane[data-fb-variant]")];
            return panes.length === 2 && panes.every((pane) =>
              pane.querySelector("[data-fb-pane-host]") &&
              pane.querySelector("[data-fb-pane-errors]")
            ) ? {
              names: panes.map((pane) => pane.dataset.fbVariant),
              frameCounts: panes.map((pane) => pane.querySelectorAll("[data-fb-pane-host] iframe").length),
              i18nSkip: split.hasAttribute("data-i18n-skip"),
              i18nSkipValue: split.getAttribute("data-i18n-skip"),
              playButtons: panes.map((pane) => pane.querySelector(".fb-ghost")?.textContent.trim()),
            } : null;
          })()`),
        );
        assert.ok(
          comparison,
          "React rendered both comparison panes and viewer hosts",
        );
        assert.deepEqual(comparison.names, ["summary", "archive"]);
        assert.deepEqual(comparison.playButtons, [
          "Play this one",
          "Play this one",
        ]);
        assert.ok(
          comparison.i18nSkip,
          "the comparison host skips legacy translation while mounted",
        );
        assert.equal(comparison.i18nSkipValue, "");
        assert.ok(
          await until(() =>
            page.eval(
              '[...document.querySelectorAll(".fb-pane[data-fb-variant]")].every((pane) => pane.querySelectorAll("[data-fb-pane-host] iframe").length === 1)',
            ),
          ),
          "the legacy viewer creates one board frame inside each React host",
        );

        await page.eval(
          'document.querySelectorAll(".fb-pane .fb-ghost")[1].click()',
        );
        assert.ok(
          await until(() =>
            page.eval(`(() => {
              const split = document.querySelector(".fb-split");
              return FeatureBind.state()?.board === "Archive.html" &&
                !FeatureBind.state()?.compare &&
                !document.querySelector(".fb-pane") &&
                split.getAttribute("data-i18n-skip") === "preserve-me";
            })()`),
          ),
          "playing one variant unmounts the React comparison and restores the host attribute",
        );

        await page.eval(
          'FeatureBind.open("report-export", { compare: ["summary", "archive"] })',
        );
        assert.ok(
          await until(() =>
            page.eval(
              'document.querySelectorAll(".fb-pane[data-fb-variant]").length === 2',
            ),
          ),
          "the comparison can be mounted again after a variant switch",
        );
        await page.eval("FeatureBind.close()");
        assert.ok(
          await until(() =>
            page.eval(`(() => {
              const split = document.querySelector(".fb-split");
              return !FeatureBind.state() &&
                !document.querySelector(".fb-pane") &&
                !document.querySelector(".fb-pane iframe") &&
                split.getAttribute("data-i18n-skip") === "preserve-me";
            })()`),
          ),
          "closing the viewer removes comparison frames and the React root",
        );

        await page.eval(`(() => {
          const brokenCanvas = JSON.parse(
            JSON.stringify(window.FEATURE_BIND.canvases[0]),
          );
          brokenCanvas.id = "broken-comparison-canvas";
          brokenCanvas.src = "/missing-comparison-canvas.json";
          window.FEATURE_BIND.canvases.push(brokenCanvas);
          window.FEATURE_BIND.bindings["report-export"] =
            window.FEATURE_BIND.bindings["report-export"].map((item) => ({
              ...item,
              canvas: brokenCanvas.id,
            }));
          FeatureBind.open("report-export", { compare: ["summary", "archive"] });
        })()`);
        assert.deepEqual(
          await until(() =>
            page.eval(`(() => {
              const hosts = [...document.querySelectorAll(".fb-pane .fb-pfail-host")];
              return hosts.length === 2 && hosts.every((host) =>
                host.textContent.includes("This board did not render here.")
              ) ? hosts.map((host) => host.textContent.trim()) : null;
            })()`),
          ),
          [
            "This board did not render here.",
            "This board did not render here.",
          ],
          "legacy board errors render inside the dedicated React error hosts",
        );
        await page.eval("FeatureBind.close()");
        assert.ok(
          await until(() =>
            page.eval(
              '!FeatureBind.state() && !document.querySelector(".fb-pane") && document.querySelector(".fb-split").getAttribute("data-i18n-skip") === "preserve-me"',
            ),
          ),
          "error-state comparison teardown also unmounts the React root",
        );
        assert.deepEqual(page.errors, []);
      },
      { variantChoices: true },
    );
  },
);

test(
  "React feature drawer translates plan controls and relationships at render time",
  { skip: !chrome, timeout: 30000 },
  async () => {
    await withPreview(
      "localized",
      async (page, url) => {
        await page.goto(url);
        assert.ok(
          await until(() =>
            page.eval(
              "window.FeatureMapPanel && document.getElementById('sync')?.dataset.s === 'local' && !!document.querySelector('tr.fr[data-id=\"profile-settings\"] .fname')",
            ),
          ),
          "the local panel connection finishes initializing before relationship data is prepared",
        );
        await page.eval(
          `(() => {
            window.FeatureMapPanel.pm.feat["profile-settings"] = {
              links: [{ kind: "needs", to: "small-screen-search" }],
            };
            document.querySelector('tr.fr[data-id="profile-settings"] .fname').click();
          })()`,
        );
        const controls = await until(() =>
          page.eval(`(() => {
            const drawer = document.getElementById("drawer");
            const plan = drawer.querySelector(".dr-sec .pmgrid");
            const phase = drawer.querySelector("#dr-phase");
            return !drawer.hidden && plan && phase
              ? {
                  priorityLabel: plan.querySelector(".seg")?.getAttribute("aria-label"),
                  priorityText: plan.querySelector(".l")?.textContent,
                  phaseText: plan.querySelector('label[for="dr-phase"]')?.textContent,
                  phaseLabel: phase.selectedOptions[0]?.textContent,
                  skipped: plan.hasAttribute("data-i18n-skip"),
                }
              : null;
          })()`),
        );
        assert.ok(
          controls,
          "React renders the localized feature plan controls",
        );
        assert.match(controls.priorityLabel, /^Приоритет для /);
        assert.equal(controls.priorityText, "Приоритет");
        assert.equal(controls.phaseText, "Этап");
        assert.match(controls.phaseLabel, /по плану/);
        assert.equal(controls.skipped, true);

        const relationship = await until(() =>
          page.eval(`(() => {
            const section = document.querySelector("#drawer .g-conn")?.closest(".dr-sec");
            const item = section?.querySelector(".g-conn li");
            const remove = item?.querySelector("button.ib");
            return section && item && remove
              ? {
                  headingCount: section.querySelectorAll("h3").length,
                  heading: section.querySelector("h3")?.childNodes[0]?.textContent.trim(),
                  count: section.querySelector("h3 .n")?.textContent,
                  title: item.querySelector("b")?.textContent,
                  description: item.querySelector("small")?.textContent,
                  removeLabel: remove.getAttribute("aria-label"),
                  skipped: section.hasAttribute("data-i18n-skip"),
                }
              : null;
          })()`),
        );
        assert.deepEqual(relationship, {
          headingCount: 1,
          heading: "Связи",
          count: "1",
          title:
            "Нужна Поиск и фильтрация пользовательских сценариев на маленьких экранах",
          description: "Ваша связь",
          removeLabel: "Убрать связь",
          skipped: true,
        });
        assert.deepEqual(page.errors, []);
      },
      { language: "ru" },
    );
  },
);

test(
  "React feature Workspace island renders task results, links additive proposals to triage, and exposes dev-preview query tools",
  { skip: !chrome, timeout: 30000 },
  async () => {
    await withPreview(
      "conflicting-designs",
      async (page, url) => {
        await page.goto(url);
        assert.ok(
          await until(() =>
            page.eval(
              "window.FeatureMapPanel && document.getElementById('sync')?.dataset.s === 'local'",
            ),
          ),
          "the local panel connection finishes before task-result triage setup",
        );

        // Verify Vite dev preview exposes createPanelQueryTools on FeatureMapIslands.
        assert.equal(
          await page.eval(
            'typeof window.FeatureMapIslands?.createPanelQueryTools === "function"',
          ),
          true,
          "dev preview exposes createPanelQueryTools",
        );

        await page.eval(`(() => {
          const pm = window.FeatureMapPanel.pm;
          const doc = { set: async () => ({}), delete: async () => ({}) };
          pm.db = { collection: () => ({ doc: () => doc }) };
          pm.uid = "workspace-triage-test";
          pm.loaded.sugg = true;
          pm.loaded.task = true;
          pm.canWrite = true;
          pm.sample = async (_messages, options) => {
            window.__previewTools = (options?.tools || []).map((tool) => tool.name);
            const getFeature = (options?.tools || []).find((tool) => tool.name === "get_feature");
            window.__previewToolResult = getFeature?.execute({ featureId: "report-export" });
            return { text: "Checked" };
          };
          pm.task["task-audit"] = {
            id: "task-audit",
            featureIds: ["report-export"],
            instruction: "Audit report export edge cases.",
            context: {},
            status: "completed",
            assignee: "Claude Code",
            result: {
              summary: "Found empty-page bug and staged a proposal.",
              details: "Checked export renderer and wrote prop-audit.",
              proposalIds: ["prop-audit"],
            },
            createdAt: "2026-12-20T11:00:00.000Z",
            updatedAt: "2026-12-20T11:30:00.000Z",
            by: "workspace-triage-test",
            at: "2026-12-20T11:30:00.000Z",
          };
          document.querySelector('tr.fr[data-id="report-export"] .fname').click();
        })()`);
        assert.ok(
          await until(() =>
            page.eval(
              '!!document.querySelector("#drawer [data-fkey=\\\"dt:work\\\"]")',
            ),
          ),
          "opening feature exposes Workspace tab",
        );
        await page.eval(
          'document.querySelector("#drawer [data-fkey=\\\"dt:work\\\"]").click()',
        );

        // Trigger askClaude once in Vite dev preview to prove all 7 query tools execute via FMCore.
        await page.eval(`(() => {
          const input = document.querySelector('[data-fkey="ws:ask:report-export"]');
          const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set;
          setter.call(input, "Check report export");
          input.dispatchEvent(new Event("input", { bubbles: true }));
          document.querySelector('[data-fkey="ws-ask"]').click();
        })()`);
        const previewTools = await until(() =>
          page.eval(
            "Array.isArray(window.__previewTools) ? { names: window.__previewTools, found: window.__previewToolResult?.found, taskCount: window.__previewToolResult?.tasks?.length } : null",
          ),
        );
        assert.deepEqual(previewTools, {
          names: [
            "get_project_context",
            "get_feature",
            "search_features",
            "get_relationships",
            "get_user_flows",
            "get_decisions",
            "get_design_evidence",
          ],
          found: true,
          taskCount: 1,
        });

        // Verify full task result (summary + details) and linked additive proposal render in Workspace.
        const rendered = await until(() =>
          page.eval(`(() => {
            const list = document.querySelector('#drawer [data-fkey="ws-props:task-audit"]');
            const sec = document.querySelector('#drawer section[aria-labelledby="ws-hand"]');
            if (!list || !sec) return null;
            return {
              text: sec.textContent,
              hasAccept: !!list.querySelector('[data-fkey="ws-prop-acc:prop-audit"]'),
              hasReject: !!list.querySelector('[data-fkey="ws-prop-rej:prop-audit"]'),
              hasOpen: !!list.querySelector('[data-fkey="ws-prop-open:prop-audit"]'),
            };
          })()`),
        );
        assert.ok(
          rendered,
          "linked proposals render inside Workspace task history",
        );
        assert.ok(
          rendered.text.includes("Found empty-page bug and staged a proposal."),
        );
        assert.ok(
          rendered.text.includes(
            "Checked export renderer and wrote prop-audit.",
          ),
        );
        assert.ok(rendered.text.includes("Feature change"));
        assert.ok(rendered.text.includes("Guard empty export pages"));
        assert.ok(rendered.text.includes("pending · claude-code"));
        assert.equal(rendered.hasAccept, true);
        assert.equal(rendered.hasReject, true);
        assert.equal(rendered.hasOpen, true);

        // Inline Accept writes through workspaceCommandController into pmSuggestions,
        // and clicking Accepted again cleanly toggles back to untriaged ("") without throwing.
        await page.eval(
          "document.querySelector('#drawer [data-fkey=\"ws-prop-acc:prop-audit\"]').click()",
        );
        assert.ok(
          await until(() =>
            page.eval(
              'window.FeatureMapPanel.pm.sugg["prop-audit"]?.status === "accepted" && document.querySelector(\'#drawer [data-fkey="ws-prop-acc:prop-audit"]\')?.textContent === "Accepted"',
            ),
          ),
          "inline proposal accept persists to pmSuggestions and updates Workspace UI",
        );
        await page.eval(
          "document.querySelector('#drawer [data-fkey=\"ws-prop-acc:prop-audit\"]').click()",
        );
        assert.ok(
          await until(() =>
            page.eval(
              'window.FeatureMapPanel.pm.sugg["prop-audit"]?.status === "" && document.querySelector(\'#drawer [data-fkey="ws-prop-acc:prop-audit"]\')?.textContent === "Accept"',
            ),
          ),
          "toggling an accepted proposal back to untriaged clears pmSuggestions status cleanly",
        );
        await page.eval(
          "document.querySelector('#drawer [data-fkey=\"ws-prop-acc:prop-audit\"]').click()",
        );
        assert.ok(
          await until(() =>
            page.eval(
              'window.FeatureMapPanel.pm.sugg["prop-audit"]?.status === "accepted"',
            ),
          ),
          "re-accepting the proposal succeeds after clearing",
        );

        // Read-only mode hides inline triage buttons while keeping proposal visibility and Decisions jump.
        await page.eval(`(() => {
          window.FeatureMapPanel.pm.canWrite = false;
          window.dispatchEvent(new Event("hashchange"));
        })()`);
        const readOnlyProposal = await until(() =>
          page.eval(`(() => {
            const list = document.querySelector('#drawer [data-fkey="ws-props:task-audit"]');
            return list && !list.querySelector('[data-fkey="ws-prop-acc:prop-audit"]')
              ? {
                  hasReject: !!list.querySelector('[data-fkey="ws-prop-rej:prop-audit"]'),
                  hasOpen: !!list.querySelector('[data-fkey="ws-prop-open:prop-audit"]'),
                }
              : null;
          })()`),
        );
        assert.deepEqual(readOnlyProposal, { hasReject: false, hasOpen: true });

        // Clicking Decisions jumps to Decisions view and renders additive kind properly (never "New feature · undefined").
        await page.eval(
          "document.querySelector('#drawer [data-fkey=\"ws-prop-open:prop-audit\"]').click()",
        );
        const decisionsRow = await until(() =>
          page.eval(`(() => {
            const row = document.getElementById("s-prop-audit");
            if (!row || location.hash !== "#decisions") return null;
            return {
              drawerHidden: document.getElementById("drawer").hidden,
              sub: row.querySelector(".sub")?.textContent,
              title: row.querySelector(".tt")?.textContent,
              activityText: document.getElementById("activity")?.textContent || "",
            };
          })()`),
        );
        assert.ok(decisionsRow, "Decisions jump navigates to #s-prop-audit");
        assert.equal(decisionsRow.drawerHidden, true);
        assert.equal(decisionsRow.title, "Guard empty export pages");
        assert.equal(decisionsRow.sub, "Feature change · claude-code");
        assert.ok(
          decisionsRow.activityText.includes(
            "Agent task · completed · Found empty-page bug",
          ),
          "activity feed displays completed agent task summary",
        );

        // Clicking the agent task activity item opens the feature drawer on the Workspace tab.
        await page.eval(`(() => {
          const item = [...document.querySelectorAll("#activity button")]
            .find((el) => el.textContent.includes("Agent task · completed · Found empty-page bug"));
          item?.click();
        })()`);
        assert.ok(
          await until(() =>
            page.eval(
              '!document.getElementById("drawer").hidden && !!document.querySelector(\'#drawer [data-fkey="ws-props:task-audit"]\')',
            ),
          ),
          "clicking the agent task activity entry opens the feature Workspace tab",
        );

        assert.deepEqual(page.errors, []);
      },
      {
        suggestions: [
          {
            id: "prop-audit",
            kind: "feature-change",
            title: "Guard empty export pages",
            features: ["report-export"],
            problem: "Blank report produces empty PDF",
            proposal: "Render empty-state guard before export",
            taskId: "task-audit",
            proposedBy: "claude-code",
          },
        ],
      },
    );
  },
);

test(
  "React Graph overlays and popovers translate facets/peek badges and preserve list focus and selection rules",
  { skip: !chrome, timeout: 45000 },
  async () => {
    await withPreview("localized", async (page, url) => {
      await page.goto(url.replace("#table", "#graph"));
      assert.ok(
        await until(() =>
          page.eval('!!document.querySelector("#gView .g-head .g-legend")'),
        ),
        "localized Graph header mounts",
      );

      // Open Filters popover and verify facets translate even under data-i18n-skip.
      await page.eval("document.querySelector('[data-fkey=\"gt:.\"]').click()");
      const filterText = await until(() =>
        page.eval(
          'document.querySelector("#gView .g-pop.at-left")?.textContent || ""',
        ),
      );
      assert.ok(
        filterText.includes("Этап") && !filterText.includes("Phase"),
        `Filters popover translates facet headers under ru: ${filterText}`,
      );

      // Close Filters, select one feature on the Graph to open Peek Card, verify Design status translates.
      await page.eval("document.querySelector('[data-fkey=\"gt:.\"]').click()");
      await page.eval(`(() => {
        const node = document.querySelector('#gView .g-n');
        const r = node.getBoundingClientRect();
        const e = { bubbles: true, button: 0, pointerId: 1, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
        node.dispatchEvent(new PointerEvent("pointerdown", e));
        node.dispatchEvent(new PointerEvent("pointerup", e));
      })()`);
      const peek = await until(() =>
        page.eval(`(() => {
          const card = document.querySelector("#gView .g-peek");
          if (!card) return null;
          return {
            text: card.textContent,
            readOnlyPrio: !!card.querySelector(".prio-t"),
          };
        })()`),
      );
      assert.ok(peek, "peek card opens for a graph node");
      assert.equal(
        peek.readOnlyPrio,
        true,
        "local mode shows read-only priority",
      );
      assert.ok(
        !peek.text.includes("Not drawn") &&
          !peek.text.includes("Condition") &&
          (peek.text.includes("Приоритет") || peek.text.includes("Дизайн")),
        `Peek card translates labels and design status under ru: ${peek.text}`,
      );

      // Select one node with Shift-click, verify ActionBar Link button is disabled for 1 and enabled for 2.
      await page.eval(`(() => {
        const node = document.querySelector('#gView .g-n');
        const r = node.getBoundingClientRect();
        const e = { bubbles: true, button: 0, pointerId: 1, shiftKey: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
        node.dispatchEvent(new PointerEvent("pointerdown", e));
        node.dispatchEvent(new PointerEvent("pointerup", e));
      })()`);
      assert.equal(
        await until(() =>
          page.eval(
            "document.querySelector('[data-fkey=\"gb:Link\"]')?.disabled === true",
          ),
        ),
        true,
        "Link button is disabled when only 1 feature is selected",
      );
      await page.eval(`(() => {
        const node = document.querySelectorAll('#gView .g-n')[1];
        const r = node.getBoundingClientRect();
        const e = { bubbles: true, button: 0, pointerId: 1, shiftKey: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
        node.dispatchEvent(new PointerEvent("pointerdown", e));
        node.dispatchEvent(new PointerEvent("pointerup", e));
      })()`);
      assert.equal(
        await until(() =>
          page.eval(
            "document.querySelector('[data-fkey=\"gb:Link\"]')?.disabled === false",
          ),
        ),
        true,
        "Link button is enabled when 2 features are selected",
      );

      // Open New List, submit empty input -> input keeps/receives focus; then direct .value + Enter creates list.
      await page.eval(`(() => {
        const pm = window.FeatureMapPanel.pm;
        const doc = { set: async () => ({}), delete: async () => ({}) };
        pm.db = { collection: () => ({ doc: () => doc }) };
        pm.uid = "u-graph-test";
        pm.canWrite = true;
        document.querySelector('[data-fkey="gb:New list"]').click();
      })()`);
      assert.ok(
        await until(() =>
          page.eval("!!document.querySelector('[data-fkey=\"gl-new\"]')"),
        ),
        "new list input mounts",
      );
      const refocusedOnEmpty = await page.eval(`(() => {
        const btn = document.querySelector('#gView .g-new button');
        btn.focus();
        btn.click();
        return document.activeElement?.getAttribute("data-fkey");
      })()`);
      assert.equal(
        refocusedOnEmpty,
        "gl-new",
        "saving an empty list name refocuses the input",
      );

      // Direct .value assignment + Enter (without input event) creates the list and two-click delete removes it.
      await page.eval(`(() => {
        const input = document.querySelector('[data-fkey="gl-new"]');
        input.value = "Sprint A";
        input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
      })()`);
      await page.eval("document.querySelector('[data-fkey=\"gt:l\"]').click()");
      assert.ok(
        await until(() =>
          page.eval(
            'document.querySelector("#gView .g-pop")?.textContent.includes("Sprint A")',
          ),
        ),
        "created list appears in Lists popover",
      );
      await page.eval(`(() => {
        const row = [...document.querySelectorAll("#gView .g-lists li")]
          .find((li) => li.textContent.includes("Sprint A"));
        const del = row.querySelectorAll("button.ib");
        del[del.length - 1].click();
      })()`);
      assert.ok(
        await until(() =>
          page.eval(`(() => {
            const row = [...document.querySelectorAll("#gView .g-lists li")]
              .find((li) => li.textContent.includes("Sprint A"));
            const del = row?.querySelectorAll("button.ib");
            return del?.[del.length - 1]?.querySelector("use")?.getAttribute("href") === "#i-check";
          })()`),
        ),
        "first delete click arms confirmation icon",
      );
      await page.eval(`(() => {
        const row = [...document.querySelectorAll("#gView .g-lists li")]
          .find((li) => li.textContent.includes("Sprint A"));
        const del = row.querySelectorAll("button.ib");
        del[del.length - 1].click();
      })()`);
      assert.ok(
        await until(() =>
          page.eval(
            '!!document.querySelector("#gView .g-pop") && !document.querySelector("#gView .g-pop").textContent.includes("Sprint A")',
          ),
        ),
        "second delete click deletes the list while keeping Lists popover open",
      );

      assert.deepEqual(page.errors, []);
    });
  },
);

test(
  "Workspace translates under ru and handles non-bubbling list search, filters, and folding its key",
  { skip: !chrome, timeout: 45000 },
  async () => {
    await withPreview("localized", async (page, url) => {
      await page.goto(url.replace("#table", "#ws"));
      assert.ok(
        await until(() =>
          page.eval('!!document.querySelector("#wsMap [data-tile]")'),
        ),
        "Workspace draws its map",
      );

      const words = await page.eval(`({
        toolbar: document.querySelector('[data-fkey="wt:links"]').textContent,
        side: document.getElementById("wsSide").textContent,
      })`);
      assert.match(words.toolbar, /Связи: 4 из 5/);
      assert.match(words.side, /Ваши списки.*Готово.*Решить.*Эксперимент/);
      assert.doesNotMatch(words.side, /Your lists|Ready|Decide|Experiment/);

      // Fold the key and open it again.
      for (const expected of ["false", "true"]) {
        await page.eval(
          "document.querySelector('#wsSide [data-fkey=wkey]').click()",
        );
        assert.equal(
          await page.eval(
            "document.querySelector('#wsSide [data-fkey=wkey]').getAttribute('aria-expanded')",
          ),
          expected,
          "the key folds and opens again",
        );
      }

      // Open Workspace Filters popover and verify Russian translation.
      await page.eval(
        'document.querySelector("[data-fkey=\\"wt:filters\\"]").click()',
      );
      const wsFilterText = await until(() =>
        page.eval(
          'document.querySelector("#wsView .g-pop")?.textContent || ""',
        ),
      );
      assert.ok(
        wsFilterText.includes("Этап") && !wsFilterText.includes("Phase"),
        `Workspace Filters popover translates facet headers under ru: ${wsFilterText}`,
      );

      // Open Workspace Lists popover and verify non-bubbling input event filters rows.
      await page.eval('document.querySelector("[data-fkey=wl-find]").click()');
      assert.ok(
        await until(() =>
          page.eval(
            '!!document.querySelector("#wsView [data-fkey=\\"wl-query\\"]")',
          ),
        ),
        "Workspace Lists popover opens with search input",
      );
      const filteredCounts = await page.eval(`(() => {
        const q = document.querySelector('#wsView [data-fkey="wl-query"]');
        const before = document.querySelectorAll('#wsView .g-pop-lists li:not([hidden])').length;
        q.value = "zzzz-no-such-list";
        q.dispatchEvent(new Event("input"));
        const after = document.querySelectorAll('#wsView .g-pop-lists li:not([hidden])').length;
        return { before, after };
      })()`);
      assert.ok(
        filteredCounts.before > 0 && filteredCounts.after === 0,
        `Non-bubbling input filters Workspace lists popover: ${JSON.stringify(filteredCounts)}`,
      );

      assert.deepEqual(page.errors, []);
    });
  },
);

test(
  "outdated approval surfaces across table, drawer, graph, workspace, undo/redo, and ru i18n without erasing approval",
  { skip: !chrome, timeout: 60000 },
  async () => {
    await withPreview(
      "conflicting-designs",
      async (page, url) => {
        await page.goto(url);
        assert.ok(
          await until(() =>
            page.eval(
              "window.FeatureMapPanel?.pm?.canWrite === true && !!window.__featureMapDevHost && !!document.querySelector('tr.fr[data-id=\"report-export\"]')",
            ),
          ),
          "table renders report-export with writable mock host",
        );

        // Inject a design change after PM approval and push the approved PM feature record.
        await page.eval(`(() => {
          window.FEATURE_BIND.news.push({
            at: "2026-06-01T12:00:00.000Z",
            changed: ["report-export"],
          });
          window.__featureMapDevHost.push("pmFeatures", {
            "report-export": {
              cond: "approved",
              approvedAt: "2026-05-01T12:00:00.000Z",
              at: "2026-05-01T12:00:00.000Z",
              by: "pm-1",
            },
          });
        })()`);

        // Table shows Outdated flag and Flags facet includes Approval outdated with count 1; cond stays approved.
        const tableState = await until(() =>
          page.eval(`(() => {
            const row = document.querySelector('tr.fr[data-id="report-export"]');
            const flag = [...(row?.querySelectorAll('.flag.hot') || [])]
              .find((el) => el.textContent.includes('Outdated'));
            const facet = [...document.querySelectorAll('#facets label')]
              .find((el) => el.textContent.includes('Approval outdated'));
            if (!flag || !facet) return null;
            return {
              cond: window.FeatureMapPanel.pm.feat["report-export"]?.cond,
              flagText: flag.textContent.trim(),
              facetText: facet.textContent.trim(),
            };
          })()`),
        );
        assert.equal(tableState.cond, "approved");
        assert.equal(tableState.flagText, "Outdated");
        assert.match(tableState.facetText, /Approval outdated\s*1/);

        // Unrelated priority edit does NOT clear outdated approval.
        await page.eval(`(() => {
          const sel = document.querySelector('select[data-fkey="p:report-export"]');
          sel.value = "must";
          sel.dispatchEvent(new Event("change", { bubbles: true }));
        })()`);
        assert.ok(
          await until(() =>
            page.eval(
              'window.FeatureMapPanel.pm.feat["report-export"]?.priority === "must"',
            ),
          ),
          "priority edit persists",
        );
        assert.equal(
          await page.eval(
            '[...document.querySelectorAll(\'tr.fr[data-id="report-export"] .flag.hot\')].some((el) => el.textContent.includes("Outdated"))',
          ),
          true,
          "unrelated priority edit keeps outdated approval flag",
        );

        // Drawer shows outdated approval banner with enabled Re-approve button.
        await page.eval(
          "document.querySelector('tr.fr[data-id=\"report-export\"] .fname').click()",
        );
        const banner = await until(() =>
          page.eval(`(() => {
            const el = document.querySelector('#drawer [data-outdated-approval]');
            const btn = el?.querySelector('[data-fkey="dr-reapprove"]');
            if (!el || !btn) return null;
            return { text: el.textContent.trim(), disabled: btn.disabled };
          })()`),
        );
        assert.match(banner.text, /Approval outdated\./);
        assert.match(banner.text, /Re-approve/);
        assert.equal(banner.disabled, false);

        // Graph peek card also surfaces outdated notice and Re-approve action.
        await page.eval(
          'document.querySelector("#drawer .dr-top .ib:last-child").click()',
        );
        await page.eval('location.hash = "#graph"');
        assert.ok(
          await until(() =>
            page.eval(
              "!!document.querySelector('#gView .g-n[data-id=\"report-export\"]')",
            ),
          ),
          "graph mounts report-export node",
        );
        await page.eval(`(() => {
          const node = document.querySelector('#gView .g-n[data-id="report-export"]');
          node.dispatchEvent(new PointerEvent("pointerdown", { button: 0, bubbles: true }));
          node.dispatchEvent(new PointerEvent("pointerup", { button: 0, bubbles: true }));
        })()`);
        const graphPeek = await until(() =>
          page.eval(`(() => {
            const notice = document.querySelector('#gView .g-peek [data-outdated-approval]');
            const btn = document.querySelector('#gView .g-peek [data-fkey="pk-approve"]');
            if (!notice || !btn) return null;
            return { notice: notice.textContent.trim(), btn: btn.textContent.trim() };
          })()`),
        );
        assert.match(graphPeek.notice, /Approval outdated:/);
        assert.match(graphPeek.btn, /Re-approve/);

        // Switch to Workspace, re-approve via drawer, then verify Undo restores outdated and Redo clears it.
        await page.eval('location.hash = "#workspace"');
        assert.ok(
          await until(() =>
            page.eval('!!document.querySelector("#wsMap [data-tile]")'),
          ),
          "Workspace mounts",
        );
        await page.eval('location.hash = "#f-report-export"');
        assert.ok(
          await until(() =>
            page.eval(
              "!!document.querySelector('#drawer [data-fkey=\"dr-reapprove\"]')",
            ),
          ),
          "Drawer Re-approve button is visible in Workspace",
        );
        await page.eval(
          "document.querySelector('#drawer [data-fkey=\"dr-reapprove\"]').click()",
        );
        assert.ok(
          await until(() =>
            page.eval(
              '!document.querySelector("#drawer [data-outdated-approval]") && window.FeatureMapPanel.pm.feat["report-export"]?.cond === "approved" && window.FeatureMapPanel.pm.feat["report-export"]?.approvedAt > "2026-06-01T12:00:00.000Z"',
            ),
          ),
          "Re-approve clears outdated banner and stamps fresh approvedAt while preserving cond=approved",
        );

        // Undo in Workspace restores the prior approvedAt so outdated banner returns; Redo clears it again.
        await page.eval(
          "document.querySelector('#drawer .dr-top .ib:last-child').click()",
        );
        await page.eval(`(() => {
          document.dispatchEvent(new KeyboardEvent("keydown", { key: "z", metaKey: true, bubbles: true }));
        })()`);
        await page.eval('location.hash = "#f-report-export"');
        assert.ok(
          await until(() =>
            page.eval(
              '!!document.querySelector("#drawer [data-outdated-approval]")',
            ),
          ),
          "Undo restores prior approvedAt and re-surfaces outdated approval banner",
        );
        await page.eval(
          "document.querySelector('#drawer .dr-top .ib:last-child').click()",
        );
        await page.eval(`(() => {
          document.dispatchEvent(new KeyboardEvent("keydown", { key: "z", metaKey: true, shiftKey: true, bubbles: true }));
        })()`);
        await page.eval('location.hash = "#f-report-export"');
        assert.ok(
          await until(() =>
            page.eval(
              '!document.querySelector("#drawer [data-outdated-approval]")',
            ),
          ),
          "Redo clears outdated approval banner again",
        );

        assert.deepEqual(page.errors, []);
      },
      { hostMode: "concurrent-modification" },
    );

    // Verify Russian localization of outdated approval banner, flag, and facet.
    await withPreview(
      "localized",
      async (page, url) => {
        await page.goto(url);
        const firstId = await until(() =>
          page.eval(
            'window.FeatureMapPanel?.pm?.canWrite === true && window.__featureMapDevHost ? document.querySelector("tr.fr")?.getAttribute("data-id") || null : null',
          ),
        );
        await page.eval(`(() => {
          const id = ${JSON.stringify(firstId)};
          window.FEATURE_BIND.news.push({
            at: "2026-06-01T12:00:00.000Z",
            changed: [id],
          });
          window.__featureMapDevHost.push("pmFeatures", {
            [id]: {
              cond: "approved",
              approvedAt: "2026-05-01T12:00:00.000Z",
              at: "2026-05-01T12:00:00.000Z",
            },
          });
        })()`);
        const ruTable = await until(() =>
          page.eval(`(() => {
            const row = document.querySelector('tr.fr[data-id=${JSON.stringify(firstId)}]');
            const flag = [...(row?.querySelectorAll('.flag.hot') || [])]
              .find((el) => el.textContent.trim() === "Устарело")?.textContent.trim() || "";
            const facet = [...document.querySelectorAll('#facets label')]
              .find((el) => el.textContent.includes('Одобрение устарело'))?.textContent.trim() || "";
            return flag === "Устарело" && facet ? { flag, facet } : null;
          })()`),
        );
        assert.equal(ruTable.flag, "Устарело");
        assert.match(ruTable.facet, /Одобрение устарело/);

        await page.eval(
          `document.querySelector('tr.fr[data-id=${JSON.stringify(firstId)}] .fname').click()`,
        );
        const ruBanner = await until(() =>
          page.eval(`(() => {
            const el = document.querySelector('#drawer [data-outdated-approval]');
            return el ? el.textContent.trim() : null;
          })()`),
        );
        assert.ok(
          ruBanner.includes("Одобрение устарело.") &&
            ruBanner.includes("Дизайн изменился ") &&
            ruBanner.includes("после вашего одобрения") &&
            ruBanner.includes("Одобрить снова") &&
            !ruBanner.includes("Approval outdated") &&
            !ruBanner.includes("The design changed") &&
            !ruBanner.includes("Re-approve"),
          `Russian outdated banner translates cleanly: ${ruBanner}`,
        );

        // Verify Russian Graph peek outdated notice and Re-approve button too.
        await page.eval(
          'document.querySelector("#drawer .dr-top .ib:last-child").click()',
        );
        await page.eval('location.hash = "#graph"');
        assert.ok(
          await until(() =>
            page.eval(
              `!!document.querySelector('#gView .g-n[data-id=${JSON.stringify(firstId)}]')`,
            ),
          ),
          "localized graph mounts feature node",
        );
        await page.eval(`(() => {
          const node = document.querySelector('#gView .g-n[data-id=${JSON.stringify(firstId)}]');
          node.dispatchEvent(new PointerEvent("pointerdown", { button: 0, bubbles: true }));
          node.dispatchEvent(new PointerEvent("pointerup", { button: 0, bubbles: true }));
        })()`);
        const ruPeek = await until(() =>
          page.eval(`(() => {
            const notice = document.querySelector('#gView .g-peek [data-outdated-approval]');
            const btn = document.querySelector('#gView .g-peek [data-fkey="pk-approve"]');
            if (!notice || !btn) return null;
            return { notice: notice.textContent.trim(), btn: btn.textContent.trim() };
          })()`),
        );
        assert.ok(
          ruPeek.notice.includes("Одобрение устарело:") &&
            ruPeek.notice.includes("дизайн изменился после одобрения") &&
            ruPeek.btn.includes("Одобрить снова") &&
            !ruPeek.notice.includes("Approval outdated") &&
            !ruPeek.btn.includes("Re-approve"),
          `Russian Graph peek translates outdated notice and Re-approve: ${JSON.stringify(ruPeek)}`,
        );
        assert.deepEqual(page.errors, []);
      },
      { hostMode: "concurrent-modification" },
    );
  },
);

test(
  "additive Cmd/Ctrl+K command palette filters, navigates, restores focus, preserves C8 keys, and translates under ru",
  { skip: !chrome, timeout: 60000 },
  async () => {
    await withPreview("conflicting-designs", async (page, url) => {
      await page.goto(url);
      assert.ok(
        await until(() =>
          page.eval(
            "!!document.querySelector('tr.fr[data-id=\"report-export\"]')",
          ),
        ),
        "table renders before opening command palette",
      );

      // Focus the topbar search input, then press Cmd+K: palette opens even from an input.
      await page.eval(`(() => {
        const q = document.getElementById("q");
        q.focus();
        document.dispatchEvent(new KeyboardEvent("keydown", { key: "k", metaKey: true, bubbles: true }));
      })()`);
      assert.ok(
        await until(() =>
          page.eval(
            'document.activeElement?.getAttribute("data-fkey") === "cmd-input" && !document.getElementById("cmdPop").hidden',
          ),
        ),
        "Cmd+K opens command palette and focuses its input",
      );

      // While open, Escape closes the palette and restores focus to #q.
      await page.eval(`(() => {
        const input = document.querySelector('[data-fkey="cmd-input"]');
        input.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      })()`);
      assert.ok(
        await until(() =>
          page.eval(
            'document.getElementById("cmdPop").hidden && document.activeElement?.id === "q"',
          ),
        ),
        "Escape closes command palette and restores prior focus",
      );

      // Ctrl+K opens palette again; typing filters to Report export and Enter opens its drawer.
      await page.eval(`(() => {
        document.dispatchEvent(new KeyboardEvent("keydown", { key: "k", ctrlKey: true, bubbles: true }));
      })()`);
      assert.ok(
        await until(() =>
          page.eval("!!document.querySelector('[data-fkey=\"cmd-input\"]')"),
        ),
        "Ctrl+K opens command palette",
      );
      await page.eval(`(() => {
        const input = document.querySelector('[data-fkey="cmd-input"]');
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
        setter.call(input, "report-export");
        input.dispatchEvent(new Event("input", { bubbles: true }));
      })()`);
      assert.ok(
        await until(() =>
          page.eval(
            'document.querySelectorAll("#cmdList [role=option]").length === 1 && document.querySelector(\'#cmdList [data-cmd-id="feature:report-export"]\') !== null',
          ),
        ),
        "filtering narrows command palette to report-export",
      );
      await page.eval(`(() => {
        const input = document.querySelector('[data-fkey="cmd-input"]');
        input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
      })()`);
      assert.ok(
        await until(() =>
          page.eval(
            'document.getElementById("cmdPop").hidden && !document.getElementById("drawer").hidden && window.FeatureMapPanel.state.drawer === "report-export"',
          ),
        ),
        "Enter executes feature jump and opens the drawer",
      );

      // Opening Cmd+K while the drawer is open and pressing Escape closes ONLY the palette, leaving drawer open.
      await page.eval(`(() => {
        document.dispatchEvent(new KeyboardEvent("keydown", { key: "k", metaKey: true, bubbles: true }));
      })()`);
      assert.ok(
        await until(() =>
          page.eval('!document.getElementById("cmdPop").hidden'),
        ),
        "palette opens over drawer",
      );
      await page.eval(`(() => {
        document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      })()`);
      assert.ok(
        await until(() =>
          page.eval(
            'document.getElementById("cmdPop").hidden && !document.getElementById("drawer").hidden',
          ),
        ),
        "Escape closes palette before drawer",
      );

      // ArrowDown / ArrowUp navigates options and jumping to Roadmap works cleanly.
      await page.eval(`(() => {
        document.dispatchEvent(new KeyboardEvent("keydown", { key: "k", metaKey: true, bubbles: true }));
      })()`);
      assert.ok(
        await until(() =>
          page.eval("!!document.querySelector('[data-fkey=\"cmd-input\"]')"),
        ),
        "palette re-opens with fresh query",
      );
      await page.eval(`(() => {
        document.querySelector('[data-fkey="cmd-input"]').dispatchEvent(
          new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }),
        );
      })()`);
      assert.ok(
        await until(() =>
          page.eval(
            'document.querySelector(\'#cmdList [aria-selected="true"]\')?.getAttribute("data-cmd-id") === "view:graph"',
          ),
        ),
        "ArrowDown advances selection from Workspace to Graph",
      );
      await page.eval(`(() => {
        document.querySelector('[data-fkey="cmd-input"]').dispatchEvent(
          new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true }),
        );
      })()`);
      assert.ok(
        await until(() =>
          page.eval(
            'document.querySelector(\'#cmdList [aria-selected="true"]\')?.getAttribute("data-cmd-id") === "view:workspace"',
          ),
        ),
        "ArrowUp returns selection to Workspace",
      );

      // Tab keeps focus trapped on cmd-input, options have tabIndex=-1, and wrapping ArrowUp scrolls the list to keep the last option visible.
      const wrapCheck = await page.eval(`(() => {
        const input = document.querySelector('[data-fkey="cmd-input"]');
        const options = [...document.querySelectorAll('#cmdList [role="option"]')];
        input.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true }));
        const stillFocused = document.activeElement === input;
        input.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true }));
        return {
          stillFocused,
          allNegativeTabIndex: options.every((opt) => opt.tabIndex === -1),
          optionCount: options.length,
        };
      })()`);
      assert.equal(wrapCheck.stillFocused, true, "Tab keeps focus in combobox");
      assert.equal(
        wrapCheck.allNegativeTabIndex,
        true,
        "options use tabIndex=-1",
      );
      assert.ok(wrapCheck.optionCount > 10, "palette lists >10 items");
      assert.ok(
        await until(() =>
          page.eval(`(() => {
            const list = document.getElementById("cmdList");
            const active = list?.querySelector('[aria-selected="true"]');
            if (!list || !active) return false;
            const lr = list.getBoundingClientRect();
            const ar = active.getBoundingClientRect();
            return ar.top >= lr.top - 1 && ar.bottom <= lr.bottom + 1 && (list.scrollHeight <= list.clientHeight || list.scrollTop > 0);
          })()`),
        ),
        "wrapping ArrowUp scrolls the active option into the visible listbox viewport",
      );

      await page.eval(`(() => {
        const input = document.querySelector('[data-fkey="cmd-input"]');
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
        setter.call(input, "roadmap");
        input.dispatchEvent(new Event("input", { bubbles: true }));
      })()`);
      assert.ok(
        await until(() =>
          page.eval(
            "!!document.querySelector('#cmdList [data-cmd-id=\"view:roadmap\"]')",
          ),
        ),
        "roadmap view command appears",
      );
      await page.eval(`(() => {
        const input = document.querySelector('[data-fkey="cmd-input"]');
        input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
      })()`);
      assert.ok(
        await until(() =>
          page.eval(
            'window.FeatureMapPanel.state.view === "roadmap" && document.getElementById("drawer").hidden',
          ),
        ),
        "selecting Roadmap switches views cleanly",
      );

      // C8 shortcut "1" still switches back to Features once palette is closed.
      await page.eval(`(() => {
        document.body.focus();
        document.dispatchEvent(new KeyboardEvent("keydown", { key: "1", bubbles: true }));
      })()`);
      assert.ok(
        await until(() =>
          page.eval('window.FeatureMapPanel.state.view === "features"'),
        ),
        "C8 view shortcut 1 still works after closing command palette",
      );

      assert.deepEqual(page.errors, []);
    });

    // Russian localization inside command palette (including open conflicts and Undo/Redo prefixes).
    await withPreview(
      "conflicting-designs",
      async (page, url) => {
        await page.goto(url);
        assert.ok(
          await until(() =>
            page.eval(
              'window.FeatureMapPanel?.pm?.canWrite === true && !!document.querySelector("tr.fr")',
            ),
          ),
          "localized table mounts",
        );
        // Perform one Workspace edit so Undo appears in the palette under ru.
        await page.eval('location.hash = "#workspace"');
        assert.ok(
          await until(() =>
            page.eval('!!document.querySelector("#wsMap [data-tile]")'),
          ),
          "localized workspace mounts",
        );
        await page.eval(`(() => {
          window.FeatureMapPanel.workspaceHistory.getState().replaceHistory({
            undo: [{ label: "Move", rec: [] }],
            redo: [{ label: "Link", rec: [] }],
          });
          document.dispatchEvent(new KeyboardEvent("keydown", { key: "л", code: "KeyK", metaKey: true, bubbles: true }));
        })()`);
        const ruPalette = await until(() =>
          page.eval(`(() => {
            const box = document.querySelector("[data-react-command-palette]");
            if (!box) return null;
            return {
              placeholder: box.querySelector('[data-fkey="cmd-input"]')?.getAttribute("placeholder") || "",
              text: box.textContent || "",
              undoText: box.querySelector('[data-cmd-id="action:undo"]')?.textContent || "",
              redoText: box.querySelector('[data-cmd-id="action:redo"]')?.textContent || "",
              conflictDetail: box.querySelector('[data-cmd-id^="conflict:"] small')?.textContent || "",
            };
          })()`),
        );
        assert.ok(
          ruPalette.placeholder.includes("Перейти к разделу") &&
            ruPalette.text.includes("Виды") &&
            ruPalette.text.includes("Действия") &&
            ruPalette.text.includes("навигация") &&
            ruPalette.text.includes("закрыть") &&
            ruPalette.undoText.includes("Отменить: ") &&
            ruPalette.redoText.includes("Повторить: ") &&
            !ruPalette.undoText.includes("Undo:") &&
            !ruPalette.redoText.includes("Redo:") &&
            !ruPalette.text.includes("to navigate") &&
            !ruPalette.text.includes("to close"),
          `Command palette translates under ru: ${JSON.stringify(ruPalette)}`,
        );
        assert.equal(ruPalette.conflictDetail, "Конфликт");
        assert.deepEqual(page.errors, []);
      },
      {
        hostMode: "concurrent-modification",
        language: "ru",
        conflicts: [
          {
            id: "conf-pal",
            title: "Export format conflict",
            where: "Main",
            features: ["report-export"],
          },
        ],
      },
    );
  },
);
