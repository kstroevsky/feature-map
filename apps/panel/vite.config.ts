import crypto from "node:crypto";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { legacyPreview } from "./dev/legacy-preview.mjs";

const root = path.dirname(fileURLToPath(import.meta.url));
const previewId = () =>
  crypto
    .createHash("sha256")
    .update(process.env.FEATURE_MAP_DEV_CONFIG || "standalone")
    .digest("hex")
    .slice(0, 12);

export default defineConfig(({ mode }) => ({
  root,
  // Concurrent previews must not race on Vite's dependency optimizer cache.
  cacheDir: path.join(
    os.tmpdir(),
    `feature-map-vite-${process.pid}-${previewId()}`,
  ),
  plugins: [
    react(),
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
