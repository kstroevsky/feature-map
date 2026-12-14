/** Extract feature IDs from whitespace-separated feature references. */
export function featureIdsFromReference(
  reference: string | null | undefined,
): string[] {
  return String(reference ?? "")
    .split(/\s+/)
    .filter(Boolean)
    .map((token) => token.split(/[~:]/, 1)[0] ?? "")
    .filter(Boolean);
}
