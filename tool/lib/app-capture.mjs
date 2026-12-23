// @ts-check
// Saves what a running app shows, for the app check to read. Reads the screen that is open: it never taps, types or
// starts anything. Only the texts and element ids are kept, not the picture.

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { readUiSource } from "./app.mjs";

/** @typedef {{ id: string, name: string }} Device */
/** @typedef {(command: string, args: string[]) => string} Run */

/** @type {Run} */
const run = (command, args) =>
  execFileSync(command, args, {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    // The first read of a simulator starts Maestro's helper there, which can take over a minute.
    timeout: 300000,
    stdio: ["ignore", "pipe", "pipe"],
    env: { ...process.env, MAESTRO_CLI_NO_ANALYTICS: "1" },
  });

/** @param {unknown} error @param {string} tool @param {string} help */
function missing(error, tool, help) {
  if (/** @type {{ code?: string }} */ (error)?.code === "ENOENT")
    return new Error(`${tool} is not installed: ${help}`);
  return error;
}

/** The simulators or emulators running now. @param {"ios" | "android"} platform @param {Run} exec @returns {Device[]} */
function runningDevices(platform, exec) {
  if (platform === "ios") {
    let list;
    try {
      list = JSON.parse(
        exec("xcrun", ["simctl", "list", "devices", "booted", "-j"]),
      );
    } catch (error) {
      throw missing(error, "xcrun", "install Xcode");
    }
    return Object.values(
      /** @type {Record<string, Array<{ udid: string, name: string, state: string }>>} */ (
        list.devices || {}
      ),
    )
      .flat()
      .filter((d) => d.state === "Booted")
      .map((d) => ({ id: d.udid, name: d.name }));
  }
  try {
    return exec("adb", ["devices"])
      .split(/\r?\n/)
      .slice(1)
      .map((line) => line.trim().split(/\s+/))
      .filter((x) => x[1] === "device")
      .map(([id]) => ({ id, name: id }));
  } catch (error) {
    throw missing(error, "adb", "install the Android platform tools");
  }
}

/** @param {"ios" | "android"} platform @param {string} id @param {Run} exec */
function hierarchy(platform, id, exec) {
  if (platform === "android") {
    const out = exec("adb", [
      "-s",
      id,
      "exec-out",
      "uiautomator",
      "dump",
      "/dev/tty",
    ]);
    const end = out.lastIndexOf("</hierarchy>");
    if (end < 0)
      throw new Error(`the device gave no screen: ${out.trim().slice(0, 200)}`);
    return readUiSource(out.slice(0, end + 12), ".xml");
  }
  let out;
  try {
    out = exec("maestro", ["--device", id, "hierarchy"]);
  } catch (error) {
    throw missing(
      error,
      "maestro",
      "see https://maestro.mobile.dev (or save an accessibility tree of the screen as a .txt file in the folder import.app.ui names)",
    );
  }
  // Maestro may print notices before the tree.
  const start = out.search(/^\{/m);
  if (start < 0)
    throw new Error(`maestro gave no screen: ${out.trim().slice(0, 200)}`);
  return readUiSource(out.slice(start, out.lastIndexOf("}") + 1), ".json");
}

/**
 * Saves the screen an iOS simulator or an Android device shows now.
 * @param {"ios" | "android"} platform
 * @param {(device: Device) => string} fileFor
 * @param {{ device?: string, exec?: Run }} [options]
 * @returns {{ file: string, device: Device, texts: number, ids: number }}
 */
export function captureDevice(
  platform,
  fileFor,
  { device: wanted = "", exec = run } = {},
) {
  const devices = runningDevices(platform, exec);
  const kind = platform === "ios" ? "iOS simulator" : "Android device";
  if (!devices.length)
    throw new Error(`no ${kind} is running: start the app on one first`);
  const matching = wanted
    ? devices.filter((d) => d.id === wanted || d.name === wanted)
    : devices;
  if (matching.length !== 1)
    throw new Error(
      `${matching.length ? "several match" : `"${wanted}" is not running`}: pass --device with one of ${devices.map((d) => (d.name === d.id ? d.id : `${d.name} (${d.id})`)).join(", ")}`,
    );
  const device = matching[0];
  const { texts, ids } = hierarchy(platform, device.id, exec);
  if (!texts.size)
    throw new Error("the screen shows no texts: nothing was saved");
  const file = fileFor(device);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(
    file,
    JSON.stringify(
      { source: platform, texts: [...texts].sort(), ids: [...ids].sort() },
      null,
      1,
    ) + "\n",
  );
  return { file, device, texts: texts.size, ids: ids.size };
}
