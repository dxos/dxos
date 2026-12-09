//
// Copyright 2026 DXOS.org
//

/** The canvas: columns of card ids, left to right, and an edge from each card to the one it was opened from. */
export type CanvasLayout = {
  readonly columns: readonly (readonly string[])[];
  readonly edges: readonly { readonly from: string; readonly to: string }[];
};

/**
 * Lays the open cards out by how they were opened: a card opened from another sits one column to its
 * right, and a column lists its cards in the order of the cards they came from, so an edge runs as
 * level as it can. A card whose source is closed starts a column of its own at the left.
 */
export const layoutCanvas = (ids: readonly string[], parents: ReadonlyMap<string, string>): CanvasLayout => {
  const open = new Set(ids);
  const parentOf = (id: string) => {
    const parent = parents.get(id);
    return parent !== undefined && open.has(parent) && parent !== id ? parent : undefined;
  };
  const depths = new Map<string, number>();
  const depthOf = (id: string, seen: Set<string> = new Set()): number => {
    const known = depths.get(id);
    if (known !== undefined) {
      return known;
    }
    const parent = parentOf(id);
    // A cycle (two cards each opened from the other) is cut where it closes.
    const depth = parent === undefined || seen.has(parent) ? 0 : depthOf(parent, new Set([...seen, id])) + 1;
    depths.set(id, depth);
    return depth;
  };
  const columns: string[][] = [];
  for (const id of ids) {
    const depth = depthOf(id);
    (columns[depth] ??= []).push(id);
  }
  // Each column follows the order of the one before it, by the row each card's source sits in.
  for (let index = 1; index < columns.length; index++) {
    const previous = new Map((columns[index - 1] ?? []).map((id, row) => [id, row]));
    const order = new Map(ids.map((id, position) => [id, position]));
    columns[index] = (columns[index] ?? []).toSorted(
      (left, right) =>
        (previous.get(parentOf(left) ?? '') ?? 0) - (previous.get(parentOf(right) ?? '') ?? 0) ||
        (order.get(left) ?? 0) - (order.get(right) ?? 0),
    );
  }
  const edges = ids.flatMap((id) => {
    const parent = parentOf(id);
    return parent !== undefined && depthOf(id) > 0 ? [{ from: parent, to: id }] : [];
  });
  return { columns: columns.map((column) => column ?? []), edges };
};
