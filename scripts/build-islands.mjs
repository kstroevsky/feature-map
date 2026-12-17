#!/usr/bin/env node
// Copy the production Vite IIFE into the plugin's tracked runtime assets.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = path.join(
  root,
  "apps/panel/dist-artifact/feature-map-islands.js",
);
const destination = path.join(root, "tool/panel/fm-islands.js");

/** Copy and validate the production island bundle used by the legacy panel. */
export function generateIslands({
  check = false,
  input = source,
  output = destination,
} = {}) {
  assert.ok(
    fs.existsSync(input),
    `missing ${path.relative(root, input)}; run pnpm --filter @feature-map/panel build`,
  );
  const contents = fs.readFileSync(input, "utf8");
  assert.match(
    contents,
    /FeatureMapIslands/,
    "island bundle must expose its IIFE",
  );
  assert.match(
    contents,
    /mountFeatureWorkspace/,
    "island bundle must include the Workspace mount",
  );
  assert.doesNotMatch(
    contents,
    /^\s*(?:import|export)\s/m,
    "island bundle must remain a classic script",
  );
  new vm.Script(contents, { filename: input });

  if (check) {
    assert.equal(
      fs.readFileSync(output, "utf8"),
      contents,
      "published island bundle differs from the Vite artifact; run pnpm build",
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
  const { changed } = generateIslands({
    check: process.argv.includes("--check"),
  });
  console.log(
    changed
      ? "Regenerated tool/panel/fm-islands.js"
      : "Published island bundle matches the Vite artifact",
  );
}
