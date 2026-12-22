import crypto from "node:crypto";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
import { legacyPreview } from "./dev/legacy-preview.mjs";

const root = path.dirname(fileURLToPath(import.meta.url));
const previewId = () =>
  crypto
    .createHash("sha256")
    .update(process.env.FEATURE_MAP_DEV_CONFIG || "standalone")
    .digest("hex")
    .slice(0, 12);

/**
 * React ships as CommonJS, so every call to it from a component compiles to
 * `(0, runtime.jsx)(…)`. Reading each function once into a constant lets the
 * minifier call it by a one-letter name instead. Only our own sources go through
 * these modules: React DOM keeps importing React itself.
 */
function directReactCalls(): Plugin {
  const prefix = "\0direct:";
  const require = createRequire(import.meta.url);
  return {
    name: "feature-map:direct-react-calls",
    enforce: "pre",
    resolveId(id, importer) {
      const wrapped = id === "react" || id === "react/jsx-runtime";
      return wrapped && importer?.startsWith(path.join(root, "src") + path.sep)
        ? prefix + id
        : null;
    },
    load(id) {
      if (!id.startsWith(prefix)) return null;
      const name = id.slice(prefix.length);
      const exports = require(name) as Record<string, unknown>;
      const names = Object.keys(exports).filter((key) =>
        /^[A-Za-z]\w*$/.test(key),
      );
      return [
        `import * as runtime from ${JSON.stringify(name)};`,
        // In production React's jsx and jsxs are one function: one name serves both.
        ...names.map((key) => {
          const first = names.find((other) => exports[other] === exports[key]);
          return first === key
            ? `export const ${key} = runtime.${key};`
            : `export { ${first} as ${key} };`;
        }),
      ].join("\n");
    },
  };
}

export default defineConfig(({ mode }) => ({
  root,
  // Concurrent previews must not race on Vite's dependency optimizer cache.
  cacheDir: path.join(
    os.tmpdir(),
    `feature-map-vite-${process.pid}-${previewId()}`,
  ),
  plugins: [
    react(),
    ...(mode === "artifact" ? [directReactCalls()] : []),
    ...(mode === "artifact" || !process.env.FEATURE_MAP_DEV_CONFIG
      ? []
      : [
          legacyPreview(
            process.env.FEATURE_MAP_DEV_CONFIG,
            process.env.FEATURE_MAP_DEV_HOST_MODE,
          ),
        ]),
  ],
  ...(mode === "artifact"
    ? {
        // Library builds keep process.env.NODE_ENV, which bundles React's development
        // build and throws in the Artifact, where there is no process global.
        define: { "process.env.NODE_ENV": JSON.stringify("production") },
        build: {
          // The same language level as the legacy panel scripts it runs beside (es2020),
          // rather than Vite's newer default, which emits ??= and other ES2021 syntax.
          target: "es2020",
          outDir: path.join(root, "dist-artifact"),
          emptyOutDir: true,
          lib: {
            entry: path.join(root, "src/entries/artifact.tsx"),
            name: "FeatureMapIslands",
            formats: ["iife"],
            fileName: () => "feature-map-islands.js",
          },
        },
      }
    : {}),
  server: { host: "127.0.0.1", port: 5173 },
}));
