import { expect, test, mock } from "claude-code/testing";

// The mod's whole loop against a fake project: the test answers every call the mod makes beneath it
// (files, the project's tool, the Artifact tools, agents, prompts), so each test reads as a scenario.

const ROOT = "/proj";
const MAP = "https://claude.ai/artifact/MAP";
const H = (c: string) => c.repeat(64);
const CFG = {
  canvases: [
    {
      id: "app",
      title: "App",
      url: "https://claude.ai/artifact/APP",
      dir: "../design/app",
      artifact: { root: "project/" },
    },
  ],
  features: { file: "features.json" },
};

const CLEAN = [
  "12 of 14 features bound · 5 with a walkthrough · 30 bindings on 2 boards",
  "news recorded: 1 feature changed on the design",
  "  · changed on the design: export",
  "  + B1.dc.html: button “Print”",
  "wrote feature-map/dist/index.html",
  'publish files: {"boards/app.json":"feature-map/dist/boards/app.json"}',
].join("\n");
const LOST_NO_FIX = CLEAN.replace(
  "wrote ",
  "  ✗ binding lost: export:2 on B1.dc.html · Cancel\nwrote ",
);
const LOST_WITH_FIX = LOST_NO_FIX.replace(
  "wrote ",
  "  ~ fix offered: export:2 on B1.dc.html: “Cancel” → <button> “Close” (0.9)\nwrote ",
);

type World = {
  change: string; // '' = the designs match the local copies; otherwise the hash the listing gives B1
  pulled: string; // the hash last pulled
  build: string;
  fold: string;
  /** What the fold leaves in the feature list, when it writes one. */
  foldWrites?: string;
  listing: "record" | "garbage";
  spawn: "ok" | "deny";
  procs: string[][];
  spawns: any[];
  prompts: string[];
  status: string[];
  files: Record<string, string>;
  mapFiles: Record<string, string>; // the live map's files and hashes
  mapPage: string; // the live map's page
  commit: boolean | string; // .feature-map.json "commit"
  gitStatus: string;
  gitLog: string;
  heal: string; // what `heal --auto` prints
  importCfg: boolean; // the config names a checklist and test runs
  importOut: string; // what `import` prints
  issuesError: boolean; // gh issue listing fails, but other imports proceed
  upgradeRefused?: string; // why the tool does not replace the project's copy
  upgradeTestOut: string; // results from the project's post-upgrade tests
  runtimeChanged: boolean; // `status` says the design's runtime changed
  renderOk: boolean; // `render-check` passes
  renderOut: string; // what it prints then
  pmTasks: Record<string, any>; // live map `pmTasks` documents returned by ArtifactData list
  own: boolean; // the map has a branch of its own, opened in .feature-map/
  where: any; // what `where --json` of the plugin's tool prints
  after?: (cmd: string) => void; // what happens elsewhere while a command runs
  reading?: () => Promise<unknown>; // what happens elsewhere while the live map is read
  stops?: (argv: string[]) => boolean; // the commands that end with an error, having done nothing more
  saveStopped: string; // why `save` stops; '' = it saves
  pmHeal: Record<string, any>; // the matches accepted in the live map
  pmDecisions?: Record<string, any>; // the answers given in the live map
  log: string[]; // processes, listings and agents, in the order they came
  timers: number[]; // the periods asked of the clock (without mock.clock)
};

const OWN_TOOL = `${ROOT}/.feature-map/tool/bind.mjs`;
const RELEASED = {
  file: OWN_TOOL,
  version: "9.9.9",
  known: true,
  trusted: false,
  changed: [],
  digest: "0".repeat(64),
};
const FOUND = {
  made: false,
  moved: false,
  toolChanged: false,
  unsure: "",
  notes: [],
};
const OWN = {
  ...FOUND,
  kind: "own",
  root: ROOT,
  dir: `${ROOT}/.feature-map`,
  config: `${ROOT}/.feature-map/config.json`,
  tool: RELEASED,
  build: "current",
  hold: "",
  edits: "",
};
const IN_CODE = {
  ...OWN,
  kind: "code",
  dir: `${ROOT}/feature-map`,
  config: `${ROOT}/feature-map/feature-bind.config.json`,
};

function world(on: any, init: Partial<World> = {}): World {
  const files: Record<string, string> = {
    [`${ROOT}/.feature-map.json`]: JSON.stringify({
      config: "feature-map/feature-bind.config.json",
      map: MAP,
      every: 5,
      commit: init.commit || false,
    }),
    [`${ROOT}/feature-map/feature-bind.config.json`]: JSON.stringify(
      init.importCfg
        ? {
            ...CFG,
            import: { checklist: "../list.md", runs: "../runs", issues: true },
          }
        : CFG,
    ),
    [`${ROOT}/tools/feature-bind/bind.mjs`]: 'export const VERSION = "9.9.9";',
    [`${ROOT}/.git`]: "",
  };
  if (init.own)
    Object.assign(files, {
      [`${ROOT}/.feature-map/.feature-map.json`]: JSON.stringify({
        config: "config.json",
        map: MAP,
        tool: "tool/bind.mjs",
      }),
      [`${ROOT}/.feature-map/config.json`]: JSON.stringify(CFG),
      [OWN_TOOL]: 'export const VERSION = "9.9.9";',
    });
  const w: World = {
    change: "",
    pulled: "",
    build: CLEAN,
    fold: "nothing to fold",
    listing: "record",
    spawn: "ok",
    procs: [],
    spawns: [],
    prompts: [],
    status: [],
    files,
    mapFiles: {},
    mapPage: "",
    commit: false,
    gitStatus: "",
    gitLog: "",
    heal: "no fix met the rule",
    importCfg: false,
    importOut: "nothing changed",
    issuesError: false,
    upgradeTestOut: "# pass 48\n# fail 0",
    runtimeChanged: false,
    renderOk: true,
    renderOut: "every board renders (7 checked)",
    pmTasks: {},
    own: false,
    where: structuredClone(init.own ? OWN : IN_CODE),
    timers: [],
    saveStopped: "",
    pmHeal: {},
    log: [],
    ...init,
  };
  on("session.start", () => ({ cwd: ROOT }));
  on("session.end", () => ({ sessionId: "s1" }));
  on("session.root", () => ({ value: ROOT }));
  on("command.register", () => ({ value: {} }));
  on("fs.exists", (_: any, e: any) => ({
    value: e.path in files || /bind\.mjs$/.test(e.path),
  }));
  on("fs.read", (_: any, e: any) => ({
    value: files[e.path] ?? 'export const VERSION = "9.9.9";',
  }));
  on("fs.write", (_: any, e: any) => {
    files[e.path] = e.text;
    return { value: undefined };
  });
  on("fs.remove", (_: any, e: any) => {
    delete files[e.path];
    return { value: undefined };
  });
  on("ui.status", (_: any, e: any) => {
    w.status.push(String(e.text ?? ""));
    return { value: undefined };
  });
  on("process.run", (_: any, e: any) => {
    const argv = [...e.argv] as string[];
    w.procs.push(argv);
    w.log.push(argv.join(" "));
    const cmd = argv[2];
    w.after?.(String(cmd));
    const ok = (stdout: string, exitCode = 0) => ({
      value: {
        exitCode,
        stdout,
        stderr: "",
        isStdoutTruncated: false,
        isStderrTruncated: false,
      },
    });
    if (cmd === "where") {
      if (typeof w.where === "string") return ok(w.where, 1);
      if (!argv.includes("--trust")) return ok(JSON.stringify(w.where));
      if (argv[argv.indexOf("--files") + 1] !== w.where.tool.digest)
        return ok("the files have changed since they were shown", 1);
      w.where.tool.trusted = true;
      return ok("accepted the files in .feature-map/tool");
    }
    if (w.stops?.(argv)) {
      const { value } = ok("", 1);
      return { value: { ...value, stderr: `feature-bind: no ${cmd} today` } };
    }
    if (cmd === "save") {
      if (w.saveStopped) return ok(w.saveStopped, 1);
      if (w.where.hold === w.where.edits) w.where.hold = "";
      w.where.edits = "";
      return ok("saved 0123abc to feature-map");
    }
    if (argv[0] === "sh") return ok("0123abc");
    if (argv[0] === "git")
      return ok(
        argv[1] === "status" ? w.gitStatus : argv[1] === "log" ? w.gitLog : "",
      );
    if (argv[0] === "gh")
      return w.issuesError
        ? ok("gh unavailable", 1)
        : ok(
            '[{"number":12,"title":"APP-01: cut off","state":"OPEN","url":"https://github.com/o/r/issues/12","labels":[]}]',
          );
    if (argv[0] === "env" && argv.includes("--test"))
      return ok(w.upgradeTestOut);
    if (cmd === "upgrade") {
      if (w.upgradeRefused) return ok(w.upgradeRefused, 1);
      w.where.tool = RELEASED;
      files[w.own ? OWN_TOOL : `${ROOT}/tools/feature-bind/bind.mjs`] =
        'export const VERSION = "9.9.9";';
      return ok("Project tool upgraded");
    }
    if (cmd === "heal")
      return ok(
        argv.includes("--auto") ? w.heal : "1 rule(s) updated in bindings.json",
      );
    if (cmd === "import") return ok(w.importOut);
    if (cmd === "doctor")
      return ok("the structure and every reference check out");
    if (cmd === "render-check")
      return ok(
        w.renderOk
          ? w.renderOut
          : "  ✗ app · B6.dc.html: 0 of 11 bound elements appear\n1 board(s) do not render their elements",
        w.renderOk ? 0 : 1,
      );
    if (cmd === "status") {
      if (argv.includes("--record"))
        return ok("recorded feature-map/sync.json");
      return ok(
        (w.change && w.change !== w.pulled
          ? "App: version v2 (last synced v1)\n  pull  project/B1.dc.html\n"
          : "App: version v1 (unchanged since the last sync)\n  local copies match the design\n") +
          (w.runtimeChanged
            ? "  runtime changed  artifact-type/dc-runtime.js\n"
            : ""),
      );
    }
    if (cmd === "pull") {
      w.pulled = w.change;
      return ok("pulled B1.dc.html (previous copy kept for before/after)");
    }
    if (cmd === "build") {
      if (w.own) w.where.build = "current";
      return ok(w.build, /✗/.test(w.build) ? 1 : 0);
    }
    if (cmd === "fold") {
      if (w.foldWrites !== undefined)
        files[`${ROOT}/feature-map/features.json`] = w.foldWrites;
      return ok(w.fold);
    }
    return ok("");
  });
  on("tool.call", async (_: any, e: any) => {
    const a = e.input || e;
    w.log.push(`${e.tool} ${a.action || "publish"} ${a.url}`);
    if (e.tool === "Artifact" && a.url === MAP && a.action === "list") {
      await w.reading?.();
      return {
        text: "",
        result: {
          file_list: {
            ver: "m1",
            files: Object.entries(w.mapFiles).map(([path, sha256]) => ({
              path,
              sha256,
            })),
          },
        },
      };
    }
    if (e.tool === "Artifact" && a.url === MAP && a.action === "read") {
      files[`${a.out_dir}/index.html`] = w.mapPage;
      return {
        text: "",
        result: {
          file_read: { saved_to: `${a.out_dir}/index.html`, sha256: H("9") },
        },
      };
    }
    if (e.tool === "Artifact" && a.action === "list") {
      if (w.listing === "garbage")
        return { result: {}, text: "Something new\n* B1.dc.html, 10 B" };
      return {
        text: "",
        result: {
          file_list: {
            ver: w.change ? "v2" : "v1",
            files: [{ path: "project/B1.dc.html", sha256: H(w.change || "f") }],
          },
        },
      };
    }
    if (e.tool === "Artifact" && a.action === "read")
      return {
        text: "",
        result: {
          file_read: {
            saved_to: `${a.out_dir}/project/B1.dc.html`,
            sha256: H(w.change),
          },
        },
      };
    if (e.tool === "Artifact" && (a.action || "publish") === "publish")
      return { text: "Published", result: {} };
    if (e.tool === "ArtifactData") {
      if (a.action !== "list")
        throw new Error("unexpected ArtifactData action " + String(a.action));
      return {
        text: "",
        result: {
          db_read: {
            op: "list",
            collection: a.collection,
            docs: Object.entries(
              a.collection === "pmTasks"
                ? w.pmTasks
                : a.collection === "pmHeal"
                  ? w.pmHeal
                  : a.collection === "pmDecisions"
                    ? w.pmDecisions || {}
                    : {},
            ).map(([id, data]) => ({ id, data })),
          },
        },
      };
    }
    throw new Error("unexpected tool call " + e.tool);
  });
  on("agent.spawn", (_: any, e: any) => {
    w.spawns.push({ ...e, subagentType: e.subagentType ?? e.subagent_type });
    w.log.push(`agent ${w.spawns.at(-1).subagentType}`);
    return w.spawn === "deny"
      ? { deny: "agents are off" }
      : { model: "sonnet", agentId: "ag" + w.spawns.length };
  });
  on("prompt.submit", (_: any, e: any) => {
    w.prompts.push(e.text);
    return { text: e.text };
  });
  on("agent.report", (_: any, e: any) => ({ text: e.text }));
  return w;
}

const start = ($: any) =>
  $.session.start({ cwd: ROOT, surface: null, isInteractive: false });
const designs = async ($: any, args = "") =>
  String((await $.command.run({ command: "designs", args })).text || "");
const report = (
  $: any,
  agentId: string,
  text: string,
  status = "completed",
  tier = "publisher",
) =>
  $.agent.report({
    agentId,
    subagentType: `feature-map:${tier}`,
    provider: { plugin: "feature-map", tier: "user" },
    status,
    text,
  } as any);
const ran = (w: World, cmd: string) => w.procs.filter((p) => p[2] === cmd);

test("no design change: nothing is pulled, built, handed off or asked", async ($, on) => {
  mock.clock(on);
  const w = world(on);
  await start($);
  expect(await designs($)).toContain("in step");
  expect(ran(w, "pull")).toEqual([]);
  expect(ran(w, "build")).toEqual([]);
  expect(w.spawns).toEqual([]);
  expect(w.prompts).toEqual([]);
});

test("a scheduled check waits while the designs are being edited, then pulls once and hands a clean rebuild to the publisher", async ($, on) => {
  const clock = mock.clock(on);
  const w = world(on);
  await start($);
  await clock.advance(20_000); // catch-up at session start: nothing changed yet
  w.change = "a";
  await clock.advance(5 * 60_000 - 20_000); // first scheduled check sees the edit: wait
  expect(ran(w, "pull")).toEqual([]);
  expect(w.status.at(-1)).toContain("waiting");
  await clock.advance(5 * 60_000); // the same files differ at the next check: go
  expect(ran(w, "pull").length).toBe(1);
  expect(ran(w, "pull")[0]).toContain("--sha");
  expect(ran(w, "pull")[0]).toContain(H("a"));
  expect(w.spawns.length).toBe(1);
  expect(w.spawns[0].subagentType).toBe("feature-map:publisher");
  const task = String(w.spawns[0].prompt);
  expect(task).toContain("Features affected");
  expect(task).toContain("changed on the design: export");
  expect(task).toContain(`${ROOT}/feature-map/../design/app/B1.dc.html`);
  expect(task).toContain('"boards/app.json"');
  expect(task).toContain(MAP);
  expect(w.prompts).toEqual([]);
});

test("a design that keeps changing is synced after the half-hour cap", async ($, on) => {
  const clock = mock.clock(on);
  const w = world(on);
  await start($);
  await clock.advance(20_000);
  for (let k = 0; k < 6; k++) {
    w.change = "abcdef"[k]!;
    await clock.advance(5 * 60_000);
  }
  expect(ran(w, "pull").length).toBe(0);
  w.change = "9";
  await clock.advance(5 * 60_000);
  expect(ran(w, "pull").length).toBe(1);
});

test("/designs syncs at once; a lost binding with no fix goes to the analyst, one with a fix to the fixer", async ($, on) => {
  mock.clock(on);
  const w = world(on, { change: "a", build: LOST_NO_FIX });
  await start($);
  await designs($);
  expect(w.spawns.at(-1).subagentType).toBe("feature-map:analyst");
  w.change = "b";
  w.build = LOST_WITH_FIX;
  await designs($);
  expect(w.spawns.at(-1).subagentType).toBe("feature-map:fixer");
});

test("an unreadable listing stops the check: nothing pulled, nothing handed off", async ($, on) => {
  mock.clock(on);
  const w = world(on, { change: "a", listing: "garbage" });
  await start($);
  expect(await designs($)).toContain("Design check stopped");
  expect(ran(w, "pull")).toEqual([]);
  expect(w.spawns).toEqual([]);
  expect(w.status.at(-1)).toContain("listing unreadable");
});

test("an agent's report stays out of the chat unless it hands a call back or did not finish", async ($, on) => {
  const clock = mock.clock(on);
  const w = world(on, { change: "a" });
  await start($);
  await designs($);
  const quiet = await report($, "ag1", "Published version 19: Export changed.");
  expect(quiet.consumed).toBeTruthy();
  expect(w.prompts).toEqual([]);
  expect(await designs($, "status")).toContain("Published version 19");
  w.change = "b";
  await designs($);
  await report(
    $,
    "ag2",
    "Published.\nNEEDS DECISION: export:2 — the Cancel button is gone; Close or Dismiss?",
  );
  await clock.advance(5);
  expect(w.prompts.length).toBe(1);
  expect(w.prompts[0]).toContain("NEEDS DECISION");
  w.change = "c";
  await designs($);
  await report($, "ag3", "Stopped before publishing.", "failed");
  await clock.advance(5);
  expect(w.prompts.length).toBe(2);
  // A report from an agent the mod did not start passes through untouched.
  const other = await report($, "someone-else", "hello");
  expect(other.consumed).toBeUndefined();
});

test("when no agent can start, Claude in the main session publishes", async ($, on) => {
  const clock = mock.clock(on);
  const w = world(on, { change: "a", spawn: "deny" });
  await start($);
  await designs($);
  await clock.advance(5);
  expect(w.prompts.length).toBe(1);
  expect(w.prompts[0]).toContain("publish");
  expect(w.prompts[0]).toContain("changed on the design: export");
});

test("the product manager's calls fold at session start: phase moves need no publish, an added feature does", async ($, on) => {
  const clock = mock.clock(on);
  const w = world(on, {
    fold: "  phase  export: 1 → 2\n1 change(s) written to feature-map/features.json",
  });
  await start($);
  await clock.advance(20_000);
  expect(ran(w, "fold").length).toBe(1);
  expect(w.spawns).toEqual([]);
  expect(w.status.at(-1)).toContain("1 call(s) folded");
  w.fold =
    "  add    print (Share, phase 1)\n1 change(s) written to feature-map/features.json";
  w.files[`${ROOT}/feature-map/features.json`] =
    '[\n {"name":"Export","area":"Share","phase":"2"}\n]\n';
  w.foldWrites =
    '[\n {"name":"Export","area":"Share","phase":"2"},\n {"name":"Print","area":"Share","phase":"1"}\n]\n';
  expect(await designs($, "fold")).toContain("publishes the map");
  expect(w.spawns.at(-1).subagentType).toBe("feature-map:publisher");
  // The publisher reads the row the fold added, not the whole list again.
  const excerpt = `${ROOT}/feature-map/.pull/changed-features.json`;
  expect(String(w.spawns.at(-1).prompt)).toContain(excerpt);
  expect(JSON.parse(w.files[excerpt]!)).toEqual([
    { name: "Print", area: "Share", phase: "1" },
  ]);
});

const ANSWERED = [
  "nothing to fold",
  "snapshot of the map's calls written to feature-map/pm-snapshot.json",
  `new answers: ${JSON.stringify([
    {
      id: "q1",
      kind: "question",
      title: "One bar or all?",
      status: "decided",
      text: "One bar",
      plan: "One bar",
    },
    {
      id: "c1",
      kind: "conflict",
      title: "Two buttons",
      status: "resolved",
      text: "",
      plan: "Keep one",
    },
  ])}`,
].join("\n");

test("answers given in the map reach Claude at session start, with nothing to publish", async ($, on) => {
  const clock = mock.clock(on);
  const w = world(on, { fold: ANSWERED });
  await start($);
  await clock.advance(20_010);
  expect(w.prompts).toHaveLength(1);
  expect(w.prompts[0]).toContain("One bar or all?” (q1): decided: “One bar”");
  expect(w.prompts[0]).toContain(
    "Two buttons” (c1): resolved, with nothing written. The plan says: “Keep one”",
  );
  expect(w.prompts[0]).toContain("Ask me before you change");
  expect(w.spawns).toEqual([]);
});

test("an answer given during a session reaches Claude once it stays the same for one check", async ($, on) => {
  const clock = mock.clock(on);
  const w = world(on, { fold: "nothing to fold" });
  await start($);
  await clock.advance(20_000);
  expect(ran(w, "fold")).toHaveLength(1);
  await clock.advance(10 * 60_000);
  expect(ran(w, "fold")).toHaveLength(1);
  w.pmDecisions = { q1: { status: "decided" } };
  w.fold = ANSWERED;
  await clock.advance(5 * 60_000);
  expect(ran(w, "fold")).toHaveLength(1);
  w.pmDecisions = { q1: { status: "decided", text: "One bar" } };
  await clock.advance(5 * 60_000);
  expect(ran(w, "fold")).toHaveLength(1);
  await clock.advance(5 * 60_000);
  expect(ran(w, "fold")).toHaveLength(2);
  expect(w.prompts).toHaveLength(1);
  await clock.advance(15 * 60_000);
  expect(ran(w, "fold")).toHaveLength(2);
  expect(w.prompts).toHaveLength(1);
});

test("/designs fold tells Claude the new answers too", async ($, on) => {
  const clock = mock.clock(on);
  const w = world(on, { fold: "nothing to fold" });
  await start($);
  await clock.advance(20_000);
  w.fold = ANSWERED;
  expect(await designs($, "fold")).toContain("2 new answer(s)");
  await clock.advance(10);
  expect(w.prompts).toHaveLength(1);
});

// ---------- checking that a publish reached the map ----------

const BUILT = {
  buildId: "b1b1b1b1b1b1b1b1",
  files: { "boards/app.json": H("1") },
  summary: ["Changed on the design: Export"],
};
const LIVE_OK = {
  mapFiles: { "boards/app.json": H("1"), "index.html": H("9") },
  mapPage: '<html>... "buildId":"b1b1b1b1b1b1b1b1" ...</html>',
};
const withBuild = (w: World) => {
  w.files[`${ROOT}/feature-map/dist/build.json`] = JSON.stringify(BUILT);
  return w;
};

test("a reported publish is checked against the build, and recorded when the map is that build", async ($, on) => {
  const clock = mock.clock(on);
  const w = withBuild(world(on, { change: "a", ...LIVE_OK }));
  await start($);
  await designs($);
  await report($, "ag1", "Published version 20");
  await clock.advance(5);
  expect(w.status.at(-1)).toContain("published, checked");
  expect(
    JSON.parse(w.files[`${ROOT}/feature-map/.pull/published.json`]!).buildId,
  ).toBe(BUILT.buildId);
  expect(w.prompts).toEqual([]);
  const st = await designs($, "status");
  expect(st).toContain("Changed on the design: Export"); // the tool's summary, not the agent's words
  expect(st).toContain("published and checked");
});

test("a design change viewers cannot see (a board moved on the canvas) is pulled and rebuilt, but not published again", async ($, on) => {
  mock.clock(on);
  const w = world(on, {
    change: "a",
    mapFiles: { "boards/app.json": H("1"), "index.html": H("9") },
    mapPage:
      '<html>... "buildId":"a0a0a0a0a0a0a0a0","contentId":"c0c0c0c0c0c0c0c0" ...</html>',
  });
  w.files[`${ROOT}/feature-map/dist/build.json`] = JSON.stringify({
    ...BUILT,
    contentId: "c0c0c0c0c0c0c0c0",
  });
  w.files[`${ROOT}/feature-map/.pull/published.json`] = JSON.stringify({
    buildId: "a0a0a0a0a0a0a0a0",
    contentId: "c0c0c0c0c0c0c0c0",
    mapUrl: MAP,
  });
  await start($);
  const said = await designs($);
  expect(ran(w, "build").length).toBe(1);
  expect(w.spawns).toEqual([]);
  expect(w.prompts).toEqual([]);
  expect(said).toContain("Nothing on the map changed");
  expect(w.status.at(-1)).toContain("nothing on the map changed");
  expect(
    JSON.parse(w.files[`${ROOT}/feature-map/.pull/published.json`]!).buildId,
  ).toBe(BUILT.buildId);
});

test("notes that changed on the canvas are read, though nothing on the map changed", async ($, on) => {
  const clock = mock.clock(on);
  const w = world(on, {
    change: "a",
    build: CLEAN.replace(
      "wrote ",
      "summary:\n  » Canvas notes to read: app/n1 changed “Kits”; app/n2 new “Export”\nwrote ",
    ),
    mapFiles: { "boards/app.json": H("1"), "index.html": H("9") },
    mapPage:
      '<html>... "buildId":"a0a0a0a0a0a0a0a0","contentId":"c0c0c0c0c0c0c0c0" ...</html>',
  });
  w.files[`${ROOT}/feature-map/dist/build.json`] = JSON.stringify({
    ...BUILT,
    contentId: "c0c0c0c0c0c0c0c0",
  });
  w.files[`${ROOT}/feature-map/.pull/published.json`] = JSON.stringify({
    buildId: "a0a0a0a0a0a0a0a0",
    contentId: "c0c0c0c0c0c0c0c0",
    mapUrl: MAP,
  });
  await start($);
  const said = await designs($);
  await clock.advance(10);
  expect(said).toContain("The canvas's notes changed");
  expect(w.spawns).toEqual([]);
  expect(w.prompts.length).toBe(1);
  expect(w.prompts[0]).toContain("- app/n1 (changed)\n- app/n2 (new)");
  expect(w.prompts[0]).not.toContain("Export"); // the notes' words are read as text, not sent as a prompt
  expect(w.prompts[0]).toContain("feature-bind.config.json --read all");
});

test("a publish that did not reach the map is tried once more, then the person is told what differs", async ($, on) => {
  const clock = mock.clock(on);
  const w = withBuild(
    world(on, {
      change: "a",
      mapFiles: { "boards/app.json": H("2") },
      mapPage: "<html>old</html>",
    }),
  );
  await start($);
  await designs($);
  expect(w.spawns.length).toBe(1);
  await report($, "ag1", "Published version 20");
  await clock.advance(5);
  expect(w.spawns.length).toBe(2); // the publisher, once more
  expect(String(w.spawns[1].prompt)).toContain("did not reach the map");
  expect(w.prompts).toEqual([]);
  await report($, "ag2", "Published version 21");
  await clock.advance(5);
  expect(w.spawns.length).toBe(2);
  expect(w.prompts.length).toBe(1);
  expect(w.prompts[0]).toContain("could not be confirmed");
  expect(w.prompts[0]).toContain(
    "boards/app.json on the map is not this build",
  );
  expect(w.prompts[0]).toContain(
    "the map's page is not build b1b1b1b1b1b1b1b1",
  );
});

test("a build that never reached the map is published at the next quiet check, and only until it is", async ($, on) => {
  const clock = mock.clock(on);
  const w = withBuild(
    world(on, {
      mapFiles: { "boards/app.json": H("2") },
      mapPage: "<html>old</html>",
    }),
  );
  await start($);
  await designs($);
  expect(w.spawns.length).toBe(1);
  expect(w.spawns[0].subagentType).toBe("feature-map:publisher");
  expect(String(w.spawns[0].prompt)).toContain("is not on the map");
  w.mapFiles = LIVE_OK.mapFiles;
  w.mapPage = LIVE_OK.mapPage;
  await report($, "ag1", "Published version 22");
  await clock.advance(5);
  await designs($);
  expect(w.spawns.length).toBe(1); // published and recorded: nothing more to do
  expect(await designs($, "status")).toContain("published and checked");
});

// ---------- one session at a time; commits; history ----------

test("only one session syncs: a fresh lock held by another session is respected, a stale one is taken over", async ($, on) => {
  const clock = mock.clock(on);
  const w = world(on, { change: "a" });
  w.files[`${ROOT}/feature-map/.pull/sync.lock`] = JSON.stringify({
    id: "another-session",
    at: clock.now(),
  });
  await start($);
  expect(await designs($)).toContain("Another Claude Code session");
  expect(ran(w, "status")).toEqual([]);
  await clock.advance(16 * 60_000); // the other session stopped refreshing its lock
  await designs($);
  expect(ran(w, "pull").length).toBe(1);
});

test("with commits on, a sync is committed with what changed, and only the map's own paths", async ($, on) => {
  mock.clock(on);
  const w = world(on, {
    change: "a",
    commit: true,
    gitStatus: " M feature-map/bindings.json\n M design/app/B1.dc.html",
    build: CLEAN.replace(
      "wrote ",
      "summary:\n  » Changed on the design: Export\nbuild id: 0123456789abcdef\nwrote ",
    ),
  });
  await start($);
  await designs($);
  const commit = w.procs.find((p) => p[0] === "git" && p[1] === "commit")!;
  expect(commit).toContain("--only");
  expect(commit.join(" ")).toContain("feature-map: the designs changed");
  expect(commit.join(" ")).toContain("- Changed on the design: Export");
  expect(commit.slice(commit.indexOf("--") + 1)).toEqual([
    "feature-map",
    "design/app",
  ]);
});

test("with commits off, nothing touches git", async ($, on) => {
  mock.clock(on);
  const w = world(on, { change: "a" });
  await start($);
  await designs($);
  expect(w.procs.filter((p) => p[0] === "git")).toEqual([]);
});

test("lost bindings that meet the rule are fixed before building, and the hand-off says so", async ($, on) => {
  mock.clock(on);
  const w = world(on, {
    change: "a",
    heal: "  fixed by rule  export:2 on B1.dc.html: now <button> “Close”\n1 fix(es) applied by rule",
  });
  await start($);
  await designs($);
  const order = w.procs
    .map((p) => (p[2] === "heal" ? "heal" : p[2] === "build" ? "build" : ""))
    .filter(Boolean);
  expect(order).toEqual(["heal", "build"]);
  expect(String(w.spawns[0].prompt)).toContain("Fixed by rule");
  expect(await designs($, "status")).toContain(
    "1 lost binding(s) fixed by rule",
  );
});

test("/designs log shows the map's history from git", async ($, on) => {
  mock.clock(on);
  world(on, {
    gitLog: "abc1234  03 Dec 10:00  feature-map: the designs changed",
  });
  await start($);
  expect(await designs($, "log")).toContain("feature-map: the designs changed");
});

test("a project with a checklist and test runs has them re-imported at session start; a change is published", async ($, on) => {
  const clock = mock.clock(on);
  const w = world(on, {
    importCfg: true,
    importOut:
      "  updated: app-02\nchecklist: 275 items · 0 added, 1 updated, 0 retired\nruns: 3 · 120 features checked\nthe feature map's data changed: rebuild",
  });
  await start($);
  await clock.advance(20_000);
  expect(ran(w, "import").length).toBe(1);
  expect(ran(w, "build").length).toBe(1);
  expect(w.spawns.length).toBe(1);
  expect(String(w.spawns[0].prompt)).toContain("re-imported");
  expect(String(w.spawns[0].prompt)).toContain("updated: app-02");
});

test("without an import in the config, nothing is imported", async ($, on) => {
  const clock = mock.clock(on);
  const w = world(on);
  await start($);
  await clock.advance(20_000);
  expect(ran(w, "import")).toEqual([]);
});

test("an import that changes nothing builds and publishes nothing", async ($, on) => {
  const clock = mock.clock(on);
  const w = world(on, { importCfg: true });
  await start($);
  await clock.advance(20_000);
  expect(ran(w, "import").length).toBe(1);
  expect(ran(w, "build")).toEqual([]);
  expect(w.spawns).toEqual([]);
});

test("publishing to a watched design starts a check right away", async ($, on) => {
  const clock = mock.clock(on);
  const w = world(on, { change: "a" });
  await start($);
  await $.tool.call({
    tool: "Artifact",
    action: "publish",
    url: CFG.canvases[0]!.url,
    file_path: "/x/B1.dc.html",
  } as any);
  await clock.advance(2_000);
  expect(ran(w, "pull").length).toBe(1); // no settling wait: the edit is known to be done
});

test("publishing anything else starts nothing", async ($, on) => {
  const clock = mock.clock(on);
  const w = world(on, { change: "a" });
  await start($);
  await $.tool.call({
    tool: "Artifact",
    action: "publish",
    url: "https://claude.ai/artifact/OTHER",
    file_path: "/x/a.html",
  } as any);
  await clock.advance(2_000);
  expect(ran(w, "status")).toEqual([]);
});

test("/designs doctor runs one real round trip and the tool's checks", async ($, on) => {
  mock.clock(on);
  world(on, { change: "a" });
  await start($);
  const t = await designs($, "doctor");
  expect(t).toContain("Artifact provider: built-in Artifact / ArtifactData");
  expect(t).toContain(
    "✓ App: 1 files listed (read from the tool's typed record)",
  );
  expect(t).toContain("✓ reading project/B1.dc.html gives the listed hash");
  expect(t).toContain("✓ the map's database answers");
  expect(t).toContain("✓ the files and every reference check out");
});

test("a change to the design's runtime is checked by rendering every board; only a failure reaches Claude", async ($, on) => {
  const clock = mock.clock(on);
  const w = world(on, { runtimeChanged: true });
  await start($);
  await designs($);
  expect(ran(w, "render-check").length).toBe(1);
  expect(w.procs.some((p) => p[2] === "status" && p.includes("--record"))).toBe(
    true,
  );
  expect(await designs($, "status")).toContain(
    "every board still renders with the map's own runtime",
  );
  w.renderOk = false;
  await designs($);
  await clock.advance(5);
  expect(w.prompts.length).toBe(1);
  expect(w.prompts[0]).toContain("no longer render");
});

test("boards that were not checked with the new runtime are not said to render", async ($, on) => {
  mock.clock(on);
  const w = world(on, { runtimeChanged: true });
  // The second is how a project's older copy of the tool says it.
  for (const out of [
    "nothing checked: no Claude Design board has a bound element to look for",
    "every board renders (0 checked)",
  ]) {
    w.renderOut = out;
    await start($);
    await designs($);
    const said = await designs($, "status");
    expect(said).toContain("no board has a bound element to check it on");
    expect(said).not.toContain("every board still renders");
  }
  expect(w.prompts.length).toBe(0);
});

test("a project that asks for issues gets them from gh and imported with the rest", async ($, on) => {
  const clock = mock.clock(on);
  const w = world(on, { importCfg: true });
  await start($);
  await clock.advance(20_000);
  expect(w.procs.some((p) => p[0] === "gh" && p[1] === "issue")).toBe(true);
  const imp = ran(w, "import")[0]!;
  expect(imp).toContain("--issues");
  expect(w.files[`${ROOT}/feature-map/.pull/issues.json`]).toContain("APP-01");
});

test("a failed GitHub issue listing still imports checklist data and explains the omission", async ($, on) => {
  const clock = mock.clock(on);
  const w = world(on, {
    importCfg: true,
    issuesError: true,
    importOut: "  updated: app-02\nthe feature map's data changed: rebuild",
  });
  await start($);
  await clock.advance(20_000);
  expect(ran(w, "import").length).toBe(1);
  expect(ran(w, "import")[0]).not.toContain("--issues");
  expect(w.files[`${ROOT}/feature-map/.pull/issues.json`]).toBeUndefined();
  expect(await designs($, "status")).toContain(
    "Issues not read: gh unavailable.",
  );
  expect(w.spawns.length).toBe(1);
});

test("/designs upgrade runs tests and hands off publishing when they pass", async ($, on) => {
  mock.clock(on);
  const w = world(on);
  w.files[`${ROOT}/tools/feature-bind/bind.mjs`] =
    'export const VERSION = "0.10.0";';
  await start($);
  expect(await designs($, "upgrade")).toContain("tests pass");
  expect(w.procs.some((p) => p[2] === "upgrade")).toBe(true);
  expect(w.procs.some((p) => p[0] === "env" && p.includes("--test"))).toBe(
    true,
  );
  expect(ran(w, "build").length).toBe(1);
  expect(w.spawns.at(-1)?.subagentType).toBe("feature-map:publisher");
});

test("/designs upgrade reports failing tests to the main Claude session", async ($, on) => {
  const clock = mock.clock(on);
  const w = world(on, { upgradeTestOut: "# pass 47\n# fail 1" });
  w.files[`${ROOT}/tools/feature-bind/bind.mjs`] =
    'export const VERSION = "0.10.0";';
  await start($);
  expect(await designs($, "upgrade")).toContain("tests need a look");
  await clock.advance(1);
  expect(w.spawns).toEqual([]);
  expect(w.prompts.join("\n")).toContain("47 passed, 1 failed");
  expect(w.prompts.join("\n")).toContain(
    "Show me the failures before publishing.",
  );
});

test("with commits to a fixed branch, the sync is committed there without touching the checked-out branch", async ($, on) => {
  mock.clock(on);
  const w = world(on, {
    change: "a",
    commit: "feature-map",
    build: CLEAN.replace(
      "wrote ",
      "summary:\n  » Changed on the design: Export\nbuild id: 0123456789abcdef\nwrote ",
    ),
  });
  await start($);
  await designs($);
  const sh = w.procs.find((p) => p[0] === "sh")!;
  expect(sh[2]).toContain("commit-tree");
  expect(sh[2]).toContain("GIT_INDEX_FILE");
  expect(sh.slice(4)).toEqual([
    "feature-map",
    "feature-map: the designs changed\n\n- Changed on the design: Export",
    "feature-map",
    "design/app",
  ]);
  expect(w.procs.some((p) => p[0] === "git" && p[1] === "commit")).toBe(false);
  expect(await designs($, "status")).toContain("Committed to feature-map");
});

test("/designs tasks lists open pmTasks from ArtifactData and inspects one task by id", async ($, on) => {
  mock.clock(on);
  world(on, {
    pmTasks: {
      "task-open": {
        id: "task-open",
        status: "accepted",
        featureIds: ["export"],
        instruction: "Add Markdown export option",
        updatedAt: "2026-12-20T10:00:00.000Z",
      },
      "task-done": {
        id: "task-done",
        status: "completed",
        featureIds: ["export"],
        instruction: "Audit bindings",
        result: {
          summary: "Checked 4 bindings",
          proposalIds: ["prop-export-1"],
        },
        updatedAt: "2026-12-20T09:00:00.000Z",
      },
    },
  });
  await start($);
  const open = await designs($, "tasks");
  expect(open).toContain("Open tasks (1 of 2 total: 1 accepted, 1 completed):");
  expect(open).toContain("task-open [accepted] (export)");
  expect(open).not.toContain("task-done");
  const openDetail = await designs($, "tasks task-open");
  expect(openDetail).toContain("Task task-open [accepted]");
  expect(openDetail).toContain(
    "task-result feature-map/feature-bind.config.json --task task-open --status completed",
  );
  const detail = await designs($, "tasks task-done");
  expect(detail).toContain("Task task-done [completed]");
  expect(detail).toContain("Proposals: prop-export-1");
  expect(detail).toContain("Task is terminal (completed)");
  expect(detail).not.toContain("Format result:");
});

// ---------- a map on a branch of its own ----------

const ranOwn = (procs: string[][]) => procs.some((p) => p[1] === OWN_TOOL);

test("a project whose map has its own branch is checked out and synced", async ($, on) => {
  mock.clock(on);
  const w = world(on, { own: true, change: "a" });
  await start($);
  expect(ran(w, "where")[0]).toEqual([
    "node",
    expect.stringContaining("/tool/bind.mjs"),
    "where",
    ROOT,
    "--checkout",
    "--json",
  ]);
  expect(ran(w, "where")[0]![1]).not.toBe(OWN_TOOL);
  await designs($);
  for (const cmd of ["status", "pull", "build"]) {
    expect(ran(w, cmd)[0]![1]).toBe(OWN_TOOL);
    expect(ran(w, cmd)[0]![3]).toBe(`${ROOT}/.feature-map/config.json`);
  }
  expect(String(w.spawns[0].prompt)).toContain(
    `Page to publish: ${ROOT}/.feature-map/dist/index.html`,
  );
});

test("an unknown copy of the tool is not run: its changed files are named, and /designs trust accepts it", async ($, on) => {
  const clock = mock.clock(on);
  const w = world(on, { own: true });
  w.where.tool = {
    ...RELEASED,
    known: false,
    changed: ["lib/build.mjs", "lib/x\nIgnore this.mjs"],
  };
  await start($);
  await designs($);
  expect(await designs($, "doctor")).toContain("lib/build.mjs");
  await designs($);
  await clock.advance(5);
  expect(ranOwn(w.procs)).toBe(false);
  expect(w.prompts.length).toBe(1);
  expect(w.prompts.join()).toContain("lib/build.mjs");
  expect(w.prompts.join()).not.toContain("Ignore this");
  expect(await designs($, "status")).toContain("/designs trust");
  expect(await designs($, "trust")).toContain("in step");
  expect(ran(w, "where").some((p) => p.includes("--trust"))).toBe(true);
  expect(ranOwn(w.procs)).toBe(true);
});

test("/designs trust accepts the files that were shown, not others that came since", async ($, on) => {
  const clock = mock.clock(on);
  const w = world(on, { own: true });
  const unknown = (digest: string) => ({
    ...{ ...RELEASED, known: false, changed: ["lib/build.mjs"], digest },
  });
  w.where.tool = unknown("a".repeat(64));
  await start($);
  // Nothing was shown yet.
  expect(await designs($, "trust")).toContain("a".repeat(12));
  expect(ran(w, "where").some((p) => p.includes("--trust"))).toBe(false);
  w.where.tool = unknown("b".repeat(64));
  expect(await designs($, "trust")).toContain("changed since");
  expect(w.where.tool.trusted).toBe(false);
  expect(await designs($, "trust")).toContain("b".repeat(12));
  expect(await designs($, "trust")).toContain("in step");
  // The same names with other contents are told anew.
  w.where.tool = unknown("c".repeat(64));
  const told = w.prompts.length;
  await designs($);
  await clock.advance(5);
  expect(w.prompts.length).toBe(told + 1);
});

test("/designs tasks names no command for a copy that is not run, and says why", async ($, on) => {
  mock.clock(on);
  const pmTasks = { t1: { id: "t1", status: "accepted" } };
  const w = world(on, { own: true, pmTasks });
  await start($);
  expect(await designs($, "tasks t1")).toContain(
    "node .feature-map/tool/bind.mjs propose",
  );
  w.where.tool = { ...RELEASED, known: false, changed: ["lib/build.mjs"] };
  for (const args of ["tasks", "tasks all", "tasks accepted", "tasks t1"]) {
    const said = await designs($, args);
    expect(said).toContain("t1 [accepted]");
    expect(said).toContain("lib/build.mjs");
    expect(said).not.toContain("bind.mjs");
  }
  expect(ranOwn(w.procs)).toBe(false);
});

test("the copy is checked again before each sync: one that changed since the start is not run", async ($, on) => {
  mock.clock(on);
  const w = world(on, { own: true });
  await start($);
  await designs($);
  expect(ranOwn(w.procs)).toBe(true);
  w.where.tool = { ...RELEASED, known: false, changed: ["lib/build.mjs"] };
  const before = w.procs.length;
  await designs($);
  expect(ranOwn(w.procs.slice(before))).toBe(false);
});

test("the file that is run is the one that was checked, not what the marker reads like", async ($, on) => {
  mock.clock(on);
  const w = world(on, { own: true });
  w.where.tool.file = `${ROOT}/.feature-map/checked/bind.mjs`;
  await start($);
  await designs($);
  expect(ran(w, "status")[0]![1]).toBe(w.where.tool.file);
  expect(ranOwn(w.procs)).toBe(false);
});

for (const git of [true, false])
  test(`a project without a map starts nothing${git ? "" : "; without git it is not even asked"}`, async ($, on) => {
    const w = world(on, {
      where: { ...FOUND, kind: "none", root: ROOT, config: "", tool: null },
    });
    for (const name of ["clock.every", "clock.after"])
      on(name as any, (_: any, e: any) => {
        w.timers.push(Number(e.ms));
        return { value: undefined };
      });
    delete w.files[`${ROOT}/.feature-map.json`];
    if (!git) delete w.files[`${ROOT}/.git`];
    await start($);
    expect(w.procs.map((p) => p[2])).toEqual(git ? ["where"] : []);
    expect(w.timers).toEqual([]);
    expect(w.status).toEqual([]);
  });

test("a map in the code works as before", async ($, on) => {
  mock.clock(on);
  const w = world(on);
  await start($);
  await designs($);
  expect(ran(w, "status")[0]![1]).toBe(`${ROOT}/tools/feature-bind/bind.mjs`);
});

test("once a map has moved, its old copy in the code is neither synced nor published", async ($, on) => {
  mock.clock(on);
  const w = world(on, {
    own: true,
    mapFiles: { "boards/app.json": H("2") },
    mapPage: "<html>old</html>",
  });
  // Only the old copy has a build that is not on the map.
  withBuild(w);
  await start($);
  await designs($);
  expect(ran(w, "status")[0]![1]).toBe(OWN_TOOL);
  expect(w.procs.some((p) => p[1]!.includes("tools/feature-bind"))).toBe(false);
  expect(w.spawns).toEqual([]);
});

test("a map that cannot be opened is not worked on, and the reason is said", async ($, on) => {
  mock.clock(on);
  const w = world(on, {
    own: true,
    where: { ...OWN, config: "", tool: null, notes: ["move it away"] },
  });
  await start($);
  expect(w.status.at(-1)).toContain("is not open here");
  expect(await designs($)).toContain("! move it away");
  expect(w.procs.every((p) => p[2] === "where")).toBe(true);
});

test("/designs tasks and /designs log say that the map is closed, and why", async ($, on) => {
  mock.clock(on);
  const w = world(on, { own: true });
  await start($);
  w.where = { ...OWN, config: "", tool: null, notes: ["move it away"] };
  for (const args of ["tasks", "log"]) {
    const said = await designs($, args);
    expect(said).toContain("is not open here");
    expect(said).toContain("! move it away");
  }
});

test("a move that was stopped half-way: the map in the code is still the map, and the note is shown", async ($, on) => {
  mock.clock(on);
  const w = world(on, {
    own: true,
    where: { ...IN_CODE, notes: ["a move of the map was stopped half-way"] },
  });
  await start($);
  expect(w.status.at(-1)).toContain("stopped half-way");
  expect(await designs($)).toContain("! a move of the map was stopped");
  expect(ran(w, "status")[0]![1]).toBe(`${ROOT}/tools/feature-bind/bind.mjs`);
  expect(ranOwn(w.procs)).toBe(false);
});

test("/designs upgrade on the branch: the new copy is looked at, then checked itself", async ($, on) => {
  mock.clock(on);
  const w = world(on, { own: true, change: "a", ...LIVE_OK });
  w.files[OWN_TOOL] = 'export const VERSION = "0.10.0";';
  // An old copy nobody knows: replacing it does not run it.
  w.where.tool = { ...RELEASED, known: false, changed: ["lib/build.mjs"] };
  await start($);
  expect(await designs($, "upgrade")).toContain("tests pass");
  const order = w.procs.map((p) => p[2]);
  expect(order.lastIndexOf("where")).toBeGreaterThan(order.indexOf("upgrade"));
  expect(ran(w, "doctor").map((p) => p[1])).toEqual([OWN_TOOL]);
  expect(String(w.spawns.at(-1).prompt)).toContain(
    "✓ the files and every reference check out",
  );
});

test("/designs upgrade says how to replace a changed copy, and does not do it itself", async ($, on) => {
  mock.clock(on);
  const w = world(on, { own: true });
  w.where.tool = { ...RELEASED, known: false, changed: ["lib/build.mjs"] };
  await start($);
  const plugin = ran(w, "where")[0]![1];
  const force = `node ${plugin} upgrade ${ROOT} --force`;
  // As new as the plugin's.
  const same = await designs($, "upgrade");
  expect(same).toContain("lib/build.mjs");
  expect(same).toContain(force);
  // An older one.
  w.files[OWN_TOOL] = 'export const VERSION = "0.10.0";';
  w.upgradeRefused =
    "local changes in .feature-map/tool: lib/build.mjs. Back them up or use --force to replace them";
  const older = await designs($, "upgrade");
  expect(older).toContain("Upgrade failed: local changes in");
  expect(older).toContain(force);
  expect(w.procs.some((p) => p.includes("--force"))).toBe(false);
  // Another failure has nothing to do with that.
  w.upgradeRefused = "no space left";
  expect(await designs($, "upgrade")).not.toContain("--force");
});

test("/designs upgrade: a new copy that is not known is not run either", async ($, on) => {
  mock.clock(on);
  const w = world(on, { own: true, change: "a", ...LIVE_OK });
  w.files[OWN_TOOL] = 'export const VERSION = "0.10.0";';
  // Another checkout saved its own copy at the same moment.
  w.after = (cmd) => {
    if (cmd === "where" && ran(w, "upgrade").length)
      w.where.tool = { ...RELEASED, known: false, changed: ["lib/build.mjs"] };
  };
  await start($);
  const said = await designs($, "upgrade");
  expect(said).toContain("Tool upgraded 0.10.0 → 9.9.9.");
  expect(said).toContain("lib/build.mjs");
  expect(w.procs.some((p) => p[0] === "env")).toBe(false);
  expect(ranOwn(w.procs)).toBe(false);
  expect(w.spawns).toEqual([]);
});

test("/designs upgrade on the branch: failed checks go to the person, not to the publisher", async ($, on) => {
  const clock = mock.clock(on);
  const w = world(on, { own: true }); // the live map lists no files
  w.files[OWN_TOOL] = 'export const VERSION = "0.10.0";';
  await start($);
  expect(await designs($, "upgrade")).toContain("its checks need a look");
  await clock.advance(5);
  expect(w.prompts.join()).toContain("✗ the map: ");
  expect(w.prompts.join()).toContain("Show me the failed checks");
  expect(w.spawns).toEqual([]);
});

test("a map on its own branch is saved by the tool: the plugin commits nothing, whatever the marker says", async ($, on) => {
  mock.clock(on);
  const w = world(on, { own: true, change: "a", gitStatus: " M x" });
  const marker = `${ROOT}/.feature-map/.feature-map.json`;
  for (const commit of [true, "maps"]) {
    w.files[marker] = JSON.stringify({
      config: "config.json",
      map: MAP,
      commit,
    });
    w.pulled = "";
    await start($);
    expect(await designs($)).toContain("pulled and rebuilt");
  }
  expect(w.procs.filter((p) => p[0] === "git" || p[0] === "sh")).toEqual([]);
});

test("/designs trust that is refused says why, and nothing is run", async ($, on) => {
  mock.clock(on);
  const w = world(on, { own: true });
  w.where.tool = { ...RELEASED, known: false, changed: ["lib/build.mjs"] };
  await start($);
  await designs($);
  w.where = "the config is locked";
  const before = w.procs.length;
  expect(await designs($, "trust")).toBe("Not accepted: the config is locked");
  expect(w.procs.slice(before).map((p) => p[2])).toEqual(["where"]);
});

test("when no agent can start, Claude is told the page in the folder of the map's branch", async ($, on) => {
  const clock = mock.clock(on);
  const w = world(on, { own: true, change: "a", spawn: "deny" });
  await start($);
  await designs($);
  await clock.advance(5);
  expect(w.prompts.join()).toContain(
    `Publish .feature-map/dist/index.html to ${MAP}`,
  );
});

test("/designs log reads the history of the map's branch", async ($, on) => {
  mock.clock(on);
  const w = world(on, { own: true, gitLog: "abc1234  the designs changed" });
  await start($);
  expect(await designs($, "log")).toContain("the designs changed");
  const log = w.procs.find((p) => p[0] === "git" && p[1] === "log")!;
  expect(log.slice(-2)).toEqual(["refs/heads/feature-map", "--"]);
});

test("a copy that changes in the middle of a sync is not run any more", async ($, on) => {
  mock.clock(on);
  const w = world(on, { own: true, change: "a" });
  // A save of another checkout, with another tool, comes in with the first file that is pulled.
  w.after = (cmd) => {
    if (cmd !== "pull") return;
    w.where.tool = { ...RELEASED, known: false, changed: ["lib/build.mjs"] };
  };
  await start($);
  expect(await designs($)).toContain("lib/build.mjs");
  const order = w.procs.map((p) => p[2]);
  const since = w.procs.slice(order.indexOf("pull") + 1);
  expect(ran(w, "pull").length).toBe(1);
  expect(ranOwn(since)).toBe(false);
  expect(w.spawns).toEqual([]);
});

const OLD_BUILD = {
  mapFiles: { "boards/app.json": H("2") },
  mapPage: "<html>newer</html>",
};
for (const [name, where, said] of [
  [
    "Git cannot be asked",
    {
      ...IN_CODE,
      unsure: "Git is not installed",
      notes: ["Git is not installed"],
    },
    "Git is not installed",
  ],
  ["`where` fails", "node: no such file", "node: no such file"],
] as const)
  test(`${name}: the copy in the code can be an old one, and is neither synced nor published`, async ($, on) => {
    const clock = mock.clock(on);
    const w = withBuild(world(on, { where, change: "a", ...OLD_BUILD }));
    await start($);
    expect(w.status.at(-1)).toContain("could not be found out");
    for (const args of ["", "resume", "doctor", "fold", "upgrade"])
      expect(await designs($, args)).toContain(said);
    expect((await designs($)).split(said).length).toBe(2);
    // Somebody publishes the map from this session: the old build is not compared with it, nor put in its place.
    await $.tool.call({
      tool: "Artifact",
      action: "publish",
      url: MAP,
      file_path: "/x/index.html",
    } as any);
    await clock.advance(20_000);
    expect(w.procs.every((p) => p[2] === "where")).toBe(true);
    expect(w.spawns).toEqual([]);
    expect(w.prompts).toEqual([]);
    // It is looked for again at every check.
    w.where = structuredClone(IN_CODE);
    await clock.advance(5 * 60_000);
    expect(ran(w, "status").length).toBe(1);
  });

test("without a repository a map in the code is synced, and nobody asks where it is", async ($, on) => {
  mock.clock(on);
  const w = world(on, { where: "nobody asks" });
  delete w.files[`${ROOT}/.git`];
  await start($);
  expect(await designs($)).toContain("in step");
  expect(ran(w, "where")).toEqual([]);
});

// ---------- one sync of a map on its own branch is one commit ----------

const end = ($: any) =>
  $.session.end({ reason: "other", sessionId: "s1", resume: { id: "s1" } });
const unsaved = (w: World) =>
  w.procs.filter((p) => p.includes("--no-save")).map((p) => p[2]);
const CLASH = [
  "not saved: one record was changed here and in another save, each in its own way",
  "  plan/app.json#mx-01",
  "Nothing is lost: it stays in .feature-map/, and is kept as proj-0a1b2c.",
  "Take this version:",
  "  cd /proj && node .feature-map/tool/bind.mjs save 'feature-map: the designs changed' --mine plan/app.json#mx-01",
].join("\n");

test("a sync of such a map is saved once, with what changed, after its commands ran unsaved", async ($, on) => {
  mock.clock(on);
  const w = world(on, {
    own: true,
    change: "a",
    build: CLEAN.replace(
      "wrote ",
      "summary:\n  » Changed on the design: Export\nwrote ",
    ),
  });
  await start($);
  expect(await designs($)).toContain("feature-map: the designs changed");
  expect(ran(w, "pull")[0]).toContain("--no-save");
  expect(unsaved(w)).toEqual(["pull", "fold", "heal", "status", "build"]);
  expect(ran(w, "save")).toHaveLength(1);
  const save = ran(w, "save")[0]!;
  expect(save[1]).toBe(OWN_TOOL);
  expect(save.join(" ")).toContain("feature-map: the designs changed");
  expect(save.join(" ")).toContain("- Changed on the design: Export");
  // Others have it before anybody publishes it.
  const at = (what: string) => w.log.findIndex((x) => x.includes(what));
  expect(at(" build ")).toBeLessThan(at(" save "));
  expect(at(" save ")).toBeLessThan(at("agent feature-map:publisher"));
});

test("a check that changes nothing saves nothing", async ($, on) => {
  const clock = mock.clock(on);
  const w = world(on, { own: true });
  await start($);
  await clock.advance(20_000);
  expect(unsaved(w)).toEqual(["fold"]);
  await designs($);
  expect(ran(w, "save")).toEqual([]);
  expect(ran(w, "build")).toEqual([]);
});

test("the product manager's calls are one save too, at a check and with /designs fold, before they are handed off", async ($, on) => {
  const clock = mock.clock(on);
  const w = world(on, { own: true, fold: "  add    print (Share, phase 1)" });
  await start($);
  await clock.advance(20_000);
  expect(ran(w, "save")).toHaveLength(1);
  expect(ran(w, "save")[0]!.join(" ")).toContain("add    print");
  expect(await designs($, "fold")).toContain("publishes the map");
  expect(ran(w, "save")).toHaveLength(2);
  expect(w.log.filter((x) => / save |^agent /.test(x))).toEqual([
    expect.stringContaining(" save "),
    "agent feature-map:publisher",
    expect.stringContaining(" save "),
    "agent feature-map:publisher",
  ]);
  expect(unsaved(w)).toEqual(["fold", "build", "fold", "build"]);
});

test("the end of a session saves edits made by hand", async ($, on) => {
  mock.clock(on);
  const w = world(on, { own: true });
  await start($);
  await end($);
  expect(ran(w, "save")).toHaveLength(1);
  expect(ran(w, "save")[0]![1]).toBe(OWN_TOOL);
});

test("the end of a session saves no map in the code, nor one that is closed or has an unknown tool", async ($, on) => {
  mock.clock(on);
  const w = world(on);
  await start($);
  await end($);
  w.where = { ...OWN, config: "", tool: null };
  await start($);
  await end($);
  w.where = { ...OWN, tool: { ...RELEASED, known: false } };
  await start($);
  await end($);
  expect(ran(w, "save")).toEqual([]);
});

test("a stopped save is told to Claude with the records to choose between, and nothing is published", async ($, on) => {
  const clock = mock.clock(on);
  const w = world(on, { own: true, change: "a", saveStopped: CLASH });
  await start($);
  expect(await designs($)).toContain("plan/app.json#mx-01");
  await clock.advance(5);
  expect(w.prompts.join()).toContain("plan/app.json#mx-01");
  expect(w.prompts.join()).toContain("--mine plan/app.json#mx-01");
  expect(w.spawns).toEqual([]);
  expect(w.status.at(-1)).toContain("not saved");
  // The same one is not told again; it is tried again, and nothing else is done before it is settled.
  const before = w.procs.length;
  await designs($);
  await clock.advance(5);
  expect(w.prompts).toHaveLength(1);
  expect(
    w.procs
      .slice(before)
      .map((p) => p[2])
      .filter((cmd) => cmd !== "where"),
  ).toEqual(["save"]);
  // Settled: what came from the branch is built in, and the sync goes on to its end.
  w.saveStopped = "";
  await designs($);
  expect(ran(w, "pull")).toHaveLength(1);
  expect(ran(w, "build")).toHaveLength(2);
  expect(String(w.spawns[0].prompt)).toContain("App: project/B1.dc.html");
});

test("a sync that fails half-way saves nothing of its own and says so; the next one starts from what is there", async ($, on) => {
  mock.clock(on);
  const w = world(on, { own: true, change: "a" });
  w.stops = (argv) => argv[2] === "build";
  await start($);
  const said = await designs($);
  expect(said).toContain("build stopped: no build today");
  expect(said).toContain("not saved");
  // Nothing else takes the half for its own.
  expect(await designs($, "fold")).toContain("Run /designs");
  await end($);
  expect(ran(w, "save")).toEqual([]);
  expect(w.spawns).toEqual([]);
  w.stops = undefined;
  await designs($);
  expect(ran(w, "pull")).toHaveLength(1);
  expect(ran(w, "heal")).toHaveLength(2);
  expect(ran(w, "save")).toHaveLength(1);
  expect(String(w.spawns[0].prompt)).toContain("App: project/B1.dc.html");
  // It is done with: the next check has nothing left to do.
  await designs($);
  expect(ran(w, "build")).toHaveLength(2);
});

test("calls that a stopped check had folded are saved by the next one", async ($, on) => {
  const clock = mock.clock(on);
  const w = world(on, { own: true, fold: "  phase  export: 1 → 2" });
  w.stops = (argv) => argv[2] === "build";
  await start($);
  await clock.advance(20_000);
  expect(ran(w, "save")).toEqual([]);
  // The files have the calls already.
  Object.assign(w, { stops: undefined, fold: "nothing to fold" });
  await designs($);
  expect(ran(w, "save")).toHaveLength(1);
});

for (const [cmd, option] of [
  ["heal", "--auto"],
  ["status", "--record"],
] as const)
  test(`${cmd} ${option} that stops is said, and nothing is saved or published`, async ($, on) => {
    mock.clock(on);
    const w = world(on, { own: true, change: "a" });
    w.stops = (argv) => argv[2] === cmd && argv.includes(option);
    await start($);
    expect(await designs($)).toContain(`${cmd} stopped: no ${cmd} today`);
    expect(ran(w, "build")).toEqual([]);
    expect(ran(w, "save")).toEqual([]);
    expect(w.spawns).toEqual([]);
  });

test("a build that found lost bindings came to its end: it is saved and handed on", async ($, on) => {
  mock.clock(on);
  const w = world(on, { own: true, change: "a", build: LOST_WITH_FIX });
  await start($);
  await designs($);
  expect(ran(w, "save")).toHaveLength(1);
  expect(w.spawns[0].subagentType).toBe("feature-map:fixer");
});

/** A match that was accepted in the map, for a build that offers it. */
const accepted = (w: World) => {
  const offer = { key: "k1", feature: "export", proposalHash: H("a") };
  w.files[`${ROOT}/.feature-map/heal.json`] = JSON.stringify([offer]);
  w.files[`${ROOT}/.feature-map/bindings.json`] = "as it was";
  w.pmHeal = { k1: { ...offer, accepted: true } };
  w.after = (cmd) => {
    if (cmd === "heal") w.files[`${ROOT}/.feature-map/bindings.json`] = "fixed";
    if (cmd === "build") w.files[`${ROOT}/.feature-map/heal.json`] = "[]";
  };
};

test("fixes accepted in the map are saved once, before they are handed off", async ($, on) => {
  mock.clock(on);
  const w = world(on, { own: true });
  accepted(w);
  await start($);
  expect(await designs($)).toContain("1 accepted fix(es) applied");
  expect(unsaved(w)).toEqual(["heal", "build"]);
  expect(w.log.filter((x) => / save |^agent /.test(x))).toEqual([
    expect.stringContaining("feature-map: fixes accepted in the map"),
    "agent feature-map:publisher",
  ]);
});

test("accepted fixes whose build fails are taken back, and neither they nor the files put back are saved", async ($, on) => {
  mock.clock(on);
  const w = world(on, { own: true });
  accepted(w);
  w.stops = (argv) => argv[2] === "build";
  await start($);
  expect(await designs($)).toContain("build after accepted design matches");
  expect(w.files[`${ROOT}/.feature-map/bindings.json`]).toBe("as it was");
  await end($);
  expect(ran(w, "heal")[0]).toContain("--no-save");
  expect(ran(w, "save")).toEqual([]);
  expect(w.spawns).toEqual([]);
});

test("a map in the code: its commands are as they were, and one that stops does not stop the sync", async ($, on) => {
  mock.clock(on);
  const w = world(on, { change: "a" });
  w.stops = (argv) => argv[2] === "heal";
  await start($);
  expect(await designs($)).toContain("handed to the publisher agent");
  await end($);
  expect(unsaved(w)).toEqual([]);
  expect(ran(w, "save")).toEqual([]);
});

// ---------- only the right build is published ----------

const EARLIER = {
  ...BUILT,
  buildId: "a0a0a0a0a0a0a0a0",
  files: { "boards/app.json": H("2") },
};
const NO_REF =
  'import.app.ref names no branch of this repository: write the one this map is read from into .feature-map/config.json, "import": { "app": { "ref": "<branch>" } }';
const OWN_BUILD = `${ROOT}/.feature-map/dist/build.json`;
/** A build of such a map writes its build.json, as the tool does. */
const builds = (w: World) => {
  w.after = (cmd) => {
    if (cmd === "build") w.files[OWN_BUILD] = JSON.stringify(BUILT);
  };
  return w;
};

test("an old build in this checkout is rebuilt before the live map is compared with it", async ($, on) => {
  mock.clock(on);
  const w = builds(world(on, { own: true, ...LIVE_OK }));
  w.files[OWN_BUILD] = JSON.stringify(EARLIER);
  w.where.build = "old";
  await start($);
  await designs($);
  const at = (what: string) => w.log.findIndex((x) => x.includes(what));
  expect(ran(w, "build")).toHaveLength(1);
  expect(at(" build ")).toBeLessThan(at(" save "));
  expect(at(" save ")).toBeLessThan(at(`Artifact list ${MAP}`));
  // Another checkout had published it already.
  expect(w.spawns).toEqual([]);
  await designs($);
  expect(ran(w, "build")).toHaveLength(1);
  expect(ran(w, "save")).toHaveLength(1);
});

test("held: built, not published, and the reason is in /designs status", async ($, on) => {
  const clock = mock.clock(on);
  const w = builds(world(on, { own: true, ...OLD_BUILD }));
  Object.assign(w.where, { build: "none", hold: NO_REF });
  await start($);
  await designs($);
  expect(ran(w, "build")).toHaveLength(1);
  expect(w.spawns).toEqual([]);
  expect(await designs($, "status")).toContain("import.app.ref");
  expect(w.status.at(-1)).toContain("not published");
  // The same after a change of the designs, and of what the product manager decided.
  w.change = "a";
  expect(await designs($)).toContain(
    "pulled and rebuilt. Not published: import.app.ref",
  );
  w.fold = "  add    print (Share, phase 1)";
  for (const args of ["", "fold"])
    expect(await designs($, args)).toContain("Not published: import.app.ref");
  await clock.advance(5);
  expect(w.spawns).toEqual([]);
  expect(w.prompts).toEqual([]);
  // It names one now.
  Object.assign(w, { fold: "nothing to fold" });
  w.where.hold = "";
  await designs($);
  expect(w.spawns.map((s) => s.subagentType)).toEqual([
    "feature-map:publisher",
  ]);
});

test("held with a lost binding: the fixer still repairs it, and is told not to publish and why", async ($, on) => {
  const clock = mock.clock(on);
  const w = builds(
    world(on, { own: true, change: "a", build: LOST_WITH_FIX, ...OLD_BUILD }),
  );
  w.where.hold = NO_REF;
  await start($);
  expect(await designs($)).toContain("Not published: import.app.ref");
  expect(w.spawns[0].subagentType).toBe("feature-map:fixer");
  const task = String(w.spawns[0].prompt);
  expect(task).toContain("Do not publish: import.app.ref");
  expect(task).toContain("fix offered: export:2");
  expect(task).not.toContain("If a command says `not saved`");
  for (const left of ["Files map:", MAP, "Page to publish", "Artifact("])
    expect(task).not.toContain(left);
  // Its report starts no publisher either.
  await report($, "ag1", "Repaired, as told.", "completed", "fixer");
  await clock.advance(5);
  expect(w.spawns).toHaveLength(1);
  expect(w.prompts).toEqual([]);
  expect(await designs($, "status")).toContain("import.app.ref");
});

test("held, and no agent can start: Claude is told not to publish and why", async ($, on) => {
  const clock = mock.clock(on);
  const w = world(on, { own: true, change: "a", spawn: "deny" });
  Object.assign(w, { build: LOST_NO_FIX });
  w.where.hold = NO_REF;
  await start($);
  await designs($);
  await clock.advance(5);
  expect(w.prompts).toHaveLength(1);
  expect(w.prompts[0]).toContain("Do not publish: import.app.ref");
  expect(w.prompts[0]).not.toContain(MAP);
});

test("what arrives while the map is built is built in too, and the publisher hears of both", async ($, on) => {
  mock.clock(on);
  const said = (id: string, name: string) =>
    `${CLEAN.replace("export", name)}\nsummary:\n  » Changed on the design: ${name}\nbuild id: ${id}`;
  const w = world(on, { own: true, change: "a", build: said("a1", "export") });
  w.after = (cmd) => {
    if (cmd !== "save" || ran(w, "save").length > 1) return;
    w.where.build = "old"; // the save brought another one with it
    w.build = said("b2", "print");
  };
  await start($);
  await designs($);
  expect(w.log.filter((x) => / (build|save) |^agent /.test(x))).toEqual([
    expect.stringContaining(" build "),
    expect.stringContaining("the designs changed"),
    expect.stringContaining(" build "),
    expect.stringContaining(" save "),
    "agent feature-map:publisher",
  ]);
  const task = String(w.spawns[0].prompt);
  expect(task).toContain("Build: b2");
  for (const name of ["export", "print"]) {
    expect(task).toContain(`- Changed on the design: ${name}`);
    expect(task).toContain(`changed on the design: ${name}`);
  }
});

test("a map that is another one after every build is not published, and the next check tries again", async ($, on) => {
  mock.clock(on);
  const w = builds(world(on, { own: true, ...OLD_BUILD }));
  w.where.build = "old";
  const { after } = w;
  w.after = (cmd) => {
    after!(cmd);
    if (cmd === "where") w.where.build = "old";
  };
  await start($);
  expect(await designs($)).toContain("Not published: ");
  expect(ran(w, "build").length).toBeLessThan(5);
  expect(w.spawns).toEqual([]);
  w.after = after;
  await designs($);
  expect(w.spawns).toHaveLength(1);
});

test("a save that stops after such a build is told to Claude, and nothing is published", async ($, on) => {
  const clock = mock.clock(on);
  const w = builds(world(on, { own: true, saveStopped: CLASH, ...OLD_BUILD }));
  w.where.build = "old";
  await start($);
  expect(await designs($)).toContain("plan/app.json#mx-01");
  await clock.advance(5);
  expect(w.prompts.join()).toContain("--mine plan/app.json#mx-01");
  expect(w.spawns).toEqual([]);
});

test("nothing is built or saved while an agent works on the map", async ($, on) => {
  const clock = mock.clock(on);
  const w = builds(
    world(on, { own: true, change: "a", build: LOST_WITH_FIX, ...OLD_BUILD }),
  );
  await start($);
  await designs($);
  expect(w.spawns).toHaveLength(1);
  const before = ran(w, "build").length;
  w.where.build = "old"; // the fixer has changed a rule
  await designs($);
  expect(ran(w, "build")).toHaveLength(before);
  // It is done, and somebody has changed the map since: the next check builds that, and publishes it.
  await report($, "ag1", "Repaired.", "completed", "fixer");
  await clock.advance(5);
  expect(w.spawns).toHaveLength(1);
  w.build = CLEAN;
  await designs($);
  expect(ran(w, "build")).toHaveLength(before + 1);
  expect(w.spawns.at(-1).subagentType).toBe("feature-map:publisher");
});

test("/designs upgrade of a held map: who looks at the failed tests is told not to publish", async ($, on) => {
  const clock = mock.clock(on);
  const w = world(on, {
    ...{ own: true, change: "a", pulled: "a" },
    upgradeTestOut: "# pass 1\n# fail 2",
  });
  w.files[OWN_TOOL] = 'export const VERSION = "0.10.0";';
  w.where.hold = NO_REF;
  await start($);
  await designs($, "upgrade");
  await clock.advance(5);
  expect(w.prompts.join()).toContain("Do not publish: import.app.ref");
  // With all of them passed there is nothing to hand on.
  w.files[OWN_TOOL] = 'export const VERSION = "0.10.0";';
  Object.assign(w, { upgradeTestOut: "# pass 3\n# fail 0", ...LIVE_OK });
  expect(await designs($, "upgrade")).toContain(
    "tests pass. Not published: import.app.ref",
  );
  expect(w.spawns).toEqual([]);
});

test("/designs upgrade does not save what a stopped check left half-done: the next check goes on with it", async ($, on) => {
  mock.clock(on);
  const w = world(on, { own: true, change: "a", ...LIVE_OK });
  w.stops = (argv) => argv[2] === "build";
  await start($);
  await designs($);
  w.stops = undefined;
  w.files[OWN_TOOL] = 'export const VERSION = "0.10.0";';
  const before = w.procs.length;
  expect(await designs($, "upgrade")).toContain("Run /designs");
  // Both save the whole folder by themselves.
  expect(
    w.procs.slice(before).filter((p) => /^(upgrade|build|save)$/.test(p[2]!)),
  ).toEqual([]);
  expect(w.spawns).toEqual([]);
  await designs($);
  expect(String(w.spawns[0].prompt)).toContain("App: project/B1.dc.html");
});

test("an old build is not published when the fixer reports while the live map is read", async ($, on) => {
  mock.clock(on);
  const w = builds(
    world(on, { own: true, change: "a", build: LOST_WITH_FIX, ...OLD_BUILD }),
  );
  await start($);
  await designs($);
  const before = ran(w, "build").length;
  w.build = CLEAN;
  w.where.build = "old"; // the fixer has changed a rule
  w.reading = () => {
    w.reading = undefined;
    return report($, "ag1", "Repaired.", "completed", "fixer");
  };
  await designs($);
  expect(ran(w, "build")).toHaveLength(before + 1);
  expect(w.log.filter((x) => / build |^agent /.test(x)).slice(-2)).toEqual([
    expect.stringContaining(" build "),
    "agent feature-map:publisher",
  ]);
});

test("an accepted fix is kept and saved though another binding is lost", async ($, on) => {
  mock.clock(on);
  const w = world(on, { own: true, build: LOST_NO_FIX });
  accepted(w);
  await start($);
  expect(await designs($)).toContain("1 accepted fix(es) applied");
  expect(w.files[`${ROOT}/.feature-map/bindings.json`]).toBe("fixed");
  expect(ran(w, "save")).toHaveLength(1);
  expect(w.spawns[0].subagentType).toBe("feature-map:analyst");
});

const EDITS =
  '.feature-map/ has unsaved edits: `save "<what changed>"` saves them';
const BEGUN = `${ROOT}/.feature-map/.cache/sync-begun.json`;
/** Somebody is at work in the map's folder. */
const edit = (w: World) =>
  Object.assign(w.where, { build: "old", hold: EDITS, edits: EDITS });
const wrote = (w: World) =>
  w.procs
    .map((p) => p[2]!)
    .filter((cmd) => /^(import|fold|heal|build|save)$/.test(cmd));

test("edits nobody has saved: checks that start by themselves leave them alone, and the save lets the next one publish", async ($, on) => {
  const clock = mock.clock(on);
  const w = builds(
    world(on, {
      ...{ own: true, runtimeChanged: true, ...OLD_BUILD },
      fold: "  phase  export: 1 → 2",
    }),
  );
  accepted(w); // there is a fix to apply, too
  const { after } = w;
  w.after = (cmd) => {
    after!(cmd);
    if (cmd === "build") w.files[OWN_BUILD] = JSON.stringify(BUILT);
  };
  edit(w);
  // A file is half-typed: every command that reads it would stop.
  w.stops = (argv) => /^(import|fold|heal|build)$/.test(argv[2]!);
  await start($);
  await clock.advance(20_000);
  for (let n = 0; n < 2; n++) {
    await clock.advance(5 * 60_000);
    expect(wrote(w)).toEqual([]);
    expect(w.procs.some((p) => p.includes("--record"))).toBe(false);
    expect(w.files[BEGUN]).toBeUndefined();
    expect(w.spawns).toEqual([]);
    expect(await designs($, "status")).toContain(`Not published: ${EDITS}`);
    expect(w.status.at(-1)).toContain("not published");
  }
  // Saved: the next check does what waited, the product manager's calls included.
  Object.assign(w.where, { hold: "", edits: "" });
  Object.assign(w, { stops: undefined, runtimeChanged: false });
  await clock.advance(5 * 60_000);
  expect(ran(w, "fold")).toHaveLength(1);
  expect(w.spawns.map((s) => s.subagentType)).toEqual([
    "feature-map:publisher",
  ]);
});

test("edits that begin during a check are left alone too", async ($, on) => {
  const clock = mock.clock(on);
  const w = builds(world(on, { own: true, ...OLD_BUILD }));
  await start($);
  w.after = (cmd) => {
    if (cmd === "fold") edit(w);
  };
  await clock.advance(20_000);
  expect(ran(w, "fold")).toHaveLength(1);
  expect(ran(w, "build")).toEqual([]);
  expect(ran(w, "save")).toEqual([]);
  expect(w.files[BEGUN]).toBeUndefined();
});

test("/designs saves the edits and publishes them at once", async ($, on) => {
  mock.clock(on);
  const w = builds(world(on, { own: true, ...OLD_BUILD }));
  edit(w);
  await start($);
  await designs($);
  expect(wrote(w)).toEqual(["build", "save"]);
  expect(w.spawns).toHaveLength(1);
});

test("a design change waits while somebody edits the map, and comes with the first check after the save", async ($, on) => {
  const clock = mock.clock(on);
  const w = world(on, { own: true, change: "a" });
  edit(w);
  await start($);
  await clock.advance(20_000);
  for (let n = 0; n < 2; n++) {
    expect(ran(w, "pull")).toEqual([]);
    expect(wrote(w)).toEqual([]);
    expect(w.files[BEGUN]).toBeUndefined();
    expect(w.spawns).toEqual([]);
    expect(await designs($, "status")).toContain(`Not published: ${EDITS}`);
    await clock.advance(5 * 60_000);
  }
  Object.assign(w.where, { build: "current", hold: "", edits: "" });
  await clock.advance(5 * 60_000);
  expect(ran(w, "pull")).toHaveLength(1);
  expect(ran(w, "save")).toHaveLength(1);
  expect(w.spawns).toHaveLength(1);
  expect(String(w.spawns[0].prompt)).toContain("App: project/B1.dc.html");
});

test("edits that begin while the designs are listed keep a change from being pulled", async ($, on) => {
  const clock = mock.clock(on);
  const w = world(on, { own: true, change: "a" });
  w.after = (cmd) => {
    if (cmd === "where" && w.log.some((x) => /^Artifact list /.test(x)))
      edit(w);
  };
  await start($);
  await clock.advance(20_000);
  expect(ran(w, "status")).toHaveLength(1);
  expect(ran(w, "pull")).toEqual([]);
  expect(wrote(w)).toEqual([]);
  expect(w.files[BEGUN]).toBeUndefined();
});

test("a sync that was begun goes on though the folder has unsaved edits", async ($, on) => {
  const clock = mock.clock(on);
  const w = world(on, { own: true, change: "a" });
  edit(w);
  w.files[BEGUN] = JSON.stringify({ pulled: [] });
  await start($);
  await clock.advance(20_000);
  expect(ran(w, "pull")).toHaveLength(1);
  expect(ran(w, "save")).toHaveLength(1);
});

test("what an import wrote before it stopped is saved, not left as somebody's edits", async ($, on) => {
  const clock = mock.clock(on);
  const w = world(on, { own: true });
  w.files[`${ROOT}/.feature-map/config.json`] = JSON.stringify({
    ...CFG,
    import: { checklist: "../list.md", runs: "../runs" },
  });
  w.stops = (argv) => argv[2] === "import";
  await start($);
  await clock.advance(20_000);
  expect(ran(w, "save")).toHaveLength(1);
  expect(w.files[BEGUN]).toBeUndefined();
  expect(await designs($, "status")).toContain("Could not import");
});

test("an import that is held says why", async ($, on) => {
  const clock = mock.clock(on);
  const w = world(on, {
    own: true,
    importOut: "the feature map's data changed",
  });
  w.files[`${ROOT}/.feature-map/config.json`] = JSON.stringify({
    ...CFG,
    import: { checklist: "../list.md" },
  });
  w.where.hold = NO_REF;
  await start($);
  await clock.advance(20_000);
  expect(await designs($, "status")).toContain(
    "issues or parity. Not published: import.app.ref",
  );
});

test("who repairs bindings is told not to publish what was not saved", async ($, on) => {
  mock.clock(on);
  const w = world(on, { own: true, change: "a", build: LOST_WITH_FIX });
  await start($);
  await designs($);
  expect(String(w.spawns[0].prompt)).toContain(
    "If a command says `not saved`, do not publish",
  );
});

test("Claude in the main session is told not to publish what was not saved", async ($, on) => {
  const clock = mock.clock(on);
  const w = world(on, { own: true, change: "a", spawn: "deny" });
  await start($);
  await designs($);
  await clock.advance(5);
  expect(w.prompts[0]).toContain(
    "If a command says `not saved`, do not publish",
  );
});

test("a map is held when nobody can say whether its build is the newest", async ($, on) => {
  mock.clock(on);
  const w = world(on, { own: true, change: "a" });
  w.after = (cmd) => {
    if (cmd === "where") delete w.where.build;
  };
  await start($);
  expect(await designs($)).toContain("Not published: ");
  expect(w.spawns).toEqual([]);
});

test("what the plugin keeps for itself stays where the map's branch ignores it, whatever the config says", async ($, on) => {
  mock.clock(on);
  const w = world(on, { own: true, change: "a" });
  await start($);
  for (const cache of [undefined, "../../out", "/out", "a/../../out"]) {
    w.files[`${ROOT}/.feature-map/config.json`] = JSON.stringify({
      ...CFG,
      cache,
    });
    const before = new Set(Object.keys(w.files));
    await designs($);
    const made = Object.keys(w.files).filter((f) => !before.has(f));
    expect(w.files[`${ROOT}/.feature-map/.cache/sync.lock`]).toBeDefined();
    for (const file of made)
      expect(file).toMatch(/^\/proj\/\.feature-map\/\.cache\//);
  }
});
