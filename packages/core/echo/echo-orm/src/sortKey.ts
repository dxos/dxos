//
// Copyright 2026 DXOS.org
//

/** One value of a position, as a cursor carries it. */
export type SortValue = null | string | number | bigint;

export type SortKey = null | number | bigint | Uint8Array;

/** Text becomes its UTF-8 bytes, which SQLite's `BINARY` collation compares; JS compares UTF-16 units. */
export const toSortKey = (value: SortValue, integer: boolean): SortKey => {
  if (typeof value !== 'string') {
    return value;
  }
  return integer ? BigInt(value) : new TextEncoder().encode(value);
};

/** Ascending, in SQLite's order of types: null, numbers, text. */
export const compareSortKeys = (left: SortKey, right: SortKey): number => {
  if (left === null || right === null) {
    return Number(left !== null) - Number(right !== null);
  }
  if (left instanceof Uint8Array || right instanceof Uint8Array) {
    return left instanceof Uint8Array && right instanceof Uint8Array
      ? compareBytes(left, right)
      : Number(left instanceof Uint8Array) - Number(right instanceof Uint8Array);
  }
  return left < right ? -1 : left > right ? 1 : 0;
};

const compareBytes = (left: Uint8Array, right: Uint8Array): number => {
  const length = Math.min(left.length, right.length);
  for (let index = 0; index < length; index++) {
    if (left[index] !== right[index]) {
      return left[index] - right[index];
    }
  }
  return left.length - right.length;
};
