import { buildParts, tierFor } from "../live";
import type { Tier } from "../live";
import { outDir } from "./project";
import type { Ctx } from "./project";

// Agents this mod started, by id: their reports go to the status line and /designs status, not to the chat.
export const mine = new Map<string, Tier>();
// Started agents whose id did not come back: their reports are recognised by type instead.
export const pending: Record<Tier, number> = {
  publisher: 0,
  fixer: 0,
  analyst: 0,
};
export function handedTo(who: Tier | "main"): string {
  return who === "main" ? "Claude" : `the ${who} agent`;
}

const TIER_TEXT: Record<Tier, string> = {
  publisher: "publish",
  fixer: "repair bindings and publish",
  analyst: "rebind and publish",
};

function taskLines(head: string[], build: string): string[] {
  const p = buildParts(build);
  return [
    ...head,
    "",
    p.summary,
    ...(p.report.length
      ? [
          "Summary (written by the tool; show it as it is):",
          ...p.report.map((l) => "- " + l),
        ]
      : []),
    ...(p.affected.length
      ? ["Features affected (feature ids):", ...p.affected]
      : []),
    ...(p.changes.length
      ? ["Element changes:", ...p.changes.slice(0, 40)]
      : []),
    ...(p.drift.length
      ? ["Binding problems and offered fixes:", ...p.drift]
      : ["No binding problems."]),
  ];
}

/**
 * Sends Claude a prompt from a moment later. A hook that holds the turn (a command, an agent's report) may not
 * submit one itself: the host refuses it, since the prompt would wait on that very turn.
 */
export function submit($: any, prompt: { text: string }) {
  $.clock.after(1, () => {
    Promise.resolve($.prompt.submit(prompt)).catch(() => {
      /* the session is closing */
    });
  });
}

/** Claude in the main session: for what needs the person (failed tests, a call an agent handed back), or when no agent can start. */
export function ask($: any, c: Ctx, head: string[], build: string, extra = "") {
  const dir = c.mk.config.replace(/[^/]+$/, "");
  submit($, {
    text: [
      ...taskLines(head, build),
      "",
      `${extra}Read each changed file in full, publish ${dir}${c.cfg.out || "dist"}/index.html to ${c.mk.map || "the feature map"} with files ${buildParts(build).files} keeping its stored capabilities, then show me the summary above as it is. Never write to the designs. The mod checks the published map against build ${buildParts(build).id || "(no id)"} afterwards.`,
    ].join("\n"),
  });
}

/**
 * Hands a rebuilt map to the agent of its tier (see `tierFor`); the main session hears back only when a call needs
 * the person. `read` lists the changed files the agent reads in full before publishing.
 */
export async function handOff(
  $: any,
  c: Ctx,
  head: string[],
  build: string,
  read: string[],
  extra = "",
): Promise<Tier | "main"> {
  const tier = tierFor(build);
  const p = buildParts(build);
  const prompt = [
    ...taskLines(head, build),
    "",
    `Project root: ${c.root}`,
    `Tool: ${c.tool}`,
    `Config: ${c.cfgPath}`,
    `Previous copies of replaced boards: ${c.cfgDir}/${c.cfg.historyDir || "history"}`,
    `Changed files to read in full before publishing: ${read.length ? read.join(" | ") : "none (the page is the project's own build)"}`,
    `Page to publish: ${outDir(c)}/index.html`,
    `Map: ${c.mk.map || "(no map URL in .feature-map.json: do not publish, say so)"}`,
    `Files map: ${p.files}`,
    `Build: ${p.id || "(no id)"} (the mod checks the published map against it)`,
    ...(extra ? ["", extra] : []),
  ].join("\n");
  if (await spawnAgent($, tier, prompt)) return tier;
  ask($, c, head, build, extra);
  return "main";
}

/** Starts one of the plugin's agents; false when none could start. */
export async function spawnAgent(
  $: any,
  tier: Tier,
  prompt: string,
): Promise<boolean> {
  try {
    const r = await $.agent.spawn({
      prompt,
      subagentType: `feature-map:${tier}`,
      description: `Feature map: ${TIER_TEXT[tier]}`,
    });
    if (r && !r.deny) {
      if (r.agentId) mine.set(r.agentId, tier);
      else pending[tier]++;
      return true;
    }
  } catch {
    /* no agent could start */
  }
  return false;
}
