import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { bundleClassicScript } from "./bundle-classic.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = path.join(root, "apps/panel/src/app/entry.ts");
const destination = path.join(root, "tool/panel/fm-panel.js");

/** Compile the modular TypeScript panel shell as a compact classic script for the shipped page. */
export async function generatePanel({
  check = false,
  input = source,
  output = destination,
} = {}) {
  const bundled = await bundleClassicScript({
    entry: input,
    globalName: "_FeatureMapPanel",
    target: "es2020",
    minify: true,
  });
  assert.match(
    bundled,
    /FeatureMapPanel\s*=/,
    "panel test and integration API (window.FeatureMapPanel) must be present",
  );
  assert.doesNotMatch(
    bundled,
    /\bimport\s*\(/,
    "generated panel classic script must not emit dynamic imports",
  );
  const contents = `/* Generated from apps/panel/src/app/entry.ts. */\n${bundled}`;

  if (check) {
    assert.equal(
      fs.readFileSync(output, "utf8"),
      contents,
      "generated panel script differs from apps/panel/src/app/entry.ts; run pnpm build",
    );
    return { changed: false };
  }
  fs.mkdirSync(path.dirname(output), { recursive: true });
  const changed =
    !fs.existsSync(output) || fs.readFileSync(output, "utf8") !== contents;
  if (changed) fs.writeFileSync(output, contents);
  return { changed };
}
