// @ts-check
// Whether the map is built from everything there is, as it is now: the branch the app is read from, the copies of the
// designs, and the other designs of the product. A map made from a stale branch or without a second canvas looks whole.

import fs from "node:fs";
import path from "node:path";
import { appOptions } from "./app.mjs";
import { readSync } from "./build.mjs";
import { loadCanvas, rel } from "./canvas.mjs";
import { commitOf, git, repositoryOf } from "./git.mjs";
import { holds, refOf, resolveRef } from "./ref.mjs";
import { loadProject } from "./settings.mjs";

/** @typedef {import("./types.js").WorkspaceConfig} WorkspaceConfig */
/** @typedef {import("./types.js").SourceWarning} SourceWarning */

/** Days a comparison with the live designs, or a look for other designs, stays good. */
const FRESH_DAYS = 14;
/** Branches compared, the newest first. */
const MAX_REFS = 40;

/** @param {WorkspaceConfig} cfg */
const designsPath = (cfg) =>
  rel(cfg, (cfg.layout || 1) >= 2 ? "log/designs.json" : "designs.json");

/** @param {string | undefined} iso @param {number} now */
const daysSince = (iso, now) =>
  iso && !Number.isNaN(Date.parse(iso))
    ? Math.floor((now - Date.parse(iso)) / 86400000)
    : Infinity;

/** "codex/*" covers every branch under it. @param {string[]} patterns @param {string} name */
const matches = (patterns, name) =>
  patterns.some((p) =>
    new RegExp(
      "^" +
        p
          .split("*")
          .map((x) => x.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
          .join(".*") +
        "$",
    ).test(name),
  );

/**
 * Branches with changes to the app's folders that the code being read does not have.
 * @param {WorkspaceConfig} cfg
 * @returns {{ from: string, at: string, newer: Array<{ ref: string, commits: number, at: string }> } | null}
 *   null when no app is read, or its folders are not under git
 */
export function newerBranches(cfg) {
  const options = appOptions(cfg);
  const repo = options && repositoryOf(options.code);
  if (!options || !repo) return null;
  const read = options.ref ? resolveRef(repo.root, options.ref) : null;
  const base = options.ref ? read?.commit : commitOf(repo.root, "HEAD");
  if (!base) return null;
  // What a listed branch has is read too.
  const listed = (options.branches || []).flatMap(
    (b) => resolveRef(repo.root, b)?.commit || [],
  );
  /** @param {string} sha */
  const unread = (sha) => [sha, ...[base, ...listed].map((c) => "^" + c)];
  /** @param {...string} args */
  const run = (...args) => git(repo.root, args);
  try {
    const from = read?.name || run("rev-parse", "--abbrev-ref", "HEAD") || base;
    const at = run("log", "-1", "--format=%cI", base, "--", ...repo.paths);
    /** @type {Set<string>} */
    const seen = new Set();
    const newer = run(
      "for-each-ref",
      "--sort=-committerdate",
      "--format=%(objectname) %(refname:short)",
      "refs/heads",
      "refs/remotes",
    )
      .split("\n")
      .map((l) => ({ sha: l.slice(0, 40), ref: l.slice(41) }))
      .filter(({ ref, sha }) => {
        // A branch and its copy on the server are one answer, the newer of the two.
        const name = ref.replace(/^origin\//, "");
        if (!ref || /(^|\/)HEAD$/.test(ref) || seen.has(sha) || seen.has(name))
          return false;
        seen.add(sha).add(name);
        return !matches(options.skipRefs || [], name);
      })
      .slice(0, MAX_REFS)
      .flatMap(({ ref, sha }) => {
        const last = run(
          "log",
          "-1",
          "--format=%cI",
          ...unread(sha),
          "--",
          ...repo.paths,
        );
        // Only what came after the code being read: an old branch nobody merged is not news.
        if (!last || Date.parse(last) <= Date.parse(at || "1970-01-01"))
          return [];
        const commits = +run(
          "rev-list",
          "--count",
          ...unread(sha),
          "--",
          ...repo.paths,
        );
        return [{ ref, commits, at: last }];
      });
    return { from, at, newer };
  } catch {
    return null;
  }
}

/**
 * The listed branches the main line already has all of.
 * @param {WorkspaceConfig} cfg
 * @returns {string[]}
 */
function mergedBranches(cfg) {
  const options = appOptions(cfg);
  const top = options && repositoryOf(options.code)?.root;
  const main = top && options.ref && resolveRef(top, options.ref)?.commit;
  return main
    ? (options.branches || []).filter((b) => {
        const commit = resolveRef(top, b)?.commit;
        return commit && holds(top, commit, main);
      })
    : [];
}

/** Words that say which product a design is of. @param {string} s */
const wordsOf = (s) =>
  (s.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) || []).filter(
    (w) =>
      !/^(the|and|for|app|map|new|feature|features|design|designs|v\d+)$/.test(
        w,
      ),
  );
/** "Demo App" and "DemoApp" are one name. @param {string} s */
const joined = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
/** The id in an artifact's address. @param {string} url */
const idOf = (url) => (url.match(/[\w-]{16,}(?=[/?#]|$)/g) || []).pop() || url;

/**
 * Designs of the product in a saved list of artifacts that the config does not name.
 * @param {WorkspaceConfig} cfg
 * @param {unknown} listing  what the list of artifacts answered: an array, or an object holding one
 * @returns {Array<{ title: string, url: string, updated?: string }>}
 */
export function relatedDesigns(cfg, listing) {
  const rows = /** @type {Array<Record<string, any>>} */ (
    Array.isArray(listing)
      ? listing
      : Object.values(
          /** @type {Record<string, unknown>} */ (listing || {}),
        ).find(Array.isArray) || []
  );
  const project = loadProject(cfg);
  const product = String(project?.name || "");
  const known = new Set(
    [
      ...(cfg.canvases || []).map((c) => c.url || ""),
      ...(cfg.skipDesigns || []).map((d) => d.url),
      String(project?.url || ""),
    ]
      .filter(Boolean)
      .map(idOf),
  );
  // The product's name, or a word every design of it shares.
  const titles = (cfg.canvases || []).map((c) => String(c.title || c.id));
  const names = [product, ...titles.map((t) => t.split(/\s+[·—–|-]\s+/)[0])]
    .map(joined)
    .filter((n) => n.length >= 4);
  const shared = wordsOf(product);
  return rows.flatMap((r) => {
    const title = String(r.title || r.name || "");
    const url = String(r.url || r.slug || "");
    if (!title || !url || r.soft_deleted) return [];
    if (known.has(idOf(url)) || (r.slug && known.has(String(r.slug))))
      return [];
    const flat = joined(title);
    const words = new Set(wordsOf(title));
    if (
      !names.some((n) => flat.includes(n)) &&
      !(shared.length && shared.every((w) => words.has(w)))
    )
      return [];
    const updated = r.updated_at || r.updated || r.changed || r.last_changed;
    return [{ title, url, ...(updated ? { updated: String(updated) } : {}) }];
  });
}

/** Keeps what a look at the list of artifacts found. @param {WorkspaceConfig} cfg @param {unknown} listing @param {string} [now] */
export function recordDesigns(cfg, listing, now = new Date().toISOString()) {
  const related = relatedDesigns(cfg, listing);
  const file = designsPath(cfg);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(
    file,
    JSON.stringify({ checkedAt: now, related }, null, 1) + "\n",
  );
  return related;
}

/**
 * The line for no warning at all: it vouches only for what there was to compare.
 * @param {WorkspaceConfig} cfg
 */
export function nothingNewer(cfg) {
  const app = !!newerBranches(cfg);
  const all = cfg.canvases || [];
  const designs = all.filter(
    (c) => c.url && fs.existsSync(rel(cfg, c.dir)),
  ).length;
  if (!app && !designs)
    return "nothing was compared: no app code under Git is named (import.app.code), and no design has a link and a local copy";
  if (app && designs && designs === all.length)
    return "nothing newer or missing found: the app, the designs and their copies are as the map has them";
  const seen = [
    app && "the app's code",
    designs &&
      (designs === all.length
        ? "the designs"
        : `${designs} of ${all.length} designs`),
  ].filter(Boolean);
  const left = [
    !app && "the app (no code under Git is named in import.app.code)",
    !designs && "the designs (none has a link and a local copy)",
    designs &&
      designs < all.length &&
      "the other designs (no link or no local copy)",
  ].filter(Boolean);
  return `nothing newer or missing found in ${seen.join(" and ")}; not compared: ${left.join(", ")}`;
}

/**
 * What may be missing from, or older than, what the map is built from.
 * @param {WorkspaceConfig} cfg
 * @param {{ now?: number }} [options]
 * @returns {SourceWarning[]}
 */
export function sourceWarnings(cfg, { now = Date.now() } = {}) {
  /** @type {SourceWarning[]} */
  const out = [];
  const app = newerBranches(cfg);
  if (app?.newer.length) {
    const top = app.newer.slice(0, 3);
    // Only when its two copies have parted: the map reads the remote one, whatever `--ref` or the config says.
    const own = app.newer.find((b) => b.ref === refOf(cfg));
    const always = appOptions(cfg)?.branches
      ? "add it to import.app.branches to always read it too"
      : "name it in import.app.ref to always read it";
    const fix = `read one with \`app <config> --ref <branch>\`, ${always}, or list branches that do not count in import.app.skipRefs`;
    out.push({
      kind: "app",
      text: `the app is read from ${app.from} (its code last changed ${app.at.slice(0, 10)}), and ${app.newer.length} branch${app.newer.length === 1 ? " has" : "es have"} newer code: ${top.map((b) => `${b.ref} (${b.commits} commit${b.commits === 1 ? "" : "s"}, ${b.at.slice(0, 10)})`).join(", ")}${app.newer.length > top.length ? ", …" : ""}`,
      fix: own
        ? `${own.ref} has parted from the copy being read: merge ${app.from} into ${own.ref}${app.newer.length > 1 ? `. For the others: ${fix}` : ""}`
        : fix,
    });
  }
  const merged = mergedBranches(cfg);
  if (merged.length)
    out.push({
      kind: "app",
      text: `${refOf(cfg)} already has all of ${merged.join(", ")}`,
      fix: `take ${merged.length === 1 ? "it" : "them"} off import.app.branches`,
    });

  const sync = readSync(cfg);
  for (const raw of cfg.canvases || []) {
    if (!fs.existsSync(rel(cfg, raw.dir))) continue;
    const c = loadCanvas(cfg, raw);
    const gone = c.boards.filter((b) => b.missing).map((b) => b.file);
    if (gone.length)
      out.push({
        kind: "boards",
        text: `${gone.length} board${gone.length === 1 ? "" : "s"} of ${c.title} ${gone.length === 1 ? "is" : "are"} not in the local copy: ${gone.slice(0, 6).join(", ")}${gone.length > 6 ? ", …" : ""}`,
        fix: "pull them (SYNC.md)",
      });
    if (!c.url) continue;
    const known = sync?.canvases?.some((x) => x.id === c.id && x.version);
    const days = known ? daysSince(sync?.checkedAt, now) : Infinity;
    if (days >= FRESH_DAYS)
      out.push({
        kind: "sync",
        text: `the copy of ${c.title} was ${days === Infinity ? "never compared" : `last compared ${days} days ago`} with the design in Claude`,
        fix: "compare it (`status --live`, SYNC.md)",
      });
  }

  /** @type {{ checkedAt?: string, related?: Array<{ title: string, url: string }> } | null} */
  let designs = null;
  try {
    designs = JSON.parse(fs.readFileSync(designsPath(cfg), "utf8"));
  } catch {
    designs = null;
  }
  // A design added to the config, or set aside in it, since the last look is no longer missing.
  const left = relatedDesigns(cfg, designs?.related || []);
  if (left.length)
    out.push({
      kind: "designs",
      text: `${left.length} other design${left.length === 1 ? "" : "s"} of this product ${left.length === 1 ? "is" : "are"} not on the map: ${left.map((d) => `“${d.title}” ${d.url}`).join(", ")}`,
      fix: "add each to the config's canvases, or to skipDesigns with why not",
    });
  else if (
    (cfg.canvases || []).some((c) => c.url) &&
    daysSince(designs?.checkedAt, now) >= FRESH_DAYS
  )
    out.push({
      kind: "designs",
      text: designs?.checkedAt
        ? `nobody has looked for other designs of this product since ${designs.checkedAt.slice(0, 10)}`
        : "nobody has looked for other designs of this product",
      fix: "save the list of your artifacts as JSON and pass it: `sources <config> --designs <file>`",
    });
  return out;
}
