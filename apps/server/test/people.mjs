import { spawn } from "node:child_process";
import net from "node:net";
import path from "node:path";
import { launch } from "../../../tool/cdp.mjs";

export const PASSWORD = "correct horse battery";
const nap = (ms) => new Promise((done) => setTimeout(done, ms));

export const freePort = () =>
  new Promise((done) => {
    const probe = net.createServer().listen(0, "127.0.0.1", () => {
      const { port } = probe.address();
      probe.close(() => done(port));
    });
  });

/** The built server as its own process, as it runs for real. */
export async function runServer(dir, args, env = {}) {
  const child = spawn(
    process.execPath,
    [path.join(dir, "server.mjs"), ...args],
    { env: { ...process.env, ...env } },
  );
  let said = "";
  child.stdout.on("data", (chunk) => (said += chunk));
  child.stderr.on("data", (chunk) => (said += chunk));
  const ended = new Promise((done) => child.once("exit", done));
  for (let i = 0; !/https?:\/\//.test(said); i++) {
    if (i > 200 || child.exitCode !== null)
      throw new Error(`The server did not start: ${said}`);
    await nap(50);
  }
  // The link to join comes in the lines right after the address.
  await nap(50);
  return {
    link: () => /http\S+\/join\/\S+/.exec(said)?.[0],
    stop: () => {
      child.kill("SIGTERM");
      return ended;
    },
  };
}

/** One person with a browser of their own. They click and type as people do. */
export async function openBrowser(chrome, name) {
  const page = await launch(chrome);
  await page.viewport(1440, 900);
  const is = async (what, expression, ms = 10_000) => {
    const end = Date.now() + ms;
    for (;;) {
      if (await page.eval(expression).catch(() => false)) return;
      if (Date.now() > end) throw new Error(`${name} does not see: ${what}`);
      await nap(30);
    }
  };
  const query = (selector, text) =>
    `[...document.querySelectorAll(${JSON.stringify(selector)}), ...(document.querySelector("#server-dock")?.shadowRoot.querySelectorAll(${JSON.stringify(selector)}) ?? [])].find((one) => one.textContent.includes(${JSON.stringify(text)}) && one.getClientRects().length)`;
  const press = async (selector, text = "") => {
    const found = query(selector, text);
    await is(`${selector} ${text}`, `!!${found}`);
    const [x, y] = await page.eval(
      `(() => { const one = ${found}; one.scrollIntoView({ block: "center" }); const r = one.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`,
    );
    await page.click(x, y);
  };
  return {
    page,
    is,
    press,
    sees: (selector, text = "", ms) =>
      is(`${selector} “${text}”`, `!!${query(selector, text)}`, ms),
    async type(selector, text) {
      await press(selector);
      await page.send("Input.insertText", { text });
    },
    /** From the link to the open map, connected to the server. */
    async join(link, chooseName = false) {
      await page.goto(link);
      if (chooseName) await this.type("input[name=name]", name);
      await this.type("input[name=password]", PASSWORD);
      await press("button.main, form button");
      await this.connected();
    },
    connected: () =>
      is(
        "the decisions from the server",
        "Object.keys(window.FeatureMapPanel?.pm?.loaded ?? {}).length >= 9",
      ),
    saved: (id) =>
      page.eval(
        `(() => { const { rev, at, ...rest } = window.FeatureMapPanel.pm.feat[${JSON.stringify(id)}] ?? {}; return rest; })()`,
      ),
    close: () => page.close(),
  };
}
