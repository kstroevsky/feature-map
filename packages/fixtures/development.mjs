// A synthetic, disposable project for the standalone development server.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { importRuns } from "../../tool/lib/imports.mjs";
import { scenarios } from "./scenarios.mjs";
import { loadConfig } from "../../tool/lib/project.mjs";
import { init } from "../../tool/lib/setup.mjs";

export const developmentScenarios = Object.freeze(Object.keys(scenarios));

export function developmentFixture(scenario = "sample") {
  if (!Object.hasOwn(scenarios, scenario))
    throw new Error(`Unknown development fixture: ${scenario}`);
  const selected = scenarios[scenario];
  const root = fs.mkdtempSync(
    path.join(os.tmpdir(), "feature-map-dev-fixture-"),
  );
  try {
    const { dir, cfg } = init("feature-map", {
      name: selected.name,
      root,
      phases: selected.phases,
      canvases:
        scenario === "empty"
          ? []
          : [
              {
                id: "sample",
                kind: "html",
                title: "Sample design",
                url: "https://example.invalid/design",
              },
            ],
    });
    const configFile = path.join(dir, "config.json");
    if (
      scenario === "localized" ||
      scenario === "multi-platform" ||
      selected.features.some((feature) => feature.status === "planned")
    ) {
      const projectFile = path.join(dir, cfg.project);
      const project = JSON.parse(fs.readFileSync(projectFile, "utf8"));
      project.statuses = [
        { k: "live", t: "Live", s: "Works in a live build of the design" },
        { k: "clickable", t: "Clickable", s: "Working buttons on the design" },
        { k: "drawn", t: "Drawn", s: "Drawn, not clickable" },
        { k: "none", t: "Not drawn", s: "Described only" },
        { k: "planned", t: "Planned", s: "Planned, no design yet" },
      ];
      if (scenario === "localized") {
        project.phases[0].t = "Готово";
        project.phases[1].t = "Позже";
        project.language = "ru";
        project.statuses = [
          { k: "live", t: "Работает", s: "Работает в макете" },
          { k: "clickable", t: "Интерактивно", s: "Кнопки работают" },
          { k: "drawn", t: "Нарисовано", s: "Есть рисунок экрана" },
          { k: "planned", t: "Запланировано", s: "Пока только план" },
          { k: "none", t: "Нет макета", s: "Есть описание" },
        ];
        project.priorities = [
          { k: "critical", t: "Критично" },
          { k: "skip", t: "Не требуется", exclude: true },
        ];
      }
      if (scenario === "multi-platform") {
        project.platforms = [
          { k: "android", t: "Android" },
          { k: "ios", t: "iOS" },
        ];
      }
      fs.writeFileSync(projectFile, JSON.stringify(project, null, 2));
    }
    if (scenario !== "empty") {
      const boardDir = path.join(root, "design/sample");
      fs.mkdirSync(boardDir, { recursive: true });
      const boards = selected.boards ?? [
        { file: "Sample.html", title: "Sample screen", w: 800, h: 500 },
      ];
      for (const board of boards) {
        const label = selected.boards ? board.title : "Explore feature map";
        fs.writeFileSync(
          path.join(boardDir, board.file),
          `<!doctype html><html><body>
        <header><h1>${selected.name}</h1></header>
        ${scenario === "conflicting-designs" ? '<nav aria-label="Breadcrumb">Workspace / Reports</nav>' : ""}
        <main><button type="button">${label}</button></main>${selected.clearBoardOnLoad ? '\n        <script>document.querySelector("main").replaceChildren()</script>' : ""}
      </body></html>`,
        );
      }
      const configuration = JSON.parse(fs.readFileSync(configFile, "utf8"));
      configuration.canvases[0].boards = boards;
      if (selected.plan) {
        const planDir = path.join(dir, configuration.plan);
        for (const [kind, value] of Object.entries(selected.plan)) {
          fs.writeFileSync(
            path.join(planDir, `${kind}.json`),
            JSON.stringify(value, null, 2) + "\n",
          );
        }
      }
      const rules = [
        ...(scenario === "conflicting-designs"
          ? boards.flatMap((board) => [
              {
                canvas: "sample",
                file: board.file,
                find: { tag: "button", text: board.title, nth: 1, of: 1 },
                feature: "report-export",
              },
              {
                canvas: "sample",
                file: board.file,
                find: {
                  tag: "nav",
                  text: "Workspace / Reports",
                  nth: 1,
                  of: 1,
                },
                feature: "breadcrumbs",
              },
            ])
          : []),
        ...(selected.rules || []),
      ];
      if (rules.length) {
        fs.writeFileSync(
          path.join(dir, configuration.rules),
          JSON.stringify({ rules }, null, 2),
        );
      }
      if (scenario === "multi-platform") {
        configuration.import ??= {};
        configuration.import.tests = [
          { path: "log/tests/android.xml", platform: "android" },
          { path: "log/tests/ios.xml", platform: "ios" },
        ];
        const testsDir = path.join(dir, "log/tests");
        fs.mkdirSync(testsDir, { recursive: true });
        for (const platform of ["android", "ios"]) {
          fs.writeFileSync(
            path.join(testsDir, `${platform}.xml`),
            `<testsuite timestamp="2026-12-01T10:00:00Z"><testcase name="APP-01 starts"/>` +
              `<testcase name="APP-02 saves">${platform === "ios" ? '<failure message="save failed"/>' : ""}</testcase></testsuite>\n`,
          );
        }
      }
      fs.writeFileSync(configFile, JSON.stringify(configuration, null, 2));
      if (scenario === "multi-platform") {
        importRuns(loadConfig(configFile), null, {
          write: true,
          tests: configuration.import.tests,
        });
      }
    }
    fs.writeFileSync(
      path.join(dir, cfg.features.file),
      JSON.stringify(selected.features, null, 2),
    );
    return {
      configFile,
      hostMode: selected.hostMode ?? null,
      dispose: () => fs.rmSync(root, { recursive: true, force: true }),
    };
  } catch (error) {
    fs.rmSync(root, { recursive: true, force: true });
    throw error;
  }
}
