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
  /** The container still shows the dragged item, as every container but the one the drag started in does. */
  sourceShown?: boolean;
};

/**
 * The move a drop asks for: into the gap that was shown while dragging.
 * Undefined when the drop resolves to no position.
 */
export const resolveMove = ({ ids, id, target, sourceShown = false }: ResolveMoveProps): Move | undefined => {
  const rest = ids.filter((other) => other !== id);

  switch (target?.type) {
    case 'placeholder': {
      const index = Math.floor(Number(target.location));
      if (!(index >= 0)) {
        return undefined;
      }
      // A gap's location counts the items as shown.
      return { id, before: sourceShown ? ids.slice(index).find((other) => other !== id) : rest[index] };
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
