import assert from "node:assert/strict";
import { build } from "vite";

/**
 * Bundle an entry module into a deterministic, zero-import classic IIFE script
 * using Vite 8 (Rolldown + Oxc). Keeps `configFile: false` so template builds
 * stay isolated from development Vite configs.
 */
export async function bundleClassicScript({
  entry,
  globalName = "_FeatureMapBundle",
  target = "es2020",
  minify = true,
}) {
  const built = await build({
    configFile: false,
    envDir: false,
    publicDir: false,
    logLevel: "silent",
    define: { "process.env.NODE_ENV": JSON.stringify("production") },
    build: {
      write: false,
      target,
      minify: minify ? "oxc" : false,
      sourcemap: false,
      lib: {
        entry,
        formats: ["iife"],
        name: globalName,
        fileName: () => "bundle.js",
      },
    },
  });
  const outputs = Array.isArray(built) ? built : [built];
  const items = outputs.flatMap((result) =>
    "output" in result ? result.output : [],
  );
  assert.equal(
    items.length,
    1,
    "classic bundle must emit exactly one output item",
  );
  assert.equal(
    items[0].type,
    "chunk",
    "classic bundle must emit a JavaScript chunk",
  );
  const code = items[0].code;
  return code.endsWith("\n") ? code : `${code}\n`;
}
