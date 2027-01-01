// The built server with real browsers: an owner, an editor and a viewer on one map.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { developmentFixture } from "../../../packages/fixtures/development.mjs";
import { buildServer } from "../../../scripts/build-server.mjs";
import { buildStandalone } from "../../../scripts/build-standalone.mjs";
import { findChrome } from "../../../tool/cdp.mjs";
import { startStandIn } from "../src/ask/stand-in.ts";
import { freePort, openBrowser, PASSWORD, runServer } from "./people.mjs";

const root = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../..",
);
const chrome = findChrome();
const skip = chrome ? false : "Chrome is not installed";
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "feature-map-server-"));
const data = path.join(tmp, "data");
const FEATURE = "review-a-feature";

let project, claude, server, url, serve, anna, boris, vera;
const turns = [];

before(async () => {
  if (skip) return;
  project = developmentFixture("sample");
  claude = await startStandIn(turns);
  await Promise.all([
    buildServer({ out: path.join(tmp, "server") }),
    buildStandalone({
      configFile: project.configFile,
      out: path.join(tmp, "map"),
    }),
  ]);
  const port = await freePort();
  url = `http://localhost:${port}`;
  serve = () => {
    const map = ["--map", path.join(tmp, "map"), "--data", data];
    return runServer(
      path.join(tmp, "server"),
      ["start", ...map, "--port", String(port), "--ask-claude"],
      { ANTHROPIC_API_KEY: "a-test-key", ANTHROPIC_BASE_URL: claude.url },
    );
  };
  turns.push({ model: "claude-opus-5-6" });
  server = await serve();
  const opened = await Promise.allSettled(
    ["Anna", "Boris", "Vera"].map((name) => openBrowser(chrome, name)),
  );
  // Those that did open are closed at the end, also when another did not.
  [anna, boris, vera] = opened.map((one) => one.value);
  const failed = opened.find((one) => one.status === "rejected");
  if (failed) throw failed.reason;
});

after(async () => {
  await Promise.all([anna, boris, vera].map((one) => one?.close()));
  await server?.stop();
  await claude?.close();
  project?.dispose();
  fs.rmSync(tmp, { recursive: true, force: true });
});

const all = (...people) => Promise.all(people);

test(
  "the first owner opens the map with the link, and invites others",
  { skip },
  async () => {
    const closed = await fetch(`${url}/data/project.js`, {
      redirect: "manual",
    });
    assert.notEqual(closed.status, 200);

    await anna.join(server.link(), true);
    assert.equal(
      await anna.page.eval("window.FeatureMapPanel.pm.canWrite"),
      true,
    );

    const invite = async (name, role) => {
      await anna.page.goto(`${url}/people`);
      await anna.type("form input[name=name]", name);
      await anna.page.eval(
        `void (document.querySelector("form select[name=role]").value = "${role}")`,
      );
      await anna.press("button", "Add");
      await anna.sees("h2", `Send this link to ${name}`);
      return anna.page.eval(`document.querySelector("input[readonly]").value`);
    };
    const links = [
      await invite("Boris", "editor"),
      await invite("Vera", "viewer"),
    ];
    await all(boris.join(links[0]), vera.join(links[1]), anna.page.goto(url));
    await anna.connected();
    assert.equal(
      await boris.page.eval("window.FeatureMapPanel.pm.canWrite"),
      true,
    );
    assert.equal(
      await vera.page.eval("window.FeatureMapPanel.pm.canWrite"),
      false,
    );
  },
);

test(
  "the buttons for comments and the account appear also when the browser draws late",
  { skip },
  async () => {
    // As on a busy computer, or in a tab behind another: the server answers first.
    const { identifier } = await vera.page.send(
      "Page.addScriptToEvaluateOnNewDocument",
      {
        source: `(() => {
          const wait = window.setTimeout.bind(window);
          window.setTimeout = (run, ms = 0, ...rest) => wait(run, ms < 100 ? 1500 : ms, ...rest);
          window.requestAnimationFrame = (run) => wait(() => run(performance.now()), 1500);
        })()`,
      },
    );
    await vera.page.goto(url);
    await vera.page.send("Page.removeScriptToEvaluateOnNewDocument", {
      identifier,
    });
    await vera.connected();
    await vera.sees(".dock button");
    await vera.page.goto(url);
    await vera.connected();
  },
);

test(
  "a decision reaches everyone at once, with the name of who made it",
  { skip },
  async () => {
    await all(
      ...[anna, boris, vera].map((one) =>
        one.page.eval(`void (location.hash = "f-${FEATURE}")`),
      ),
    );
    await anna.press('[data-fkey="dr-prio:must"]');
    await all(
      ...[boris, vera].map((one) =>
        one.is(
          "Anna's priority",
          `document.querySelector('[data-fkey="dr-prio:must"]')?.getAttribute("aria-pressed") === "true"`,
          3000,
        ),
      ),
    );
    assert.equal(
      await vera.page.eval(
        `window.FeatureMapPanel.pm.names[window.FeatureMapPanel.pm.feat["${FEATURE}"].by]`,
      ),
      "Anna",
    );
    await vera.is(
      "Anna's name in what is new",
      `/Since your last visit:\\s*Anna/.test(document.getElementById("drawer").textContent)`,
      3000,
    );
  },
);

test(
  "two people change one feature at the same moment, and both changes stay",
  { skip },
  async () => {
    const write = (one, patch) =>
      one.page.eval(
        `void window.FeatureMapPanel.writeForTest("feat", "${FEATURE}", ${JSON.stringify(patch)})`,
      );
    await all(
      write(anna, { note: "From Anna" }),
      write(boris, { phase: "ready" }),
    );
    for (const one of [anna, boris, vera]) {
      await one.is(
        "both changes",
        `(({ note, phase, priority }) => note === "From Anna" && phase === "ready" && priority === "must")(window.FeatureMapPanel.pm.feat["${FEATURE}"])`,
        3000,
      );
    }
  },
);

test("a viewer cannot decide, even past the page", { skip }, async () => {
  const status = await vera.page.eval(
    `fetch("/api/db/pmFeatures/${FEATURE}", { method: "PATCH", headers: { "content-type": "application/json" }, body: '{"priority":"wont"}' }).then((r) => r.status)`,
  );
  assert.equal(status, 403);
  assert.equal((await anna.saved(FEATURE)).priority, "must");
});

test(
  "people discuss a feature in comments, and close the conversation",
  { skip },
  async () => {
    await vera.press(".dock button");
    await vera.type(".pop textarea", "Is this in the first release? j / ?");
    await vera.press(".pop button", "Comment");
    await vera.sees("article", "Is this in the first release? j / ?");
    assert.equal(
      await vera.page.eval(`document.getElementById("keysPop").hidden`),
      true,
      "typing does not press the map's shortcuts",
    );

    await anna.page.eval(`void (location.hash = "decisions")`);
    await anna.sees(".dock .n", "1");
    await anna.press(".dock button");
    await anna.sees("article a", "Review a feature");
    const kept = await anna.page.eval(`(async () => {
      const dock = document.querySelector("#server-dock").shadowRoot;
      const wait = (ms) => new Promise((done) => setTimeout(done, ms));
      let kept = 0;
      for (let i = 0; i < 6; i++) {
        dock.querySelector("article a").click();
        await wait(50);
        [...dock.querySelectorAll("article button")].find((one) => one.textContent === "Reply").click();
        await wait(350);
        if (dock.querySelector("article textarea")) kept++;
        location.hash = "decisions";
        await wait(300 + i * 30);
      }
      return kept;
    })()`);
    assert.equal(kept, 6, "a reply begun right after a link stays open");
    await anna.press("article a", "Review a feature");
    await anna.is("the feature", `!document.getElementById("drawer").hidden`);
    await anna.press("article button", "Reply");
    await anna.type("article textarea", "Yes, it is.");
    await anna.press("article button", "Send reply");
    await vera.sees("article strong", "Anna");
    await vera.sees("article", "Yes, it is.");

    await anna.press("article button", "Resolve");
    await vera.sees("summary", "Resolved: 1");
    await anna.is(
      "the keyboard still in the comments, though the button is gone",
      `document.activeElement.id === "server-dock"`,
    );
    await all(anna.page.key("Escape"), vera.page.key("Escape"));
    await anna.is(
      "comments closed",
      `!document.querySelector("#server-dock").shadowRoot.querySelector(".pop")`,
    );
  },
);

test(
  "an editor asks Claude about a feature, and Claude reads the map",
  { skip },
  async () => {
    turns.push(
      {
        stop: "tool_use",
        content: [
          {
            type: "tool_use",
            id: "toolu_1",
            name: "get_feature",
            input: { featureId: FEATURE },
          },
        ],
      },
      {
        stop: "end_turn",
        content: [{ type: "text", text: "Anna wants it first." }],
      },
    );
    await boris.press('[data-fkey="dt:work"]');
    await boris.type(`[data-fkey="ws:ask:${FEATURE}"]`, "Who decided this?");
    await boris.press('[data-fkey="ws-ask"]');
    await boris.sees("#ws-answer", "Anna wants it first.");
    const { messages } = claude.sent.at(-1).body;
    const [result] = messages.at(-1).content;
    assert.equal(result.type, "tool_result");
    assert.match(JSON.stringify(result.content), /Review a feature/);
    await vera.press('[data-fkey="dt:work"]');
    await vera.sees("#drawer", "Asking Claude is not available in this view.");
  },
);

test(
  "a restart of the server loses nothing, and the pages go on by themselves",
  { skip },
  async () => {
    await server.stop();
    await boris.is(
      "that the server is away",
      `document.getElementById("sync").dataset.s === "stale"`,
    );
    turns.push({ model: "claude-opus-5-6" });
    server = await serve();
    await boris.is(
      "saved decisions again",
      `document.getElementById("sync").dataset.s === "live"`,
      20_000,
    );
    await boris.page.eval(
      `void window.FeatureMapPanel.writeForTest("feat", "explore-feature-map", { priority: "could" })`,
    );
    await anna.is(
      "a change made after the restart",
      `window.FeatureMapPanel.pm.feat["explore-feature-map"]?.priority === "could" && window.FeatureMapPanel.pm.feat["${FEATURE}"].note === "From Anna"`,
      20_000,
    );
  },
);

test("the decisions come back into the project's files", { skip }, async () => {
  const exported = await boris.page.eval(
    `fetch("/api/export").then((r) => r.text())`,
  );
  const file = path.join(tmp, "pm-export.json");
  fs.writeFileSync(file, exported);
  const fold = ["tool/bind.mjs", "fold", project.configFile];
  execFileSync(process.execPath, [...fold, "--pm", file, "--write"], {
    cwd: root,
  });
  const features = JSON.parse(
    fs.readFileSync(
      path.join(path.dirname(project.configFile), "product/features.json"),
      "utf8",
    ),
  );
  const moved = features.find((one) => one.name === "Review a feature");
  assert.equal(moved.phase, "ready");
});

test("a changed role and a removal take effect at once", { skip }, async () => {
  const ids = await anna.page.eval(
    `fetch("/api/live").then(async (r) => { const reader = r.body.getReader(); const text = new TextDecoder().decode((await reader.read()).value); reader.cancel(); return JSON.parse(/data: (.*)/.exec(text)[1]).names; })`,
  );
  const idOf = (name) => Object.keys(ids).find((id) => ids[id] === name);
  const manage = (body) =>
    anna.page.eval(
      `fetch("/people", { method: "POST", body: new URLSearchParams(${JSON.stringify(body)}) }).then((r) => r.ok)`,
    );
  assert.ok(await manage({ do: "role", id: idOf("Boris"), role: "viewer" }));
  await boris.sees(".notice", "Your access to this map has changed.");
  await boris.press(".notice button");
  await boris.is(
    "a read-only map",
    "window.FeatureMapPanel?.pm?.canWrite === false && Object.keys(window.FeatureMapPanel.pm.loaded).length >= 9",
  );
  assert.ok(await manage({ do: "remove", id: idOf("Vera") }));
  await vera.sees(".notice", "You are signed out", 20_000);
  await vera.press(".notice a", "Sign in");
  await vera.sees("button", "Sign in");
});

test(
  "a copy of the data opens on another server, with the same people",
  { skip },
  async () => {
    const copies = fs.readdirSync(path.join(data, "backups")).sort();
    assert.ok(copies.length >= 1);
    await server.stop();
    turns.push({ model: "claude-opus-5-6" });
    server = await serve();
    const newest = fs.readdirSync(path.join(data, "backups")).sort().at(-1);
    await server.stop();
    const restored = path.join(tmp, "restored");
    execFileSync(process.execPath, [
      path.join(tmp, "server", "server.mjs"),
      "restore",
      path.join(data, "backups", newest),
      "--data",
      restored,
    ]);
    const port = await freePort();
    server = await runServer(path.join(tmp, "server"), [
      "start",
      "--map",
      path.join(tmp, "map"),
      "--data",
      restored,
      "--port",
      String(port),
    ]);
    await anna.page.goto(`http://localhost:${port}/#f-${FEATURE}`);
    await anna.type("input[name=name]", "Anna");
    await anna.type("input[name=password]", PASSWORD);
    await anna.press("form button");
    await anna.connected();
    assert.equal((await anna.saved(FEATURE)).note, "From Anna");
    await anna.is("the same feature", `location.hash === "#f-${FEATURE}"`);

    await anna.press(".dock button:last-of-type");
    await anna.press(".menu button", "Sign out");
    await anna.sees("button", "Sign in");
    const errors = [anna, boris, vera].flatMap((one) =>
      one.page.errors.filter(
        (error) => !/Failed to load|ERR_|EventSource/.test(error),
      ),
    );
    assert.deepEqual(errors, []);
  },
);
