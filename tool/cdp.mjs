// A small Chrome DevTools Protocol client for the page tests: no dependencies, Node 22+ (global WebSocket).
// It starts a headless Chrome, opens one page, evaluates code in it and collects uncaught errors.
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";

/** A Chrome or Chromium on this machine: CHROME_PATH, else the usual places. */
export function findChrome() {
  const cands = [
    process.env.CHROME_PATH,
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ];
  return cands.find((p) => p && fs.existsSync(p)) || null;
}

/** Serves a folder on 127.0.0.1 at a free port. */
export function serve(dir) {
  const types = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript",
    ".json": "application/json",
    ".css": "text/css",
  };
  const server = http.createServer((req, res) => {
    const p = path.join(
      dir,
      decodeURIComponent(new URL(req.url || "/", "http://x").pathname),
    );
    if (
      !p.startsWith(dir) ||
      !fs.existsSync(p) ||
      fs.statSync(p).isDirectory()
    ) {
      res.writeHead(404);
      res.end();
      return;
    }
    res.writeHead(200, {
      "content-type": types[path.extname(p)] || "application/octet-stream",
    });
    fs.createReadStream(p).pipe(res);
  });
  return new Promise((resolve, reject) =>
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        reject(new Error("HTTP server has no TCP address"));
        return;
      }
      resolve({
        url: `http://127.0.0.1:${address.port}`,
        close: () => server.close(),
      });
    }),
  );
}

const STARTUP_TIMEOUT_MS = 20000;
const DEVTOOLS_TIMEOUT_MS = 5000;
const COMMAND_TIMEOUT_MS = 15000;
const PAGE_LOAD_TIMEOUT_MS = 30000;

function waitForExit(proc, timeoutMs) {
  if (!proc.pid || proc.exitCode !== null || proc.signalCode !== null)
    return Promise.resolve();
  return new Promise((resolve) => {
    const finish = () => {
      clearTimeout(timer);
      proc.off("exit", finish);
      resolve(undefined);
    };
    const timer = setTimeout(finish, timeoutMs);
    proc.once("exit", finish);
  });
}

async function stopProcess(proc) {
  if (!proc.pid || proc.exitCode !== null || proc.signalCode !== null) return;
  if (proc.kill("SIGTERM")) await waitForExit(proc, 2000);
  if (
    proc.exitCode === null &&
    proc.signalCode === null &&
    proc.kill("SIGKILL")
  ) {
    await waitForExit(proc, 2000);
  }
}

function waitForSocketOpen(sock) {
  return new Promise((resolve, reject) => {
    const finish = (error) => {
      clearTimeout(timer);
      sock.removeEventListener("open", onOpen);
      sock.removeEventListener("error", onError);
      sock.removeEventListener("close", onClose);
      if (error) reject(error);
      else resolve(undefined);
    };
    const onOpen = () => finish();
    const onError = () =>
      finish(new Error("Chrome DevTools WebSocket connection failed"));
    const onClose = (event) =>
      finish(
        new Error(
          `Chrome DevTools WebSocket closed before opening (${event.code})`,
        ),
      );
    const timer = setTimeout(
      () =>
        finish(
          new Error(
            `Chrome DevTools WebSocket did not open within ${DEVTOOLS_TIMEOUT_MS} ms`,
          ),
        ),
      DEVTOOLS_TIMEOUT_MS,
    );
    sock.addEventListener("open", onOpen, { once: true });
    sock.addEventListener("error", onError, { once: true });
    sock.addEventListener("close", onClose, { once: true });
  });
}

export async function launch(chrome) {
  const profile = fs.mkdtempSync(
    path.join(os.tmpdir(), "feature-bind-chrome-"),
  );
  const proc = spawn(
    chrome,
    [
      "--headless=new",
      "--remote-debugging-port=0",
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-gpu",
      ...(process.env.CI ? ["--no-sandbox"] : []),
      "--user-data-dir=" + profile,
      "--window-size=1440,900",
      "about:blank",
    ],
    { stdio: ["ignore", "ignore", "pipe"] },
  );
  let sock;
  let closed = false;
  const cleanup = async () => {
    if (closed) return;
    closed = true;
    try {
      sock?.close();
    } catch {
      /* already closed */
    }
    await stopProcess(proc);
    try {
      fs.rmSync(profile, {
        recursive: true,
        force: true,
        maxRetries: 5,
        retryDelay: 200,
      });
    } catch {
      /* the OS cleans its temp folder */
    }
  };

  try {
    const browserWs = await new Promise((resolve, reject) => {
      let output = "";
      const finish = (error, url) => {
        clearTimeout(timer);
        proc.stderr.off("data", onData);
        proc.off("error", onError);
        proc.off("exit", onExit);
        if (error) reject(error);
        else resolve(url);
      };
      const onData = (chunk) => {
        output = (output + chunk.toString()).slice(-2000);
        const match = /DevTools listening on (ws:\/\/\S+)/.exec(output);
        if (match) finish(null, match[1]);
      };
      const onError = (error) =>
        finish(new Error(`Could not start Chrome: ${error.message}`));
      const onExit = (code, signal) =>
        finish(
          new Error(
            `Chrome exited before DevTools became available (code ${code ?? "unknown"}, signal ${signal ?? "none"}): ${output.slice(-300)}`,
          ),
        );
      const timer = setTimeout(
        () =>
          finish(
            new Error(
              `Chrome did not start within ${STARTUP_TIMEOUT_MS} ms: ${output.slice(-300)}`,
            ),
          ),
        STARTUP_TIMEOUT_MS,
      );
      proc.stderr.on("data", onData);
      proc.once("error", onError);
      proc.once("exit", onExit);
    });

    const port = new URL(browserWs).port;
    let targets;
    try {
      const response = await fetch(`http://127.0.0.1:${port}/json/list`, {
        signal: AbortSignal.timeout(DEVTOOLS_TIMEOUT_MS),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      targets = await response.json();
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      throw new Error(`Chrome DevTools /json/list request failed: ${detail}`);
    }

    const target = targets.find(
      (item) => item.type === "page" && item.webSocketDebuggerUrl,
    );
    if (!target)
      throw new Error("Chrome DevTools did not expose a page target");
    sock = new WebSocket(target.webSocketDebuggerUrl);
    await waitForSocketOpen(sock);

    let seq = 0;
    const waiting = new Map();
    const listeners = new Set();
    const errors = [];
    const failPending = (error) => {
      waiting.forEach((request) => {
        clearTimeout(request.timer);
        request.reject(error);
      });
      waiting.clear();
    };

    sock.addEventListener("message", (event) => {
      let message;
      try {
        message = JSON.parse(event.data);
      } catch {
        failPending(new Error("Chrome DevTools sent an invalid message"));
        return;
      }
      if (message.id && waiting.has(message.id)) {
        const request = waiting.get(message.id);
        waiting.delete(message.id);
        clearTimeout(request.timer);
        message.error
          ? request.reject(new Error(message.error.message))
          : request.resolve(message.result);
        return;
      }
      if (message.method === "Runtime.exceptionThrown")
        errors.push(
          message.params.exceptionDetails.exception?.description ||
            message.params.exceptionDetails.text,
        );
      if (
        message.method === "Runtime.consoleAPICalled" &&
        message.params.type === "error"
      )
        errors.push(
          message.params.args
            .map((arg) => arg.value ?? arg.description)
            .join(" "),
        );
      for (const listener of listeners) listener(message);
    });
    sock.addEventListener("error", () =>
      failPending(new Error("Chrome DevTools WebSocket failed")),
    );
    sock.addEventListener("close", (event) =>
      failPending(
        new Error(`Chrome DevTools WebSocket closed (${event.code})`),
      ),
    );

    const send = (method, params = {}) =>
      new Promise((resolve, reject) => {
        const id = ++seq;
        const timer = setTimeout(() => {
          waiting.delete(id);
          reject(
            new Error(
              `Chrome DevTools command timed out after ${COMMAND_TIMEOUT_MS} ms: ${method}`,
            ),
          );
        }, COMMAND_TIMEOUT_MS);
        waiting.set(id, { resolve, reject, timer });
        try {
          sock.send(JSON.stringify({ id, method, params }));
        } catch (error) {
          clearTimeout(timer);
          waiting.delete(id);
          reject(error);
        }
      });

    await send("Page.enable");
    await send("Runtime.enable");
    return {
      errors,
      send,
      async goto(url) {
        let removeLoadListener = () => {};
        const loaded = new Promise((resolve, reject) => {
          const onLoad = (message) => {
            if (message.method !== "Page.loadEventFired") return;
            removeLoadListener();
            resolve(undefined);
          };
          const timer = setTimeout(() => {
            removeLoadListener();
            reject(
              new Error(
                `Page did not load within ${PAGE_LOAD_TIMEOUT_MS} ms: ${url}`,
              ),
            );
          }, PAGE_LOAD_TIMEOUT_MS);
          removeLoadListener = () => {
            clearTimeout(timer);
            listeners.delete(onLoad);
          };
          listeners.add(onLoad);
        });
        try {
          await send("Page.navigate", { url });
          await loaded;
        } catch (error) {
          removeLoadListener();
          throw error;
        }
      },
      /** Evaluates an expression (await allowed) in the page and returns its value. */
      async eval(expression) {
        const result = await send("Runtime.evaluate", {
          expression: `(async () => (${expression}))()`,
          awaitPromise: true,
          returnByValue: true,
        });
        if (result.exceptionDetails)
          throw new Error(
            result.exceptionDetails.exception?.description ||
              result.exceptionDetails.text,
          );
        return result.result.value;
      },
      /** Moves the page's clock by `ms` from the next load on (Date and Date.now), so time-based logic can be tested exactly. */
      async clockOffset(ms) {
        if (this._clockScript)
          await send("Page.removeScriptToEvaluateOnNewDocument", {
            identifier: this._clockScript,
          });
        const result = await send("Page.addScriptToEvaluateOnNewDocument", {
          source: `(() => { const off = ${Number(ms) || 0}; const D = Date; class FD extends D { constructor(...a) { super(...(a.length ? a : [D.now() + off])); } static now() { return D.now() + off; } } window.Date = FD; })();`,
        });
        this._clockScript = result.identifier;
      },
      /** A PNG of the page, for a failed test's evidence. */
      async screenshot(file) {
        const result = await send("Page.captureScreenshot", { format: "png" });
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, Buffer.from(result.data, "base64"));
        return file;
      },
      /** Real input, as a person gives it (trusted events): modifiers are names, e.g. ["shift"]. */
      async mouse(type, x, y, mods = []) {
        const modifiers = mods.reduce(
          (mask, key) =>
            mask | ({ alt: 1, ctrl: 2, meta: 4, shift: 8 }[key] || 0),
          0,
        );
        const eventType = {
          down: "mousePressed",
          up: "mouseReleased",
          move: "mouseMoved",
        }[type];
        await send("Input.dispatchMouseEvent", {
          type: eventType,
          x,
          y,
          modifiers,
          button: type === "move" && !this._down ? "none" : "left",
          buttons: this._down || type === "down" ? 1 : 0,
          clickCount: type === "move" ? 0 : this._clicks || 1,
        });
        if (type === "down") this._down = true;
        if (type === "up") this._down = false;
      },
      async click(x, y, mods = [], count = 1) {
        for (let clickNumber = 1; clickNumber <= count; clickNumber++) {
          this._clicks = clickNumber;
          await this.mouse("down", x, y, mods);
          await this.mouse("up", x, y, mods);
        }
        this._clicks = 1;
      },
      async drag(points, mods = []) {
        await this.mouse("down", points[0][0], points[0][1], mods);
        for (const point of points.slice(1))
          await this.mouse("move", point[0], point[1], mods);
        const last = points[points.length - 1];
        await this.mouse("up", last[0], last[1], mods);
      },
      /** @param {string} key @param {{code?: string, mods?: string[], text?: string}} [options] */
      async key(key, { code = "", mods = [], text } = {}) {
        const modifiers = mods.reduce(
          (mask, name) =>
            mask | ({ alt: 1, ctrl: 2, meta: 4, shift: 8 }[name] || 0),
          0,
        );
        const value = text != null ? text : key.length === 1 ? key : "";
        await send("Input.dispatchKeyEvent", {
          type: value ? "keyDown" : "rawKeyDown",
          key,
          code:
            code ||
            (key.length === 1
              ? /[a-z]/i.test(key)
                ? "Key" + key.toUpperCase()
                : /\d/.test(key)
                  ? "Digit" + key
                  : ""
              : key),
          text: value,
          modifiers,
          windowsVirtualKeyCode:
            {
              Enter: 13,
              Escape: 27,
              ArrowUp: 38,
              ArrowDown: 40,
              ArrowLeft: 37,
              ArrowRight: 39,
              " ": 32,
            }[key] || (key.length === 1 ? key.toUpperCase().charCodeAt(0) : 0),
        });
        await send("Input.dispatchKeyEvent", {
          type: "keyUp",
          key,
          code: code || "",
          modifiers,
        });
      },
      async viewport(width, height) {
        await send("Emulation.setDeviceMetricsOverride", {
          width,
          height,
          deviceScaleFactor: 1,
          mobile: false,
        });
      },
      close: cleanup,
    };
  } catch (error) {
    await cleanup();
    throw error;
  }
}
