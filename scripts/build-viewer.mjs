import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { transformSync } from "esbuild";
import { build } from "vite";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const defaultEntry = path.join(root, "packages/design-preview/src/entry.ts");
const defaultCss = path.join(root, "tool/viewer.css");
const defaultOutputs = {
  js: path.join(root, "tool/panel/fm-viewer.js"),
  readableJs: path.join(root, "tool/viewer.js"),
  css: path.join(root, "tool/panel/fm-viewer.css"),
};

const REQUIRED_FEATURE_BIND_METHODS = [
  "init",
  "open",
  "register",
  "configure",
  "variants",
  "close",
  "isOpen",
  "withRuntime",
  "preview",
  "state",
  "sequence",
  "count",
  "steps",
  "boardsFor",
  "slug",
];

function assertExposesFeatureBind(code, isDefaultEntry) {
  const context = { window: {}, document: {} };
  vm.runInNewContext(code, context, { filename: "fm-viewer.js" });
  const api = context.window.FeatureBind;
  assert.ok(
    api && typeof api === "object",
    "viewer must expose window.FeatureBind",
  );
  if (isDefaultEntry) {
    for (const method of REQUIRED_FEATURE_BIND_METHODS) {
      assert.equal(
        typeof api[method],
        "function",
        `viewer window.FeatureBind.${method} must be a function`,
      );
    }
  }
}

async function bundleViewer(entry, minify, isDefaultEntry) {
  const absEntry = path.resolve(entry);
  const viteRoot = isDefaultEntry ? root : path.dirname(absEntry);
  const built = await build({
    root: viteRoot,
    configFile: false,
    envDir: false,
    publicDir: false,
    logLevel: "silent",
    define: { "process.env.NODE_ENV": JSON.stringify("production") },
    build: {
      write: false,
      target: "es2020",
      minify: minify ? "oxc" : false,
      sourcemap: false,
      lib: {
        entry: absEntry,
        formats: ["iife"],
        name: "_FeatureMapViewer",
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
    "design-preview must compile into one output item",
  );
  assert.equal(
    items[0].type,
    "chunk",
    "design-preview must compile into a JavaScript chunk",
  );
  const raw = items[0].code;
  const normalized = minify
    ? raw
    : raw.replace(/^([ \t]*\/\/ )([^\n]+)$/gm, (line, prefix, commentPath) => {
        if (!/\.(?:ts|tsx|js|mjs|cjs)$/.test(commentPath)) return line;
        const resolved = path.resolve(process.cwd(), commentPath);
        const rel = path.relative(viteRoot, resolved).split(path.sep).join("/");
        return `${prefix}${rel}`;
      });
  const code = normalized.endsWith("\n") ? normalized : `${normalized}\n`;
  assertExposesFeatureBind(code, isDefaultEntry);
  return code;
}

/**
 * Compile the modular `packages/design-preview` subsystem into the shipped minified
 * `tool/panel/fm-viewer.js`, the readable C3 vendored `tool/viewer.js`, and the
 * minified `tool/panel/fm-viewer.css` from `tool/viewer.css`.
 */
export async function generateViewer({ check = false, input, output } = {}) {
  const isDefaultEntry = !input?.js;
  const entry = input?.js || defaultEntry;
  const cssSource = input?.css || defaultCss;
  const targets = output
    ? {
        js: output.js,
        css: output.css,
        ...(output.readableJs ? { readableJs: output.readableJs } : {}),
      }
    : defaultOutputs;

  const sourceLabel = isDefaultEntry
    ? "packages/design-preview/src/entry.ts"
    : path.basename(entry);

  const minifiedJs = `/* Generated from ${sourceLabel}. */\n${await bundleViewer(entry, true, isDefaultEntry)}`;

  const readableJs = targets.readableJs
    ? `/* Generated from ${sourceLabel}. Do not hand-edit. */\n${await bundleViewer(entry, false, isDefaultEntry)}`
    : null;

  const minifiedCss = `/* Generated from tool/viewer.css. */\n${
    transformSync(fs.readFileSync(cssSource, "utf8"), {
      loader: "css",
      minify: true,
      legalComments: "none",
      charset: "utf8",
      logLevel: "silent",
    }).code
  }`;

  /** @type {Array<[string, string, string]>} */
  const artifacts = [
    ["js", targets.js, minifiedJs],
    ["css", targets.css, minifiedCss],
  ];
  if (targets.readableJs && readableJs !== null) {
    artifacts.push(["readable viewer js", targets.readableJs, readableJs]);
  }

  let changed = false;
  for (const [label, file, content] of artifacts) {
    if (check) {
      assert.equal(
        fs.readFileSync(file, "utf8"),
        content,
        `generated viewer ${label} differs from its source; run pnpm build`,
      );
      continue;
    }
    fs.mkdirSync(path.dirname(file), { recursive: true });
    if (!fs.existsSync(file) || fs.readFileSync(file, "utf8") !== content) {
      fs.writeFileSync(file, content);
      changed = true;
    }
  }
  return { changed };
}
