#!/usr/bin/env node
// Prints the line that makes a release known to later copies of the tool (RELEASES in tool/lib/map/releases.mjs).
// Usage: node scripts/release-digest.mjs <commit of the release>
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { git, gitBytes } from "../tool/lib/git.mjs";
import { digestOf } from "../tool/lib/map/releases.mjs";
import { TOOL_DIRS, TOOL_FILES } from "../tool/lib/setup.mjs";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const commit = process.argv[2];
if (!commit) {
  console.error("usage: node scripts/release-digest.mjs <commit>");
  process.exit(1);
}
const names = git(root, [
  "ls-tree",
  "-r",
  "-z",
  "--name-only",
  `${commit}:tool`,
])
  .split("\0")
  .filter(
    (name) =>
      TOOL_FILES.includes(name) || TOOL_DIRS.includes(name.split("/")[0]),
  );
const read = (name) => gitBytes(root, ["show", `${commit}:tool/${name}`]);
const files = Object.fromEntries(
  names.map((name) => [
    name,
    createHash("sha256").update(read(name)).digest("hex"),
  ]),
);
const version = /export const VERSION = "([^"]+)"/.exec(
  read("bind.mjs").toString("utf8"),
)[1];
console.log(`  "${version}":\n    "${digestOf(files)}",`);
