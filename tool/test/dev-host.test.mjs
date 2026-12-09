import assert from "node:assert/strict";
import { test } from "node:test";
import path from "node:path";
import { createServer } from "vite";
import { developmentFixture } from "../../packages/fixtures/development.mjs";
import { findChrome, launch } from "../cdp.mjs";

const chrome = findChrome();
const modes = ["offline", "read-only", "concurrent-modification", "sample"];

async function until(read, timeout = 10000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const value = await read();
    if (value) return value;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  return null;
}

function pageState(page) {
  return page.eval(`(() => {
    const panel = window.FeatureMapPanel;
    return {
      hostMode: window.__featureMapDevHost?.mode ?? null,
      userId: panel?.pm?.uid ?? null,
      connected: Boolean(panel?.pm?.db),
      hostAvailable: typeof window.FMHost?.detect === "function",
      injectedWithoutGlobal: window.claude === undefined,
      canWrite: panel?.pm?.canWrite,
      loaded: Object.keys(panel?.pm?.loaded || {}).length,
      sync: document.getElementById("sync")?.dataset.s,
      rendered: document.body.textContent.includes("Edit profile")
        || document.body.textContent.includes("Explore feature map")
    };
  })()`);
}

test(
  "served development fixtures connect the real panel to the simulated host",
  { skip: !chrome, timeout: 90000 },
  async () => {
    const page = await launch(chrome);
    const originalConfig = process.env.FEATURE_MAP_DEV_CONFIG;
    const originalMode = process.env.FEATURE_MAP_DEV_HOST_MODE;

    try {
      for (const mode of modes) {
        const fixture = developmentFixture(mode);
        let server;
        try {
          process.env.FEATURE_MAP_DEV_CONFIG = fixture.configFile;
          if (fixture.hostMode)
            process.env.FEATURE_MAP_DEV_HOST_MODE = fixture.hostMode;
          else delete process.env.FEATURE_MAP_DEV_HOST_MODE;
          server = await createServer({
            configFile: path.resolve("apps/panel/vite.config.ts"),
            logLevel: "silent",
            server: { host: "127.0.0.1", port: 0 },
          });
          await server.listen();
          const port = server.httpServer.address().port;
          await page.goto(`http://127.0.0.1:${port}/legacy/index.html#table`);
          page.errors.length = 0;

          const expectedSync = {
            offline: "stale",
            "read-only": "readonly",
            "concurrent-modification": "live",
            sample: "local",
          }[mode];
          const state = await until(async () => {
            const current = await pageState(page);
            return current.sync === expectedSync && current.rendered
              ? current
              : null;
          });
          assert.ok(state, `${mode} panel never reached ${expectedSync}`);
          assert.equal(state.hostMode, fixture.hostMode, mode);
          assert.equal(state.hostAvailable, true, mode);
          assert.equal(state.injectedWithoutGlobal, true, mode);
          assert.equal(state.connected, Boolean(fixture.hostMode), mode);

          if (mode === "sample") {
            assert.deepEqual(page.errors, [], "ordinary preview page errors");
            continue;
          }
          assert.equal(state.userId, "dev-user", mode);
          assert.equal(state.canWrite, mode !== "read-only", mode);
          assert.equal(state.loaded, mode === "offline" ? 0 : 8, mode);

          if (mode === "concurrent-modification") {
            await page.eval(`window.__featureMapDevHost.push("pmFeatures", {
              "profile-edit": {
                priority: "should", by: "teammate",
                at: "2025-01-01T00:00:00.000Z", operationId: "teammate-1"
              }
            })`);
            assert.ok(
              await until(() =>
                page.eval(
                  `window.FeatureMapPanel.pm.feat["profile-edit"]?.by === "teammate" && document.querySelector('select[aria-label="Priority for Edit profile"]')?.value === "should"`,
                ),
              ),
              "remote change reaches the rendered priority control",
            );
            await page.eval(`(() => {
              const control = document.querySelector('select[aria-label="Priority for Edit profile"]');
              control.value = "must";
              control.dispatchEvent(new Event("change", { bubbles: true }));
            })()`);
            assert.ok(
              await until(() =>
                page.eval(`
              window.FeatureMapPanel.pm.feat["profile-edit"]?.priority === "must"
              && window.__featureMapDevHost.writes.some(write =>
                write.kind === "update" && write.name === "pmFeatures"
                && write.id === "profile-edit" && write.value.priority === "must")
            `),
              ),
              "user's priority change reaches the panel and host",
            );
          }
          assert.deepEqual(page.errors, [], `${mode} page errors`);
          page.errors.length = 0;
        } finally {
          if (server) await server.close();
          fixture.dispose();
        }
      }
    } finally {
      if (originalConfig === undefined)
        delete process.env.FEATURE_MAP_DEV_CONFIG;
      else process.env.FEATURE_MAP_DEV_CONFIG = originalConfig;
      if (originalMode === undefined)
        delete process.env.FEATURE_MAP_DEV_HOST_MODE;
      else process.env.FEATURE_MAP_DEV_HOST_MODE = originalMode;
      await page.close();
    }
  },
);
