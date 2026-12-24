import { listingFrom, savedFrom, publishProblems } from "../live";
import { artifacts, hhmm, outDir } from "./project";
import type { Ctx } from "./project";
import {
  clearUncertainAgents,
  hasActiveAgent,
  hasActiveAgents,
  spawnAgent,
  submit,
} from "./agents";
import { NotSaved } from "./git";
import { newest, notNow } from "./newest";
import type { Tier } from "../live";

// ---------- checking that the map is the project's latest build ----------

type Built = {
  buildId: string;
  /** The build's id without the record of the last sync: equal ids show viewers the same map. */
  contentId?: string;
  files: Record<string, string>;
  summary: string[];
};

type LiveCheck =
  | { status: "verified"; problems: [] }
  | { status: "mismatch"; problems: string[] }
  | { status: "unavailable"; problems: string[] };

type PublishBlock = {
  version: 1;
  mapUrl: string;
  buildId: string;
  status: "pending" | "blocked" | "uncertain";
  attempts: number;
  reason: string;
  updatedAt: string;
};

type PublishBlockRead = { block: PublishBlock | null; invalid: boolean };

const publishedIds = new Map<string, string>();
const checksInFlight = new Set<string>();
const publishKey = (c: Ctx) => `${c.root}\0${c.mk.map || ""}`;
const publishBlockPath = (c: Ctx) => `${c.pullDir}/publish-blocked.json`;

const errorText = (err: any) =>
  String(err && err.message ? err.message : err || "unknown error");

export async function readBuilt($: any, c: Ctx): Promise<Built | null> {
  const f = `${outDir(c)}/build.json`;
  if (!(await $.fs.exists(f))) return null;
  try {
    const b = JSON.parse(await $.fs.read(f));
    if (
      !b ||
      typeof b.buildId !== "string" ||
      !b.buildId ||
      !b.files ||
      typeof b.files !== "object" ||
      Array.isArray(b.files)
    )
      return null;
    return {
      buildId: b.buildId,
      ...(typeof b.contentId === "string" && b.contentId
        ? { contentId: b.contentId }
        : {}),
      files: b.files,
      summary: Array.isArray(b.summary) ? b.summary : [],
    };
  } catch {
    return null;
  }
}

export async function knownPublished($: any, c: Ctx): Promise<string> {
  const key = publishKey(c);
  if (publishedIds.has(key)) return publishedIds.get(key)!;
  const f = `${c.pullDir}/published.json`;
  try {
    if (await $.fs.exists(f)) {
      const saved = JSON.parse(await $.fs.read(f));
      const id =
        saved && (!saved.mapUrl || saved.mapUrl === c.mk.map)
          ? String(saved.buildId || "")
          : "";
      publishedIds.set(key, id);
      return id;
    }
  } catch {
    // The live map will be checked when no known publication can be established.
  }
  publishedIds.set(key, "");
  return "";
}

async function readPublishBlock($: any, c: Ctx): Promise<PublishBlockRead> {
  const f = publishBlockPath(c);
  try {
    if (!(await $.fs.exists(f))) return { block: null, invalid: false };
    const saved = JSON.parse(await $.fs.read(f));
    if (saved && saved.mapUrl && saved.mapUrl !== c.mk.map)
      return { block: null, invalid: false };
    if (
      !saved ||
      saved.version !== 1 ||
      saved.mapUrl !== c.mk.map ||
      typeof saved.buildId !== "string" ||
      !["pending", "blocked", "uncertain"].includes(saved.status) ||
      !Number.isInteger(saved.attempts) ||
      saved.attempts < 0 ||
      typeof saved.reason !== "string"
    )
      return { block: null, invalid: true };
    return { block: saved as PublishBlock, invalid: false };
  } catch {
    return { block: null, invalid: true };
  }
}

async function writePublishBlock(
  $: any,
  c: Ctx,
  block: Omit<PublishBlock, "version" | "mapUrl" | "updatedAt">,
) {
  const saved: PublishBlock = {
    version: 1,
    mapUrl: c.mk.map!,
    ...block,
    updatedAt: new Date(await $.clock.now()).toISOString(),
  };
  await $.fs.write(publishBlockPath(c), JSON.stringify(saved, null, 2) + "\n");
}

export async function clearPublishBlock($: any, c: Ctx): Promise<void> {
  const f = publishBlockPath(c);
  if (await $.fs.exists(f)) await $.fs.remove(f);
}

export async function blockPublish(
  $: any,
  c: Ctx,
  b: Built,
  reason: string,
): Promise<boolean> {
  const current = await readPublishBlock($, c);
  const changed =
    current.invalid ||
    !current.block ||
    current.block.status !== "blocked" ||
    current.block.reason !== reason;
  await writePublishBlock($, c, {
    buildId: b.buildId,
    status: "blocked",
    attempts: current.block?.attempts || 0,
    reason,
  });
  return changed;
}

/** Reads the live map and distinguishes content mismatches from failed verification. */
async function checkLive($: any, c: Ctx, b: Built): Promise<LiveCheck> {
  let r: any;
  try {
    r = await artifacts($).listFiles(c.mk.map!);
  } catch (err) {
    return {
      status: "unavailable",
      problems: [`could not list the map: ${errorText(err)}`],
    };
  }
  if (!r || r.deny || r.isError)
    return {
      status: "unavailable",
      problems: [`could not list the map: ${r.deny || r.text || "no answer"}`],
    };

  let live: Record<string, string>;
  try {
    live = listingFrom(r, "").files;
  } catch (err) {
    return {
      status: "unavailable",
      problems: [`the map's file list is unreadable: ${errorText(err)}`],
    };
  }

  let rr: any;
  try {
    rr = await artifacts($).readFile(
      c.mk.map!,
      "index.html",
      `${c.pullDir}/published`,
    );
  } catch (err) {
    return {
      status: "unavailable",
      problems: [`could not read the map's page: ${errorText(err)}`],
    };
  }
  if (!rr || rr.deny || rr.isError)
    return {
      status: "unavailable",
      problems: [`could not read the map's page: ${rr.deny || rr.text || ""}`],
    };

  try {
    const page = String(
      await $.fs.read(savedFrom(rr, `${c.pullDir}/published/index.html`).path),
    );
    const problems = publishProblems(b, live, page);
    return problems.length
      ? { status: "mismatch", problems }
      : { status: "verified", problems: [] };
  } catch (err) {
    return {
      status: "unavailable",
      problems: [`the map's page could not be inspected: ${errorText(err)}`],
    };
  }
}

async function recordPublished($: any, c: Ctx, b: Built) {
  publishedIds.set(publishKey(c), b.buildId);
  await $.fs.write(
    `${c.pullDir}/published.json`,
    JSON.stringify({
      buildId: b.buildId,
      ...(b.contentId ? { contentId: b.contentId } : {}),
      mapUrl: c.mk.map,
      checkedAt: new Date(await $.clock.now()).toISOString(),
    }) + "\n",
  );
  await clearPublishBlock($, c);
}

/**
 * Whether the map already shows what the latest build shows, so it needs no publish: the build's content id is the one
 * last published, and the live map, checked by its files and page, still is that content. Records the build as
 * published when so. Changes viewers can see (a board's drawing, title or size, a binding) give a new content id.
 */
export async function alreadyShown($: any, c: Ctx): Promise<boolean> {
  const b = await readBuilt($, c);
  if (!b || !b.contentId || !c.mk.map) return false;
  const f = `${c.pullDir}/published.json`;
  try {
    if (!(await $.fs.exists(f))) return false;
    const saved = JSON.parse(await $.fs.read(f));
    if (!saved || saved.mapUrl !== c.mk.map || saved.contentId !== b.contentId)
      return false;
  } catch {
    return false;
  }
  if ((await readPublishBlock($, c)).block) return false;
  const check = await checkLive($, c, b);
  if (check.status !== "verified") return false;
  await recordPublished($, c, b);
  return true;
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
    `Page to publish: ${outDir(c)}/index.html`,
    `Map: ${c.mk.map}`,
    `Files map: ${JSON.stringify(files)}`,
    `Build: ${b.buildId} (the mod checks the published map against it)`,
    'Before publishing, read the destination map\'s index.html in this session with Artifact(action: "read", url: the map URL above, path: "index.html"). If that read is denied or fails, stop and report NEEDS DECISION.',
    "If publishing is denied, fails, or conflicts, stop and report NEEDS DECISION. Do not retry on your own.",
    "Do not pass capabilities or force so the destination keeps its stored capabilities.",
  ].join("\n");
}

function verificationPrompt(c: Ctx, b: Built, reason: string): string {
  return [
    `[feature-map] Publishing is paused for build ${b.buildId}.`,
    `Map: ${c.mk.map}`,
    `Reason: ${reason}`,
    "The destination could not be verified. Resolve the Artifact access or read problem first. Do not publish while its current state is unknown.",
    "After the destination can be read, use /designs for a deliberate retry.",
  ].join("\n");
}

function uncertainSpawnPrompt(c: Ctx, b: Built, reason: string): string {
  return [
    `[feature-map] The publisher spawn outcome for build ${b.buildId} is uncertain.`,
    `Map: ${c.mk.map}`,
    `Reason: ${reason}`,
    "A publisher agent may already be running. Check active agents and the destination map before taking further action. Do not start a duplicate publisher or publish from this session until the first attempt's state is known.",
    "If the agent reports, the mod will verify the map. If no agent is active, ask whether to retry with /designs.",
  ].join("\n");
}

async function startPublisher(
  $: any,
  c: Ctx,
  b: Built,
  attempts: number,
  why: string,
): Promise<{ status: "started" | "denied" | "uncertain"; message: string }> {
  await writePublishBlock($, c, {
    buildId: b.buildId,
    status: "pending",
    attempts,
    reason:
      "A publisher agent was requested and its result is awaiting verification.",
  });

  const result = await spawnAgent($, c, "publisher", publishPrompt(c, b, why));
  if (result.status === "started")
    return {
      status: "started",
      message: `Build ${b.buildId} was not on the map; the publisher agent publishes it.`,
    };

  if (result.status === "denied") {
    const reason = `The publisher agent could not start: ${result.reason}`;
    await writePublishBlock($, c, {
      buildId: b.buildId,
      status: "blocked",
      attempts,
      reason,
    });
    submit($, {
      text: publishPrompt(
        c,
        b,
        `${reason} Publish from the main session after reading the destination page.`,
      ),
    });
    return {
      status: "denied",
      message: `The publisher agent could not start. The main session was asked to publish build ${b.buildId}.`,
    };
  }

  await writePublishBlock($, c, {
    buildId: b.buildId,
    status: "uncertain",
    attempts,
    reason: result.reason,
  });
  submit($, { text: uncertainSpawnPrompt(c, b, result.reason) });
  return {
    status: "uncertain",
    message: `The publisher start is uncertain for build ${b.buildId}. Check the active agent before retrying.`,
  };
}

/** Verifies a reported publication and permits one automatic retry for a confirmed content mismatch. */
export async function confirmPublish(
  $: any,
  c: Ctx,
  setLast: (message: string) => void,
  reportedTier?: Tier | "main",
): Promise<void> {
  const key = publishKey(c);
  if (checksInFlight.has(key)) return;
  checksInFlight.add(key);
  try {
    const b = await readBuilt($, c);
    if (!b || !c.mk.map) return;
    const saved = await readPublishBlock($, c);
    const check = await checkLive($, c, b);
    const time = await hhmm($);

    if (check.status === "verified") {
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

    if (check.status === "unavailable" || saved.invalid) {
      const reason = saved.invalid
        ? "The saved publishing state is unreadable."
        : check.problems.join("; ");
      const changed = await blockPublish($, c, b, reason);
      setLast(`${time} · the map could not be verified: ${reason}.`);
      $.ui.status("designs: map not verified, publishing paused");
      if (changed) submit($, { text: verificationPrompt(c, b, reason) });
      return;
    }

    if (hasActiveAgents(c)) return;

    const why = await notNow($, c);
    if (why) {
      // The agent has reported, so its attempt is over; the next build is another one.
      if (saved.block && saved.block.status !== "blocked")
        await clearPublishBlock($, c);
      setLast(
        `${time} · the map is not build ${b.buildId}. Not published: ${why}.`,
      );
      $.ui.status("designs: not published, see /designs status");
      return;
    }

    const block = saved.block;
    // A normal design-sync handoff or main-session publish is already one
    // attempt, even if it did not originate from ensurePublished().
    const attempts = block?.attempts ?? (reportedTier ? 1 : 0);
    const retryAllowed =
      attempts < 2 &&
      (!block ||
        (reportedTier === "publisher" &&
          (block.status === "pending" || block.status === "uncertain")));

    if (retryAllowed) {
      const started = await startPublisher(
        $,
        c,
        b,
        attempts + 1,
        `The last publish of build ${b.buildId} did not reach the map (${check.problems.join("; ")}). Publish it again.`,
      );
      setLast(
        `${time} · publish of build ${b.buildId} not confirmed (${check.problems.join("; ")}); ${started.message}`,
      );
      $.ui.status(
        started.status === "started"
          ? "designs: publish not confirmed, trying once more"
          : "designs: publishing needs attention",
      );
      return;
    }

    const reason =
      block?.status === "blocked"
        ? block.reason
        : `The map still differs from build ${b.buildId} after ${attempts} publisher attempt(s): ${check.problems.join("; ")}`;
    const changed = await blockPublish($, c, b, reason);
    setLast(
      `${time} · the map is not build ${b.buildId}: ${check.problems.join("; ")}.`,
    );
    $.ui.status("designs: publish failed → Claude");
    if (changed)
      submit($, {
        text: [
          `[feature-map] The map could not be confirmed as build ${b.buildId}:`,
          ...check.problems.map((p) => "- " + p),
          "",
          "Summary of that build (written by the tool):",
          ...b.summary.map((l) => "- " + l),
          "",
          "Publishing is paused. Tell me what differs and ask whether to retry.",
        ].join("\n"),
      });
  } catch (err) {
    const reason = `Could not verify the map: ${errorText(err)}`;
    const b = await readBuilt($, c);
    if (b && c.mk.map) {
      const changed = await blockPublish($, c, b, reason).catch(() => false);
      if (changed) submit($, { text: verificationPrompt(c, b, reason) });
    }
    setLast(`${await hhmm($)} · ${reason}.`);
    $.ui.status("designs: map not checked, see /designs status");
  } finally {
    checksInFlight.delete(key);
  }
}

/** At a quiet check, publish a build that has not reached the map. */
export async function ensurePublished(
  $: any,
  c: Ctx,
  manualRetry = false,
): Promise<string> {
  const key = publishKey(c);
  if (checksInFlight.has(key)) return "";
  checksInFlight.add(key);
  try {
    if (!c.mk.map) return "";
    for (;;) {
      const said = await publishLatest($, c, manualRetry);
      if (said !== null) return said;
    }
  } catch (err) {
    if (err instanceof NotSaved) throw err;
    return ` Could not establish a safe publishing state: ${errorText(err)}.`;
  } finally {
    checksInFlight.delete(key);
  }
}

/** One try of it. Null when the last agent finished meanwhile: what it left has not been looked at. */
async function publishLatest(
  $: any,
  c: Ctx,
  manualRetry: boolean,
): Promise<string | null> {
  // An agent at work in the map's folder has not finished: nothing is built or saved under its hands.
  const now = hasActiveAgents(c) ? null : await newest($, c, "", !manualRetry);
  const built = now ? now.saved : "";
  const b = await readBuilt($, c);
  if (!b) return built;

  const saved = await readPublishBlock($, c);
  let block = saved.block;
  const known = await knownPublished($, c);
  const check = await checkLive($, c, b);
  if (check.status === "verified") {
    if (known !== b.buildId || block || saved.invalid)
      await recordPublished($, c, b);
    return built;
  }

  if (now && now.hold) return `${built} Not published: ${now.hold}.`;

  if (check.status === "unavailable") {
    const reason = check.problems.join("; ");
    const changed = await blockPublish($, c, b, reason);
    if (changed) submit($, { text: verificationPrompt(c, b, reason) });
    return `${built} Could not verify the destination map. Publishing is paused: ${reason}.`;
  }

  if (saved.invalid && !manualRetry) {
    const reason = "The saved publishing state is unreadable.";
    const changed = await blockPublish($, c, b, reason);
    if (changed) submit($, { text: verificationPrompt(c, b, reason) });
    return ` Publishing is paused because its saved state is unreadable. Review it and run /designs for a deliberate retry.`;
  }

  // A confirmed failure of an older build should not indefinitely block a new one.
  // Pending or uncertain attempts may still be publishing the older build.
  if (
    block &&
    block.buildId !== b.buildId &&
    block.status === "blocked" &&
    !hasActiveAgents(c)
  ) {
    await clearPublishBlock($, c);
    block = null;
  }

  if (block) {
    if (block.status === "pending" && hasActiveAgent(c, "publisher"))
      return ` Publisher agent is still working on build ${b.buildId}.`;

    if (hasActiveAgent(c, "publisher"))
      return ` Publisher agent is still active for build ${b.buildId}.`;

    if (hasActiveAgents(c, "publisher"))
      return " Another feature-map agent is still working. Publishing will wait for its report.";

    if (!manualRetry) {
      if (block.status === "pending") {
        const reason =
          "A previous publisher attempt has no matching agent report.";
        const changed = await blockPublish($, c, b, reason);
        if (changed) submit($, { text: uncertainSpawnPrompt(c, b, reason) });
      }
      return ` Publishing is paused for build ${b.buildId}. ${block.reason} Run /designs for a deliberate retry after reviewing the destination.`;
    }

    await clearPublishBlock($, c);
    if (block.status === "uncertain") clearUncertainAgents(c, "publisher");
  } else if (saved.invalid && manualRetry) {
    await clearPublishBlock($, c);
  }

  if (hasActiveAgents(c))
    return " A feature-map agent is still working. Publishing will wait for its report.";

  if (c.own && !now) return null;

  const started = await startPublisher(
    $,
    c,
    b,
    1,
    `The project's latest build (${b.buildId}) is not on the map (${check.problems.join("; ")}). Publish it.`,
  );
  return `${built} ${started.message}`;
}
