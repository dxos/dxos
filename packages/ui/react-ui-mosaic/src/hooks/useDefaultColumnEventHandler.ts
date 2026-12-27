//
// Copyright 2026 DXOS.org
//

import { type Obj } from '@dxos/echo';
import { type DndContainerHandler, type GetId, moveItems, useContainerId, useMove } from '@dxos/react-ui-dnd';

/**
 * Minimal model shape needed to build the default column handler.
 */
export type DefaultColumnEventHandlerModel<TColumn = unknown> = {
  getColumnId: GetId<TColumn>;
  isColumn: (obj: unknown) => obj is TColumn;
};

/**
 * Returns the default column drag/drop handler (no persistence).
 * Use this when no custom eventHandler is passed to Board.Content.
 *
 * @param listId - Names the list of columns, the same for every view of it.
 */
export const useDefaultColumnEventHandler = <TColumn extends Obj.Unknown = Obj.Unknown>(
  listId: string,
  model: DefaultColumnEventHandlerModel<TColumn>,
  items: TColumn[],
): DndContainerHandler<TColumn> =>
  useMove<TColumn>({
    id: useContainerId(listId),
    listId,
    ids: items.map(model.getColumnId),
    canDrop: ({ source }) => model.isColumn(source.data),
    onMove: (move, source) => moveItems(items, { getId: model.getColumnId, move, insert: () => source.data }),
    onRelease: (id) => {
      const index = items.findIndex((item) => model.getColumnId(item) === id);
      if (index !== -1) {
        items.splice(index, 1);
      }
    },
  });
