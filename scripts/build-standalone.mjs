#!/usr/bin/env node
// Phase 10 (§15.2): Build a self-contained standalone web application outside Claude
// using the same domain, UI, and dry-build pipeline, with optional localStorage persistence.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { developmentFixture } from "../packages/fixtures/development.mjs";
import { APP_DIR, build, standalonePage } from "../tool/lib/build.mjs";
import { loadProject } from "../tool/lib/layout.mjs";
import { bundleClassicScript } from "./bundle-classic.mjs";
import { resolveConfig } from "./dev.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const standaloneHostEntry = path.join(
  root,
  "apps/panel/src/platform/hosts/standalone-entry.ts",
);

const safeJson = (value) =>
  JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");

const id16 = (text) =>
  crypto.createHash("sha256").update(text).digest("hex").slice(0, 16);

function readSeedDocuments(seedPmFile) {
  if (!seedPmFile) return null;
  const resolved = path.resolve(seedPmFile);
  if (!fs.existsSync(resolved)) {
    throw new Error(`Seed PM file not found: ${resolved}`);
  }
  const parsed = JSON.parse(fs.readFileSync(resolved, "utf8"));
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Seed PM file must contain a JSON object");
  }
  return parsed;
}

function appendBeforeTrailingBodyClose(html, inject) {
  const panelIdx = html.lastIndexOf("fm-panel.js");
  const bodyIdx = html.lastIndexOf("</body>");
  if (bodyIdx >= 0 && bodyIdx > panelIdx) {
    return html.slice(0, bodyIdx) + inject + html.slice(bodyIdx);
  }
  return html + (html.endsWith("\n") ? "" : "\n") + inject;
}

/**
 * Build a standalone Feature Map static web application directory (and single-file HTML)
 * that runs without Claude. Always builds dry so consumer projects are never mutated.
 */
export async function buildStandalone({
  configFile,
  fixture,
  out,
  mode = "read-only",
  projectKey,
  userName,
  seedPmFile,
} = {}) {
  if (mode !== "read-only" && mode !== "local") {
    throw new Error(
      `Invalid standalone mode "${mode}": use read-only or local`,
    );
  }
  if (!out) {
    throw new Error("Standalone build requires an explicit output directory");
  }
  if (configFile && fixture) {
    throw new Error("--project and --fixture cannot be used together");
  }

  const tempFixture = configFile
    ? null
    : developmentFixture(fixture || "sample");
  try {
    const resolvedConfig = tempFixture
      ? tempFixture.configFile
      : resolveConfig(configFile);
    if (!fs.existsSync(resolvedConfig)) {
      throw new Error(`Feature Map config not found: ${resolvedConfig}`);
    }

    const cfg = JSON.parse(fs.readFileSync(resolvedConfig, "utf8"));
    cfg.__file = resolvedConfig;
    cfg.__dir = path.dirname(resolvedConfig);
    cfg.page = path.resolve(root, "tool/panel/panel.html");

    const outDir = path.resolve(out);
    fs.mkdirSync(outDir, { recursive: true });
    const built = build(cfg, { out: outDir, dry: true });

    const projectMeta = loadProject(cfg) || {};
    const resolvedKey =
      projectKey || projectMeta.storeKey || projectMeta.name || "default";

    const manifestPath = path.join(outDir, "build.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    const standaloneMeta = {
      mode,
      projectKey: resolvedKey,
      file: path.basename(built.standalone),
    };

    const initialDocuments = readSeedDocuments(seedPmFile);
    const shouldAttachHost = mode === "local" || initialDocuments !== null;
    if (!shouldAttachHost) {
      manifest.standalone = standaloneMeta;
      fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 1) + "\n");
      return {
        out: outDir,
        page: built.page,
        standalone: built.standalone,
        mode,
        hostScript: null,
        buildId: built.buildId,
        contentId: built.contentId,
        summary: built.summary,
      };
    }

    const bundled = await bundleClassicScript({
      entry: standaloneHostEntry,
      globalName: "FeatureMapStandaloneHostExports",
      target: "es2020",
      minify: true,
    });
    const hostContents = `/* Generated standalone host from apps/panel/src/platform/hosts/standalone-entry.ts. */\n(function () {\n  "use strict";\n${bundled}})();\n`;
    const hostServed = `${APP_DIR}/fm-standalone-host.js`;
    const hostDest = path.join(outDir, hostServed);
    fs.mkdirSync(path.dirname(hostDest), { recursive: true });
    fs.writeFileSync(hostDest, hostContents);

    const standaloneConfig = {
      mode,
      projectKey: resolvedKey,
      ...(userName ? { userName } : {}),
      ...(initialDocuments ? { initialDocuments } : {}),
    };
    const inject =
      `<script>window.__FEATURE_MAP_STANDALONE__=${safeJson(standaloneConfig)};</script>\n` +
      `<script src="${hostServed}"></script>\n`;

    const originalHtml = fs.readFileSync(built.page, "utf8");
    const injectedHtml = appendBeforeTrailingBodyClose(originalHtml, inject);

    const sortedHashes = {};
    const rawHashes = {
      ...manifest.files,
      [hostServed]: crypto
        .createHash("sha256")
        .update(hostContents)
        .digest("hex"),
    };
    for (const key of Object.keys(rawHashes).sort()) {
      sortedHashes[key] = rawHashes[key];
    }

    const baseTemplate = injectedHtml
      .replaceAll(built.contentId, "__STANDALONE_CONTENT_ID__")
      .replaceAll(built.buildId, "__STANDALONE_BUILD_ID__");
    const hashPayload = JSON.stringify(sortedHashes);
    const contentId = id16(baseTemplate + "\n" + hashPayload);
    const withContentId = baseTemplate.replaceAll(
      "__STANDALONE_CONTENT_ID__",
      contentId,
    );
    const buildId = id16(withContentId + "\n" + hashPayload);
    const finalHtml = withContentId.replaceAll(
      "__STANDALONE_BUILD_ID__",
      buildId,
    );
    fs.writeFileSync(built.page, finalHtml);

    const files = {
      ...built.files,
      [hostServed]: path.relative(process.cwd(), hostDest),
    };
    fs.writeFileSync(built.standalone, standalonePage(finalHtml, files));

    manifest.buildId = buildId;
    manifest.contentId = contentId;
    manifest.files = sortedHashes;
    manifest.standalone = standaloneMeta;
    fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 1) + "\n");

    return {
      out: outDir,
      page: built.page,
      standalone: built.standalone,
      mode,
      hostScript: hostDest,
      buildId,
      contentId,
      summary: built.summary,
    };
  } finally {
    if (tempFixture) tempFixture.dispose();
  }
}

export function parseCliArgs(argv) {
  const args = {};
  const setOnce = (key, flag, value) => {
    if (args[key] !== undefined) {
      throw new Error(`Duplicate option: ${flag}`);
    }
    args[key] = value;
  };
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token === "--") continue;
    const next = () => {
      const value = argv[++i];
      if (!value || value.startsWith("--")) {
        throw new Error(`Missing value for ${token}`);
      }
      return value;
    };
    switch (token) {
      case "--project":
        setOnce("configFile", token, next());
        break;
      case "--fixture":
        setOnce("fixture", token, next());
        break;
      case "--out":
        setOnce("out", token, next());
        break;
      case "--mode":
        setOnce("mode", token, next());
        break;
      case "--project-key":
        setOnce("projectKey", token, next());
        break;
      case "--user-name":
        setOnce("userName", token, next());
        break;
      case "--seed-pm":
        setOnce("seedPmFile", token, next());
        break;
      default:
        throw new Error(`Unknown option: ${token}`);
    }
  }
  return args;
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  Promise.resolve()
    .then(() => buildStandalone(parseCliArgs(process.argv.slice(2))))
    .then((result) => {
      console.log(
        JSON.stringify(
          {
            out: result.out,
            page: result.page,
            standalone: result.standalone,
            mode: result.mode,
            buildId: result.buildId,
          },
          null,
          2,
        ),
      );
    })
    .catch((error) => {
      console.error(error instanceof Error ? error.message : String(error));
      process.exitCode = 1;
    });
}
