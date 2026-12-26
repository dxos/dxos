//
// Copyright 2025 DXOS.org
//

import { type Input } from '@atlaskit/pragmatic-drag-and-drop/types';

import { log } from '@dxos/log';

import { type DndContainerHandler, type DndData, type DndTileData, isLinkKey } from './types.ts';

// Kept out of `Root.tsx`: react-refresh only fast-refreshes a module whose exports are all
// components, so a helper exported beside them forces a full page reload on every edit.

/** The same container, or two views of one list. */
const isSameList = (source: DndContainerHandler, target: DndContainerHandler): boolean =>
  source === target || (source.listId !== undefined && source.listId === target.listId);

/** Whether a drop here would add a reference to the item and leave it where it is. */
export const isLinking = (
  sourceHandler: DndContainerHandler | undefined,
  targetHandler: DndContainerHandler | undefined,
  input: Pick<Input, 'metaKey' | 'ctrlKey'>,
): boolean =>
  isLinkKey(input) &&
  sourceHandler?.allowLink === true &&
  (!targetHandler || targetHandler.allowRepeats === true || !isSameList(sourceHandler, targetHandler));

/**
 * Resolve a completed drop by routing it to the appropriate container handler(s).
 * Same handler, or two views of one list (`listId`): the target handles the drop directly, as a reorder.
 * Different lists: the source is asked for the object (`onTake`), the target receives the (possibly
 * transformed) object, and the source learns whether the target accepted it.
 * A link (see `isLinking`): the target receives the item, and the source is not asked, so it keeps it.
 */
export const resolveDrop = (
  sourceHandler: DndContainerHandler | undefined,
  targetHandler: DndContainerHandler | undefined,
  source: DndTileData,
  target?: DndData,
  { link }: { link?: boolean } = {},
): void => {
  if (!sourceHandler || !targetHandler) {
    return;
  }

  if (link || isSameList(sourceHandler, targetHandler)) {
    targetHandler.onDrop?.({ source, target, link });
  } else {
    if (!sourceHandler.onTake) {
      log.warn('invalid source', { source });
      return;
    }

    if (!targetHandler.onDrop) {
      log.warn('target does not accept drops', { source, target });
      return;
    }

    sourceHandler.onTake(
      { source },
      async (object) => targetHandler.onDrop?.({ source: { ...source, data: object }, target }) ?? false,
    );
  }
};
