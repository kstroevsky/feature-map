#!/usr/bin/env node
// The self-hosted server as two files that need only Node: the server, and the page's connection to it.
import { build } from "esbuild";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { bundleClassicScript } from "./bundle-classic.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export async function buildServer({
  out = path.join(root, "apps/server/dist"),
} = {}) {
  const dir = path.resolve(out);
  fs.mkdirSync(dir, { recursive: true });
  await build({
    entryPoints: [path.join(root, "apps/server/src/main.ts")],
    outfile: path.join(dir, "server.mjs"),
    bundle: true,
    platform: "node",
    target: "node22.12",
    format: "esm",
    minifySyntax: true,
    logLevel: "warning",
    banner: {
      js: "// Feature Map server, built by scripts/build-server.mjs. Run `node server.mjs --help`.",
    },
  });
  const page = await bundleClassicScript({
    entry: path.join(root, "apps/panel/src/platform/hosts/server/entry.tsx"),
    globalName: "FeatureMapServerHost",
  });
  fs.writeFileSync(path.join(dir, "page.js"), page);
  return dir;
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const at = process.argv.indexOf("--out");
  const out = at < 0 ? undefined : process.argv[at + 1];
  if (at >= 0 && !out) throw new Error("--out needs a folder");
  const dir = await buildServer(out ? { out } : {});
  console.log(
    `Built ${path.relative(process.cwd(), dir) || "."}/server.mjs and page.js`,
  );
}
