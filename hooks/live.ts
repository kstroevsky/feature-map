// Reading the tools' answers. Each reader takes the typed record first (`result`), which is the
// tool's own structured output, and falls back to the text the model would read only when no
// record came back. Anything it cannot read for certain is an error, never an empty answer: an
// empty or garbled listing must not look like "every file changed" or "every file is gone".

export type Listing = {
  version: string;
  files: Record<string, string>;
  via: "record" | "text";
};

export class FormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FormatError";
  }
}

const HEX = /^[0-9a-f]{8,64}$/;

/** Where a Claude Design canvas keeps its runtime: listed beside the design's files so a change to it is seen. */
export const RUNTIME_PATHS = [
  "artifact-type/dc-runtime.js",
  "artifact-type/compat/support.js",
];

/** A design's files and hashes from `Artifact list scope:files`, limited to `root` (and the paths in `also`). */
export function listingFrom(
  r: any,
  root: string,
  also: string[] = [],
): Listing {
  const rec = r && r.result && r.result.file_list;
  if (rec && Array.isArray(rec.files)) {
    const files: Record<string, string> = {};
    for (const f of rec.files) {
      const p = String((f && f.path) || ""),
        h = String((f && f.sha256) || "").toLowerCase();
      if (!p.startsWith(root) && !also.includes(p)) continue;
      if (!HEX.test(h))
        throw new FormatError(
          `the listing gave "${p}" a hash that is not hex sha256`,
        );
      files[p] = h;
    }
    if (!Object.keys(files).length)
      throw new FormatError(`the listing has no files under "${root || "/"}"`);
    return { version: String(rec.ver || ""), files, via: "record" };
  }
  const text = String((r && r.text) || "");
  const version = (/\(version ([^)\s]+)\)/.exec(text) || [])[1] || "";
  const files: Record<string, string> = {};
  const re = /^- "([^"]+)"\s+\S+\s+\d+ bytes\s+sha256 ([0-9a-fA-F]+)/gm;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const p = m[1] || "",
      h = (m[2] || "").toLowerCase();
    if ((p.startsWith(root) || also.includes(p)) && HEX.test(h)) files[p] = h;
  }
  if (!Object.keys(files).length)
    throw new FormatError(
      "the listing came back in a shape this mod does not read (no typed record, no file lines)",
    );
  return { version, files, via: "text" };
}

/** Where `Artifact read` saved a file, and the hash it reported, from the typed record when there is one. */
export function savedFrom(
  r: any,
  fallback: string,
): { path: string; sha: string } {
  const rec = r && r.result && r.result.file_read;
  if (rec && rec.saved_to)
    return {
      path: String(rec.saved_to),
      sha: String(rec.sha256 || "").toLowerCase(),
    };
  return { path: fallback, sha: "" };
}

/** The documents of `ArtifactData list`, as id → data. */
export function docsFrom(r: any): Record<string, any> {
  const out: Record<string, any> = {};
  const rec = r && r.result && r.result.db_read;
  if (rec && Array.isArray(rec.docs)) {
    for (const d of rec.docs) if (d && d.id) out[d.id] = d.data;
    return out;
  }
  for (const line of String((r && r.text) || "").split("\n")) {
    if (!line.startsWith('{"id":')) continue;
    try {
      const d = JSON.parse(line);
      out[d.id] = d.data;
    } catch {
      /* not a document line */
    }
  }
  return out;
}

// ---------- who takes a rebuilt map: the model tiers ----------

/**
 * The agent a rebuilt map goes to, by what the build reported. A lost binding with no fix offered needs judgment
 * (`analyst`: Opus, medium effort); other binding problems need checking (`fixer`: Sonnet, extra-high effort);
 * a clean rebuild only needs publishing (`publisher`: Sonnet, medium effort).
 */
export type Tier = "publisher" | "fixer" | "analyst";
export function tierFor(build: string): Tier {
  const lines = build.split("\n");
  const first = (re: RegExp) =>
    lines.map((l) => (re.exec(l) || [])[1]).filter((x): x is string => !!x);
  const lost = first(/^\s+✗ binding lost: (\S+)/);
  const offered = first(/^\s+~ fix offered: (\S+)/);
  if (lost.some((f) => !offered.includes(f))) return "analyst";
  if (lines.some((l) => /^\s+[✗!◦~]\s/.test(l))) return "fixer";
  return "publisher";
}

/** The parts of a build's output an agent or Claude needs, in the order the mod hands them over. */
export function buildParts(build: string) {
  const lines = build.split("\n");
  return {
    summary: lines[0] || "",
    affected: lines.filter((l) => /^\s+·\s/.test(l)),
    changes: lines.filter((l) => /^\s+[+−]\s/.test(l)),
    drift: lines.filter((l) => /^\s+[✗!~◦↪]\s/.test(l)),
    report: lines
      .filter((l) => /^\s+»\s/.test(l))
      .map((l) => l.replace(/^\s+»\s/, "")),
    id: (/^build id: ([0-9a-f]+)$/m.exec(build) || [])[1] || "",
    files: (/publish files: (.+)$/m.exec(build) || [])[1] || "{}",
  };
}

/**
 * Two builds of one map in a row, as one: the later one says how the map is now, and what changed is what either says.
 */
export function joinBuilds(earlier: string, later: string): string {
  const [head = "", ...rest] = later.split("\n");
  // The binding problems of the earlier one may be gone: the later one names those that are left.
  const changed = earlier
    .split("\n")
    .filter((l) =>
      /^\s+([·+−]|» (?!Bindings |Ways no longer |No change to any ))/.test(l),
    )
    .filter((l) => !rest.includes(l));
  if (!changed.length) return later;
  const none = /^\s+» No change to any feature\.$/;
  return [head, ...changed, ...rest.filter((l) => !none.test(l))].join("\n");
}

/**
 * The canvas notes a build says are new, reworded or gone: they are not on the map, so someone has to read them. By
 * name only: their words go through the tool as text to read, never into a prompt sent in the person's place.
 */
export function notesToRead(build: string): string[] {
  const head = "Canvas notes to read: ";
  const line = buildParts(build).report.find((l) => l.startsWith(head)) || "";
  return [
    ...line.slice(head.length).matchAll(/(\S{1,120}) (new|changed|gone) “/g),
  ].map((m) => `${m[1]} (${m[2]})`);
}

/** Lines of an agent's report that hand a call back to the person. */
export function callsIn(report: string): string[] {
  return report
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => /^NEEDS DECISION:/i.test(l));
}

// ---------- waiting for design edits to settle ----------

/**
 * Whether a scheduled check should wait: the designs differ from the local copies but are still changing
 * (the files to pull are not the same as at the previous check), and the wait has not reached its cap.
 * Returns the state to keep for the next check.
 */
export type Settle = { sig: string; since: number };
export function settleStep(
  prev: Settle,
  sig: string,
  now: number,
  capMs: number,
): { wait: boolean; next: Settle } {
  if (sig === prev.sig) return { wait: false, next: { sig: "", since: 0 } };
  const since = prev.sig ? prev.since : now;
  if (now - since >= capMs) return { wait: false, next: { sig: "", since: 0 } };
  return { wait: true, next: { sig, since } };
}

// ---------- checking a publish ----------

/**
 * What is wrong with the live map, compared with a build: each published file must have the built file's hash,
 * and the page must carry the build's id (the page itself is wrapped when published, so its hash never matches).
 */
export function publishProblems(
  build: { buildId: string; contentId?: string; files: Record<string, string> },
  live: Record<string, string>,
  page: string,
): string[] {
  const out: string[] = [];
  for (const [p, h] of Object.entries(build.files)) {
    const got = live[p];
    if (!got) out.push(`${p} is not on the map`);
    else if (!(h.startsWith(got) || got.startsWith(h)))
      out.push(`${p} on the map is not this build's`);
  }
  // A page of another build with the same content id differs only in the record of the last sync with the designs.
  if (
    !page.includes(`"buildId":"${build.buildId}"`) &&
    !(build.contentId && page.includes(`"contentId":"${build.contentId}"`))
  )
    out.push(`the map's page is not build ${build.buildId}`);
  return out;
}

/**
 * The rows of a one-feature-per-line list that are new or changed since `before`, each as written; null when either
 * text is not in that form, so the caller can fall back to the whole list.
 */
export function changedRows(before: string, after: string): string[] | null {
  const rows = (text: string): string[] | null => {
    const lines = text
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l && l !== "[" && l !== "]")
      .map((l) => l.replace(/,$/, ""));
    for (const l of lines) {
      try {
        const v = JSON.parse(l);
        if (!v || typeof v !== "object" || Array.isArray(v)) return null;
      } catch {
        return null;
      }
    }
    return lines;
  };
  const had = rows(before),
    now = rows(after);
  if (!had || !now) return null;
  const seen = new Set(had);
  return now.filter((l) => !seen.has(l));
}
