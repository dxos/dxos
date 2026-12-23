//
// Copyright 2026 DXOS.org
//

import { extractClosestEdge } from '@atlaskit/pragmatic-drag-and-drop-hitbox/closest-edge';

import { type DndData } from '../dnd/index.ts';
import { type Move } from './types.ts';

export type ResolveMoveProps = {
  /** The items as shown, in order. */
  ids: readonly string[];
  /** The dragged item, which need not be one of `ids`. */
  id: string;
  target?: DndData;
};

/**
 * The move a drop asks for: into the gap that was shown while dragging.
 * Undefined when the drop resolves to no position.
 */
export const resolveMove = ({ ids, id, target }: ResolveMoveProps): Move | undefined => {
  // Drop locations count the list without the dragged item, which is hidden while it is dragged.
  const rest = ids.filter((other) => other !== id);

  switch (target?.type) {
    case 'placeholder': {
      const index = Math.floor(Number(target.location));
      return index >= 0 ? { id, before: rest[index] } : undefined;
    }

    case 'tile': {
      // By id, since `location` was captured at the last dragover and can be one too high on a fast release.
      const index = rest.indexOf(target.id);
      if (index === -1) {
        return undefined;
      }
      const edge = extractClosestEdge(target);
      return { id, before: edge === 'top' || edge === 'left' ? target.id : rest[index + 1] };
    }

    case 'container':
      return { id };

    default:
      return undefined;
  }
};
