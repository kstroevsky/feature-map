import { listingFrom, savedFrom, publishProblems } from "../live";
import { artifacts, hhmm, outDir } from "./project";
import type { Ctx } from "./project";
import { mine, pending, spawnAgent, submit } from "./agents";

// ---------- checking that the map is the project's latest build ----------

type Built = {
  buildId: string;
  files: Record<string, string>;
  summary: string[];
};
// Publish attempts per build id: the publisher gets two, then the person is told.
const attempts: Record<string, number> = {};
let publishedId = "";

export async function readBuilt($: any, c: Ctx): Promise<Built | null> {
  const f = `${outDir(c)}/build.json`;
  if (!(await $.fs.exists(f))) return null;
  try {
    const b = JSON.parse(await $.fs.read(f));
    return b && b.buildId ? b : null;
  } catch {
    return null;
  }
}
export async function knownPublished($: any, c: Ctx): Promise<string> {
  if (publishedId) return publishedId;
  const f = `${c.pullDir}/published.json`;
  try {
    if (await $.fs.exists(f))
      publishedId = String(JSON.parse(await $.fs.read(f)).buildId || "");
  } catch {
    /* unknown */
  }
  return publishedId;
}
/** Reads the live map (its file list and its page) and compares it with the build. */
async function checkLive($: any, c: Ctx, b: Built): Promise<string[]> {
  const r = await artifacts($).listFiles(c.mk.map!);
  if (r.deny || r.isError)
    return [`could not list the map: ${r.deny || r.text || "no answer"}`];
  let live: Record<string, string>;
  try {
    live = listingFrom(r, "").files;
  } catch (err: any) {
    return [`the map's file list is unreadable: ${err && err.message}`];
  }
  const rr = await artifacts($).readFile(
    c.mk.map!,
    "index.html",
    `${c.pullDir}/published`,
  );
  if (rr.deny || rr.isError)
    return [`could not read the map's page: ${rr.deny || rr.text || ""}`];
  const page = String(
    await $.fs.read(savedFrom(rr, `${c.pullDir}/published/index.html`).path),
  );
  return publishProblems(b, live, page);
}
async function recordPublished($: any, c: Ctx, b: Built) {
  publishedId = b.buildId;
  await $.fs.write(
    `${c.pullDir}/published.json`,
    JSON.stringify({
      buildId: b.buildId,
      checkedAt: new Date(await $.clock.now()).toISOString(),
    }) + "\n",
  );
}
function publishPrompt(c: Ctx, b: Built, why: string): string {
  const files: Record<string, string> = {};
  for (const k of Object.keys(b.files)) files[k] = `${outDir(c)}/${k}`;
  return [
    `[feature-map] ${why}`,
    "",
    "Summary (written by the tool; show it as it is):",
    ...b.summary.map((l) => "- " + l),
    "",
    `Project root: ${c.root}`,
    "Changed files to read in full before publishing: none (the page is the project's own build)",
    `Page to publish: ${outDir(c)}/index.html`,
    `Map: ${c.mk.map}`,
    `Files map: ${JSON.stringify(files)}`,
    `Build: ${b.buildId} (the mod checks the published map against it)`,
  ].join("\n");
}
/**
 * After a publish was reported: is the live map this build? Yes: recorded. No: the publisher tries once more;
 * after that the person is told exactly what differs. Runs from a timer, never inside the report's hook.
 */
export async function confirmPublish(
  $: any,
  c: Ctx,
  setLast: (message: string) => void,
): Promise<void> {
  const b = await readBuilt($, c);
  if (!b || !c.mk.map) return;
  const problems = await checkLive($, c, b);
  const time = await hhmm($);
  if (!problems.length) {
    await recordPublished($, c, b);
    setLast(
      [
        `${time} · the map is build ${b.buildId}, published and checked.`,
        ...b.summary.map((l) => "  " + l),
      ].join("\n"),
    );
    $.ui.status(`designs ✓ ${time} · published, checked`);
    return;
  }
  const n = (attempts[b.buildId] = (attempts[b.buildId] || 0) + 1);
  if (
    n < 2 &&
    (await spawnAgent(
      $,
      "publisher",
      publishPrompt(
        c,
        b,
        `The last publish of build ${b.buildId} did not reach the map (${problems.join("; ")}). Publish it again.`,
      ),
    ))
  ) {
    setLast(
      `${time} · publish of build ${b.buildId} not confirmed (${problems.join("; ")}); trying again.`,
    );
    $.ui.status("designs: publish not confirmed, trying again");
    return;
  }
  setLast(
    `${time} · the map is not build ${b.buildId}: ${problems.join("; ")}.`,
  );
  $.ui.status("designs: publish failed → Claude");
  submit($, {
    text: [
      `[feature-map] The map could not be confirmed as build ${b.buildId} after ${n} tries:`,
      ...problems.map((p) => "- " + p),
      "",
      "Summary of that build (written by the tool):",
      ...b.summary.map((l) => "- " + l),
      "",
      "Tell me, and ask whether to publish it from here.",
    ].join("\n"),
  });
}
/** At a quiet check: a build that never reached the map (a publish that failed, a session that closed first) is published now. */
export async function ensurePublished($: any, c: Ctx): Promise<string> {
  const b = await readBuilt($, c);
  if (!b || !c.mk.map || mine.size || Object.values(pending).some((n) => n > 0))
    return "";
  if (b.buildId === (await knownPublished($, c))) return "";
  const problems = await checkLive($, c, b);
  if (!problems.length) {
    await recordPublished($, c, b);
    return "";
  }
  if ((attempts[b.buildId] || 0) >= 2)
    return ` The map is still not build ${b.buildId}.`;
  attempts[b.buildId] = (attempts[b.buildId] || 0) + 1;
  const started = await spawnAgent(
    $,
    "publisher",
    publishPrompt(
      c,
      b,
      `The project's latest build (${b.buildId}) is not on the map (${problems.join("; ")}). Publish it.`,
    ),
  );
  return started
    ? ` Build ${b.buildId} was not on the map; the publisher agent publishes it.`
    : "";
}
