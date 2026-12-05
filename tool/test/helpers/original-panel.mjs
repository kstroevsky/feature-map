// An independent browser oracle built from the unmodified 0.11.0 Git object.
// Only the test export is injected. All derived calculations remain original.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "../../bind.mjs";

const root = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../..",
);
const revision = "5cf2831";
const referencePath = "tool/panel/panel.html";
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

export function prepareOriginalPanel(cfg, dist) {
  const original = execFileSync(
    "git",
    ["show", `${revision}:${referencePath}`],
    {
      cwd: root,
      encoding: "utf8",
    },
  );
  assert.equal(
    createHash("sha256").update(original).digest("hex"),
    referenceSha256,
    "the original 0.11.0 panel no longer matches the recorded reference",
  );
  const marker = "window.FeatureMapPanel = {";
  assert.equal(
    original.split(marker).length,
    2,
    "original panel's test API has changed",
  );
  const template = original.replace(
    marker,
    `${observer}\n  ${marker} exportBaseline: exportBaseline,`,
  );

  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "feature-map-v011-"));
  try {
    // Keep the relative ../viewer.js and ../viewer.css inline references intact.
    const projectPanel = path.resolve(cfg.__dir, cfg.page);
    const injectedPanel = path.join(
      path.dirname(projectPanel),
      "original-v011.html",
    );
    fs.writeFileSync(injectedPanel, template);
    try {
      const originalCfg = {
        ...cfg,
        page: path.relative(cfg.__dir, injectedPanel),
      };
      build(originalCfg, { out: temp, dry: true });
      fs.copyFileSync(
        path.join(temp, "index.html"),
        path.join(dist, "original-v011.html"),
      );
    } finally {
      fs.unlinkSync(injectedPanel);
    }
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
}
