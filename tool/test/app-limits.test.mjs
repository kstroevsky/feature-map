// Numbers in the list against the limits of the app's controls.
// Run: node --test tool/test/app-limits.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  compareLimits,
  constantsIn,
  controlsIn,
  limitText,
  rangesIn,
} from "../lib/app-limits.mjs";

test("the ranges a description promises, and not dates, codes or versions", () => {
  for (const [text, want] of /** @type {const} */ ([
    ["Set the tempo, 40–250 BPM", [[40, 250]]],
    ["Громкость от 0 до 100", [[0, 100]]],
    ["Timing от −30 до +30 мс", [[-30, 30]]],
    ["Swing from 50 to 70 percent", [[50, 70]]],
    ["Between 1 and 5 bars", [[1, 5]]],
    ["Volume 0-200 %", [[0, 200]]],
    ["Zoom 0.5–2", [[0.5, 2]]],
    ["Decided 2026-11-23, see AB-12", []],
    ["Added in 1.2-3 and v0-9-1", []],
    ["Up to 30 seconds", []],
    ["Bars 4–1", []],
  ]))
    assert.deepEqual(rangesIn(text), want, text);
});

test("the limits of controls, in the ways frameworks write them", () => {
  const constants = constantsIn([
    "export const VOLUME_MAX = 200;\nconst STEP = 5;",
    "const STEP = 10;",
    "  private val LOW: Int = 3",
  ]);
  assert.equal(constants.get("VOLUME_MAX"), 200);
  assert.equal(constants.get("LOW"), 3);
  assert.equal(constants.has("STEP"), false, "two values are no value");
  /** @param {string} src */
  const ranges = (src) =>
    controlsIn(src, "a", constants).map((c) => [c.line, ...c.range]);
  assert.deepEqual(ranges("<Slider\n  min={0}\n  max={VOLUME_MAX}\n/>"), [
    [2, 0, 200],
  ]);
  assert.deepEqual(ranges('<input type="range" max="70" min="50">'), [
    [1, 50, 70],
  ]);
  assert.deepEqual(ranges("clampInt(text, 40, 250)"), [[1, 40, 250]]);
  assert.deepEqual(ranges("Math.min(30, Math.max(-30, x))"), [[1, -30, 30]]);
  assert.deepEqual(ranges("Slider(value: $v, in: 0...100)"), [[1, 0, 100]]);
  assert.deepEqual(ranges("valueRange = 0f..1f"), [[1, 0, 1]]);
  assert.deepEqual(ranges("min={from}\nmax={to}"), [], "unknown is unknown");
  assert.deepEqual(ranges("min={1}\n\n\n\n\n\n\nmax={9}"), []);
});

test("a control beside a feature's words is compared with what the list says", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "feature-limits-"));
  const src = `<Text>Click volume</Text>
<Slider min={0} max={CLICK_MAX} />
${"\n".repeat(30)}
<Text>Swing</Text>
<Slider min={50} max={70} />
${"\n".repeat(30)}
<Text>Density</Text>
<Segments options={[35, 65, 90]} />
`;
  const lineOf = (/** @type {string} */ words) =>
    src.slice(0, src.indexOf(words)).split("\n").length;
  fs.writeFileSync(path.join(dir, "Sheet.tsx"), src);
  fs.writeFileSync(path.join(dir, "limits.ts"), "const CLICK_MAX = 200;\n");
  const files = /** @type {any[]} */ (
    ["Sheet.tsx", "limits.ts"].map((f) => ({
      path: f,
      abs: path.join(dir, f),
      kind: "source",
    }))
  );
  const got = compareLimits(
    [
      { id: "click", name: "Click volume from 0 to 100" },
      { id: "swing", name: "Swing from 50 to 70 percent" },
      { id: "density", name: "Density from 15 to 90" },
      { id: "plain", name: "Mute a drum" },
    ],
    (id) => [
      {
        path: "Sheet.tsx",
        line: lineOf(
          { click: "Click", swing: "Swing", density: "Density" }[id] || "",
        ),
      },
    ],
    files,
  );
  assert.deepEqual([...got.keys()], ["click", "swing", "density"]);
  assert.deepEqual(got.get("click"), [
    {
      says: [0, 100],
      how: "differ",
      app: [0, 200],
      path: "Sheet.tsx",
      line: 2,
    },
  ]);
  assert.equal(got.get("swing")?.[0].how, "match");
  assert.deepEqual(got.get("density"), [{ says: [15, 90], how: "unseen" }]);
  assert.equal(
    limitText(/** @type {any} */ (got.get("click"))[0]),
    "the list says 0–100, the app's control at Sheet.tsx:2 goes 0–200",
  );
});
