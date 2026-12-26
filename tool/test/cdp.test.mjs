import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { launch } from "../cdp.mjs";

test(
  "launch times out and terminates Chrome when DevTools does not answer",
  { timeout: 40000 },
  async () => {
    const directory = fs.mkdtempSync(
      path.join(os.tmpdir(), "feature-map-cdp-test-"),
    );
    const executable = path.join(directory, "fake-chrome.mjs");
    const pidFile = path.join(directory, "chrome.pid");
    const source = `#!/usr/bin/env node
import fs from "node:fs";
import net from "node:net";
fs.writeFileSync(${JSON.stringify(pidFile)}, String(process.pid));
const server = net.createServer((socket) => socket.on("data", () => {}));
server.listen(0, "127.0.0.1", () => {
  const address = server.address();
  process.stderr.write("DevTools listening on ws://127.0.0.1:" + address.port + "/devtools/browser/test\\n");
});
`;
    fs.writeFileSync(executable, source);
    fs.chmodSync(executable, 0o755);

    let childPid;
    try {
      await assert.rejects(
        launch(executable),
        /Chrome DevTools \/json\/list request failed/,
      );
      childPid = Number(fs.readFileSync(pidFile, "utf8"));
      assert.ok(Number.isSafeInteger(childPid) && childPid > 0);
      assert.throws(() => process.kill(childPid, 0), { code: "ESRCH" });
    } finally {
      if (!childPid && fs.existsSync(pidFile))
        childPid = Number(fs.readFileSync(pidFile, "utf8"));
      if (childPid) {
        try {
          process.kill(childPid, "SIGKILL");
        } catch {
          /* already exited */
        }
      }
      fs.rmSync(directory, { recursive: true, force: true });
    }
  },
);

test(
  "launch asks again when a slow Chrome leaves the first request unanswered",
  { timeout: 20000 },
  async () => {
    const directory = fs.mkdtempSync(
      path.join(os.tmpdir(), "feature-map-cdp-test-"),
    );
    const executable = path.join(directory, "fake-chrome.mjs");
    // It has no page to offer, so the second answer is known by the error that follows it.
    fs.writeFileSync(
      executable,
      `#!/usr/bin/env node
import http from "node:http";
let asked = 0;
const server = http.createServer((request, response) => {
  asked += 1;
  if (asked > 1) response.end("[]");
});
server.listen(0, "127.0.0.1", () => {
  process.stderr.write("DevTools listening on ws://127.0.0.1:" + server.address().port + "/devtools/browser/test\\n");
});
`,
    );
    fs.chmodSync(executable, 0o755);
    try {
      await assert.rejects(launch(executable), /did not expose a page target/);
    } finally {
      fs.rmSync(directory, { recursive: true, force: true });
    }
  },
);

test(
  "a process Chrome leaves behind does not keep the command that launched it running",
  { timeout: 20000 },
  () => {
    const directory = fs.mkdtempSync(
      path.join(os.tmpdir(), "feature-map-cdp-test-"),
    );
    const executable = path.join(directory, "fake-chrome.mjs");
    const pidFile = path.join(directory, "updater.pid");
    // Like Chrome's updater: started by Chrome, with its error output, and still there when Chrome is gone.
    fs.writeFileSync(
      executable,
      `#!/usr/bin/env node
import { spawn } from "node:child_process";
import fs from "node:fs";
const updater = spawn(process.execPath, ["-e", "setTimeout(() => {}, 30000)"], {
  detached: true, stdio: ["ignore", "ignore", "inherit"],
});
fs.writeFileSync(${JSON.stringify(pidFile)}, String(updater.pid));
updater.unref();
process.stderr.write("DevTools listening on ws://127.0.0.1:9/devtools/browser/test\\n");
setTimeout(() => {}, 30000);
`,
    );
    fs.chmodSync(executable, 0o755);
    try {
      const run = spawnSync(
        process.execPath,
        [
          "--input-type=module",
          "-e",
          `import { launch } from ${JSON.stringify(new URL("../cdp.mjs", import.meta.url).href)};
await launch(${JSON.stringify(executable)}).catch(() => console.log("stopped"));`,
        ],
        { encoding: "utf8", timeout: 12000 },
      );
      assert.equal(run.stdout.trim(), "stopped");
      assert.equal(run.signal, null, "it ends by itself");
      assert.equal(run.status, 0);
    } finally {
      if (fs.existsSync(pidFile))
        try {
          process.kill(Number(fs.readFileSync(pidFile, "utf8")));
        } catch {
          /* already gone */
        }
      fs.rmSync(directory, { recursive: true, force: true });
    }
  },
);
