import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildSync } from "esbuild";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const destination = path.join(root, "tool/panel/fm-queries.mjs");

const CLI_BUNDLE_SOURCE = [
  'export * from "./packages/core/src/queries/index.ts";',
  "export {",
  "  allPlatformsWork,",
  "  blockersOf,",
  "  buildDesignCatalogue,",
  "  conditionOf,",
  "  countOpenAssessmentItems,",
  "  countPendingAssessmentSuggestions,",
  "  createFeatureSourceResolver,",
  "  designStanding,",
  "  featureIdsFromReference,",
  "  hasLiveBinding,",
  "  isAppFeaturePresent,",
  "  isApprovalOutdated,",
  "  isAssessmentExcluded,",
  "  isBuilt,",
  "  isExcluded,",
  "  latestFeatureDesignChangeAt,",
  "  needsVariant,",
  "  resolveFeatureDesignStatus,",
  "  resolveProjectVocabularies,",
  "  resolveVariantChoice,",
  "  settledStatus,",
  "  variantState,",
  '} from "./packages/core/src/index.ts";',
].join("\n");

/**
 * Compile the shared read-only query registry and canonical pure domain selectors
 * into a zero-dependency ESM module under tool/panel/ so the self-contained CLI
 * (C3) executes the exact same definitions, readiness blockers, design-status
 * resolution, and vocabularies as the page without importing workspace sources.
 */
export function generateQueries({
  check = false,
  input = undefined,
  output = destination,
} = {}) {
  const result = buildSync({
    absWorkingDir: root,
    ...(input
      ? { entryPoints: [input] }
      : {
          stdin: {
            contents: CLI_BUNDLE_SOURCE,
            resolveDir: root,
            loader: "ts",
          },
        }),
    bundle: true,
    format: "esm",
    platform: "neutral",
    target: "es2022",
    write: false,
    legalComments: "none",
    minify: true,
    sourcemap: false,
    charset: "utf8",
    logLevel: "silent",
  });
  assert.equal(
    result.outputFiles.length,
    1,
    "queries must compile into one self-contained ESM module",
  );
  const contents = `/* Generated from packages/core/src/queries/index.ts and core domain selectors. */\n${result.outputFiles[0].text}`;

  if (check) {
    assert.equal(
      fs.readFileSync(output, "utf8"),
      contents,
      "generated query registry differs from its TypeScript source; run pnpm build",
    );
    return { changed: false };
  }
  fs.mkdirSync(path.dirname(output), { recursive: true });
  const changed =
    !fs.existsSync(output) || fs.readFileSync(output, "utf8") !== contents;
  if (changed) fs.writeFileSync(output, contents);
  return { changed };
}
