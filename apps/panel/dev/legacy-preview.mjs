// Vite-only middleware for a read-only build of the existing Feature Map page.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "../../../tool/lib/build.mjs";
import { generateTemplate } from "../../../scripts/build-template.mjs";

const root = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../..",
);

// Resolve requested files after symlinks, so a linked asset cannot escape the preview.
export function previewFile(output, pathname) {
  const filename = path.resolve(output, "." + decodeURIComponent(pathname));
  if (!filename.startsWith(output + path.sep)) return null;
  try {
    if (!fs.statSync(filename).isFile()) return null;
    const realRoot = fs.realpathSync(output);
    const realFile = fs.realpathSync(filename);
    return realFile.startsWith(realRoot + path.sep) ? realFile : null;
  } catch (error) {
    if (error.code === "ENOENT" || error.code === "ENOTDIR") return null;
    throw error;
  }
}

export function legacyPreview(configFile, hostMode = null) {
  const hostFile = path.join(root, "apps/panel/dev/mock-host.js");
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "feature-map-preview-"));
  const output = path.join(temp, "map");
  const source = path.join(root, "apps/panel/legacy/panel.html");
  const configDir = path.dirname(configFile);
  let dirty = true;
  let rebuild = null;
  let closed = false;

  async function ensureBuilt() {
    while (dirty || rebuild) {
      if (!rebuild) {
        dirty = false;
        rebuild = (async () => {
          try {
            await generateTemplate();
            if (closed) return;
            const cfg = JSON.parse(fs.readFileSync(configFile, "utf8"));
            cfg.__dir = configDir;
            cfg.__file = configFile;
            cfg.page = path.join(root, "tool/panel/panel.html");
            fs.rmSync(output, { recursive: true, force: true });
            build(cfg, { out: output, dry: true });
          } catch (error) {
            dirty = true;
            throw error;
          } finally {
            if (closed) fs.rmSync(temp, { recursive: true, force: true });
          }
        })().finally(() => {
          rebuild = null;
        });
      }
      await rebuild;
      if (closed) return;
    }
  }

  return {
    name: "feature-map-read-only-preview",
    configureServer(server) {
      const config = JSON.parse(fs.readFileSync(configFile, "utf8"));
      const watched = [
        source,
        path.join(root, "packages/core/src"),
        configDir,
        ...(hostMode ? [hostFile] : []),
      ];
      for (const canvas of config.canvases || []) {
        if (canvas.dir) watched.push(path.resolve(configDir, canvas.dir));
      }
      server.watcher.add(watched);
      server.watcher.on("all", (event, changed) => {
        if (!["add", "change", "unlink"].includes(event)) return;
        if (
          !watched.some(
            (base) => changed === base || changed.startsWith(base + path.sep),
          )
        )
          return;
        dirty = true;
        server.ws.send({ type: "full-reload" });
      });

      server.middlewares.use("/legacy", async (request, response, next) => {
        if (request.method !== "GET" && request.method !== "HEAD")
          return next();
        try {
          await ensureBuilt();
          const route = new URL(
            request.url || "/index.html",
            "http://localhost",
          ).pathname;
          const filename = previewFile(output, route);
          if (!filename) return response.writeHead(404).end();
          const extension = path.extname(filename).toLowerCase();
          const types = {
            ".html": "text/html",
            ".json": "application/json",
            ".js": "text/javascript",
            ".png": "image/png",
            ".jpg": "image/jpeg",
            ".svg": "image/svg+xml",
          };
          response.setHeader(
            "Content-Type",
            (types[extension] || "application/octet-stream") +
              "; charset=utf-8",
          );
          const contents = fs.readFileSync(filename);
          if (extension === ".html") {
            // Keep the production bundle out of development previews. The
            // Vite module below exposes only the islands selected for a test.
            const previewHtml = contents
              .toString("utf8")
              .replace(/<script src="app\/fm-islands\.js"><\/script>\s*/, "");
            const htmlWithHost = hostMode
              ? previewHtml +
                `\n<script>window.__FEATURE_MAP_DEV_HOST_MODE__ = ${JSON.stringify(hostMode)};</script>\n<script>${fs.readFileSync(hostFile, "utf8").replace(/<\/script/gi, "<\\/script")}</script>`
              : previewHtml;
            // Opt-in React islands are loaded by Vite from their source entry.
            const islandExports = [
              ...(process.env.FEATURE_MAP_DEV_REACT_TABLE === "1"
                ? ["mountFeatureTable", "mountFeatureTableCopyMenu"]
                : []),
              ...(process.env.FEATURE_MAP_DEV_REACT_ROADMAP === "1"
                ? ["mountFeatureRoadmap"]
                : []),
              ...(process.env.FEATURE_MAP_DEV_REACT_GRAPH === "1"
                ? ["mountFeatureGraph"]
                : []),
              ...(process.env.FEATURE_MAP_DEV_REACT_FACETS === "1"
                ? ["mountFeatureFacets"]
                : []),
              ...(process.env.FEATURE_MAP_DEV_REACT_KPIS === "1"
                ? ["mountFeatureKpis"]
                : []),
              ...(process.env.FEATURE_MAP_DEV_REACT_QUEUE === "1"
                ? ["mountFeatureQueue"]
                : []),
              ...(process.env.FEATURE_MAP_DEV_REACT_BOARDS === "1"
                ? ["mountBoardTable", "mountBoardsSync", "mountBoardsCoverage"]
                : []),
              ...(process.env.FEATURE_MAP_DEV_REACT_OVERVIEW === "1"
                ? ["mountFeatureOverview"]
                : []),
              ...(process.env.FEATURE_MAP_DEV_REACT_DECISIONS === "1"
                ? [
                    "mountDecisionsOverview",
                    "mountDecisionsCards",
                    "mountDecisionsSuggestions",
                  ]
                : []),
              ...(process.env.FEATURE_MAP_DEV_REACT_FLOWS === "1"
                ? ["mountFlowOverview"]
                : []),
              ...(process.env.FEATURE_MAP_DEV_REACT_NEWS === "1"
                ? ["mountFeatureNews"]
                : []),
              ...(process.env.FEATURE_MAP_DEV_REACT_TOPBAR === "1"
                ? ["mountPanelTopbar"]
                : []),
              ...(process.env.FEATURE_MAP_DEV_REACT_DRAWER === "1"
                ? [
                    "mountFeatureDrawerHeader",
                    "mountFeaturePlanControls",
                    "mountFeatureNoteEditor",
                    "mountFeatureRelationships",
                    "mountFeatureVariants",
                    "mountFeatureComparison",
                    "mountFeatureDetails",
                    "mountFeatureWorkspace",
                    "createPanelQueryTools",
                  ]
                : []),
              "unmountIsland",
            ];
            const html =
              islandExports.length > 1
                ? htmlWithHost +
                  `\n<script type="module">
import { ${islandExports.join(", ")} } from "/src/entries/artifact.tsx";
window.FeatureMapIslands = { ${islandExports.join(", ")} };
window.dispatchEvent(new Event("hashchange"));
</script>`
                : htmlWithHost;
            response.end(
              await server.transformIndexHtml("/legacy/index.html", html),
            );
          } else response.end(contents);
        } catch (error) {
          next(error);
        }
      });
      server.httpServer?.once("close", () => {
        closed = true;
        fs.rmSync(temp, { recursive: true, force: true });
      });
    },
  };
}
