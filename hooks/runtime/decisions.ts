import { context, featuresFile, MARKER, node, readCollection } from "./project";
import type { Ctx } from "./project";
import { handOff, handedTo } from "./agents";

/** Accepted fixes waiting in heal.json and the map's database: apply them and rebuild. */
export async function applyAcceptedFixes(
  $: any,
  c: Ctx,
  alsoHead: string[] = [],
): Promise<string | null> {
  const healFile = `${c.cfgDir}/${c.cfg.heal || "heal.json"}`;
  if (!(await $.fs.exists(healFile))) return null;
  const offered: { key: string }[] = JSON.parse(await $.fs.read(healFile));
  const accepted = await readCollection($, c, "pmHeal");
  const keys = offered
    .map((x) => x.key)
    .filter((k) => accepted[k] && accepted[k].accepted);
  if (!keys.length) return null;
  const h = await node($, c, ["heal", c.cfgPath, "--accept", keys.join(",")]);
  const b = await node($, c, ["build", c.cfgPath], 180000);
  const who = await handOff(
    $,
    c,
    [
      "[feature-map] Fixes accepted in the map were applied to the binding rules:",
      h.stdout.trim(),
      ...alsoHead,
    ],
    b.stdout,
    [],
  );
  return `${keys.length} accepted fix(es) applied; handed to ${handedTo(who)} to publish.`;
}

export type Folded = { lines: string[]; added: number; snapshot?: boolean };
// Every collection of calls; the snapshot (committed with the project) keeps them all, not only what folds into the files.
const PM_CALLS = [
  "pmFeatures",
  "pmSuggestions",
  "pmDecisions",
  "pmFlows",
  "pmVariants",
  "pmIdeas",
  "pmHeal",
  "pmLists",
];

/**
 * Writes the product manager's calls from the map's database into the project's files: phase moves and accepted
 * additions into the feature list, variant choices into the bindings. The map already shows these calls, so only an
 * added feature needs the map published again. A second run finds nothing to do.
 */
export async function foldInto($: any, c: Ctx): Promise<Folded | null> {
  if (!c.mk.map) return null;
  const pm: Record<string, any> = {};
  for (const col of PM_CALLS) pm[col] = await readCollection($, c, col);
  await $.fs.write(`${c.pullDir}/pm-export.json`, JSON.stringify(pm, null, 1));
  const f = await node($, c, [
    "fold",
    c.cfgPath,
    "--pm",
    `${c.pullDir}/pm-export.json`,
    "--write",
  ]);
  if (f.exitCode !== 0)
    throw new Error(
      "fold failed: " + (f.stderr || f.stdout).trim().slice(0, 200),
    );
  const snapshot = /^snapshot of the map's calls written/m.test(f.stdout);
  if (/nothing to fold/.test(f.stdout) && !snapshot) return null;
  const lines = f.stdout
    .split("\n")
    .filter((l: string) => /^\s{2}\S/.test(l))
    .map((l: string) => l.trim());
  return {
    lines,
    added: lines.filter((l: string) => /^add\s/.test(l)).length,
    snapshot,
  };
}
export const foldHead = (f: Folded) => [
  "The product manager's calls in the map were written into the project's files (review them with git diff):",
  ...f.lines.map((l) => "- " + l),
];

/** Folds the product manager's calls into the project: phase moves and accepted additions into the feature list, variant choices into the bindings. */
export async function foldDecisions($: any): Promise<string> {
  const c = await context($);
  if (!c) return `No ${MARKER} here.`;
  if (!c.mk.map) return "The marker names no map URL to read decisions from.";
  let folded: Folded | null;
  try {
    folded = await foldInto($, c);
  } catch (err: any) {
    return (
      "Could not fold: " + (err && err.message ? err.message : String(err))
    );
  }
  if (!folded)
    return "Nothing to fold: no phase moves, accepted additions or variant choices waiting.";
  const b = await node($, c, ["build", c.cfgPath], 180000);
  const head = foldHead(folded);
  if (!folded.added)
    return (
      head.join("\n") +
      "\nThe map already shows these calls: nothing to publish."
    );
  const who = await handOff(
    $,
    c,
    [
      "[feature-map] " + head[0],
      ...head.slice(1),
      "Accepted additions show as features only once the map is published again.",
    ],
    b.stdout,
    [featuresFile(c)],
  );
  return (
    head.join("\n") +
    `\n${handedTo(who)} publishes the map so the added features show.`
  );
}
