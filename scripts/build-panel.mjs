import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { transformSync } from "esbuild";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = path.join(root, "apps/panel/legacy/panel.js");
const destination = path.join(root, "tool/panel/fm-panel.js");

/** Compile the legacy panel as a compact classic script for the shipped page. */
export function generatePanel({
  check = false,
  input = source,
  output = destination,
} = {}) {
  const sourceText = fs.readFileSync(input, "utf8");
  assert.doesNotMatch(
    sourceText,
    /^\s*(?:import|export)\s/m,
    "legacy panel must remain a self-contained classic script",
  );
  assert.match(
    sourceText,
    /window\.FeatureMapPanel\s*=/,
    "legacy test and integration API must be present",
  );
  const result = transformSync(sourceText, {
    loader: "js",
    target: "es2020",
    minify: true,
    legalComments: "none",
    charset: "utf8",
    logLevel: "silent",
  });
  const contents = `/* Generated from apps/panel/legacy/panel.js. */\n${result.code}`;

  if (check) {
    assert.equal(
      fs.readFileSync(output, "utf8"),
      contents,
      "generated panel script differs from apps/panel/legacy/panel.js; run pnpm build",
    );
    return { changed: false };
  }
  fs.mkdirSync(path.dirname(output), { recursive: true });
  const changed =
    !fs.existsSync(output) || fs.readFileSync(output, "utf8") !== contents;
  if (changed) fs.writeFileSync(output, contents);
  return { changed };
}
