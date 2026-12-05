import assert from "node:assert/strict";
import { test } from "node:test";
import path from "node:path";
import { createServer } from "vite";
import { developmentFixture } from "../../packages/fixtures/development.mjs";
import { findChrome, launch } from "../cdp.mjs";

const chrome = findChrome();

async function until(read, timeout = 12000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const value = await read();
    if (value) return value;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  return null;
}

async function withPreview(scenario, check) {
  const fixture = developmentFixture(scenario);
  const originalConfig = process.env.FEATURE_MAP_DEV_CONFIG;
  const originalMode = process.env.FEATURE_MAP_DEV_HOST_MODE;
  let server;
  let page;
  try {
    process.env.FEATURE_MAP_DEV_CONFIG = fixture.configFile;
    delete process.env.FEATURE_MAP_DEV_HOST_MODE;
    server = await createServer({
      configFile: path.resolve("apps/panel/vite.config.ts"),
      logLevel: "silent",
      server: { host: "127.0.0.1", port: 0 },
    });
    await server.listen();
    page = await launch(chrome);
    const port = server.httpServer.address().port;
    await check(page, `http://127.0.0.1:${port}/legacy/index.html#table`);
  } finally {
    if (page) await page.close();
    if (server) await server.close();
    if (originalConfig === undefined) delete process.env.FEATURE_MAP_DEV_CONFIG;
    else process.env.FEATURE_MAP_DEV_CONFIG = originalConfig;
    if (originalMode === undefined)
      delete process.env.FEATURE_MAP_DEV_HOST_MODE;
    else process.env.FEATURE_MAP_DEV_HOST_MODE = originalMode;
    fixture.dispose();
  }
}

test(
  "failed design runtime exposes the original viewer fallback",
  { skip: !chrome, timeout: 30000 },
  async () => {
    await withPreview("broken-preview", async (page, url) => {
      await page.goto(url);
      assert.ok(
        await until(() =>
          page.eval("!!window.FeatureBind && !!window.FeatureMapPanel"),
        ),
      );
      assert.equal(await page.eval("FeatureBind.open('broken-screen')"), true);
      assert.ok(
        await until(
          () =>
            page.eval("document.querySelector('.fb-failed')?.hidden === false"),
          14000,
        ),
        "the viewer explains that the design could not render",
      );
      assert.equal(await page.eval("FeatureBind.isOpen()"), true);
      await page.eval("FeatureBind.close()");
      assert.equal(await page.eval("FeatureBind.isOpen()"), false);
      assert.equal(
        await page.eval(
          "document.body.textContent.includes('Screen with failed preview')",
        ),
        true,
      );
      assert.deepEqual(page.errors, []);
    });
  },
);

test(
  "localized labels remain usable at a narrow viewport",
  { skip: !chrome, timeout: 20000 },
  async () => {
    await withPreview("localized", async (page, url) => {
      await page.viewport(375, 812);
      await page.goto(url);
      const result = await until(async () => {
        const state = await page.eval(`({
        localized: document.body.textContent.includes("Настройки и параметры доступа"),
        rendered: !!window.FeatureMapPanel?.state?.rendered,
        width: window.innerWidth,
        scrollWidth: document.documentElement.scrollWidth,
        rows: document.querySelectorAll("tr.fr").length
      })`);
        return state.localized && state.rendered && state.rows > 0
          ? state
          : null;
      });
      assert.ok(result, "localized table is rendered");
      assert.equal(result.width, 375);
      assert.ok(
        result.scrollWidth <= result.width + 1,
        `page overflows by ${result.scrollWidth - result.width}px`,
      );
      assert.deepEqual(page.errors, []);
    });
  },
);
