import fs from "node:fs";
import { expect, test } from "vitest";

const read = (file) =>
  fs.readFileSync(new URL(`../${file}`, import.meta.url), "utf8");

test("every test file of the tool is run by a script of package.json", () => {
  const run = Object.values(JSON.parse(read("package.json")).scripts).join(" ");
  const left = fs
    .readdirSync(new URL("../tool/test", import.meta.url), { recursive: true })
    .map((file) => `tool/test/${file.replaceAll("\\", "/")}`)
    .filter((file) => file.endsWith(".test.mjs") && !run.includes(file));
  expect(left).toEqual([]);
});
