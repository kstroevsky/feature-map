import { describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { generateTemplate } from "./build-template.mjs";

const source = path.resolve("apps/panel/legacy/panel.html");
const compiled = path.resolve("tool/panel/panel.html");

describe("generated Artifact template", () => {
  it("reproduces the committed template byte for byte", () => {
    expect(generateTemplate({ check: true })).toEqual({ changed: false });
    expect(fs.readFileSync(source)).toEqual(fs.readFileSync(compiled));
  });

  it("refuses missing markers without replacing an earlier valid page", () => {
    const root = fs.mkdtempSync(
      path.join(os.tmpdir(), "feature-map-template-test-"),
    );
    try {
      const input = path.join(root, "source.html");
      const output = path.join(root, "dist/index.html");
      fs.writeFileSync(input, fs.readFileSync(source, "utf8"));
      generateTemplate({ input, output });
      const original = fs.readFileSync(output, "utf8");
      fs.writeFileSync(input, original.replace("<!-- @project -->", ""));
      expect(() => generateTemplate({ input, output })).toThrow(
        /requires exactly one/,
      );
      expect(fs.readFileSync(output, "utf8")).toBe(original);
      fs.writeFileSync(
        input,
        original + "\n<!-- extra marker of page change -->",
      );
      expect(() => generateTemplate({ input, output, check: true })).toThrow(
        /differs/,
      );
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
