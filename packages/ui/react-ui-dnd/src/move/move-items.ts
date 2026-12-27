//
// Copyright 2026 DXOS.org
//

import { type Move } from './types.ts';

export type MoveItemsProps<T> = {
  /** Undefined for an item whose id is not known, such as a ref that has not loaded. */
  getId: (item: T) => string | undefined;
  move: Move;
  /** Inserted when the item is not in the array yet, for a drop from another container. */
  insert?: () => T;
};

/**
 * Applies a move in place, to a plain array or inside `Obj.update`.
 * Returns whether the item is now where the move puts it; false when nothing could be placed, and then nothing is written.
 */
export const moveItems = <T>(items: T[], { getId, move: { id, before }, insert }: MoveItemsProps<T>): boolean => {
  const ids = items.map(getId);
  const from = ids.indexOf(id);
  if (before === id || (before !== undefined && !ids.includes(before)) || (from === -1 && !insert)) {
    return false;
  }

  // Already in place, items without an id aside: a write would be a needless ECHO delete and insert.
  if (from !== -1 && ids.slice(from + 1).find((other) => other !== undefined) === before) {
    return true;
  }

  // Taken from the removal rather than read beforehand: a struct read from an ECHO array is a view of its position,
  // which after the removal is its neighbour.
  const moved = from === -1 ? [] : items.splice(from, 1);
  if (from === -1 && insert) {
    moved.push(insert());
  }

  const remaining = from === -1 ? ids : ids.toSpliced(from, 1);
  items.splice(before === undefined ? remaining.length : remaining.indexOf(before), 0, ...moved);
  return true;
};
