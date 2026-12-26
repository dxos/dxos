//
// Copyright 2026 DXOS.org
//

import { type DragLocation } from '@atlaskit/pragmatic-drag-and-drop/types';

import { isLinkKey } from './types.ts';

/**
 * Where a link that the browser refused was released, if that is over a drop target that it was last over.
 * While Command is held, macOS narrows a drag to an operation that Chrome does not know, so Chrome refuses every target:
 * the drag ends as a cancelled one, without a `drop`. Escape looks the same, so it does not cancel a link.
 * @param end Where the drag ended, over no target.
 * @param last Where it last was over a target.
 */
export const getRefusedLink = (end: DragLocation, last: DragLocation | undefined): DragLocation | undefined => {
  if (end.dropTargets.length > 0 || !last || !isLinkKey(last.input)) {
    return undefined;
  }
  // Undefined outside the window, where the last target is not what the pointer was released over.
  const released = document.elementFromPoint(end.input.clientX, end.input.clientY);
  // Without a tile that the pointer has left since, whose place in the list the item would otherwise take.
  const dropTargets = last.dropTargets.filter(({ element }) => element.contains(released));
  return dropTargets.length > 0 ? { ...last, dropTargets } : undefined;
};
