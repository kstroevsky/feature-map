import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { bundleClassicScript } from "./bundle-classic.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = path.join(root, "apps/panel/src/platform/hosts/entry.ts");
const destination = path.join(root, "tool/panel/fm-host.js");

/** Bundle the Claude host adapter into a classic Artifact script. */
export async function generateHost({
  check = false,
  input = source,
  output = destination,
} = {}) {
  const bundled = await bundleClassicScript({
    entry: input,
    globalName: "FeatureMapHostExports",
    target: "es2020",
    minify: true,
  });
  const contents = `/* Generated from apps/panel/src/platform/hosts/entry.ts. */\n(function (global) {\n  "use strict";\n${bundled}  global.FMHost = Object.freeze(FeatureMapHostExports);\n})(window);\n`;
  if (check) {
    assert.equal(
      fs.readFileSync(output, "utf8"),
      contents,
      "generated host differs from its TypeScript source; run pnpm build",
    );
    return { changed: false };
  }
  fs.mkdirSync(path.dirname(output), { recursive: true });
  const changed =
    !fs.existsSync(output) || fs.readFileSync(output, "utf8") !== contents;
  if (changed) fs.writeFileSync(output, contents);
  return { changed };
}
