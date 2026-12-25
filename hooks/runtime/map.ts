// A map on a branch of its own is opened in the project's hidden folder `.feature-map/`, by the plugin's own copy of
// the tool: `where --checkout`. The copy of the tool on that branch is a program that no pull request reviews, so it is
// run only when it is a release the plugin knows, or when the person accepted exactly these files.

export const MAP_DIR = ".feature-map";

/** What `where --json` prints: `MapStatus` of the tool, and what it knows about the map's copy of the tool. */
export type MapStatus = {
  kind: "none" | "code" | "own";
  root: string;
  dir: string;
  config: string;
  /** Why nobody can say where the map is: a map in the code can then be an old copy. "" when it was found out. */
  unsure: string;
  notes: string[];
  /** Of a map of its own that is open: whether its last build is of the newest map and code. */
  build?: "none" | "current" | "old";
  /** And why it must not be published from here, "" when it may. */
  hold?: string;
  /** What in its folder nobody saved, "" when all of it is saved. */
  edits?: string;
  tool: {
    /** The file that was checked: this one is run. "" when the marker names none that can be. */
    file: string;
    version: string;
    known: boolean;
    trusted: boolean;
    changed: string[];
    /** One hash for all its files, "" when not all could be read. */
    digest: string;
  } | null;
};

let last: { root: string; map: MapStatus } | null = null;
/** What the last look found; null when nobody looked. */
export const lastMap = (root: string): MapStatus | null =>
  last && last.root === root ? last.map : null;

function where($: any, root: string, ...options: string[]) {
  return $.process.run(
    ["node", `${$.plugin.root}/tool/bind.mjs`, "where", root, ...options],
    { cwd: root, timeoutMs: 60000 },
  );
}

/** Finds the project's map, and opens it or moves it forward when it has a branch of its own. Null without Git. */
export async function openMap($: any): Promise<MapStatus | null> {
  const root: string = await $.session.root();
  if (!(await $.fs.exists(`${root}/.git`))) {
    last = null;
    return null;
  }
  let map: MapStatus;
  let said = "";
  try {
    const r = await where($, root, "--checkout", "--json");
    said = r.stderr || r.stdout;
    map = JSON.parse(r.stdout);
  } catch (err: any) {
    const unsure = said.trim().slice(0, 300) || String(err && err.message);
    const at = { root, dir: "", config: "" };
    map = { kind: "none", ...at, unsure, notes: [], tool: null };
  }
  last = { root, map };
  return map;
}

/** Why there is no map to work on here, though the project may have one, or "". */
export function closedText(map: MapStatus | null): string {
  if (map && map.unsure)
    return `Where the feature map is could not be found out, so nothing is synced or published: ${map.unsure}`;
  if (!map || map.kind !== "own" || map.config) return "";
  return "The feature map has a branch of its own, and is not open here.";
}

/** File names from the branch go into prompts: only what a name of the tool's files can have. */
const plain = (name: string) => name.replace(/[^\w./-]/g, "?").slice(0, 80);

const digestOf = (map: MapStatus | null) => map?.tool?.digest || "";
/** The files of the unknown copy that the person was told of last: only these can be accepted. */
let shown = "";
/** Notes that the person is told of the copy as it was looked at. */
export function told(map: MapStatus | null): void {
  if (unknownText(map)) shown = digestOf(map);
}

/** Why the copy of the tool on the branch is not run, or "". */
export function unknownText(map: MapStatus | null): string {
  if (!map || map.kind !== "own" || closedText(map)) return "";
  const { tool } = map;
  if (tool && (tool.known || tool.trusted)) return "";
  const changed = (tool && tool.changed) || [];
  const names = changed.slice(0, 8).map(plain);
  const digest = digestOf(map).slice(0, 12);
  return [
    `The copy of the tool on the map's branch${tool && tool.version ? ` (${plain(tool.version)})` : ""} is not a release this plugin knows, so it was not run.`,
    ...(names.length
      ? [
          `Changed files: ${names.join(", ")}${changed.length > names.length ? ` (+${changed.length - names.length} more)` : ""}.`,
        ]
      : []),
    `If the copy is newer than the plugin, update the plugin. If you know these changes, /designs trust accepts these files${digest && ` (${digest})`}, for this repository.`,
  ].join("\n");
}

/** What is in the way of working on the map, or "". */
export const blocked = (map: MapStatus | null) =>
  closedText(map) || unknownText(map);

/**
 * The copy of the tool on the map's branch, to run one command with. It is looked at before each one: a save from
 * another checkout can bring another copy in between, also at the end of a command that saves.
 */
export async function checkedTool($: any): Promise<string> {
  const map = await openMap($);
  const why = blocked(map);
  if (why) throw new Error(why);
  if (!map || map.kind !== "own" || !map.tool)
    throw new Error("The feature map is no longer on a branch of its own.");
  return map.tool.file;
}

/** A text for the person, with what the last look at the map has to say. */
export async function withNotes($: any, text: string): Promise<string> {
  const map = lastMap(await $.session.root());
  const notes = (map ? map.notes : []).filter((n) => !text.includes(n));
  return [text, ...notes.map((n) => `! ${n}`)].join("\n");
}

/** /designs trust: accepts the files of the map's copy of the tool that the person was told of. */
export async function acceptTool(
  $: any,
): Promise<{ ok: boolean; text: string }> {
  const root: string = await $.session.root();
  if (lastMap(root)?.kind !== "own")
    return {
      ok: false,
      text: "Only a map with a branch of its own has a copy of the tool to accept.",
    };
  if (!shown) {
    const map = await openMap($);
    told(map);
    const why = blocked(map);
    if (why) return { ok: false, text: why };
  }
  const r = await where($, root, "--trust", "--files", shown);
  shown = "";
  return r.exitCode === 0
    ? { ok: true, text: r.stdout.trim() }
    : { ok: false, text: "Not accepted: " + (r.stderr || r.stdout).trim() };
}
