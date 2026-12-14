import { describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  developmentFixture,
  developmentScenarios,
} from "../../packages/fixtures/development.mjs";
import { dataProblems } from "../../tool/lib/checks.mjs";
import { build } from "../../tool/lib/build.mjs";
import { checksPath, importRuns } from "../../tool/lib/imports.mjs";
import { loadConfig, scan } from "../../tool/lib/project.mjs";
import { markVariant, variantGroups } from "../../tool/lib/heal.mjs";
import { readBindings } from "../../tool/lib/rules.mjs";

describe("disposable development fixtures", () => {
  it("creates valid, distinct feature maps with the expected board sets", () => {
    const sizes = {
      sample: 3,
      empty: 0,
      early: 8,
      mature: 32,
      large: 240,
      localized: 3,
      "missing-bindings": 2,
      "multi-platform": 2,
      "conflicting-designs": 2,
      "flow-preview": 2,
      "broken-preview": 1,
      offline: 2,
      "read-only": 2,
      "concurrent-modification": 2,
    };
    expect(developmentScenarios).toEqual(Object.keys(sizes));
    expect(() => developmentFixture("missing")).toThrow(
      "Unknown development fixture",
    );
    for (const [scenario, size] of Object.entries(sizes)) {
      const fixture = developmentFixture(scenario);
      const projectRoot = path.dirname(path.dirname(fixture.configFile));
      try {
        const config = loadConfig(fixture.configFile);
        const project = JSON.parse(
          fs.readFileSync(path.join(config.__dir, config.project), "utf8"),
        );
        const features = JSON.parse(
          fs.readFileSync(
            path.join(config.__dir, config.features.file),
            "utf8",
          ),
        );
        expect(features, scenario).toHaveLength(size);
        expect(
          new Set(features.map((feature) => feature.id || feature.name)).size,
        ).toBe(size);
        expect(dataProblems(config), scenario).toEqual([]);
        if (project.statuses) {
          expect(project.statuses.every((status) => status.s)).toBe(true);
        }
        expect(config.canvases).toHaveLength(scenario === "empty" ? 0 : 1);
        if (scenario !== "empty") {
          const boards = config.canvases[0].boards;
          expect(boards).toHaveLength(
            scenario === "missing-bindings"
              ? 0
              : scenario === "multi-platform" ||
                  scenario === "conflicting-designs"
                ? 2
                : 1,
          );
          for (const board of boards) {
            const html = fs.readFileSync(
              path.resolve(config.__dir, config.canvases[0].dir, board.file),
              "utf8",
            );
            expect(html).toContain(`<h1>${project.name}</h1>`);
          }
        }
        if (scenario === "sample") {
          expect(
            fs.readFileSync(
              path.join(projectRoot, "design/sample/Sample.html"),
              "utf8",
            ),
          ).toContain("Explore feature map");
        }
        if (scenario === "localized") {
          expect(project.language).toBe("ru");
          expect(project.phases.slice(0, 2).map((phase) => phase.t)).toEqual([
            "Готово",
            "Позже",
          ]);
          expect(project.statuses.map((status) => status.k)).toContain(
            "planned",
          );
          expect(
            project.statuses.find((status) => status.k === "drawn")?.t,
          ).toBe("Нарисовано");
          expect(project.priorities).toEqual([
            { k: "critical", t: "Критично" },
            { k: "skip", t: "Не требуется", exclude: true },
          ]);
          expect(features.every((feature) => feature.id)).toBe(true);
        }
        if (
          ["offline", "read-only", "concurrent-modification"].includes(scenario)
        ) {
          expect(fixture.hostMode).toBe(scenario);
        } else {
          expect(fixture.hostMode).toBeNull();
        }
      } finally {
        fixture.dispose();
      }
      expect(fs.existsSync(projectRoot), scenario).toBe(false);
    }
  });

  it("detects conflicting designs and reused navigation through real bindings", () => {
    const fixture = developmentFixture("conflicting-designs");
    const output = fs.mkdtempSync(
      path.join(os.tmpdir(), "feature-map-variants-build-"),
    );
    try {
      const config = loadConfig(fixture.configFile);
      const rules = readBindings(config).rules;
      expect(rules).toHaveLength(4);
      expect(rules.map((rule) => [rule.file, rule.feature])).toEqual([
        ["Summary.html", "report-export"],
        ["Summary.html", "breadcrumbs"],
        ["Archive.html", "report-export"],
        ["Archive.html", "breadcrumbs"],
      ]);
      const scanned = scan(config);
      expect(scanned.drift.map((rule) => rule.status)).toEqual([
        "ok",
        "ok",
        "ok",
        "ok",
      ]);
      expect(
        scanned.bindings["report-export"].map((binding) => binding.label),
      ).toEqual(["Generate PDF summary", "Download CSV archive"]);
      const proposals = variantGroups(config, scanned).proposals;
      expect(
        proposals.map(({ id, reuse, families }) => [
          id,
          reuse,
          families.length,
        ]),
      ).toEqual([
        ["breadcrumbs", true, 2],
        ["report-export", false, 2],
      ]);
      config.page = path.resolve("tool/panel/panel.html");
      let page = fs.readFileSync(
        build(config, { out: output, dry: true }).page,
        "utf8",
      );
      const embeddedData = (html) =>
        JSON.parse(
          /<script>window\.FEATURE_BIND = (.*?);<\/script>/.exec(html)[1],
        );
      expect(embeddedData(page).bindings["report-export"]).toHaveLength(2);
      expect(embeddedData(page).bindings.breadcrumbs).toHaveLength(2);

      expect(
        markVariant(config, "report-export", {
          board: "Summary.html",
          variant: "pdf",
          title: "PDF summary",
        }).marked,
      ).toBe(1);
      expect(
        markVariant(config, "report-export", {
          board: "Archive.html",
          variant: "csv",
          title: "CSV archive",
        }).marked,
      ).toBe(1);
      const marked = variantGroups(config);
      expect(
        marked.groups["report-export"].variants.map(({ name, title }) => [
          name,
          title,
        ]),
      ).toEqual([
        ["pdf", "PDF summary"],
        ["csv", "CSV archive"],
      ]);
      expect(marked.proposals).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ id: "breadcrumbs", reuse: true }),
        ]),
      );
      page = fs.readFileSync(
        build(config, { out: output, dry: true }).page,
        "utf8",
      );
      expect(embeddedData(page).variants["report-export"]).toEqual(
        marked.groups["report-export"],
      );
      expect(
        embeddedData(page).bindings["report-export"].map(
          ({ variant }) => variant,
        ),
      ).toEqual(["pdf", "csv"]);
    } finally {
      fs.rmSync(output, { recursive: true, force: true });
      fixture.dispose();
    }
  });

  it("imports deterministic per-platform JUnit results through the production parser", () => {
    const fixture = developmentFixture("multi-platform");
    try {
      const config = loadConfig(fixture.configFile);
      const project = JSON.parse(
        fs.readFileSync(path.join(config.__dir, config.project), "utf8"),
      );
      expect(project.platforms.map((platform) => platform.k)).toEqual([
        "android",
        "ios",
      ]);
      expect(config.canvases[0].boards.map((board) => board.file)).toEqual([
        "Android.html",
        "iOS.html",
      ]);
      expect(config.import.tests).toEqual([
        { path: "log/tests/android.xml", platform: "android" },
        { path: "log/tests/ios.xml", platform: "ios" },
      ]);
      const result = importRuns(config, null, {
        write: false,
        tests: config.import.tests,
      });
      expect(result.unmapped).toEqual([]);
      expect(
        result.runs.map((run) => [
          run.file,
          run.platform,
          run.checked,
          run.date,
        ]),
      ).toEqual([
        ["android.xml", "android", 2, "2026-12-01"],
        ["ios.xml", "ios", 2, "2026-12-01"],
      ]);
      expect(result.status["app-01"].android.v).toBe("works");
      expect(result.status["app-01"].ios.v).toBe("works");
      expect(result.status["app-02"].android.v).toBe("works");
      expect(result.status["app-02"].ios).toMatchObject({
        v: "fails",
        date: "2026-12-01",
        note: "APP-02 saves: save failed",
      });
      const written = JSON.parse(fs.readFileSync(checksPath(config), "utf8"));
      expect(written.status).toEqual(result.status);
      expect(written.runs).toEqual(result.runs);
      const output = fs.mkdtempSync(
        path.join(os.tmpdir(), "feature-map-platform-build-"),
      );
      try {
        config.page = path.resolve("tool/panel/panel.html");
        const page = fs.readFileSync(
          build(config, { out: output, dry: true }).page,
          "utf8",
        );
        const data = /<script>window\.FEATURE_BIND = (.*?);<\/script>/.exec(
          page,
        );
        expect(data).not.toBeNull();
        expect(JSON.parse(data[1]).checks.status).toEqual(result.status);
      } finally {
        fs.rmSync(output, { recursive: true, force: true });
      }
    } finally {
      fixture.dispose();
    }
  });
});
