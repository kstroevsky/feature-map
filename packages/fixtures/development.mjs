// A synthetic, disposable project for the standalone development server.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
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
    if (scenario === "localized") {
      const projectFile = path.join(dir, cfg.project);
      const project = JSON.parse(fs.readFileSync(projectFile, "utf8"));
      project.phases[0].t = "Готово";
      project.phases[1].t = "Позже";
      fs.writeFileSync(projectFile, JSON.stringify(project, null, 2));
    }
    if (scenario !== "empty") {
      const boardDir = path.join(root, "design/sample");
      fs.mkdirSync(boardDir, { recursive: true });
      fs.writeFileSync(
        path.join(boardDir, "Sample.html"),
        `<!doctype html><html><body>
        <header><h1>${selected.name}</h1></header>
        <main><button type="button">Explore feature map</button></main>
      </body></html>`,
      );
      const configuration = JSON.parse(fs.readFileSync(configFile, "utf8"));
      configuration.canvases[0].boards = [
        { file: "Sample.html", title: "Sample screen", w: 800, h: 500 },
      ];
      fs.writeFileSync(configFile, JSON.stringify(configuration, null, 2));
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
