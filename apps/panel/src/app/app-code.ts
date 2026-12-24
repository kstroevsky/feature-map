/** `window.FEATURE_BIND.code`: what the build read; null outside Git. */
export interface PageCode {
  branch: string;
  commit: string;
  at: string;
  /** A local page of one checkout, never the published map. */
  here?: true;
  /** What was read had changes that were not committed. */
  changed?: true;
}

/** The overview's line about that code, in English for `t` to translate. */
export function codeNote(
  code: PageCode | null | undefined,
  formatDate: (iso: string) => string,
): string | null {
  if (!code) return null;
  if (code.here) return "Local page of this checkout, not the published map";
  const commit = code.commit.slice(0, 7);
  const from = code.branch ? `from ${code.branch} ` : "";
  const note = `Read ${from}at ${commit}, ${formatDate(code.at)}`;
  return code.changed ? `${note}, with changes not yet committed` : note;
}
