// Which commands of the tool write to the map: the others never save, whoever changes the folder meanwhile.
// Run: node --test tool/test/map-commands.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { APART, COMMANDS, glance, writes } from "../lib/map/args.mjs";
import { treeOf } from "../lib/map/branch.mjs";
import {
  copy,
  folder,
  gone,
  inFolder,
  opened,
  place,
  tip,
} from "./helpers/map-repos.mjs";
import {
  CONFIG,
  TOOL,
  asCommand,
  command,
  one,
  say,
} from "./helpers/map-saves.mjs";

const BOARD = "design/app/Main.dc.html";
const OTHER = ".feature-map/other.json";

/**
 * Every form of a command that only reads, as it is typed. The files are outside the map.
 * @param {{ pm: string, flows: string, issues: string }} files
 * @returns {string[][]}
 */
const reading = ({ pm, flows, issues }) => [
  ["tag", `.feature-map/${BOARD}`, "--text", "Mixer", "--dry", "mx-01"],
  ["untag", `.feature-map/${BOARD}`, "mx-01", "--dry"],
  ["list", CONFIG],
  ["check", CONFIG],
  ["build", CONFIG, "--here"],
  ["extract", CONFIG, "--dry"],
  ["inventory", CONFIG],
  ["evidence", CONFIG],
  ["evidence", CONFIG, "--feature", "mx-01"],
  ["app", CONFIG],
  ["app", CONFIG, "--todo", "--words"],
  ["app", CONFIG, "--feature", "mx-01"],
  ["app", CONFIG, "--discover"],
  ["areas", CONFIG],
  ["flows", CONFIG, "--plan"],
  ["flows", CONFIG, "--apply", flows],
  ["flows", CONFIG, "--dry"],
  ["variants", CONFIG],
  ["heal", CONFIG],
  ["fold", CONFIG, "--pm", pm],
  ["status", CONFIG],
  ["import", CONFIG, "issues", issues],
  ["migrate", CONFIG],
  ["sources", CONFIG],
  ["coverage", CONFIG],
  ["coverage", CONFIG, "--read", "all"],
  ["doctor", CONFIG],
  ["impact", CONFIG, "Main.dc.html", `.feature-map/${BOARD}`],
  ["render-check", CONFIG],
  ["runtime", CONFIG],
  ["query", CONFIG, "get_project_context"],
  ["context", CONFIG],
  ["search", CONFIG, "Mute"],
  ["relations", CONFIG, "mx-01"],
  ["decisions", CONFIG],
  ["propose", CONFIG, "--kind", "improve", "--title", "Louder"],
  ["task-result", CONFIG, "--task", "t-1", "--status", "running"],
];

/** The same commands, in the forms that write, and those that always do. */
const WRITING = [
  "tag f --text x mx-01",
  "untag f mx-01",
  "build",
  "extract",
  "bind",
  "bind --shows x",
  "unbind",
  "pull",
  "upgrade",
  "evidence --bind",
  "app --save",
  "app --capture ios --as x",
  "app --verdict mx-01 --state in",
  "app --confirm mx-01",
  "app --propose x",
  "app --add x --write",
  "flows",
  "flows --journey x",
  "flows --apply f --write",
  "variants --mark mx-01 --as x",
  "variants --prune",
  "heal --accept x",
  "heal --all",
  "heal --auto",
  "fold --pm f --write",
  "status --live f --record",
  "import --write",
  "migrate --write",
  "sources --designs f",
  "coverage --explain x why",
  "runtime --try f",
  "propose --write",
  "task-result --task t --out f",
  "a-command-of-tomorrow",
  "constructor",
  "hasOwnProperty",
];

test("each command of the help is known to read or to write", async () => {
  const { out } = await command(TOOL, ["help"]);
  const named = new Set(
    [...out.matchAll(/^ {2}node .*?bind\.mjs ([a-z][a-z-]*)/gm)].map(
      (m) => m[1],
    ),
  );
  assert.ok(named.size > 30, "the help lists the commands");
  assert.deepEqual(
    [...named].filter((c) => !APART.includes(c) && !COMMANDS.includes(c)),
    [],
  );
  for (const line of WRITING)
    assert.equal(writes(glance(line.split(" "))), true, line);
  // Every command that can only read is run below.
  const read = reading({ pm: "", flows: "", issues: "" });
  for (const args of read)
    assert.equal(writes(glance(args)), false, args.join(" "));
  const run = new Set(read.map(([cmd]) => cmd));
  const always = ["bind", "unbind", "pull", "upgrade"];
  assert.deepEqual(COMMANDS.filter((c) => !run.has(c)).sort(), always.sort());
});

test("a reading command changes nothing in the map", async () => {
  const p = one();
  const outside = (/** @type {string} */ name, /** @type {object} */ body) => {
    fs.writeFileSync(place(name), JSON.stringify(body));
    return place(name);
  };
  const steps = [{ title: "Play", features: ["mx-01"] }];
  const files = {
    pm: outside("pm.json", { pmFeatures: { "mx-01": { phase: "later" } } }),
    flows: outside("flows.json", [{ id: "play", title: "Play", steps }]),
    issues: outside("issues.json", [{ number: 1, title: "mx-01 is loud" }]),
  };
  const code = ["app", CONFIG, "--code", "app", "--save", "--no-save"];
  assert.equal((await command(p.root, code)).code, 0);
  say(p, "mx-05", "not saved yet");
  const before = [treeOf(folder(p)), tip(p)];
  for (const args of reading(files)) {
    const r = await command(p.root, args);
    assert.equal(r.code, 0, args.join(" ") + r.out + r.err);
    assert.deepEqual([treeOf(folder(p)), tip(p)], before, args.join(" "));
  }
});

test("somebody types while a reading command runs: it is not saved, and a writing one still saves", () => {
  const p = one();
  const at = tip(p);
  const typed = `fs.writeFileSync("${OTHER}", "[]"); console.log("read");`;
  const r = asCommand(p, typed, ["check", CONFIG]);
  assert.deepEqual([r.status, r.stdout, r.stderr], [0, "read\n", ""]);
  assert.equal(tip(p), at);
  assert.equal(inFolder(p, "status", "--porcelain"), "?? other.json");
  fs.rmSync(path.join(p.root, OTHER));
  assert.equal(asCommand(p, typed).status, 0);
  assert.notEqual(tip(p), at);
});

test("init makes no second map in the code of a project whose map has its own branch", async () => {
  const p = copy(gone);
  const init = () => command(p.root, ["init", "feature-map", "--name", "Two"]);
  const before = fs.readdirSync(p.root);
  const closed = await init();
  assert.deepEqual([closed.code, closed.out], [1, ""]);
  assert.match(closed.err, /on the branch feature-map\b/);
  assert.match(closed.err, /`where --checkout` opens it/);
  assert.deepEqual(fs.readdirSync(p.root), before);
  opened(p);
  const open = await init();
  assert.equal(open.code, 1);
  assert.match(open.err, /on the branch feature-map, open in \.feature-map\//);
  assert.equal(fs.existsSync(path.join(p.root, "tools")), false);
});
