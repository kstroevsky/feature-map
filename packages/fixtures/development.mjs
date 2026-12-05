// A synthetic, disposable project for the standalone development server.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { importRuns } from "../../tool/lib/imports.mjs";
import { loadConfig } from "../../tool/lib/project.mjs";
import { init } from "../../tool/lib/setup.mjs";

const scenarios = {
  sample: {
    name: "Sample product",
    phases: ["Ready", "Later"],
    features: [
      {
        name: "Explore feature map",
        area: "Onboarding",
        phase: "ready",
        status: "drawn",
      },
      {
        name: "Review a feature",
        area: "Planning",
        phase: "later",
        status: "planned",
      },
      {
        name: "Connect related features",
        area: "Planning",
        phase: "later",
        status: "planned",
      },
    ],
  },
  empty: { name: "Empty product", phases: ["Ready", "Later"], features: [] },
  early: {
    name: "Early-stage product",
    phases: ["Now", "Later"],
    features: Array.from({ length: 8 }, (_, i) => ({
      name: `Hypothesis ${i + 1}`,
      area: i < 4 ? "Discovery" : "Experiments",
      phase: "later",
      status: "planned",
    })),
  },
  mature: {
    name: "Mature product",
    phases: ["Ready", "Later"],
    features: Array.from({ length: 32 }, (_, i) => ({
      name: `Capability ${i + 1}`,
      area: ["Accounts", "Navigation", "Sharing", "Settings"][i % 4],
      phase: "ready",
      status: i % 3 ? "drawn" : "clickable",
    })),
  },
  large: {
    name: "Large product",
    phases: ["Ready", "Later"],
    features: Array.from({ length: 240 }, (_, i) => ({
      name: `Feature ${i + 1}`,
      area: `Area ${Math.floor(i / 30) + 1}`,
      phase: i % 2 ? "later" : "ready",
      status: i % 3 ? "planned" : "drawn",
    })),
  },
  localized: {
    name: "Продукт для разных платформ",
    phases: ["Ready", "Later"],
    features: [
      {
        id: "profile-settings",
        name: "Настройки и параметры доступа для нескольких устройств и рабочих пространств",
        area: "Профиль",
        phase: "ready",
        status: "drawn",
      },
      {
        id: "small-screen-search",
        name: "Поиск и фильтрация пользовательских сценариев на маленьких экранах",
        area: "Навигация",
        phase: "later",
        status: "planned",
      },
      {
        id: "cross-platform-review",
        name: "Cross-platform review on mobile and desktop",
        area: "Платформы",
        phase: "later",
        status: "planned",
      },
    ],
  },
  "missing-bindings": {
    name: "Unbound design",
    phases: ["Ready", "Later"],
    boards: [],
    features: [
      {
        id: "unbound-screen",
        name: "Unbound screen",
        area: "Navigation",
        phase: "ready",
        status: "drawn",
      },
      {
        id: "future-screen",
        name: "Future screen",
        area: "Navigation",
        phase: "later",
        status: "planned",
      },
    ],
  },
  "multi-platform": {
    name: "Cross-platform rehearsal",
    phases: ["Ready", "Later"],
    boards: [
      { file: "Android.html", title: "Rehearsal · Android", w: 412, h: 915 },
      { file: "iOS.html", title: "Rehearsal · iOS", w: 393, h: 852 },
    ],
    features: [
      {
        id: "app-01",
        name: "Start a rehearsal",
        area: "Practice",
        phase: "ready",
        status: "drawn",
      },
      {
        id: "app-02",
        name: "Save a rehearsal",
        area: "Practice",
        phase: "later",
        status: "planned",
      },
    ],
  },
};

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
        <main><button type="button">${label}</button></main>
      </body></html>`,
        );
      }
      const configuration = JSON.parse(fs.readFileSync(configFile, "utf8"));
      configuration.canvases[0].boards = boards;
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
      dispose: () => fs.rmSync(root, { recursive: true, force: true }),
    };
  } catch (error) {
    fs.rmSync(root, { recursive: true, force: true });
    throw error;
  }
}
