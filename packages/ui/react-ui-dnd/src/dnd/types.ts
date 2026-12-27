//
// Copyright 2026 DXOS.org
//

import { type ElementDragPayload } from '@atlaskit/pragmatic-drag-and-drop/element/adapter';
import { type Input } from '@atlaskit/pragmatic-drag-and-drop/types';

export type GetId<TData = any> = (data: TData) => string;

/**
 * NOTE: Must implement value equivalence.
 */
export type DndLocation = string | number;

/**
 * Get the source data from the drag payload.
 */
export const getSourceData = <TData = any, TLocation = any>(
  source: ElementDragPayload,
): DndTileData<TData, TLocation> | null => {
  return source.data.type === 'tile' ? (source.data as DndTileData<TData, TLocation>) : null;
};

/** Whether the key that adds a reference instead of moving is held: Command on a Mac, Control elsewhere. */
export const isLinkKey = ({ metaKey, ctrlKey }: Pick<Input, 'metaKey' | 'ctrlKey'>): boolean => metaKey || ctrlKey;

/**
 * Draggable item.
 * Tiles may contain arbitrary data (which may not be an ECHO object; e.g., search result).
 */
export type DndTileData<TData = any, TLocation = any> = {
  type: 'tile';
  containerId: string;
  id: string;
  data: TData;
  location: TLocation;
  bounds?: DOMRect;
};

/**
 * Drop target placeholder.
 */
export type DndPlaceholderData<TLocation = any> = {
  type: 'placeholder';
  containerId: string;
  location: TLocation;
};

/**
 * Drop target container.
 */
export type DndContainerData = {
  type: 'container';
  id: string;
};

export type DndData = DndTileData | DndPlaceholderData | DndContainerData;

export type DndTargetData = DndTileData | DndPlaceholderData;

/**
 * Handler implemented by drop containers.
 */
export interface DndContainerHandler<TData = any, TObject = any> {
  /**
   * Container identifier. Must be unique per live container instance across the whole `Dnd.Root`
   * (use `useContainerId` to append a discriminator when the same object may mount in multiple containers).
   */
  id: string;

  /**
   * Names the list that this container shows, the same for every view of it. Dropping between two containers with the
   * same `listId` is a reorder: only the target's `onDrop` runs. Without it, every other container is another list.
   */
  listId?: string;

  /**
   * Open, container-defined descriptor of what this container holds. Not interpreted by the core;
   * surfaced to the other container's `canDrop`/`onDrop` so cross-container drop rules can decide
   * whether a source is acceptable without parsing the opaque `id`.
   */
  payload?: unknown;

  /**
   * Determine if the item can be dropped into this container.
   * NOTE: This is continuously called while dragging (doesn't require mouse movement).
   */
  canDrop?: (props: { source: DndTileData<TData> }) => boolean;

  /**
   * Called during drag for custom visualization.
   */
  onDrag?: (props: { source: DndTileData<TData>; position: { x: number; y: number } }) => void;

  /**
   * Insert/rearrange the item at the given location.
   * Return whether the item is now in this list, also when it was there before: a source container of another list
   * removes its item only then, so that a drop the target ignores loses nothing.
   * With `link`, the item also stays where it was dragged from.
   */
  onDrop?: (props: { source: DndTileData<TData>; target?: DndData; link?: boolean }) => boolean;

  /**
   * Request the object to be dropped.
   * This allows the source container to clone/mutate/swap the object before it is dropped.
   * The callback resolves to true once the target has accepted the object. Only then may the source remove it.
   */
  onTake?: (props: { source: DndTileData<TData> }, cb: (object: TObject) => Promise<boolean>) => void;

  /**
   * Whether an item dragged out with the link key held (see `isLinkKey`) also stays here, so that both lists refer to
   * the same object. The target then receives the item's data as it is, and `onTake` is not called.
   */
  allowLink?: boolean;

  /**
   * Whether this container can refer to one item more than once, such as a text. With the link key held, a drop on the
   * container that the item came from then adds a reference; otherwise it is a reorder.
   */
  allowRepeats?: boolean;

  /**
   * Dragging ended.
   */
  onCancel?: () => void;
}
