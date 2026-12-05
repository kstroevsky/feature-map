#!/usr/bin/env node
// Vite development shell with a read-only, dry-built legacy page.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import { developmentFixture } from "../packages/fixtures/development.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export function resolveConfig(input) {
  const absolute = path.resolve(input);
  if (fs.statSync(absolute).isFile()) return absolute;
  const marker = path.join(absolute, ".feature-map.json");
  if (fs.existsSync(marker)) {
    const relative = JSON.parse(fs.readFileSync(marker, "utf8")).config;
    if (typeof relative !== "string" || !relative)
      throw new Error("invalid .feature-map.json config pointer");
    return path.resolve(absolute, relative);
  }
  const nested = path.join(absolute, "feature-map/config.json");
  return fs.existsSync(nested) ? nested : path.join(absolute, "config.json");
}

async function main() {
  const index = process.argv.indexOf("--project");
  const fixtureIndex = process.argv.indexOf("--fixture");
  if (index >= 0 && !process.argv[index + 1])
    throw new Error("--project requires a project root or config file");
  if (
    fixtureIndex >= 0 &&
    (!process.argv[fixtureIndex + 1] ||
      process.argv[fixtureIndex + 1].startsWith("--"))
  ) {
    throw new Error("--fixture requires a scenario name");
  }
  if (index >= 0 && fixtureIndex >= 0)
    throw new Error("--project and --fixture cannot be used together");
  const fixture =
    index < 0
      ? developmentFixture(
          fixtureIndex < 0 ? "sample" : process.argv[fixtureIndex + 1],
        )
      : null;
  // Vite restarts the server when its config changes. Keep the fixture alive
  // across those restarts and clean it up when this CLI process exits.
  if (fixture) process.once("exit", fixture.dispose);
  const configFile = fixture
    ? fixture.configFile
    : resolveConfig(process.argv[index + 1]);
  if (!fs.existsSync(configFile))
    throw new Error(`Feature Map config not found: ${configFile}`);

  process.env.FEATURE_MAP_DEV_CONFIG = configFile;
  if (fixture?.hostMode)
    process.env.FEATURE_MAP_DEV_HOST_MODE = fixture.hostMode;
  else delete process.env.FEATURE_MAP_DEV_HOST_MODE;
  const server = await createServer({
    configFile: path.join(root, "apps/panel/vite.config.ts"),
  });
  await server.listen();
  server.printUrls();
  console.log(`Read-only preview from ${configFile}`);
  if (fixture?.hostMode)
    console.log(
      `Synthetic ${fixture.hostMode} host available through window.__featureMapDevHost in the legacy preview.`,
    );
  console.log(
    "Open /legacy/index.html for the full map, / for the React development shell.",
  );
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
