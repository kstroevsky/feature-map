import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { bundleClassicScript } from "./bundle-classic.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = path.join(root, "apps/panel/src/state/entry.ts");
const destination = path.join(root, "tool/panel/fm-state.js");

export async function generateState({
  check = false,
  output = destination,
} = {}) {
  const bundled = await bundleClassicScript({
    entry: source,
    globalName: "_FeatureMapState",
    target: "es2020",
    minify: true,
  });
  const contents = `/* Generated. */\n${bundled}`;
  if (check) {
    assert.equal(
      fs.readFileSync(output, "utf8"),
      contents,
      "generated state differs from its TypeScript source; run pnpm build",
    );
    return { changed: false };
  }
  fs.mkdirSync(path.dirname(output), { recursive: true });
  const changed =
    !fs.existsSync(output) || fs.readFileSync(output, "utf8") !== contents;
  if (changed) fs.writeFileSync(output, contents);
  return { changed };
}
