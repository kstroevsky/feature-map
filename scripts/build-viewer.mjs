import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { transformSync } from "esbuild";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sources = {
  js: path.join(root, "tool/viewer.js"),
  css: path.join(root, "tool/viewer.css"),
};
const destinations = {
  js: path.join(root, "tool/panel/fm-viewer.js"),
  css: path.join(root, "tool/panel/fm-viewer.css"),
};

/** Minify the design viewer for the shipped page. tool/viewer.js and tool/viewer.css stay the editable sources. */
export function generateViewer({
  check = false,
  input = sources,
  output = destinations,
} = {}) {
  const script = fs.readFileSync(input.js, "utf8");
  assert.match(
    script,
    /window\.FeatureBind\s*=/,
    "viewer must expose window.FeatureBind",
  );
  const outputs = {
    js: `/* Generated from tool/viewer.js. */\n${
      transformSync(script, {
        loader: "js",
        target: "es2020",
        minify: true,
        legalComments: "none",
        charset: "utf8",
        logLevel: "silent",
      }).code
    }`,
    css: `/* Generated from tool/viewer.css. */\n${
      transformSync(fs.readFileSync(input.css, "utf8"), {
        loader: "css",
        minify: true,
        legalComments: "none",
        charset: "utf8",
        logLevel: "silent",
      }).code
    }`,
  };

  let changed = false;
  for (const kind of /** @type {const} */ (["js", "css"])) {
    const file = output[kind];
    if (check) {
      assert.equal(
        fs.readFileSync(file, "utf8"),
        outputs[kind],
        `generated viewer ${kind} differs from tool/viewer.${kind}; run pnpm build`,
      );
      continue;
    }
    fs.mkdirSync(path.dirname(file), { recursive: true });
    if (
      !fs.existsSync(file) ||
      fs.readFileSync(file, "utf8") !== outputs[kind]
    ) {
      fs.writeFileSync(file, outputs[kind]);
      changed = true;
    }
  }
  return { changed };
}
