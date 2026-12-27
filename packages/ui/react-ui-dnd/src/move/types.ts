//
// Copyright 2026 DXOS.org
//

/** Where an item goes. Names a neighbour, not an index, so it holds for a filtered or stale view. */
export type Move = {
  readonly id: string;
  /** The item it lands before; absent means at the end. */
  readonly before?: string;
};
