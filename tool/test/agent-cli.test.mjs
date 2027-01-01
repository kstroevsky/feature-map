import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import * as tool from "../bind.mjs";
import { project as repository } from "./helpers/repo.mjs";

const BIND_BIN = fileURLToPath(new URL("../bind.mjs", import.meta.url));

function runCli(cwd, binary, args) {
  return spawnSync(process.execPath, [binary, ...args], {
    cwd,
    encoding: "utf8",
    env: { ...process.env, NODE_PATH: "" },
  });
}

function runJson(cwd, binary, args, { expectStatus = 0 } = {}) {
  const res = runCli(cwd, binary, args);
  assert.equal(
    res.status,
    expectStatus,
    `CLI ${args.join(" ")} exited ${res.status}\nstdout:\n${res.stdout}\nstderr:\n${res.stderr}`,
  );
  return JSON.parse(res.stdout);
}

/**
 * Create a self-contained layout-3 feature-map workspace with canvases, bindings,
 * plan files, app/evidence logs, and a PM snapshot.
 */
function makeWorkspace() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "fm-agent-cli-"));
  const fmDir = path.join(root, "feature-map");
  const designDir = path.join(root, "design", "app");
  fs.mkdirSync(path.join(fmDir, "product"), { recursive: true });
  fs.mkdirSync(path.join(fmDir, "plan"), { recursive: true });
  fs.mkdirSync(path.join(fmDir, "bindings"), { recursive: true });
  fs.mkdirSync(path.join(fmDir, "decisions"), { recursive: true });
  fs.mkdirSync(path.join(fmDir, "log"), { recursive: true });
  fs.mkdirSync(designDir, { recursive: true });

  const boardHtml = `<!doctype html>
<html><body>
  <button id="export-btn">Export report</button>
  <button id="export-btn-2">Export copy</button>
  <button id="signin-btn">Sign in</button>
</body></html>\n`;
  const boardPath = path.join(designDir, "Main.html");
  fs.writeFileSync(boardPath, boardHtml);

  const config = {
    layout: 3,
    page: path.relative(fmDir, path.resolve("tool/panel/panel.html")),
    project: "product/project.json",
    reference: "product/reference.html",
    features: { file: "product/features.json" },
    plan: "plan",
    rules: "bindings/rules.json",
    heal: "bindings/heal.json",
    snapshot: "decisions/snapshot.json",
    changelog: "log/changelog.json",
    syncFile: "log/sync.json",
    historyDir: "log/history",
    cache: ".cache",
    out: "dist",
    canvases: [
      {
        id: "app",
        title: "Main App",
        kind: "html",
        dir: "../design/app",
        boards: [{ file: "Main.html", title: "Main Screen" }],
      },
    ],
  };
  const configFile = path.join(fmDir, "config.json");
  fs.writeFileSync(configFile, JSON.stringify(config, null, 2) + "\n");

  fs.writeFileSync(
    path.join(fmDir, "product", "project.json"),
    JSON.stringify(
      {
        name: "Acme Product",
        logo: "ACME",
        summary: "Customer reporting workspace",
        rules: ["Keep exports fast", "Designs stay read-only"],
        phases: [
          { k: "1", t: "MVP", s: "Launch core" },
          { k: "2", t: "Beta", s: "Expand workflows" },
          { k: "-", t: "Not phased", s: "Unplaced" },
        ],
        priorities: [
          { k: "must", t: "Must" },
          { k: "should", t: "Should" },
          { k: "wont", t: "Won't", exclude: true },
        ],
        currentPhase: "1",
      },
      null,
      2,
    ) + "\n",
  );

  fs.writeFileSync(
    path.join(fmDir, "product", "reference.html"),
    '<section class="view" id="v-product" hidden><h1>Reference</h1></section>\n',
  );

  const featuresPath = path.join(fmDir, "product", "features.json");
  fs.writeFileSync(
    featuresPath,
    JSON.stringify(
      [
        {
          id: "export-pdf",
          area: "Reporting",
          name: "Export PDF",
          desc: "Download the current report as a PDF file.",
          phase: "1",
          status: "none",
          src: "SPEC-01",
        },
        {
          id: "sign-in",
          area: "Auth",
          name: "Sign In",
          desc: "Authenticate workspace members before exporting.",
          phase: "1",
          status: "drawn",
          src: "SPEC-02",
        },
        {
          id: "audit-trail",
          area: "Compliance",
          name: "Audit Trail",
          desc: "Track export activity for admins.",
          phase: "2",
          status: "none",
          src: "SPEC-03",
        },
      ],
      null,
      2,
    ) + "\n",
  );

  fs.writeFileSync(
    path.join(fmDir, "bindings", "rules.json"),
    JSON.stringify(
      {
        rules: [
          {
            canvas: "app",
            file: "Main.html",
            find: { tag: "button", text: "Export report", nth: 1, of: 1 },
            feature: "export-pdf:1",
            label: "Export report",
          },
          {
            canvas: "app",
            file: "Main.html",
            find: { tag: "button", text: "Export copy", nth: 1, of: 1 },
            feature: "export-pdf:1",
            label: "Export copy",
          },
          {
            canvas: "app",
            file: "Main.html",
            find: { tag: "button", text: "Sign in", nth: 1, of: 1 },
            feature: "sign-in",
            label: "Sign in",
          },
        ],
      },
      null,
      2,
    ) + "\n",
  );

  fs.writeFileSync(
    path.join(fmDir, "plan", "screens.json"),
    JSON.stringify({ main: ["Main.html", "Main Screen"] }, null, 2) + "\n",
  );
  fs.writeFileSync(
    path.join(fmDir, "plan", "flows.json"),
    JSON.stringify(
      [
        {
          id: "fl-export",
          title: "Export a report",
          persona: "Analyst",
          goal: "Share a PDF snapshot",
          steps: [
            {
              title: "Sign in",
              screen: "main",
              does: "Enter workspace",
              features: ["sign-in"],
              play: ["sign-in@2"],
            },
            {
              title: "Download PDF",
              screen: "main",
              does: "Click Export report",
              features: ["export-pdf"],
              play: ["export-pdf:1"],
            },
          ],
        },
      ],
      null,
      2,
    ) + "\n",
  );
  fs.writeFileSync(
    path.join(fmDir, "plan", "decisions.json"),
    JSON.stringify(
      [
        {
          id: "dec-export-mode",
          question: "Should large exports run asynchronously?",
          features: ["export-pdf"],
        },
        {
          id: "dec-pdf-watermark",
          question: "Should PDFs include a default watermark?",
          features: ["export-pdf"],
        },
      ],
      null,
      2,
    ) + "\n",
  );
  fs.writeFileSync(
    path.join(fmDir, "plan", "conflicts.json"),
    JSON.stringify(
      [
        {
          id: "conf-auth-gate",
          title: "Guests vs signed-in exports",
          resolution: "Require sign-in for PDF export",
          features: ["export-pdf", "sign-in"],
        },
      ],
      null,
      2,
    ) + "\n",
  );
  fs.writeFileSync(
    path.join(fmDir, "plan", "suggestions.json"),
    JSON.stringify(
      [
        {
          id: "sug-csv",
          kind: "add",
          title: "CSV Export",
          area: "Reporting",
          phase: "2",
          proposal: "Allow CSV download beside PDF",
        },
      ],
      null,
      2,
    ) + "\n",
  );
  fs.writeFileSync(
    path.join(fmDir, "plan", "boards.json"),
    JSON.stringify([], null, 2) + "\n",
  );
  fs.writeFileSync(
    path.join(fmDir, "plan", "notes.json"),
    JSON.stringify({}, null, 2) + "\n",
  );

  // Real log/app.json and log/evidence.json formats produced by bind.mjs app / evidence.
  fs.writeFileSync(
    path.join(fmDir, "log", "app.json"),
    JSON.stringify(
      {
        dirs: ["src"],
        files: { source: 2, tests: 1, dicts: 0 },
        screens: ["MainScreen"],
        ui: [],
        byFeature: {
          "export-pdf": {
            state: "code",
            auto: "code",
            screens: ["MainScreen"],
            hits: [
              {
                kind: "code",
                path: "src/export.ts",
                line: 14,
                text: "exportPdf()",
              },
            ],
            related: ["sign-in"],
            verdict: { state: "in", note: "Verified in export.ts" },
          },
          "sign-in": {
            state: "none",
            auto: "none",
            screens: [],
            hits: [],
            related: [],
          },
        },
        counts: {
          ui: 0,
          code: 1,
          partial: 0,
          mention: 0,
          missing: 0,
          removed: 0,
          none: 2,
          inApp: 1,
          features: 3,
          checked: 1,
        },
      },
      null,
      2,
    ) + "\n",
  );
  fs.writeFileSync(
    path.join(fmDir, "log", "evidence.json"),
    JSON.stringify(
      {
        root,
        scanned: { docs: ["docs/export.md"], code: 1 },
        byFeature: {
          "export-pdf": {
            docs: [
              {
                path: "docs/export.md",
                line: 7,
                text: "SPEC-01 covers PDF exports on Main Screen",
              },
            ],
            code: [{ path: "src/export.test.ts", line: 3, test: true }],
            boards: [{ canvas: "app", file: "Main.html" }],
            related: [],
          },
        },
        proposals: [],
        unknownCodes: [],
      },
      null,
      2,
    ) + "\n",
  );

  const snapshotFile = path.join(fmDir, "decisions", "snapshot.json");
  fs.writeFileSync(
    snapshotFile,
    JSON.stringify(
      {
        pmFeatures: {
          "export-pdf": {
            priority: "must",
            phase: "1",
            confirmed: true,
            note: "Must ship with PDF header",
            links: [{ to: "sign-in", kind: "depends_on" }],
          },
          "sign-in": {
            priority: "must",
            phase: "1",
            confirmed: true,
          },
          "audit-trail": {
            priority: "wont",
            phase: "2",
          },
        },
        pmDecisions: {
          "dec-export-mode": {
            status: "decided",
            text: "Use background queue above 50 pages",
            note: "Revisit after launch",
          },
          "conf-auth-gate": {
            status: "decided",
            text: "Require sign-in for all PDF exports",
          },
        },
        pmSuggestions: {
          "sug-csv": { status: "pending" },
        },
        pmFlows: {
          "fl-export": { status: "approved", note: "Matches walkthrough" },
        },
        pmIdeas: {
          "idea-1": {
            f: "export-pdf",
            kind: "idea",
            text: "Include timestamp watermark",
            done: false,
          },
        },
        pmTasks: {
          "task-1": {
            id: "task-1",
            featureIds: ["export-pdf"],
            instruction: "Audit PDF export edge cases",
            status: "accepted",
            assignee: "Claude",
            createdAt: "2026-12-20T10:00:00.000Z",
            updatedAt: "2026-12-20T10:01:00.000Z",
          },
        },
      },
      null,
      2,
    ) + "\n",
  );

  return {
    root,
    fmDir,
    configFile,
    featuresPath,
    snapshotFile,
    boardPath,
    dispose: () => fs.rmSync(root, { recursive: true, force: true }),
  };
}

test("query --list returns all 7 read-only Claude-compliant query tools", () => {
  const ws = makeWorkspace();
  try {
    const listedNoCfg = runJson(ws.root, BIND_BIN, [
      "query",
      "--list",
      "--json",
    ]);
    assert.equal(listedNoCfg.ok, true);
    assert.deepEqual(
      listedNoCfg.tools.map((t) => t.name),
      [
        "get_project_context",
        "get_feature",
        "search_features",
        "get_relationships",
        "get_user_flows",
        "get_decisions",
        "get_design_evidence",
      ],
    );
    for (const item of listedNoCfg.tools) {
      assert.equal(item.readOnly, true);
      assert.match(item.name, /^[a-zA-Z0-9_-]{1,64}$/);
      assert.ok(`mcp__feature_map__${item.name}`.length <= 64);
    }

    const listedWithCfg = runJson(ws.root, BIND_BIN, [
      "query",
      ws.configFile,
      "--list",
      "--json",
    ]);
    assert.equal(listedWithCfg.tools.length, 7);
  } finally {
    ws.dispose();
  }
});

test("context returns canonical default statuses, distinct walkthroughSteps, blockers, and evidence", () => {
  const ws = makeWorkspace();
  try {
    const projectCtx = runJson(ws.root, BIND_BIN, [
      "context",
      ws.configFile,
      "--json",
    ]);
    assert.equal(projectCtx.project.name, "Acme Product");
    assert.deepEqual(
      projectCtx.project.statuses.map((s) => s.key),
      ["live", "clickable", "drawn", "none"],
    );
    assert.equal(projectCtx.totals.features, 3);
    assert.equal(projectCtx.totals.readyFeatures, 1);
    assert.equal(projectCtx.totals.boundFeatures, 2);

    const featCtx = runJson(ws.root, BIND_BIN, [
      "context",
      ws.configFile,
      "export-pdf",
      "--json",
    ]);
    assert.equal(featCtx.ok, true);
    assert.equal(featCtx.feature.id, "export-pdf");
    assert.equal(featCtx.feature.designStatus, "clickable");
    assert.equal(featCtx.feature.boundCount, 2);
    // Two bindings share step 1 -> distinct walkthroughSteps is 1, matching FB.steps.
    assert.equal(featCtx.feature.walkthroughSteps, 1);
    // The app has it (a verdict on its code), so nothing is left to get ready.
    assert.deepEqual(featCtx.feature.blockers, ["built"]);
    assert.equal(featCtx.feature.priority, "must");
    assert.equal(featCtx.feature.pmNote, "Must ship with PDF header");
    assert.equal(
      featCtx.decisions[0].decision,
      "Use background queue above 50 pages",
    );
    assert.equal(featCtx.ideas[0].text, "Include timestamp watermark");
    assert.equal(featCtx.tasks[0].id, "task-1");
    assert.equal(featCtx.appEvidence.status, "code");
    assert.deepEqual(featCtx.appEvidence.examples, ["src/export.ts:14"]);
    assert.equal(featCtx.appEvidence.verdictNote, "Verified in export.ts");
    // Includes doc, test, AND board evidence mentions.
    assert.equal(featCtx.docEvidence.length, 3);
    assert.ok(
      featCtx.docEvidence.some(
        (d) =>
          d.kind === "board" &&
          d.board === "Main.html" &&
          d.label === "Main Screen",
      ),
    );
  } finally {
    ws.dispose();
  }
});

test("search filters by derived status, readiness, suggestions, and deduplicates colliding add IDs", () => {
  const ws = makeWorkspace();
  try {
    // Inject an add suggestion whose id collides with existing feature "sign-in".
    const suggPath = path.join(ws.fmDir, "plan", "suggestions.json");
    const existing = JSON.parse(fs.readFileSync(suggPath, "utf8"));
    existing.push({
      id: "sign-in",
      kind: "add",
      title: "Colliding ID Addition",
      area: "Auth",
      phase: "2",
    });
    // What is left of a name in another alphabet does not make it the feature "sign-in".
    existing.push({
      id: "ux-enter",
      kind: "add",
      title: "Вход (sign in) и sign in",
      area: "Auth",
      phase: "2",
    });
    fs.writeFileSync(suggPath, JSON.stringify(existing, null, 2) + "\n");

    const searchRes = runJson(ws.root, BIND_BIN, [
      "search",
      ws.configFile,
      "--suggestions",
      "--limit",
      "10",
      "--json",
    ]);
    assert.deepEqual(searchRes.features.map((f) => f.id).sort(), [
      "audit-trail",
      "export-pdf",
      "sign-in",
      "sug-csv",
      "ux-enter",
    ]);

    const clickable = runJson(ws.root, BIND_BIN, [
      "search",
      ws.configFile,
      "--status",
      "clickable",
      "--json",
    ]);
    assert.deepEqual(
      clickable.features.map((f) => f.id),
      ["export-pdf"],
    );

    const drawn = runJson(ws.root, BIND_BIN, [
      "search",
      ws.configFile,
      "--status",
      "drawn",
      "--json",
    ]);
    assert.deepEqual(
      drawn.features.map((f) => f.id),
      ["sign-in"],
    );

    const readyOnly = runJson(ws.root, BIND_BIN, [
      "search",
      ws.configFile,
      "--ready",
      "true",
      "--json",
    ]);
    assert.deepEqual(
      readyOnly.features.map((f) => f.id),
      ["sign-in"],
    );

    // designStatus: "list" preserves the feature list's own status without deriving from bindings.
    const projPath = path.join(ws.fmDir, "product", "project.json");
    const proj = JSON.parse(fs.readFileSync(projPath, "utf8"));
    proj.designStatus = "list";
    fs.writeFileSync(projPath, JSON.stringify(proj, null, 2) + "\n");
    // Without an app check, a feature is measured by its design as before.
    fs.rmSync(path.join(ws.fmDir, "log", "app.json"), { force: true });
    fs.rmSync(path.join(ws.fmDir, "plan", "app.json"), { force: true });

    const listMode = runJson(ws.root, BIND_BIN, [
      "context",
      ws.configFile,
      "export-pdf",
      "--json",
    ]);
    assert.equal(listMode.feature.designStatus, "none");
    assert.ok(listMode.feature.blockers.includes("undesigned"));
  } finally {
    ws.dispose();
  }
});

test("relations, decisions, flows --plan, and evidence --feature stay strictly read-only", () => {
  const ws = makeWorkspace();
  try {
    const relRes = runJson(ws.root, BIND_BIN, [
      "relations",
      ws.configFile,
      "export-pdf",
      "--json",
    ]);
    assert.equal(relRes.ok, true);
    assert.ok(relRes.relatedFeatures.some((n) => n.id === "sign-in"));
    assert.ok(
      relRes.connections.some(
        (c) =>
          c.layer === "links" &&
          c.otherFeatureId === "sign-in" &&
          c.kind === "depends_on",
      ),
    );

    const decRes = runJson(ws.root, BIND_BIN, [
      "decisions",
      ws.configFile,
      "--feature",
      "export-pdf",
      "--kind",
      "decision",
      "--status",
      "decided",
      "--json",
    ]);
    assert.equal(decRes.decisions.length, 1);
    assert.equal(decRes.decisions[0].id, "dec-export-mode");

    const confRes = runJson(ws.root, BIND_BIN, [
      "decisions",
      ws.configFile,
      "--feature",
      "export-pdf",
      "--kind",
      "conflict",
      "--json",
    ]);
    assert.equal(confRes.conflicts.length, 1);
    assert.equal(
      confRes.conflicts[0].decision,
      "Require sign-in for all PDF exports",
    );

    const flowsRes = runJson(ws.root, BIND_BIN, [
      "flows",
      ws.configFile,
      "--plan",
      "--feature",
      "export-pdf",
      "--json",
    ]);
    assert.equal(flowsRes.flows.length, 1);
    assert.equal(flowsRes.flows[0].id, "fl-export");
    assert.equal(flowsRes.flows[0].status, "approved");
    assert.equal(
      fs.existsSync(path.join(ws.fmDir, "log", "journeys.json")),
      false,
      "flows --plan must not write log/journeys.json",
    );

    const evidPath = path.join(ws.fmDir, "log", "evidence.json");
    const evidBefore = fs.readFileSync(evidPath, "utf8");
    const evidRes = runJson(ws.root, BIND_BIN, [
      "evidence",
      ws.configFile,
      "--feature",
      "export-pdf",
      "--json",
    ]);
    assert.equal(evidRes.bindings.length, 2);
    assert.equal(evidRes.bindings[0].boardTitle, "Main Screen");
    assert.equal(evidRes.appEvidence.status, "code");
    assert.equal(evidRes.docEvidence.length, 3);
    assert.equal(fs.readFileSync(evidPath, "utf8"), evidBefore);
  } finally {
    ws.dispose();
  }
});

test("app verdict in plan/app.json and packed appData.by override log/app.json match", () => {
  const ws = makeWorkspace();
  try {
    // Verdict in plan/app.json wins over log/app.json state: "none" for sign-in.
    fs.writeFileSync(
      path.join(ws.fmDir, "plan", "app.json"),
      JSON.stringify(
        {
          features: {
            "sign-in": {
              state: "removed",
              note: "Dropped in v2",
              files: ["src/auth.ts"],
            },
          },
        },
        null,
        2,
      ) + "\n",
    );

    const removedFeat = runJson(ws.root, BIND_BIN, [
      "context",
      ws.configFile,
      "sign-in",
      "--json",
    ]);
    assert.equal(removedFeat.appEvidence.status, "removed");
    assert.equal(removedFeat.appEvidence.verdictNote, "Dropped in v2");
    // Manual --files from verdict must surface when log/app.json has hits: [].
    assert.deepEqual(removedFeat.appEvidence.examples, ["src/auth.ts"]);
    assert.equal(removedFeat.feature.excluded, true);
    assert.equal(removedFeat.feature.ready, false);

    // Clearing a verdict via `app --verdict <id> --state clear` must immediately
    // revert to log/app.json `auto` even when log/app.json still has stale verdict fields.
    fs.writeFileSync(
      path.join(ws.fmDir, "log", "app.json"),
      JSON.stringify(
        {
          byFeature: {
            "sign-in": {
              state: "removed",
              auto: "code",
              screens: ["AuthScreen"],
              hits: [],
              related: [],
              verdict: { state: "removed", note: "Stale verdict" },
            },
          },
        },
        null,
        2,
      ) + "\n",
    );
    const clearRun = runCli(ws.root, BIND_BIN, [
      "app",
      ws.configFile,
      "--verdict",
      "sign-in",
      "--state",
      "clear",
    ]);
    assert.equal(clearRun.status, 0, clearRun.stdout + clearRun.stderr);
    const clearedFeat = runJson(ws.root, BIND_BIN, [
      "context",
      ws.configFile,
      "sign-in",
      "--json",
    ]);
    assert.equal(clearedFeat.appEvidence.status, "code");
    assert.equal(clearedFeat.appEvidence.verdictNote, undefined);
    assert.equal(clearedFeat.feature.excluded, undefined);
    // Its words are in the app's code again, but nobody has read it: not called built, and not ready to build.
    assert.deepEqual(clearedFeat.feature.blockers, ["found"]);
    assert.equal(clearedFeat.feature.ready, false);

    // import.app.phase places unphased features found in the app, matching placeByApp.
    const cfgObj = JSON.parse(fs.readFileSync(ws.configFile, "utf8"));
    cfgObj.import = { app: { code: ["../src"], phase: "1" } };
    fs.writeFileSync(ws.configFile, JSON.stringify(cfgObj, null, 2) + "\n");
    // With the app named, it is read at each call rather than taken from the saved report.
    fs.mkdirSync(path.join(ws.root, "src"), { recursive: true });
    fs.writeFileSync(
      path.join(ws.root, "src", "SignIn.tsx"),
      "export const SignIn = () => <Button>Sign in</Button>;\n",
    );
    const featsObj = JSON.parse(fs.readFileSync(ws.featuresPath, "utf8"));
    featsObj.find((f) => f.id === "sign-in").phase = "-";
    fs.writeFileSync(ws.featuresPath, JSON.stringify(featsObj, null, 2) + "\n");
    const pmNoPhase = path.join(ws.root, "pm-no-phase.json");
    fs.writeFileSync(
      pmNoPhase,
      JSON.stringify({
        pmFeatures: { "sign-in": { priority: "must" } },
        pmDecisions: { "conf-auth-gate": { status: "decided" } },
      }),
    );
    const appPlaced = runJson(ws.root, BIND_BIN, [
      "context",
      ws.configFile,
      "sign-in",
      "--pm",
      pmNoPhase,
      "--json",
    ]);
    assert.equal(appPlaced.feature.phase, "1");
    assert.equal(appPlaced.feature.inferred, true);
    assert.deepEqual(appPlaced.feature.blockers, ["found"]);
    assert.equal(appPlaced.feature.ready, false);

    // Packed appData.by ({ s: "removed" }) is also read accurately when no plan/app.json overrides it.
    delete cfgObj.import; // no app to read: the saved report is what there is
    fs.writeFileSync(ws.configFile, JSON.stringify(cfgObj, null, 2) + "\n");
    fs.rmSync(path.join(ws.fmDir, "plan", "app.json"));
    fs.writeFileSync(
      path.join(ws.fmDir, "log", "app.json"),
      JSON.stringify(
        {
          by: {
            "sign-in": {
              s: "removed",
              a: "none",
              w: ["AuthScreen"],
              h: [["code", "src/old.ts", 5, "removed"]],
            },
          },
        },
        null,
        2,
      ) + "\n",
    );
    const packedFeat = runJson(ws.root, BIND_BIN, [
      "context",
      ws.configFile,
      "sign-in",
      "--json",
    ]);
    assert.equal(packedFeat.appEvidence.status, "removed");
    assert.equal(packedFeat.feature.excluded, true);
    assert.equal(packedFeat.feature.ready, false);
  } finally {
    ws.dispose();
  }
});

test("readiness blockers match FMCore for untriaged improve suggestions, platforms, and variants", () => {
  const ws = makeWorkspace();
  try {
    // 1. Pending improve suggestion blocks sign-in with "untriaged".
    const suggPath = path.join(ws.fmDir, "plan", "suggestions.json");
    const suggs = JSON.parse(fs.readFileSync(suggPath, "utf8"));
    suggs.push({
      id: "sug-improve-signin",
      kind: "improve",
      title: "Add passkey option",
      features: ["sign-in"],
    });
    fs.writeFileSync(suggPath, JSON.stringify(suggs, null, 2) + "\n");

    // 2. Configured platform without checks blocks sign-in with "unverified".
    const projPath = path.join(ws.fmDir, "product", "project.json");
    const proj = JSON.parse(fs.readFileSync(projPath, "utf8"));
    proj.platforms = [{ k: "ios", t: "iOS" }];
    fs.writeFileSync(projPath, JSON.stringify(proj, null, 2) + "\n");

    const blocked = runJson(ws.root, BIND_BIN, [
      "context",
      ws.configFile,
      "sign-in",
      "--json",
    ]);
    assert.equal(blocked.feature.ready, false);
    assert.ok(blocked.feature.blockers.includes("untriaged"));
    assert.ok(blocked.feature.blockers.includes("unverified"));

    // 3. Variant resolution: two variants on sign-in with bindings.json choosing "v1",
    //    then PM explicitly clearing chosen: "" (must re-open "variant"), then rejecting "v2" (only 1 left -> no "variant").
    const rulesPath = path.join(ws.fmDir, "bindings", "rules.json");
    const rulesDoc = JSON.parse(fs.readFileSync(rulesPath, "utf8"));
    rulesDoc.rules = rulesDoc.rules.filter(
      (r) => !String(r.feature).startsWith("sign-in"),
    );
    rulesDoc.rules.push(
      {
        canvas: "app",
        file: "Main.html",
        find: { tag: "button", text: "Sign in", nth: 1, of: 1 },
        feature: "sign-in~v1",
        label: "Sign in v1",
      },
      {
        canvas: "app",
        file: "Main.html",
        find: { tag: "button", text: "Export copy", nth: 1, of: 1 },
        feature: "sign-in~v2",
        label: "Sign in v2",
      },
    );
    rulesDoc.variants = {
      chosen: { "sign-in": { chosen: "v1", rejected: [] } },
    };
    fs.writeFileSync(rulesPath, JSON.stringify(rulesDoc, null, 2) + "\n");

    // Pass platform check + triage suggestion so only variant resolution is under test.
    fs.writeFileSync(
      path.join(ws.fmDir, "log", "checks.json"),
      JSON.stringify({ status: { "sign-in": { ios: { v: "works" } } } }),
    );
    const pmCleared = path.join(ws.root, "pm-cleared-variant.json");
    fs.writeFileSync(
      pmCleared,
      JSON.stringify({
        pmFeatures: { "sign-in": { priority: "must", phase: "1" } },
        pmDecisions: { "conf-auth-gate": { status: "decided" } },
        pmSuggestions: { "sug-improve-signin": { status: "accepted" } },
        pmVariants: { "sign-in": { chosen: "", rejected: [] } },
      }),
    );
    const clearedRes = runJson(ws.root, BIND_BIN, [
      "context",
      ws.configFile,
      "sign-in",
      "--pm",
      pmCleared,
      "--json",
    ]);
    assert.deepEqual(clearedRes.feature.blockers, ["variant"]);
    assert.equal(clearedRes.feature.ready, false);

    // Rejecting 1 of 2 variants leaves only 1 open variant -> needsVariant is false -> ready!
    const pmRejectedOne = path.join(ws.root, "pm-rejected-one.json");
    fs.writeFileSync(
      pmRejectedOne,
      JSON.stringify({
        pmFeatures: { "sign-in": { priority: "must", phase: "1" } },
        pmDecisions: { "conf-auth-gate": { status: "decided" } },
        pmSuggestions: { "sug-improve-signin": { status: "accepted" } },
        pmVariants: { "sign-in": { chosen: "", rejected: ["v2"] } },
      }),
    );
    const resolvedRes = runJson(ws.root, BIND_BIN, [
      "context",
      ws.configFile,
      "sign-in",
      "--pm",
      pmRejectedOne,
      "--json",
    ]);
    assert.deepEqual(resolvedRes.feature.blockers, []);
    assert.equal(resolvedRes.feature.ready, true);
  } finally {
    ws.dispose();
  }
});

test("query --input and --pm override work and empty/invalid flags fail read-only with exit 1", () => {
  const ws = makeWorkspace();
  try {
    const pmOverride = path.join(ws.root, "pm-override.json");
    fs.writeFileSync(
      pmOverride,
      JSON.stringify({
        pmFeatures: {
          "export-pdf": { priority: "should", phase: "2", note: "Overridden" },
        },
      }),
    );
    const genericRes = runJson(ws.root, BIND_BIN, [
      "query",
      ws.configFile,
      "get_feature",
      "--input",
      '{"featureId":"export-pdf"}',
      "--pm",
      pmOverride,
      "--json",
    ]);
    assert.equal(genericRes.ok, true);
    assert.equal(genericRes.feature.phase, "2");
    assert.equal(genericRes.feature.priority, "should");
    assert.equal(genericRes.feature.pmNote, "Overridden");

    const missing = runJson(
      ws.root,
      BIND_BIN,
      ["context", ws.configFile, "export-pdff", "--json"],
      { expectStatus: 1 },
    );
    assert.equal(missing.found, false);
    assert.ok(missing.suggestions.includes("export-pdf"));

    const badTool = runJson(
      ws.root,
      BIND_BIN,
      ["query", ws.configFile, "nonexistent_tool", "--json"],
      { expectStatus: 1 },
    );
    assert.equal(badTool.ok, false);
    assert.ok(Array.isArray(badTool.availableTools));

    // Empty --feature on evidence must NOT fall through to mutating gatherEvidence.
    const evidPath = path.join(ws.fmDir, "log", "evidence.json");
    fs.rmSync(evidPath);
    const emptyEvid = runJson(
      ws.root,
      BIND_BIN,
      ["evidence", ws.configFile, "--feature", "", "--json"],
      { expectStatus: 1 },
    );
    assert.equal(emptyEvid.ok, false);
    assert.equal(
      fs.existsSync(evidPath),
      false,
      "evidence --feature '' must never create log/evidence.json",
    );

    // Empty --feature on context must fail instead of returning get_project_context.
    const emptyCtx = runJson(
      ws.root,
      BIND_BIN,
      ["context", ws.configFile, "--feature", "", "--json"],
      { expectStatus: 1 },
    );
    assert.equal(emptyCtx.ok, false);

    assert.equal(
      runCli(ws.root, BIND_BIN, [
        "flows",
        ws.configFile,
        "--plan",
        "--apply",
        "x.json",
      ]).status,
      1,
    );
    assert.equal(
      runCli(ws.root, BIND_BIN, [
        "evidence",
        ws.configFile,
        "--feature",
        "export-pdf",
        "--bind",
      ]).status,
      1,
    );
    assert.equal(
      runCli(ws.root, BIND_BIN, ["search", ws.configFile, "--ready", "maybe"])
        .status,
      1,
    );
    assert.equal(
      runCli(ws.root, BIND_BIN, ["search", ws.configFile, "--limit", "0"])
        .status,
      1,
    );
  } finally {
    ws.dispose();
  }
});

test("propose dry-run stages validated proposal without writing any files", () => {
  const ws = makeWorkspace();
  try {
    const suggestionsFile = path.join(ws.fmDir, "plan", "suggestions.json");
    const suggestionsBefore = fs.readFileSync(suggestionsFile, "utf8");

    const dry = runJson(ws.root, BIND_BIN, [
      "propose",
      ws.configFile,
      "--kind",
      "feature-change",
      "--title",
      "Add watermark toggle to PDF export",
      "--feature",
      "export-pdf",
      "--area",
      "   ",
      "--problem",
      "Customers need optional watermarks",
      "--proposal",
      "Add watermark checkbox before download",
      "--task",
      "task-1",
      "--by",
      "claude-code",
      "--changes",
      '{"phase":"1","priority":"must"}',
      "--json",
    ]);
    assert.equal(dry.written, false);
    assert.equal(dry.proposal.kind, "feature-change");
    assert.equal(dry.proposal.taskId, "task-1");
    assert.equal("area" in dry.proposal, false);
    assert.deepEqual(dry.proposal.changes, { phase: "1", priority: "must" });
    assert.equal(fs.readFileSync(suggestionsFile, "utf8"), suggestionsBefore);
  } finally {
    ws.dispose();
  }
});

test("propose --write writes additive proposals, passes doctor, and leaves features/PM/designs untouched", () => {
  const ws = makeWorkspace();
  try {
    const featuresBefore = fs.readFileSync(ws.featuresPath, "utf8");
    const snapshotBefore = fs.readFileSync(ws.snapshotFile, "utf8");
    const boardBefore = fs.readFileSync(ws.boardPath, "utf8");

    const writtenChange = runJson(ws.root, BIND_BIN, [
      "propose",
      ws.configFile,
      "--id",
      "prop-watermark",
      "--kind",
      "feature-change",
      "--title",
      "Add watermark toggle to PDF export",
      "--feature",
      "export-pdf",
      "--task",
      "task-1",
      "--by",
      "claude-code",
      "--changes",
      '{"priority":"must"}',
      "--write",
      "--json",
    ]);
    assert.equal(writtenChange.written, true);
    assert.equal(writtenChange.proposal.id, "prop-watermark");

    const writtenRel = runJson(ws.root, BIND_BIN, [
      "propose",
      ws.configFile,
      "--id",
      "prop-rel-auth",
      "--kind",
      "relationship",
      "--title",
      "Audit trail tracks PDF exports",
      "--from",
      "audit-trail",
      "--to",
      "export-pdf",
      "--relation",
      "depends_on",
      "--task",
      "task-1",
      "--write",
      "--json",
    ]);
    assert.equal(writtenRel.written, true);
    assert.deepEqual(writtenRel.proposal.relation, {
      from: "audit-trail",
      to: "export-pdf",
      kind: "depends_on",
    });
    assert.deepEqual(writtenRel.proposal.features, [
      "audit-trail",
      "export-pdf",
    ]);

    const writtenDec = runJson(ws.root, BIND_BIN, [
      "propose",
      ws.configFile,
      "--id",
      "prop-dec-conflict",
      "--kind",
      "decision",
      "--title",
      "Confirm signed-in export gate",
      "--decision",
      " conf-auth-gate ",
      "--features",
      "export-pdf,sign-in",
      "--proposal",
      "Always require signed-in session",
      "--write",
      "--json",
    ]);
    assert.equal(writtenDec.written, true);
    assert.equal(writtenDec.proposal.decisionId, "conf-auth-gate");

    const doc = runCli(ws.root, BIND_BIN, ["doctor", ws.configFile]);
    assert.equal(doc.status, 0, doc.stdout + doc.stderr);
    assert.match(doc.stdout, /the structure and every reference check out/);

    assert.equal(fs.readFileSync(ws.featuresPath, "utf8"), featuresBefore);
    assert.equal(fs.readFileSync(ws.snapshotFile, "utf8"), snapshotBefore);
    assert.equal(fs.readFileSync(ws.boardPath, "utf8"), boardBefore);
  } finally {
    ws.dispose();
  }
});

test("propose rejects invalid inputs, whitespace-only relations, bad JSON --changes, and duplicate IDs", () => {
  const ws = makeWorkspace();
  try {
    runJson(ws.root, BIND_BIN, [
      "propose",
      ws.configFile,
      "--id",
      "prop-dup",
      "--kind",
      "improve",
      "--title",
      "First",
      "--feature",
      "export-pdf",
      "--write",
      "--json",
    ]);

    const invalidCases = [
      [
        "propose",
        ws.configFile,
        "--id",
        "prop-dup",
        "--kind",
        "improve",
        "--title",
        "Duplicate id",
      ],
      [
        "propose",
        ws.configFile,
        "--kind",
        "feature-change",
        "--title",
        "Missing feature ref",
      ],
      [
        "propose",
        ws.configFile,
        "--kind",
        "feature-change",
        "--title",
        "Unknown feature ref",
        "--feature",
        "does-not-exist",
      ],
      [
        "propose",
        ws.configFile,
        "--kind",
        "relationship",
        "--title",
        "Self loop",
        "--from",
        "export-pdf",
        "--to",
        "export-pdf",
        "--relation",
        "depends_on",
      ],
      [
        "propose",
        ws.configFile,
        "--kind",
        "relationship",
        "--title",
        "Whitespace relation kind",
        "--from",
        "audit-trail",
        "--to",
        "export-pdf",
        "--relation",
        "   ",
      ],
      [
        "propose",
        ws.configFile,
        "--kind",
        "decision",
        "--title",
        "Unknown decision",
        "--decision",
        "dec-nope",
      ],
      [
        "propose",
        ws.configFile,
        "--kind",
        "feature-change",
        "--title",
        "Empty changes JSON",
        "--feature",
        "export-pdf",
        "--changes",
        "",
      ],
    ];
    for (const args of invalidCases) {
      assert.equal(
        runCli(ws.root, BIND_BIN, args).status,
        1,
        `expected failure for: ${args.join(" ")}`,
      );
    }
  } finally {
    ws.dispose();
  }
});

test("fold remains 100% additive-compatible with new proposal kinds", () => {
  const ws = makeWorkspace();
  try {
    runJson(ws.root, BIND_BIN, [
      "propose",
      ws.configFile,
      "--id",
      "prop-fc",
      "--kind",
      "feature-change",
      "--title",
      "Change export phase",
      "--feature",
      "export-pdf",
      "--write",
      "--json",
    ]);

    const pmExport = path.join(ws.root, "pm-fold.json");
    fs.writeFileSync(
      pmExport,
      JSON.stringify({
        pmSuggestions: {
          "sug-csv": { status: "accepted" },
          "prop-fc": { status: "accepted" },
        },
      }),
    );
    const foldRun = runCli(ws.root, BIND_BIN, [
      "fold",
      ws.configFile,
      "--pm",
      pmExport,
    ]);
    assert.equal(foldRun.status, 0, foldRun.stdout + foldRun.stderr);
    assert.match(foldRun.stdout, /add\s+csv-export/);
    assert.doesNotMatch(foldRun.stdout, /prop-fc/);
  } finally {
    ws.dispose();
  }
});

test("task-result builds schema-valid pmTasks records, writes --out, and preserves assignee on blank input", () => {
  const ws = makeWorkspace();
  try {
    runJson(ws.root, BIND_BIN, [
      "propose",
      ws.configFile,
      "--id",
      "prop-edge-fix",
      "--kind",
      "improve",
      "--title",
      "Handle empty report pages",
      "--feature",
      "export-pdf",
      "--task",
      "task-1",
      "--write",
      "--json",
    ]);

    const snapshotBefore = fs.readFileSync(ws.snapshotFile, "utf8");
    const outFile = path.join(ws.root, "task-result.json");

    // Whitespace-only --assignee must NOT clobber existing assignee "Claude".
    const running = runJson(ws.root, BIND_BIN, [
      "task-result",
      ws.configFile,
      "--task",
      "task-1",
      "--status",
      "running",
      "--assignee",
      "   ",
      "--json",
    ]);
    assert.equal(running.record.assignee, "Claude");
    assert.equal("assignee" in running.patch, false);

    const completed = runJson(ws.root, BIND_BIN, [
      "task-result",
      ws.configFile,
      "--task",
      "task-1",
      "--status",
      "completed",
      "--summary",
      "Audited PDF export and proposed empty-page guard.",
      "--details",
      "Checked src/export.ts and added proposal prop-edge-fix.",
      "--proposals",
      "prop-edge-fix",
      "--assignee",
      "Claude Code",
      "--out",
      outFile,
      "--json",
    ]);
    assert.equal(completed.collection, "pmTasks");
    assert.equal(completed.id, "task-1");
    assert.equal(completed.previousStatus, "accepted");
    assert.equal(completed.record.status, "completed");
    assert.equal(completed.record.instruction, "Audit PDF export edge cases");
    assert.deepEqual(completed.record.result, {
      summary: "Audited PDF export and proposed empty-page guard.",
      details: "Checked src/export.ts and added proposal prop-edge-fix.",
      proposalIds: ["prop-edge-fix"],
    });
    assert.deepEqual(JSON.parse(fs.readFileSync(outFile, "utf8")), completed);
    assert.equal(fs.readFileSync(ws.snapshotFile, "utf8"), snapshotBefore);
  } finally {
    ws.dispose();
  }
});

test("task-result rejects dangling proposals, missing required summaries/errors, and invalid transitions", () => {
  const ws = makeWorkspace();
  try {
    const pmStates = path.join(ws.root, "pm-states.json");
    fs.writeFileSync(
      pmStates,
      JSON.stringify({
        pmTasks: {
          "task-pending": {
            id: "task-pending",
            featureIds: ["export-pdf"],
            instruction: "Wait",
            status: "pending",
          },
          "task-done": {
            id: "task-done",
            featureIds: ["export-pdf"],
            instruction: "Finished",
            status: "completed",
          },
        },
      }),
    );

    const invalidCases = [
      [
        "task-result",
        ws.configFile,
        "--task",
        "task-1",
        "--status",
        "completed",
        "--summary",
        "Done",
        "--proposals",
        "prop-missing",
      ],
      [
        "task-result",
        ws.configFile,
        "--task",
        "task-1",
        "--status",
        "completed",
      ],
      ["task-result", ws.configFile, "--task", "task-1", "--status", "failed"],
      [
        "task-result",
        ws.configFile,
        "--task",
        "task-pending",
        "--status",
        "completed",
        "--summary",
        "Skipped accepted",
        "--pm",
        pmStates,
      ],
      [
        "task-result",
        ws.configFile,
        "--task",
        "task-done",
        "--status",
        "running",
        "--pm",
        pmStates,
      ],
    ];
    for (const args of invalidCases) {
      assert.equal(
        runCli(ws.root, BIND_BIN, args).status,
        1,
        `expected failure for: ${args.join(" ")}`,
      );
    }
  } finally {
    ws.dispose();
  }
});

test("C3: vendored standalone tool runs query, propose, and task-result with no package.json or workspace deps", () => {
  const consumer = fs.mkdtempSync(path.join(os.tmpdir(), "fm-vendored-agent-"));
  try {
    const vendored = tool.vendor(consumer);
    assert.equal(vendored.copied, true);
    const bin = path.join(consumer, "tools", "feature-bind", "bind.mjs");
    assert.ok(
      fs
        .statSync(
          path.join(
            consumer,
            "tools",
            "feature-bind",
            "panel",
            "fm-queries.mjs",
          ),
        )
        .isFile(),
      "vendored tool must ship panel/fm-queries.mjs",
    );

    const initRes = runCli(consumer, bin, [
      "init",
      "feature-map",
      "--name",
      "Standalone App",
      "--phases",
      "MVP,Beta",
      "--current",
      "MVP",
    ]);
    assert.equal(initRes.status, 0, initRes.stdout + initRes.stderr);

    const cfgFile = path.join(consumer, "feature-map", "config.json");
    const listed = runJson(consumer, bin, ["query", "--list", "--json"]);
    assert.equal(listed.tools.length, 7);

    const ctx = runJson(consumer, bin, ["context", cfgFile, "--json"]);
    assert.equal(ctx.project.name, "Standalone App");
    assert.equal(ctx.totals.features, 0);
    assert.deepEqual(
      ctx.project.statuses.map((s) => s.key),
      ["live", "clickable", "drawn", "none"],
    );

    const staged = runJson(consumer, bin, [
      "propose",
      cfgFile,
      "--id",
      "prop-first",
      "--kind",
      "add",
      "--title",
      "Offline Sync",
      "--area",
      "Core",
      "--phase",
      "mvp",
      "--proposal",
      "Sync edits when reconnected",
      "--write",
      "--json",
    ]);
    assert.equal(staged.written, true);

    const taskOut = runJson(consumer, bin, [
      "task-result",
      cfgFile,
      "--task",
      "task-standalone",
      "--status",
      "completed",
      "--summary",
      "Proposed Offline Sync",
      "--proposals",
      "prop-first",
      "--json",
    ]);
    assert.equal(taskOut.record.status, "completed");

    const doc = runCli(consumer, bin, ["doctor", cfgFile]);
    assert.equal(doc.status, 0, doc.stdout + doc.stderr);
  } finally {
    fs.rmSync(consumer, { recursive: true, force: true });
  }
});

test("CLI query snapshots read plan/ boards & screens, distinguish negative vs unavailable app checks, reject blank filters, and preserve closestFeatures", () => {
  const ws = makeWorkspace();
  try {
    // Store boards and screens in canonical plan/ files (merging with workspace defaults).
    const boardsPath = path.join(ws.fmDir, "plan", "boards.json");
    const boards = fs.existsSync(boardsPath)
      ? JSON.parse(fs.readFileSync(boardsPath, "utf8"))
      : [];
    boards.push({
      id: "source-board",
      title: "Source Board",
      canvas: "app",
      files: ["Source.html"],
    });
    fs.writeFileSync(boardsPath, JSON.stringify(boards, null, 2) + "\n");

    const screensPath = path.join(ws.fmDir, "plan", "screens.json");
    const screens = fs.existsSync(screensPath)
      ? JSON.parse(fs.readFileSync(screensPath, "utf8"))
      : {};
    screens["S-SRC"] = ["source-board", "Source Screen"];
    fs.writeFileSync(screensPath, JSON.stringify(screens, null, 2) + "\n");

    const feats = JSON.parse(fs.readFileSync(ws.featuresPath, "utf8"));
    feats.push(
      {
        id: "unbound-src",
        name: "Unbound Source Feature",
        area: "Reports",
        desc: "Drawn on Source Board before binding",
        phase: "1",
        status: "drawn",
        src: "Source Board",
      },
      {
        id: "unbound-screen",
        name: "Unbound Screen Feature",
        area: "Reports",
        desc: "Referenced by screen code before binding",
        phase: "1",
        status: "drawn",
        src: "S-SRC",
      },
    );
    fs.writeFileSync(ws.featuresPath, JSON.stringify(feats, null, 2) + "\n");

    const decPath = path.join(ws.fmDir, "plan", "decisions.json");
    const decs = JSON.parse(fs.readFileSync(decPath, "utf8"));
    decs[0].assumption = "Background queue";
    decs[0].why = "Avoid timeouts";
    fs.writeFileSync(decPath, JSON.stringify(decs, null, 2) + "\n");

    const confPath = path.join(ws.fmDir, "plan", "conflicts.json");
    const confs = JSON.parse(fs.readFileSync(confPath, "utf8"));
    confs[0].quote = "Sign in first";
    confs[0].where = "Export modal";
    confs[0].decision = "dec-export-mode";
    fs.writeFileSync(confPath, JSON.stringify(confs, null, 2) + "\n");

    // Schema compliance: doctor passes on canonical plan/boards.json & plan/screens.json.
    const doc = runCli(ws.root, BIND_BIN, ["doctor", ws.configFile]);
    assert.equal(doc.status, 0, doc.stdout + doc.stderr);

    // 1. Without log/app.json, appEvidence is unavailable (omitted); both board title and screen code resolve.
    fs.rmSync(path.join(ws.fmDir, "log", "app.json"), { force: true });
    const evNoApp = runJson(ws.root, BIND_BIN, [
      "evidence",
      ws.configFile,
      "--feature",
      "unbound-src",
      "--json",
    ]);
    assert.equal(evNoApp.found, true);
    assert.equal(evNoApp.appEvidence, undefined);
    assert.equal(evNoApp.boards.length, 1);
    assert.equal(evNoApp.boards[0].title, "Source Board");

    const evScreen = runJson(ws.root, BIND_BIN, [
      "evidence",
      ws.configFile,
      "--feature",
      "unbound-screen",
      "--json",
    ]);
    assert.equal(evScreen.found, true);
    assert.equal(evScreen.boards.length, 1);
    assert.equal(evScreen.boards[0].title, "Source Board");

    // 2. With log/app.json present and feature omitted, appEvidence distinguishes a negative check (status: "none").
    fs.mkdirSync(path.join(ws.fmDir, "log"), { recursive: true });
    fs.writeFileSync(
      path.join(ws.fmDir, "log", "app.json"),
      JSON.stringify({ by: { "export-pdf": { s: "code" } } }),
    );
    const evWithApp = runJson(ws.root, BIND_BIN, [
      "evidence",
      ws.configFile,
      "--feature",
      "unbound-src",
      "--json",
    ]);
    assert.deepEqual(evWithApp.appEvidence, {
      status: "none",
      screens: [],
      examples: [],
    });

    // 3. Decision assumption/why and conflict quote/where/dependsOnDecision round-trip.
    const decRes = runJson(ws.root, BIND_BIN, [
      "decisions",
      ws.configFile,
      "--feature",
      "export-pdf",
      "--json",
    ]);
    assert.equal(decRes.found, true);
    assert.equal(decRes.decisions[0].assumption, "Background queue");
    assert.equal(decRes.decisions[0].why, "Avoid timeouts");
    assert.equal(decRes.conflicts[0].quote, "Sign in first");
    assert.equal(decRes.conflicts[0].where, "Export modal");
    assert.equal(decRes.conflicts[0].dependsOnDecision, "dec-export-mode");

    // 4. Unknown feature IDs return found: false (exit 1 on CLI) and preserve closestFeatures without overwriting suggestions.
    const badFlowsCli = runCli(ws.root, BIND_BIN, [
      "flows",
      ws.configFile,
      "--plan",
      "--feature",
      "missing-feature",
      "--json",
    ]);
    assert.equal(badFlowsCli.status, 1);
    const badFlows = JSON.parse(badFlowsCli.stdout);
    assert.equal(badFlows.found, false);
    assert.deepEqual(badFlows.flows, []);

    const badDecsCli = runCli(ws.root, BIND_BIN, [
      "decisions",
      ws.configFile,
      "--feature",
      "export-pdff",
      "--json",
    ]);
    assert.equal(badDecsCli.status, 1);
    const badDecs = JSON.parse(badDecsCli.stdout);
    assert.equal(badDecs.found, false);
    assert.deepEqual(badDecs.decisions, []);
    assert.deepEqual(badDecs.suggestions, []);
    assert.ok(badDecs.closestFeatures.includes("export-pdf"));

    const badDecsTextCli = runCli(ws.root, BIND_BIN, [
      "decisions",
      ws.configFile,
      "--feature",
      "export-pdff",
    ]);
    assert.equal(badDecsTextCli.status, 1);
    assert.match(badDecsTextCli.stderr, /\(closest: .*export-pdf.*\)/);

    // 5. Explicitly blank CLI filters and search queries fail with exit 1 instead of silently broadening.
    for (const args of [
      ["flows", ws.configFile, "--plan", "--flow", " ", "--json"],
      ["decisions", ws.configFile, "--feature", "   ", "--json"],
      ["search", ws.configFile, "--area", " ", "--json"],
      ["search", ws.configFile, "   ", "--json"],
      ["search", ws.configFile, "--query", "", "--json"],
      ["search", ws.configFile, "--query", "   ", "--json"],
    ]) {
      const res = runCli(ws.root, BIND_BIN, args);
      assert.equal(
        res.status,
        1,
        `expected blank filter rejection for ${args.join(" ")}`,
      );
    }
  } finally {
    ws.dispose();
  }
});

test("CLI query surfaces approvalOutdated when design changed after PM approval and clears after re-approval", () => {
  const ws = makeWorkspace();
  try {
    const changelogPath = path.join(ws.fmDir, "log", "changelog.json");
    fs.mkdirSync(path.dirname(changelogPath), { recursive: true });
    fs.writeFileSync(
      changelogPath,
      JSON.stringify(
        {
          prints: {},
          rows: {},
          boards: {},
          entries: [
            {
              at: "2026-06-01T12:00:00.000Z",
              changed: ["export-pdf"],
            },
          ],
        },
        null,
        2,
      ) + "\n",
    );

    const pmPath = path.join(ws.root, "pm-outdated.json");
    fs.writeFileSync(
      pmPath,
      JSON.stringify({
        pmFeatures: {
          "export-pdf": {
            cond: "approved",
            approvedAt: "2026-05-01T12:00:00.000Z",
            at: "2026-06-15T12:00:00.000Z",
            note: "Edited note after design change",
          },
        },
      }),
    );

    const outdatedRes = runCli(ws.root, BIND_BIN, [
      "context",
      ws.configFile,
      "export-pdf",
      "--pm",
      pmPath,
      "--json",
    ]);
    assert.equal(
      outdatedRes.status,
      0,
      outdatedRes.stdout + outdatedRes.stderr,
    );
    const outdated = JSON.parse(outdatedRes.stdout);
    assert.equal(outdated.feature.condition, "approved");
    assert.equal(outdated.feature.approvalOutdated, true);

    fs.writeFileSync(
      pmPath,
      JSON.stringify({
        pmFeatures: {
          "export-pdf": {
            cond: "approved",
            approvedAt: "2026-06-20T12:00:00.000Z",
            at: "2026-06-20T12:00:00.000Z",
          },
        },
      }),
    );
    const freshRes = runCli(ws.root, BIND_BIN, [
      "context",
      ws.configFile,
      "export-pdf",
      "--pm",
      pmPath,
      "--json",
    ]);
    assert.equal(freshRes.status, 0, freshRes.stdout + freshRes.stderr);
    const fresh = JSON.parse(freshRes.stdout);
    assert.equal(fresh.feature.condition, "approved");
    assert.equal(fresh.feature.approvalOutdated, undefined);

    // Routine no-op sync checks advance checkedAt without advancing syncedAt:
    // even with active binding drift, checkedAt > approvedAt must NOT re-flag an approval.
    const rulesFile = path.join(ws.fmDir, "bindings", "rules.json");
    const rules = JSON.parse(fs.readFileSync(rulesFile, "utf8"));
    rules.rules.push({
      canvas: "app",
      file: "Main.html",
      find: { tag: "button", text: "Missing element", nth: 1, of: 1 },
      feature: "export-pdf",
      label: "Broken selector for drift test",
    });
    fs.writeFileSync(rulesFile, JSON.stringify(rules, null, 2) + "\n");

    const syncPath = path.join(ws.fmDir, "log", "sync.json");
    fs.writeFileSync(
      syncPath,
      JSON.stringify(
        {
          syncedAt: "2026-06-10T12:00:00.000Z",
          checkedAt: "2026-06-25T12:00:00.000Z",
          canvases: [],
        },
        null,
        2,
      ) + "\n",
    );
    const noOpSyncRes = runCli(ws.root, BIND_BIN, [
      "context",
      ws.configFile,
      "export-pdf",
      "--pm",
      pmPath,
      "--json",
    ]);
    assert.equal(
      noOpSyncRes.status,
      0,
      noOpSyncRes.stdout + noOpSyncRes.stderr,
    );
    const noOpSync = JSON.parse(noOpSyncRes.stdout);
    assert.equal(noOpSync.feature.condition, "approved");
    assert.equal(
      noOpSync.feature.approvalOutdated,
      undefined,
      "checkedAt advancing on a no-op sync must not invalidate approval",
    );

    // Once syncedAt itself advances past approvedAt while drift persists, approval becomes outdated.
    fs.writeFileSync(
      syncPath,
      JSON.stringify(
        {
          syncedAt: "2026-06-25T12:00:00.000Z",
          checkedAt: "2026-06-25T12:00:00.000Z",
          canvases: [],
        },
        null,
        2,
      ) + "\n",
    );
    const realSyncRes = runCli(ws.root, BIND_BIN, [
      "context",
      ws.configFile,
      "export-pdf",
      "--pm",
      pmPath,
      "--json",
    ]);
    assert.equal(
      realSyncRes.status,
      0,
      realSyncRes.stdout + realSyncRes.stderr,
    );
    const realSync = JSON.parse(realSyncRes.stdout);
    assert.equal(realSync.feature.condition, "approved");
    assert.equal(
      realSync.feature.approvalOutdated,
      true,
      "syncedAt advancing past approvedAt with active drift flags outdated approval",
    );
  } finally {
    ws.dispose();
  }
});

test("what a source already settled is no open question, and the product manager's call wins over it", () => {
  const ws = makeWorkspace();
  try {
    /** @param {string} name @param {(list: any[]) => void} change */
    const edit = (name, change) => {
      const file = path.join(ws.fmDir, "plan", name + ".json");
      const list = JSON.parse(fs.readFileSync(file, "utf8"));
      change(list);
      fs.writeFileSync(file, JSON.stringify(list, null, 2) + "\n");
    };
    edit("suggestions", (list) =>
      list.push({
        id: "sug-passkey",
        kind: "improve",
        title: "Add passkey option",
        problem: "",
        proposal: "",
        features: ["sign-in"],
      }),
    );
    const none = path.join(ws.root, "pm-none.json");
    fs.writeFileSync(none, "{}");
    /** @param {string} pm */
    const blockers = (pm) =>
      runJson(ws.root, BIND_BIN, [
        "context",
        ws.configFile,
        "sign-in",
        "--pm",
        pm,
        "--json",
      ]).feature.blockers;
    assert.ok(blockers(none).includes("untriaged"));
    assert.ok(blockers(none).includes("open"));

    const outcomeFrom = "canvas mark “Agreed”";
    edit("suggestions", (list) =>
      Object.assign(list.at(-1), { outcome: "accepted", outcomeFrom }),
    );
    edit("conflicts", (list) =>
      Object.assign(list[0], { outcome: "resolved", outcomeFrom }),
    );
    edit("decisions", (list) =>
      Object.assign(list[1], {
        outcome: "decided",
        outcomeFrom,
        answer: "No watermark",
      }),
    );
    const settled = blockers(none);
    assert.ok(!settled.includes("untriaged") && !settled.includes("open"));

    const decided = runJson(ws.root, BIND_BIN, [
      "decisions",
      ws.configFile,
      "--status",
      "decided",
      "--pm",
      none,
      "--json",
    ]).decisions;
    assert.deepEqual(
      decided.map((/** @type {any} */ d) => [d.id, d.decision]),
      [["dec-pdf-watermark", "No watermark"]],
    );

    const reopened = path.join(ws.root, "pm-reopened.json");
    fs.writeFileSync(
      reopened,
      JSON.stringify({ pmDecisions: { "conf-auth-gate": { status: "open" } } }),
    );
    assert.ok(blockers(reopened).includes("open"));
  } finally {
    ws.dispose();
  }
});

test("agents are not told an answer that no longer holds", () => {
  const p = repository();
  const cfg = path.join("feature-map", "config.json");
  const lines = Array.from({ length: 30 }, (_, i) => `const l${i} = ${i};`);
  const mixer = (/** @type {string[]} */ l) =>
    p.put("app/src/Mixer.tsx", l.join("\n") + "\n");
  const evidence = () =>
    JSON.parse(p.run("context", cfg, "mx-01", "--json")).appEvidence;
  /** @param {string} state */
  const record = (state) =>
    p.run(
      ...["app", cfg, "--verdict", "mx-01", "--state", state],
      ...["--note", "bow only", "--files", "app/src/Mixer.tsx:12"],
    );
  mixer(lines);
  p.commit("mixer");
  record("partial");
  p.run("app", cfg);
  assert.equal(evidence().status, "partial");
  assert.equal(evidence().verdictNote, "bow only");
  mixer(["// one line down", ...lines]);
  assert.deepEqual(evidence().examples, ["app/src/Mixer.tsx:13"]);

  mixer(lines.with(13, "changed"));
  p.commit("around");
  const e = evidence();
  assert.match(
    e.verdictNote,
    /^out of date \(the line is still there, the code around it changed\): bow only$/,
  );
  assert.notEqual(e.status, "partial");
  p.run("app", cfg);
  assert.deepEqual(evidence(), e, "the same from a report made after it");

  // "Removed" leaves a feature out of the work only while it holds.
  record("removed");
  const feature = () =>
    JSON.parse(p.run("context", cfg, "mx-01", "--json")).feature;
  assert.equal(feature().excluded, true);
  mixer(lines);
  assert.equal(feature().excluded, undefined);
});

test("agents are answered from this checkout's code, whatever the published map reads", () => {
  const p = repository();
  const cfg = path.join("feature-map", "config.json");
  const run = (/** @type {string[]} */ ...args) =>
    JSON.parse(p.run(...args, "--json"));
  p.edit((c) => (c.import.app.ref = "feat/next"));
  p.run("app", cfg); // the saved report: feat/next has the feature
  p.put("app/src/Mixer.tsx", "export const Mixer = () => <Text>Loud</Text>;\n");
  const head = p.git("rev-parse", "HEAD").trim();
  const code = { branch: "main", commit: head, changed: true };
  const r = run("context", cfg, "mx-01");
  assert.deepEqual(r.code, code);
  assert.equal(r.appEvidence.status, "none");
  assert.deepEqual(run("search", cfg, "mute").code, code);
  assert.deepEqual(run("query", cfg, "get_project_context").code, code);
  p.git("checkout", "-q", "--", "app");
  p.git("checkout", "-q", "feat/next");
  assert.equal(run("context", cfg, "mx-01").appEvidence.status, "code");
});

test("without an app to read, agents get the saved report and still the commit", () => {
  const p = repository();
  const cfg = path.join("feature-map", "config.json");
  p.edit((c) => delete c.import.app);
  p.put("feature-map/log/app.json", {
    byFeature: { "mx-01": { state: "code", auto: "code" } },
  });
  const r = JSON.parse(p.run("context", cfg, "mx-01", "--json"));
  assert.equal(r.appEvidence.status, "code");
  assert.equal(r.code.commit, p.git("rev-parse", "HEAD").trim());
});

test("a saved report of the documents is not told beside a commit it was not read at", () => {
  const p = repository();
  const cfg = path.join("feature-map", "config.json");
  const told = () => JSON.parse(p.run("context", cfg, "mx-01", "--json"));
  p.put("feature-map/log/evidence.json", {
    byFeature: { "mx-01": { docs: [{ path: "old.md", line: 1, text: "x" }] } },
  });
  p.edit((c) => (c.import.evidence = false));
  assert.ok(told().code.commit);
  assert.doesNotMatch(JSON.stringify(told()), /old\.md/, "turned off");
  p.edit((c) => delete c.import.evidence);
  fs.rmSync(path.join(p.root, ".feature-map.json"));
  assert.ok(told().code.commit);
  assert.doesNotMatch(JSON.stringify(told()), /old\.md/, "no root to read");
});

test("an answer holds for agents only if the code it cites is the same here", () => {
  const p = repository();
  const cfg = path.join("feature-map", "config.json");
  const evidence = () =>
    JSON.parse(p.run("context", cfg, "mx-01", "--json")).appEvidence;
  p.edit((c) => (c.import.app.ref = "feat/next"));
  p.run(
    ...["app", cfg, "--verdict", "mx-01", "--state", "partial"],
    ...["--files", "app/src/Mixer.tsx:1", "--ref", "feat/next"],
  );
  const other = 'about feat/next, not the code here: it said "partial"';
  assert.equal(evidence().verdictNote, other);
  // Named by the place it cites, when the map does not read that branch.
  p.edit((c) => delete c.import.app.ref);
  p.run(
    ...["app", cfg, "--verdict", "mx-01", "--state", "partial"],
    ...["--files", "feat/next:app/src/Mixer.tsx:1"],
  );
  assert.equal(evidence().verdictNote, other);
  // Named by its commit, when nothing says which branch it was.
  const commit = p.git("rev-parse", "feat/next").slice(0, 7);
  p.run(
    ...["app", cfg, "--verdict", "mx-01", "--state", "partial"],
    ...["--files", "app/src/Mixer.tsx:1", "--ref", "feat/next"],
  );
  assert.equal(evidence().verdictNote, other.replace("feat/next", commit));
  p.git("checkout", "-q", "feat/next");
  assert.equal(evidence().status, "partial");
});

test("the documents and code agents are told about are this checkout's, like the commit named", () => {
  const p = repository();
  const cfg = path.join("feature-map", "config.json");
  p.git("checkout", "-q", "feat/next");
  p.put("docs/next.md", "MX-01 as the branch has it\n");
  p.put("app/src/next.ts", "// MX-01\n");
  p.commit("documents of the branch");
  p.git("checkout", "-q", "main");
  p.put("docs/main.md", "MX-01 as this checkout has it\n");
  p.put("app/src/main.ts", "// MX-01\n");
  p.edit((c) => (c.import.app.ref = "feat/next"));
  p.run("evidence", cfg); // the saved report, about the published map
  for (const args of [
    ["context", cfg, "mx-01"],
    ["evidence", cfg, "--feature", "mx-01"],
  ]) {
    const said = p.run(...args, "--json");
    assert.match(said, /docs\/main\.md/, args[0]);
    assert.match(said, /app\/src\/main\.ts/, args[0]);
    assert.doesNotMatch(said, /next\.(md|ts)/, args[0]);
  }
  assert.match(p.run("evidence", cfg), /read at feat\/next/);
});

test("agents hear that the map's branch is not in this clone, beside an answer that was read there", () => {
  const p = repository();
  const cfg = path.join("feature-map", "config.json");
  const note = () =>
    JSON.parse(p.run("context", cfg, "mx-01", "--json")).appEvidence
      .verdictNote;
  const record = (/** @type {string[]} */ ...more) =>
    p.run(
      ...["app", cfg, "--verdict", "mx-01", "--state", "partial"],
      ...["--files", "app/src/Mixer.tsx:1", ...more],
    );
  p.edit((c) => (c.import.app.ref = "feat/next"));
  record("--ref", "feat/next");
  assert.doesNotMatch(note(), /not in this clone/);
  p.git("branch", "-qD", "feat/next");
  const told =
    /^out of date \(.*\): it said "partial"; it was read in other code, and feat\/next, which the map is made from, is not in this clone \(fetch it first\?\)$/;
  assert.match(note(), told);
  record("--note", "bow only");
  p.put("app/src/Mixer.tsx", "// other\n");
  assert.match(note(), /: bow only$/, "this one was read here");
});
