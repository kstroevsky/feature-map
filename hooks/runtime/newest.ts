// A map on a branch of its own is published only from a build of the newest map and code. Every checkout has a build of
// its own: one that is behind, or has edits nobody else has, would put an older map in the place of a newer one.

import { joinBuilds } from "../live";
import { begun, changeWhole, commitSync } from "./git";
import { blocked, lastMap, openMap } from "./map";
import type { MapStatus } from "./map";
import type { Ctx } from "./project";

/** Builds in a row, each of a map or code that had changed again. */
const TRIES = 3;

/** The tool's reason goes into prompts: one line of it. */
const line = (text = "") => text.replace(/\s+/g, " ").slice(0, 600);
const holdOf = (map: MapStatus | null) =>
  map?.build
    ? line(map.hold)
    : "nobody could say whether the last build is of the newest map and code";

/** The edits in the map's folder that nobody saved, as the last look found them; "" without any. */
export const editsIn = (c: Ctx) => (c.own ? line(lastMap(c.root)?.edits) : "");

async function look($: any): Promise<MapStatus | null> {
  const map = await openMap($);
  const why = blocked(map);
  if (why) throw new Error(why);
  return map;
}

/**
 * Builds the map again when its last build is not of the newest map and code, and saves what that changed.
 * `alone`: nobody asked for it, so what somebody has not saved yet is theirs to finish.
 * @returns build: what the builds said, `build` with them; saved: for the person; hold: why it must not be published
 */
export async function newest(
  $: any,
  c: Ctx,
  build = "",
  alone = false,
): Promise<{ build: string; saved: string; hold: string }> {
  let saved = "";
  if (!c.own) return { build, saved, hold: "" };
  // A save now would be one of half a sync.
  if (await begun($, c))
    return {
      ...{ build, saved },
      hold: "an earlier check stopped before what it changed was saved, and /designs goes on with it",
    };
  for (let n = 0; ; n += 1) {
    const map = await look($);
    if (alone && editsIn(c)) return { build, saved, hold: editsIn(c) };
    if (!map?.build || map.build === "current")
      return { build, saved, hold: holdOf(map) };
    if (n === TRIES)
      return {
        ...{ build, saved },
        hold: "the map or its code changed during every build, and the next check builds it again",
      };
    const b = await changeWhole($, c, ["build", c.cfgPath], 180000);
    build = joinBuilds(build, b.stdout);
    saved = await commitSync(
      $,
      c,
      "feature-map: built from the newest map and code",
      [],
    );
  }
}

/** Why the last build must not be published now, or "". Nothing is built: the next check does that. */
export async function notNow($: any, c: Ctx): Promise<string> {
  if (!c.own) return "";
  const map = await look($);
  return (
    holdOf(map) ||
    (map && map.build && map.build !== "current"
      ? "the map or its code has changed since this build, and the next check makes a new one"
      : "")
  );
}
