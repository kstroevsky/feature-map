#!/usr/bin/env node
// Keep the published panel byte-for-byte identical to its editable source until
// React islands are introduced. Downstream projects only consume tool/panel/.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { generateCore } from "./build-core.mjs";
import { generateHost } from "./build-host.mjs";
import { generateState } from "./build-state.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = path.join(root, "apps/panel/legacy/panel.html");
const destination = path.join(root, "tool/panel/panel.html");

export const MARKERS = [
  "<!-- @feature-bind-data -->",
  "<!-- @project -->",
  "<!-- @i18n -->",
  "<!-- @project-reference -->",
];

export function generateTemplate({
  check = false,
  input = source,
  output = destination,
} = {}) {
  generateCore({ check });
  generateHost({ check });
  generateState({ check });
  const contents = fs.readFileSync(input, "utf8");
  for (const marker of MARKERS) {
    assert.equal(
      contents.split(marker).length,
      2,
      `template requires exactly one ${marker}`,
    );
  }
  assert.match(
    contents,
    /window\.FeatureMapPanel\s*=/,
    "legacy test and integration API must be present",
  );
  assert.match(
    contents,
    /<!--\s*@inline\s+/,
    "legacy inline asset markers must be present",
  );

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
  const { changed } = generateTemplate({
    check: process.argv.includes("--check"),
  });
  console.log(
    changed
      ? "Regenerated tool/panel/panel.html"
      : "Panel template matches its source",
  );
}
