import { describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { developmentFixture } from "../../packages/fixtures/development.mjs";
import { build } from "../../tool/lib/build.mjs";
import { loadConfig, scan } from "../../tool/lib/project.mjs";
import { readBindings } from "../../tool/lib/rules.mjs";

describe("broken design preview fixture", () => {
  it("retains a valid static binding that disappears when the board runs", () => {
    const fixture = developmentFixture("broken-preview");
    const output = fs.mkdtempSync(
      path.join(os.tmpdir(), "feature-map-broken-preview-"),
    );
    try {
      const config = loadConfig(fixture.configFile);
      const rules = readBindings(config).rules;
      expect(rules).toHaveLength(1);
      expect(rules[0].feature).toBe("broken-screen");
      expect(scan(config).drift.map(({ status }) => status)).toEqual(["ok"]);

      config.page = path.resolve("tool/panel/panel.html");
      build(config, { out: output, dry: true });
      const boards = JSON.parse(
        fs.readFileSync(path.join(output, "boards/sample.json"), "utf8"),
      ).boards;
      expect(boards).toHaveLength(1);
      expect(boards[0].html).toContain('data-feature="broken-screen"');
      expect(boards[0].html).toContain(
        'document.querySelector("main").replaceChildren()',
      );
    } finally {
      fs.rmSync(output, { recursive: true, force: true });
      fixture.dispose();
    }
  });
});
