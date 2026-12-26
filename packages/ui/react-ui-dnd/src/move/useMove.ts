//
// Copyright 2026 DXOS.org
//

import { useMemo } from 'react';

import { useDynamicRef } from '@dxos/react-hooks';

import { type DndContainerHandler, type DndTileData } from '../dnd/index.ts';
import { resolveMove } from './resolve-move.ts';
import { type Move } from './types.ts';

export type UseMoveOptions<TItem> = {
  /** Unique per mounted container (see `useContainerId`). */
  id: string;
  /**
   * Names the list that this container shows, the same for every view of it. Unlike `id`, it has no per-mount suffix,
   * so a drop between two views of one list is a reorder and not a transfer.
   */
  listId: string;
  /** The items as shown, in order. */
  ids: readonly string[];
  /** Defaults to this container's own items. */
  canDrop?: (props: { source: DndTileData<TItem> }) => boolean;
  /** Commits the move; returns whether the item is now in this list, also when it was there before. */
  onMove: (move: Move, source: DndTileData<TItem>) => boolean;
  /** Another container accepted the item. Without it, items cannot leave this container. */
  onRelease?: (id: string) => void;
  /** An item dragged out with the link key held also stays here (see `DndContainerHandler.allowLink`). */
  allowLink?: boolean;
};

/**
 * The drag-and-drop handler for a container whose items can be reordered.
 * Decides where a dropped item lands; the container commits it, usually with `moveItems`.
 */
export const useMove = <TItem>(options: UseMoveOptions<TItem>): DndContainerHandler<TItem> => {
  // Read through a ref so the handler is stable: a new one re-registers the container and its drop targets, mid-drag too.
  const optionsRef = useDynamicRef(options);
  const { id, listId, allowLink } = options;
  const canRelease = options.onRelease !== undefined;

  return useMemo<DndContainerHandler<TItem>>(
    () => ({
      id,
      listId,
      allowLink,
      canDrop: ({ source }) => {
        const { canDrop, ids } = optionsRef.current;
        return canDrop ? canDrop({ source }) : ids.includes(source.id);
      },
      onDrop: ({ source, target }) => {
        const { ids, onMove } = optionsRef.current;
        const move = resolveMove({ ids, id: source.id, target, sourceShown: source.containerId !== id });
        return move !== undefined && onMove(move, source);
      },
      ...(canRelease && {
        onTake: async ({ source }, cb) => {
          // Read before waiting, since this container may show another list by the time the target answers.
          const { onRelease } = optionsRef.current;
          // The item stays until the target has it, so a drop that the target refuses loses nothing.
          if (await cb(source.data)) {
            onRelease?.(source.id);
          }
        },
      }),
    }),
    [id, listId, allowLink, canRelease, optionsRef],
  );
};
