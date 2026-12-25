//
// Copyright 2026 DXOS.org
//

import { type Move } from './types.ts';

export type NudgeMoveProps = {
  /** The items as shown, in order. */
  ids: readonly string[];
  id: string;
  direction: 'up' | 'down';
};

/** One step up or down; undefined at either end. */
export const nudgeMove = ({ ids, id, direction }: NudgeMoveProps): Move | undefined => {
  const index = ids.indexOf(id);
  if (index === -1) {
    return undefined;
  }

  if (direction === 'up') {
    return index > 0 ? { id, before: ids[index - 1] } : undefined;
  }

  return index < ids.length - 1 ? { id, before: ids[index + 2] } : undefined;
};
