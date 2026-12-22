import { changedRows, docsFrom } from "../live";
import { builtInArtifactPort } from "../artifact-port";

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
};
export type Live = Record<
  string,
  { version: string; files: Record<string, string> }
>;
export type Ctx = {
  root: string;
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

export async function context($: any): Promise<Ctx | null> {
  const root: string = await $.session.root();
  if (!(await $.fs.exists(`${root}/${MARKER}`))) return null;
  const mk: Marker = JSON.parse(await $.fs.read(`${root}/${MARKER}`));
  const cfgPath = `${root}/${mk.config}`;
  const cfgDir = cfgPath.replace(/\/[^/]+$/, "");
  const cfg = JSON.parse(await $.fs.read(cfgPath));
  return {
    root,
    mk,
    cfgPath,
    cfgDir,
    cfg,
    tool: `${root}/${mk.tool || "tools/feature-bind/bind.mjs"}`,
    pullDir: `${cfgDir}/${cfg.cache || ".pull"}`,
    canvases: (cfg.canvases || []).filter((c: Canvas) => c.url),
  };
}

export async function node($: any, c: Ctx, args: string[], timeoutMs = 120000) {
  return $.process.run(["node", c.tool, ...args], { cwd: c.root, timeoutMs });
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
