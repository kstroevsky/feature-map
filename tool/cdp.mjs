// A small Chrome DevTools Protocol client for the page tests: no dependencies, Node 22+ (global WebSocket).
// It starts a headless Chrome, opens one page, evaluates code in it and collects uncaught errors.
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";

/** A Chrome or Chromium on this machine: CHROME_PATH, else the usual places. */
export function findChrome() {
  const cands = [process.env.CHROME_PATH, "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium", "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable",
    "/usr/bin/chromium", "/usr/bin/chromium-browser"];
  return cands.find((p) => p && fs.existsSync(p)) || null;
}

/** Serves a folder on 127.0.0.1 at a free port. */
export function serve(dir) {
  const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".json": "application/json", ".css": "text/css" };
  const server = http.createServer((req, res) => {
    const p = path.join(dir, decodeURIComponent(new URL(req.url || "/", "http://x").pathname));
    if (!p.startsWith(dir) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { "content-type": types[path.extname(p)] || "application/octet-stream" });
    fs.createReadStream(p).pipe(res);
  });
  return new Promise((resolve, reject) => server.listen(0, "127.0.0.1", () => {
    const address = server.address();
    if (!address || typeof address === "string") { reject(new Error("HTTP server has no TCP address")); return; }
    resolve({ url: `http://127.0.0.1:${address.port}`, close: () => server.close() });
  }));
}

export async function launch(chrome) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "feature-bind-chrome-"));
  const proc = spawn(chrome, ["--headless=new", "--remote-debugging-port=0", "--no-first-run", "--no-default-browser-check",
    "--disable-gpu", ...(process.env.CI ? ["--no-sandbox"] : []), "--user-data-dir=" + profile, "--window-size=1440,900", "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
  const browserWs = await new Promise((resolve, reject) => {
    let buf = "";
    const t = setTimeout(() => reject(new Error("Chrome did not start: " + buf.slice(0, 300))), 20000);
    proc.stderr.on("data", (d) => { buf += d; const m = /DevTools listening on (ws:\/\/\S+)/.exec(buf); if (m) { clearTimeout(t); resolve(m[1]); } });
  });
  const port = new URL(browserWs).port;
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const sock = new WebSocket(targets.find((t) => t.type === "page").webSocketDebuggerUrl);
  await new Promise((r) => sock.addEventListener("open", r, { once: true }));
  let seq = 0;
  const waiting = new Map(), listeners = new Set(), errors = [];
  sock.addEventListener("message", (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && waiting.has(m.id)) { const w = waiting.get(m.id); waiting.delete(m.id); m.error ? w.reject(new Error(m.error.message)) : w.resolve(m.result); return; }
    if (m.method === "Runtime.exceptionThrown") errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
    if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error") errors.push(m.params.args.map((a) => a.value ?? a.description).join(" "));
    for (const f of listeners) f(m);
  });
  const send = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; waiting.set(id, { resolve, reject }); sock.send(JSON.stringify({ id, method, params })); });
  await send("Page.enable");
  await send("Runtime.enable");
  return {
    errors,
    send,
    async goto(url) {
      /** @type {Promise<void>} */
      const loaded = new Promise((r) => { const f = (m) => { if (m.method === "Page.loadEventFired") { listeners.delete(f); r(); } }; listeners.add(f); });
      await send("Page.navigate", { url });
      await loaded;
    },
    /** Evaluates an expression (await allowed) in the page and returns its value. */
    async eval(expression) {
      const r = await send("Runtime.evaluate", { expression: `(async () => (${expression}))()`, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
      return r.result.value;
    },
    /** Moves the page's clock by `ms` from the next load on (Date and Date.now), so time-based logic can be tested exactly. */
    async clockOffset(ms) {
      if (this._clockScript) await send("Page.removeScriptToEvaluateOnNewDocument", { identifier: this._clockScript });
      const r = await send("Page.addScriptToEvaluateOnNewDocument", { source: `(() => { const off = ${Number(ms) || 0}; const D = Date; class FD extends D { constructor(...a) { super(...(a.length ? a : [D.now() + off])); } static now() { return D.now() + off; } } window.Date = FD; })();` });
      this._clockScript = r.identifier;
    },
    /** A PNG of the page, for a failed test's evidence. */
    async screenshot(file) { const r = await send("Page.captureScreenshot", { format: "png" }); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, Buffer.from(r.data, "base64")); return file; },
    /** Real input, as a person gives it (trusted events): modifiers are names, e.g. ["shift"]. */
    async mouse(type, x, y, mods = []) {
      const modifiers = mods.reduce((m, k) => m | ({ alt: 1, ctrl: 2, meta: 4, shift: 8 }[k] || 0), 0);
      const t = { down: "mousePressed", up: "mouseReleased", move: "mouseMoved" }[type];
      await send("Input.dispatchMouseEvent", { type: t, x, y, modifiers, button: type === "move" && !this._down ? "none" : "left", buttons: this._down || type === "down" ? 1 : 0, clickCount: type === "move" ? 0 : (this._clicks || 1) });
      if (type === "down") this._down = true; if (type === "up") this._down = false;
    },
    async click(x, y, mods = [], count = 1) {
      for (let c = 1; c <= count; c++) { this._clicks = c; await this.mouse("down", x, y, mods); await this.mouse("up", x, y, mods); }
      this._clicks = 1;
    },
    async drag(points, mods = []) {
      await this.mouse("down", points[0][0], points[0][1], mods);
      for (const p of points.slice(1)) await this.mouse("move", p[0], p[1], mods);
      const last = points[points.length - 1];
      await this.mouse("up", last[0], last[1], mods);
    },
    /** @param {string} key @param {{code?: string, mods?: string[], text?: string}} [options] */
    async key(key, { code = "", mods = [], text } = {}) {
      const modifiers = mods.reduce((m, k) => m | ({ alt: 1, ctrl: 2, meta: 4, shift: 8 }[k] || 0), 0);
      const t = text != null ? text : key.length === 1 ? key : "";
      await send("Input.dispatchKeyEvent", { type: t ? "keyDown" : "rawKeyDown", key, code: code || (key.length === 1 ? (/[a-z]/i.test(key) ? "Key" + key.toUpperCase() : /\d/.test(key) ? "Digit" + key : "") : key), text: t, modifiers, windowsVirtualKeyCode: { Enter: 13, Escape: 27, ArrowUp: 38, ArrowDown: 40, ArrowLeft: 37, ArrowRight: 39, " ": 32 }[key] || (key.length === 1 ? key.toUpperCase().charCodeAt(0) : 0) });
      await send("Input.dispatchKeyEvent", { type: "keyUp", key, code: code || "", modifiers });
    },
    async viewport(width, height) { await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false }); },
    async close() {
      try { sock.close(); } catch { /* closed */ }
      const exited = new Promise((r) => { proc.once("exit", r); setTimeout(r, 5000); });
      proc.kill();
      await exited;
      try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* the OS cleans its temp folder */ }
    }
  };
}
