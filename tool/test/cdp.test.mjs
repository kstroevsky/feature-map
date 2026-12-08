import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { launch } from "../cdp.mjs";

test(
  "launch times out and terminates Chrome when DevTools does not answer",
  { timeout: 10000 },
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
