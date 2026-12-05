import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildSync } from "esbuild";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = path.join(root, "apps/panel/src/state/workspace-selection.ts");
const destination = path.join(root, "tool/panel/fm-state.js");

export function generateState({ check = false, output = destination } = {}) {
  const result = buildSync({
    absWorkingDir: root,
    entryPoints: [source],
    bundle: true,
    format: "iife",
    globalName: "FeatureMapStateExports",
    platform: "browser",
    target: "es2018",
    write: false,
    legalComments: "none",
    sourcemap: false,
    charset: "utf8",
    logLevel: "silent",
  });
  assert.equal(result.outputFiles.length, 1, "state must be self-contained");
  const contents = `/* Generated from apps/panel/src/state/workspace-selection.ts. */\n(function (global) {\n  "use strict";\n${result.outputFiles[0].text}  global.FMState = Object.freeze(FeatureMapStateExports);\n})(window);\n`;
  if (check) {
    assert.equal(
      fs.readFileSync(output, "utf8"),
      contents,
      "generated state differs from its TypeScript source; run pnpm build",
    );
    return { changed: false };
  }
  fs.mkdirSync(path.dirname(output), { recursive: true });
  const changed =
    !fs.existsSync(output) || fs.readFileSync(output, "utf8") !== contents;
  if (changed) fs.writeFileSync(output, contents);
  return { changed };
}
