#!/usr/bin/env node
// CI gate: exercise the real CLI build pipeline against disposable projects.
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  developmentFixture,
  developmentScenarios,
} from "../packages/fixtures/development.mjs";

const script = fileURLToPath(new URL("./measure-build.mjs", import.meta.url));

function treeDigest(root) {
  const hash = crypto.createHash("sha256");
  function visit(dir) {
    for (const name of fs.readdirSync(dir).sort()) {
      const file = path.join(dir, name);
      const relative = path.relative(root, file);
      const stat = fs.lstatSync(file);
      if (stat.isDirectory()) {
        hash.update(`dir:${relative}\n`);
        visit(file);
      } else if (stat.isSymbolicLink()) {
        hash.update(`link:${relative}:${fs.readlinkSync(file)}\n`);
      } else if (stat.isFile()) {
        hash.update(`file:${relative}:${stat.size}\n`);
        hash.update(fs.readFileSync(file));
      }
    }
  }
  visit(root);
  return hash.digest("hex");
}

for (const scenario of developmentScenarios) {
  const fixture = developmentFixture(scenario);
  try {
    const projectRoot = path.dirname(path.dirname(fixture.configFile));
    const before = treeDigest(projectRoot);
    const output = execFileSync(
      process.execPath,
      [script, fixture.configFile],
      { encoding: "utf8" },
    );
    const result = JSON.parse(output);
    assert.equal(result.deterministic, true);
    assert.match(result.buildId, /^[a-f0-9]{16}$/);
    assert.match(result.pageSha256, /^[a-f0-9]{64}$/);
    assert.equal(
      treeDigest(projectRoot),
      before,
      `${scenario} project mutated during dry builds`,
    );
    console.log(
      `${scenario}: ${result.buildId} (${result.pageBytes} bytes, deterministic)`,
    );
  } finally {
    fixture.dispose();
  }
}
