//
// Copyright 2026 DXOS.org
//

import * as Option from 'effect/Option';
import { useMemo } from 'react';

import { type Obj } from '@dxos/echo';
import { log } from '@dxos/log';
import { type DndContainerHandler, type GetId } from '@dxos/react-ui-dnd';

export type UseEventHandlerProps<TItem = any, TObject extends Obj.Unknown = Obj.Unknown> = Pick<
  DndContainerHandler<TItem>,
  'id' | 'canDrop'
> & {
  /**
   * The items to manage.
   */
  items: TItem[];

  /**
   * ID getter.
   */
  getId: GetId<TItem>;

  /**
   * Extracts the object from an item.
   */
  get: (item: TItem) => TObject;

  /**
   * Creates a new item from the dragged object.
   */
  make: (object: TObject) => TItem;

  /**
   * Optional change callback for wrapping mutations in Obj.update style.
   * When provided, all array mutations will be wrapped in this callback.
   * When not provided, mutations happen directly on the items array.
   * Must run the mutator before it returns: a drop counts as accepted only once the item is in the array.
   */
  onChange?: (mutator: (items: TItem[]) => void) => void;
};

/**
 * Returns a handler for the given items.
 * NOTE: This supports arrays of objects, or arrays of refs to objects.
 */
export const useEventHandlerAdapter = <TItem = any, TObject extends Obj.Unknown = Obj.Unknown>({
  items,
  getId,
  get,
  make,
  onChange,
  ...props
}: UseEventHandlerProps<TItem, TObject>): DndContainerHandler<TItem> => {
  return useMemo<DndContainerHandler<TItem>>(
    () => ({
      ...props,
      onTake: async ({ source }, cb) => {
        log.info('onTake', { source });
        // The item stays until the target has it, so a drop that the target refuses loses nothing.
        if (!(await cb(source.data))) {
          return;
        }

        const remove = (items: TItem[]) => {
          const from = items.findIndex((item) => getId(item) === source.id);
          if (from !== -1) {
            items.splice(from, 1);
          }
        };

        if (onChange) {
          onChange(remove);
        } else {
          remove(items);
        }
      },
      onDrop: ({ source, target }) => {
        log.info('onDrop', { source, target });

        let accepted = false;
        const insert = (items: TItem[]) => {
          const from = items.findIndex((item) => getId(item) === source.id);

          // `none` when the drop resolves to no position. A tile target's index comes from its id
          // against the CURRENT list, never from its `location`: that number is captured at the last
          // dragover, so a release beating the post-drag-start re-render still holds the pre-reflow
          // position, one too high. Placeholders keep `location`, which names the gap itself.
          const resolveInsertIndex = (): Option.Option<number> => {
            if (target?.type === 'tile') {
              const withoutSource = from === -1 ? items : items.filter((item) => getId(item) !== source.id);
              const tileIndex = withoutSource.findIndex((item) => getId(item) === target.id);
              return tileIndex === -1 ? Option.none() : Option.some(tileIndex + 1);
            }

            const to =
              target?.type === 'placeholder' ? target.location : target?.type === 'container' ? items.length : -1;
            return typeof to === 'number' && to >= 0 ? Option.some(Math.floor(to)) : Option.none();
          };

          Option.match(resolveInsertIndex(), {
            onNone: () => {},
            onSome: (insertIndex) => {
              // Taken from the removal rather than read beforehand: a struct read from an ECHO array is a view
              // of its position, which after the removal is its neighbour.
              const [item] = from !== -1 ? items.splice(from, 1) : [make(get(source.data))];
              items.splice(insertIndex, 0, item);
              // Already here though dragged from another container: both show this list, so nothing was transferred,
              // and the source would remove the item just placed.
              accepted = from === -1 || source.containerId === props.id;
            },
          });
        };

        if (onChange) {
          onChange(insert);
        } else {
          insert(items);
        }

        return accepted;
      },
    }),
    [items, onChange, props.id],
  );
};
