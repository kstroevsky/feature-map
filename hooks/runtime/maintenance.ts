import { listingFrom, savedFrom } from "../live";
import { artifacts, context, node, readCollection, MARKER } from "./project";
import type { Ctx } from "./project";
import { blocked, lastMap, openMap, unknownText } from "./map";
import { shellArg } from "./tasks";
import {
  begun,
  change,
  changeWhole,
  commitSync,
  noteEnded,
  unfinishedText,
} from "./git";
import { ask, handOff, handedTo, heldText } from "./agents";
import { notNow } from "./newest";

const versionIn = (src: string) =>
  (/export const VERSION = "([^"]+)"/.exec(src) || [])[1] || "0.0.0";
export const newer = (a: string, b: string) => {
  const x = a.split(".").map((n) => parseInt(n, 10) || 0),
    y = b.split(".").map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++)
    if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
};

/** The project's copy of the tool and the plugin's: an update waits when the plugin's is newer. */
export async function toolVersions(
  $: any,
  c: Ctx,
): Promise<{ project: string; plugin: string }> {
  const project = (await $.fs.exists(c.tool))
    ? versionIn(await $.fs.read(c.tool))
    : "";
  const plugin = versionIn(await $.fs.read(`${$.plugin.root}/tool/bind.mjs`));
  return { project, plugin };
}

/** /designs doctor: one real round trip through every tool the plugin relies on, and the tool's own checks. */
export async function selfCheck($: any): Promise<string> {
  const c = await context($);
  if (!c) return `No ${MARKER} here.`;
  const lines: string[] = [];
  lines.push(`Artifact provider: ${artifacts($).driver}`);
  const ok = (good: boolean, text: string) =>
    lines.push(`${good ? "✓" : "✗"} ${text}`);
  const v = await toolVersions($, c);
  ok(
    !newer(v.plugin, v.project),
    `the project's tool is ${v.project}${newer(v.plugin, v.project) ? `; the plugin has ${v.plugin}: /designs upgrade` : ""}`,
  );
  const cv = c.canvases[0];
  if (cv) {
    try {
      const r = await artifacts($).listFiles(cv.url!);
      const l = listingFrom(r, (cv.artifact && cv.artifact.root) || "");
      ok(
        true,
        `${cv.title || cv.id}: ${Object.keys(l.files).length} files listed (read from the tool's ${l.via === "record" ? "typed record" : "text, as a fallback"})`,
      );
      const [path, sha] =
        Object.entries(l.files).sort((a, b) => a[0].localeCompare(b[0]))[0] ||
        [];
      if (path) {
        const rr = await artifacts($).readFile(
          cv.url!,
          path,
          `${c.pullDir}/doctor`,
        );
        const saved = savedFrom(rr, `${c.pullDir}/doctor/${path}`);
        ok(
          !!saved.sha &&
            (saved.sha.startsWith(sha!) || sha!.startsWith(saved.sha)),
          `reading ${path} gives the listed hash${saved.sha ? "" : " (no hash came back)"}`,
        );
      }
    } catch (err: any) {
      ok(false, `${cv.title || cv.id}: ${err && err.message}`);
    }
  }
  if (c.mk.map) {
    try {
      const r = await artifacts($).listFiles(c.mk.map);
      ok(
        Object.keys(listingFrom(r, "").files).length > 0,
        "the map lists its files",
      );
    } catch (err: any) {
      ok(false, `the map: ${err && err.message}`);
    }
    try {
      await readCollection($, c, "pmFeatures");
      ok(true, "the map's database answers");
    } catch (err: any) {
      ok(false, `the map's database: ${err && err.message}`);
    }
  } else ok(false, "no map URL in .feature-map.json");
  const d = await node($, c, ["doctor", c.cfgPath]);
  ok(
    d.exitCode === 0,
    d.exitCode === 0
      ? "the files and every reference check out"
      : "the files have problems:\n" + d.stdout.trim(),
  );
  return lines.join("\n");
}

/** /designs reorganize: moves an older project into the folder layout (the tool checks nothing reads differently), then rebuilds. */
export async function reorganize($: any): Promise<string> {
  const c = await context($);
  if (!c) return `No ${MARKER} here.`;
  if (await begun($, c)) return unfinishedText;
  const m = await change($, c, ["migrate", c.cfgPath, "--write"]);
  if (m.exitCode !== 0)
    return "Not reorganized: " + (m.stderr || m.stdout).trim().slice(0, 400);
  if (/already in the layout/.test(m.stdout)) {
    await noteEnded($, c);
    return "The feature map is already in the folder layout.";
  }
  const c2 = await context($);
  const d = c2 ? await node($, c2, ["doctor", c2.cfgPath]) : null;
  const b = c2 ? await changeWhole($, c2, ["build", c2.cfgPath], 180000) : null;
  const committed = c2
    ? await commitSync(
        $,
        c2,
        "feature-map: files moved into folders by who writes them",
        [
          "Nothing was changed, only moved: the tool read everything back and compared it.",
        ],
      )
    : "";
  return [
    m.stdout.trim(),
    d ? d.stdout.trim() : "",
    b && b.exitCode === 0
      ? "Rebuilt."
      : "Rebuild failed: see `bind.mjs build`.",
    committed.trim(),
  ]
    .filter(Boolean)
    .join("\n");
}

/** /designs upgrade: replaces the project's copy of the tool with the plugin's, then tests and rebuilds. */
export async function upgradeTool($: any): Promise<string> {
  const c = await context($);
  if (!c) return `No ${MARKER} here.`;
  const v = await toolVersions($, c);
  const line = ["node", `${$.plugin.root}/tool/bind.mjs`, "upgrade", c.root];
  // Changes in the copy may be somebody's work: giving them up is for the person, in a terminal.
  const byForce = `To replace the copy with the plugin's (${v.plugin}) and lose the changes in it: \`${line.map(shellArg).join(" ")} --force\``;
  if (!newer(v.plugin, v.project)) {
    const why = c.own ? unknownText(lastMap(c.root)) : "";
    if (why && !newer(v.project, v.plugin)) return `${why}\n${byForce}`;
    return why || `The project's tool is up to date (${v.project}).`;
  }
  // The upgrade and the build after it save the whole folder.
  if (await begun($, c)) return unfinishedText;
  const u = await $.process.run(line, { cwd: c.root, timeoutMs: 60000 });
  if (u.exitCode !== 0) {
    const said = (u.stderr || u.stdout).trim();
    return `Upgrade failed: ${said}${/--force/.test(said) ? `\n${byForce}` : ""}`;
  }
  // The copy on the branch is another one now: it is looked at again before it runs.
  const why = c.own ? blocked(await openMap($)) : "";
  if (why) return `Tool upgraded ${v.project} → ${v.plugin}. ${why}`;
  const t = await $.process.run(
    [
      "env",
      `FEATURE_MAP_CONFIG=${c.cfgPath}`,
      "node",
      "--test",
      `${$.plugin.root}/tool/test/bind.test.mjs`,
    ],
    { cwd: c.root, timeoutMs: 180000 },
  );
  const tests = /# pass (\d+)[\s\S]*# fail (\d+)/.exec(t.stdout) || [];
  const b = await node($, c, ["build", c.cfgPath], 180000);
  const checked = c.own ? await selfCheck($) : "";
  $.ui.status(`designs: tool ${v.plugin}`);
  const head = [
    `[feature-map] Upgraded the project's feature-map tool from ${v.project} to ${v.plugin}:`,
    u.stdout.trim(),
    `Tests: ${tests[1] || "?"} passed, ${tests[2] || "?"} failed.`,
    ...(checked ? ["Checks with the new copy:", checked] : []),
  ];
  // Failing (or unreadable) tests need the person; a clean upgrade only needs publishing.
  const done = `Tool upgraded ${v.project} → ${v.plugin}`;
  for (const [bad, what, looked] of [
    [tests[2] !== "0", "failures", "tests need a look"],
    [/^✗/m.test(checked), "failed checks", "its checks need a look"],
  ] as const)
    if (bad) {
      const show = `Show me the ${what} before publishing. `;
      ask($, c, head, b.stdout, show, await notNow($, c));
      return `${done}; ${looked}.`;
    }
  const who = await handOff($, c, head, b.stdout, []);
  return who.hold
    ? `${done}; tests pass${heldText(who)}`
    : `${done}; tests pass; ${handedTo(who.to)} publishes.`;
}
