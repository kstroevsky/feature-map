/** What the app check's record of a feature says about branches (AppCheckEntry). */
interface BranchRecord {
  s?: string;
  v?: object;
  o?: string;
  m?: string;
  on?: Array<[branch: string, state: string]>;
}

/** `window.FEATURE_BIND.code`: what the build read; null outside Git. */
export interface PageCode {
  branch: string;
  commit: string;
  at: string;
  /** A local page of one checkout, never the published map. */
  here?: true;
  /** What was read had changes that were not committed. */
  changed?: true;
  /** The other branches a map of several reads for what the first does not have. */
  branches?: Array<{ branch: string; commit: string; at: string }>;
}

const hash = (commit: string) => commit.slice(0, 7);

/** The overview's line about that code, in English for `t` to translate. */
export function codeNote(
  code: PageCode | null | undefined,
  formatDate: (iso: string) => string,
): string | null {
  if (!code) return null;
  if (code.here) return "Local page of this checkout, not the published map";
  const from = code.branch ? `from ${code.branch} ` : "";
  const note = `Read ${from}at ${hash(code.commit)}, ${formatDate(code.at)}`;
  const more = code.branches?.length;
  if (more) return `${note}, and ${more} other branch${more > 1 ? "es" : ""}`;
  return code.changed ? `${note}, with changes not yet committed` : note;
}

/** What that line does not name: each of the other branches, its commit and date. */
export function codeTitle(
  code: PageCode | null | undefined,
  formatDate: (iso: string) => string,
): string | undefined {
  return code?.branches
    ?.map((b) => [b.branch, hash(b.commit), formatDate(b.at)].join(" · "))
    .join("\n");
}

const STATE: Record<string, string> = {
  ui: "built",
  code: "found in the code",
  partial: "partly built",
  mention: "possibly in the code",
  missing: "not built",
  removed: "removed from the app",
};

/** What the text for an agent says about the app, in English. */
export const statusText = (
  label: string,
  rec: BranchRecord | null | undefined,
  main: string,
): string =>
  rec?.o ? `${label}, only on the branch ${rec.o}, not on ${main}` : label;

/** Where a feature is, when the branches differ. */
export function whereBuilt(
  rec: BranchRecord | null,
  main: string,
  t: (text: string) => string,
): string | null {
  if (!rec?.on) return null;
  const word = (state = "", read = false) =>
    t(read && state === "code" ? "built" : STATE[state] || "not found");
  return [
    `${main}: ${rec.o ? word(rec.m) : word(rec.s, !!rec.v)}`,
    ...rec.on.map(
      ([branch, state]) =>
        `${branch}: ${word(state, branch === rec.o && !!rec.v)}`,
    ),
  ].join(" · ");
}

/** The kinds of progress a page has: a map of one branch does not name others. */
export function progressKinds<K extends { k: string }>(
  kinds: readonly K[],
  by: Record<string, BranchRecord>,
): K[] {
  const several = Object.values(by).some((rec) => rec.o);
  return kinds.filter((x) => x.k !== "branch" || several);
}
