export interface OrderedList {
  id: string;
  kind: string;
  ids: string[];
}

/** Preserve saved manual order, followed by new members in their source order. */
export function orderBy(
  members: string[],
  order: string[] | undefined,
): string[] {
  const inList: Record<string, number> = {};
  const seen: Record<string, number> = {};
  const result: string[] = [];
  members.forEach((id) => {
    inList[id] = 1;
  });
  (order || []).forEach((id) => {
    if (inList[id] && !seen[id]) {
      seen[id] = 1;
      result.push(id);
    }
  });
  members.forEach((id) => {
    if (!seen[id]) result.push(id);
  });
  return result;
}

/** Follow known list/queue positions first, then the current visible navigation order. */
export function orderByPositions(
  ids: string[],
  ordered: string[],
  navigation: string[],
): string[] {
  const positions = new Map<string, number>();
  const fallback = new Map<string, number>();
  ordered.forEach((id, index) => {
    positions.set(id, index);
  });
  navigation.forEach((id, index) => {
    fallback.set(id, index);
  });
  return ids.slice().sort((a, b) => {
    const x = positions.get(a);
    const y = positions.get(b);
    if (x !== undefined && y !== undefined) return x - y;
    if (x !== undefined) return -1;
    if (y !== undefined) return 1;
    return (fallback.get(a) ?? 0) - (fallback.get(b) ?? 0);
  });
}

export function membersByFeature(
  lists: Array<Pick<OrderedList, "id" | "ids">>,
): Record<string, string[]> {
  const members: Record<string, string[]> = {};
  lists.forEach((list) => {
    list.ids.forEach((id) => {
      (members[id] = members[id] || []).push(list.id);
    });
  });
  return members;
}

/** Calculates the exact ordered IDs. The caller retains the write and undo behavior. */
export function moveToPosition(
  list: OrderedList,
  ids: string[],
  position: number,
  navigation: string[],
): { ids: string[]; moved: number } {
  const take = list.kind === "mine" || list.kind === "queue";
  const inList: Record<string, number> = {};
  list.ids.forEach((id) => {
    inList[id] = 1;
  });
  const moved = orderByPositions(
    ids.filter((id) => take || inList[id]),
    list.ids,
    navigation,
  );
  if (!moved.length) return { ids: list.ids.slice(), moved: 0 };
  const rest = list.ids.filter((id) => !moved.includes(id));
  const at = Math.max(0, Math.min(rest.length, position - 1));
  return {
    ids: rest.slice(0, at).concat(moved, rest.slice(at)),
    moved: moved.length,
  };
}
