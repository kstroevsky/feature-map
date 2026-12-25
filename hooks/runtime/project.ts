import { changedRows, docsFrom } from "../live";
import { builtInArtifactPort } from "../artifact-port";
import { MAP_DIR, checkedTool, closedText, lastMap } from "./map";

export type Canvas = {
  id: string;
  title?: string;
  url?: string;
  dir: string;
  artifact?: { root?: string };
};
export type Marker = {
  config: string;
  map?: string;
  tool?: string;
  every?: number;
  commit?: boolean | string;
  push?: boolean;
};
export type Live = Record<
  string,
  { version: string; files: Record<string, string> }
>;
export type Ctx = {
  /** The code: every command runs here. */
  root: string;
  /** The map has a branch of its own, opened in `.feature-map/`. */
  own: boolean;
  /** The folder of the marker: its paths start there. */
  home: string;
  mk: Marker;
  cfgPath: string;
  cfgDir: string;
  cfg: any;
  tool: string;
  pullDir: string;
  canvases: Canvas[];
};

export const MARKER = ".feature-map.json";
export function artifacts($: any) {
  return builtInArtifactPort((request) => $.tool.call(request));
}

export async function hhmm($: any): Promise<string> {
  const d = new Date(await $.clock.now());
  return (
    String(d.getHours()).padStart(2, "0") +
    ":" +
    String(d.getMinutes()).padStart(2, "0")
  );
}

/** Whether files say that there is a map: enough to look again, and not to work on one of them. */
export async function hasMarker($: any, root: string): Promise<boolean> {
  return (
    (await $.fs.exists(`${root}/${MARKER}`)) ||
    (await $.fs.exists(`${root}/${MAP_DIR}/${MARKER}`))
  );
}

/** The project's marker: the map's own, else the one in the code. What `openMap` found decides, once it has looked. */
export async function marker(
  $: any,
): Promise<{ root: string; own: boolean; home: string; mk: Marker } | null> {
  const root: string = await $.session.root();
  const map = lastMap(root);
  if (closedText(map)) return null;
  const dir = `${root}/${MAP_DIR}`;
  const own = map ? map.kind === "own" : await $.fs.exists(`${dir}/${MARKER}`);
  const home = own ? dir : root;
  if (!(await $.fs.exists(`${home}/${MARKER}`))) return null;
  const mk: Marker = JSON.parse(await $.fs.read(`${home}/${MARKER}`));
  return { root, own, home, mk };
}

/** The copy on the map's branch is the file that was checked: what its marker says can be read in more than one way. */
const toolOf = (root: string, own: boolean, mk: Marker) =>
  own
    ? lastMap(root)?.tool?.file || `${root}/${MAP_DIR}/tool/bind.mjs`
    : `${root}/${mk.tool || "tools/feature-bind/bind.mjs"}`;
/** The tool and the config as they are from the project's root, for people and for commands. */
export const toolFromRoot = (c: Ctx) =>
  c.tool.startsWith(`${c.root}/`) ? c.tool.slice(c.root.length + 1) : c.tool;
export const configFromRoot = (c: Ctx) =>
  c.own ? `${MAP_DIR}/${c.mk.config}` : c.mk.config;

/**
 * Where the plugin keeps its own files in a map on a branch of its own. That branch ignores `.cache/`, so they are no
 * edits; and nobody reviews its config, so a path that leads out of the folder is not followed.
 */
const ownCache = (said: unknown) =>
  typeof said === "string" &&
  said &&
  !/^[/\\]|^[A-Za-z]:|(^|[/\\])\.\.([/\\]|$)/.test(said)
    ? said
    : ".cache";

export async function context($: any): Promise<Ctx | null> {
  const found = await marker($);
  if (!found) return null;
  const { root, own, home, mk } = found;
  const cfgPath = `${home}/${mk.config}`;
  const cfgDir = cfgPath.replace(/\/[^/]+$/, "");
  const cfg = JSON.parse(await $.fs.read(cfgPath));
  return {
    root,
    own,
    home,
    mk,
    cfgPath,
    cfgDir,
    cfg,
    tool: toolOf(root, own, mk),
    pullDir: `${cfgDir}/${own ? ownCache(cfg.cache) : cfg.cache || ".pull"}`,
    canvases: (cfg.canvases || []).filter((c: Canvas) => c.url),
  };
}

export async function node($: any, c: Ctx, args: string[], timeoutMs = 120000) {
  const tool = c.own ? await checkedTool($) : c.tool;
  return $.process.run(["node", tool, ...args], { cwd: c.root, timeoutMs });
}

export async function readCollection(
  $: any,
  c: Ctx,
  collection: string,
): Promise<Record<string, any>> {
  if (!c.mk.map) return {};
  const r = await artifacts($).listCollection(c.mk.map, collection);
  if (r.deny || r.isError)
    throw new Error(`could not read ${collection}: ${r.deny || r.text || ""}`);
  return docsFrom(r);
}

export const outDir = (c: Ctx) => `${c.cfgDir}/${c.cfg.out || "dist"}`;
export const featuresFile = (c: Ctx) =>
  `${c.cfgDir}/${(c.cfg.features && c.cfg.features.file) || "features.json"}`;

/** The feature list as it is now, to compare after a fold or an import; null when it cannot be read. */
export async function readFeatures($: any, c: Ctx): Promise<string | null> {
  try {
    return String(await $.fs.read(featuresFile(c)));
  } catch {
    return null;
  }
}

/**
 * What the publisher reads of the feature list after a fold or an import: only the rows it added or changed, written
 * beside the pulls, when the list keeps one feature per line; the whole list when it does not, or when no row was
 * added or changed (removals only). The rows already on the map were read when they were published.
 */
export async function changedFeaturesFile(
  $: any,
  c: Ctx,
  before: string | null,
): Promise<string> {
  const file = featuresFile(c);
  if (before === null) return file;
  try {
    const rows = changedRows(before, String(await $.fs.read(file)));
    if (!rows || !rows.length) return file;
    const out = `${c.pullDir}/changed-features.json`;
    await $.fs.write(out, "[\n" + rows.join(",\n") + "\n]\n");
    return out;
  } catch {
    return file;
  }
}
