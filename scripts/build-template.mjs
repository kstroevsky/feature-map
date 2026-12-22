#!/usr/bin/env node
// Publish the editable panel with its stylesheet minified and every script generated
// beside it. Downstream projects only consume tool/panel/.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { transformSync } from "esbuild";
import { generateCore } from "./build-core.mjs";
import { generateHost } from "./build-host.mjs";
import { generatePanel } from "./build-panel.mjs";
import { generateQueries } from "./build-queries.mjs";
import { generateState } from "./build-state.mjs";
import { generateViewer } from "./build-viewer.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = path.join(root, "apps/panel/legacy/panel.html");
const destination = path.join(root, "tool/panel/panel.html");

export const MARKERS = [
  "<!-- @feature-bind-data -->",
  "<!-- @project -->",
  "<!-- @i18n -->",
  "<!-- @project-reference -->",
  "<!-- @inline ./fm-islands.js -->",
  "<!-- @inline ./fm-panel.js -->",
  "<!-- @inline ./fm-viewer.css -->",
  "<!-- @inline ./fm-viewer.js -->",
];

/**
 * Minify the page's one stylesheet, keeping the comments that silence the
 * design scan (impeccable-disable) so both files read the same to it.
 * @param {string} html
 */
export function compactTemplate(html) {
  const styles = html.split("<style>").length - 1;
  assert.equal(styles, 1, "template requires exactly one <style> block");
  return html.replace(/<style>([\s\S]*?)<\/style>/, (_, css) => {
    const kept = css.match(/\/\*\s*impeccable-disable[\s\S]*?\*\//g) || [];
    const { code } = transformSync(css, {
      loader: "css",
      minify: true,
      legalComments: "none",
      charset: "utf8",
      logLevel: "silent",
    });
    return `<style>\n${[...kept, code.trim()].join("\n")}\n</style>`;
  });
}

export async function generateTemplate({
  check = false,
  input = source,
  output = destination,
} = {}) {
  await generateCore({ check });
  await generateHost({ check });
  await generatePanel({ check });
  generateQueries({ check });
  await generateState({ check });
  await generateViewer({ check });
  const editable = fs.readFileSync(input, "utf8");
  for (const marker of MARKERS) {
    assert.equal(
      editable.split(marker).length,
      2,
      `template requires exactly one ${marker}`,
    );
  }
  assert.match(
    editable,
    /<!--\s*@inline\s+/,
    "legacy inline asset markers must be present",
  );
  const contents = compactTemplate(editable);

  if (check) {
    assert.equal(
      fs.readFileSync(output, "utf8"),
      contents,
      "generated panel differs from apps/panel/legacy/panel.html; run pnpm build",
    );
    return { changed: false };
  }
  fs.mkdirSync(path.dirname(output), { recursive: true });
  const changed =
    !fs.existsSync(output) || fs.readFileSync(output, "utf8") !== contents;
  if (changed) fs.writeFileSync(output, contents);
  return { changed };
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const { changed } = await generateTemplate({
    check: process.argv.includes("--check"),
  });
  console.log(
    changed
      ? "Regenerated tool/panel/panel.html"
      : "Panel template matches its source",
  );
}
