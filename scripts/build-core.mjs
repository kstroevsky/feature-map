import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildSync } from "esbuild";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = path.join(root, "packages/core/src/index.ts");
const destination = path.join(root, "tool/panel/fm-core.js");

/** Bundle the shared core and all of its imports into a classic Artifact script. */
export function generateCore({
  check = false,
  input = source,
  output = destination,
} = {}) {
  const result = buildSync({
    absWorkingDir: root,
    entryPoints: [input],
    bundle: true,
    format: "iife",
    globalName: "FeatureMapCoreExports",
    platform: "browser",
    target: "es2018",
    write: false,
    legalComments: "none",
    // Export names survive minification; nothing in core depends on local or function names.
    minify: true,
    sourcemap: false,
    charset: "utf8",
    logLevel: "silent",
  });
  assert.equal(
    result.outputFiles.length,
    1,
    "core must compile into one self-contained script",
  );
  const contents = `/* Generated from packages/core/src/index.ts. */\n(function (global) {\n  "use strict";\n${result.outputFiles[0].text}  global.FMCore = Object.freeze(FeatureMapCoreExports);\n})(window);\n`;

  if (check) {
    assert.equal(
      fs.readFileSync(output, "utf8"),
      contents,
      "generated core differs from its TypeScript source; run pnpm build",
    );
    return { changed: false };
  }
  fs.mkdirSync(path.dirname(output), { recursive: true });
  const changed =
    !fs.existsSync(output) || fs.readFileSync(output, "utf8") !== contents;
  if (changed) fs.writeFileSync(output, contents);
  return { changed };
}
