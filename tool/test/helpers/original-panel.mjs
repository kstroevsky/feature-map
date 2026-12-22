// An independent browser oracle built from the unmodified 0.11.0 Git object.
// Only the test export is injected. All derived calculations remain original.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../..",
);
const revision = "5cf2831";
const referenceSha256 =
  "e39a144779613b6ad5dd2af37690dd5eb68b8b1cb05abf8e848669621e142476";

// This stable observer uses the same public snapshot shape as the migration
// golden files. Every selector it invokes is the original 0.11.0 function.
const observer = `
  function exportBaseline() {
    return {
      features: feats.map(function (r) {
        return { id: r.id, name: r.name, area: r.area, phase: effPhase(r), status: r.status,
          design: r.design, condition: condOf(r), priority: prio(r), ready: readyKeys(r),
          lists: wsMember(r.id).filter(function (id) { return id !== "smart:new"; }) };
      }),
      lists: wsListsRaw().filter(function (l) { return l.id !== "smart:new"; })
        .map(function (l) { return { id: l.id, kind: l.kind, ids: l.ids }; }),
      relations: {
        flows: flowEdges(),
        decisions: decisionGroups().map(function (g) { return { id: g.id, kind: g.kind, ids: g.ids }; }),
        screens: screenGroups().map(function (g) { return { id: g.id, ids: g.ids }; }),
        links: linkEdges()
      },
      flows: FLOWS.map(function (f) { return { id: f.id, featureIds: f.featureIds,
        steps: f.steps.map(function (s) { return { n: s.n, title: s.title, features: s.features, state: s.state }; }) }; }),
      variants: Object.keys(VAR).sort().map(function (id) {
        return { id: id, names: variantsOf(id).map(function (v) { return v.name; }), choice: choiceOf(id) };
      }),
      filtered: visible().map(function (r) { return r.id; }),
      workspace: { layout: WSV.layout, layers: WSV.layers, apos: WSV.apos, mpos: WSV.mpos }
    };
  }
`;

export async function withOriginalTool(run) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "feature-map-v011-"));
  try {
    const archive = spawnSync("git", ["archive", revision, "tool"], {
      cwd: root,
      maxBuffer: 16 * 1024 * 1024,
    });
    assert.equal(archive.status, 0, String(archive.stderr));
    const unpack = spawnSync("tar", ["-xf", "-", "-C", temp], {
      input: archive.stdout,
    });
    assert.equal(unpack.status, 0, String(unpack.stderr));

    const panel = path.join(temp, "tool/panel/panel.html");
    const original = fs.readFileSync(panel, "utf8");
    assert.equal(
      createHash("sha256").update(original).digest("hex"),
      referenceSha256,
      "the original 0.11.0 panel no longer matches the recorded reference",
    );
    const tool = await import(
      pathToFileURL(path.join(temp, "tool/bind.mjs")).href
    );
    return await run({ temp, panel, original, tool });
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
}

export async function prepareOriginalPanel(cfg, dist) {
  return withOriginalTool(({ temp, panel, original, tool }) => {
    const marker = "window.FeatureMapPanel = {";
    assert.equal(
      original.split(marker).length,
      2,
      "original panel's test API has changed",
    );
    fs.writeFileSync(
      panel,
      original.replace(
        marker,
        `${observer}\n  ${marker} exportBaseline: exportBaseline,`,
      ),
    );

    // Both the builder and inlined viewer come from the historical checkout.
    const originalCfg = { ...cfg, page: path.relative(cfg.__dir, panel) };
    const originalDist = path.join(temp, "dist");
    tool.build(originalCfg, { out: originalDist, dry: true });
    fs.cpSync(originalDist, path.join(dist, "original-v011"), {
      recursive: true,
    });
  });
}
