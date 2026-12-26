//
// Copyright 2025 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';

import { type DndContainerHandler, moveItems, useContainerId, useMove } from '@dxos/react-ui-dnd';
import type { BoardModel } from '@dxos/react-ui-mosaic';
import { shallowEqual } from '@dxos/util';

import { KanbanConstants, KanbanLayout } from '#types';

/**
 * Builds the item drag-and-drop handler for a single column (reorder and move between columns).
 *
 * @template T - Item type (extends KanbanLayout.BaseKanbanItem).
 * @param listId - Names the column's list of cards, the same for every view of the kanban.
 * @param column - Column structure for this tile.
 * @param columnFieldPath - Item property path for the pivot field (used when moving to another column).
 * @param model - Board model for getColumns / getItems.
 * @param change - Callback to persist arrangement and item field updates.
 * @returns DndContainerHandler for item tiles in this column.
 */
export function useKanbanItemEventHandler<T extends KanbanLayout.BaseKanbanItem>({
  listId,
  column,
  columnFieldPath,
  model,
  change,
}: {
  listId: string;
  column: KanbanLayout.ColumnStructure;
  columnFieldPath: string | undefined;
  model: BoardModel<KanbanLayout.ColumnStructure, T>;
  change: KanbanLayout.KanbanChangeCallback<T>;
}): DndContainerHandler<T> {
  return useMove<T>({
    id: useContainerId(listId),
    listId,
    ids: useAtomValue(model.items(column)).map(model.getItemId),
    canDrop: ({ source }) => model.isItem(source.data),
    onMove: (move) => {
      const arrangement: KanbanLayout.ArrangedCards<T> = model
        .getColumns()
        .map((column) => ({ columnValue: column.columnValue, cards: [...model.getItems(column)] }));
      const source = arrangement.find(({ cards }) => cards.some((card) => model.getItemId(card) === move.id));
      const target = arrangement.find(({ columnValue }) => columnValue === column.columnValue);
      const card = source?.cards.find((card) => model.getItemId(card) === move.id);
      if (!source || !target || !card) {
        return false;
      }

      const currentCards = [...target.cards];
      if (!moveItems(target.cards, { getId: model.getItemId, move, insert: () => card })) {
        return false;
      }
      if (source !== target) {
        source.cards.splice(source.cards.indexOf(card), 1);
      } else if (shallowEqual(currentCards, target.cards)) {
        return true;
      }

      if (columnFieldPath !== undefined) {
        change.setItemField(
          card,
          columnFieldPath,
          target.columnValue === KanbanConstants.UNCATEGORIZED_VALUE ? undefined : target.columnValue,
        );
      }

      change.kanban((kanban) => {
        // Hidden columns are absent from the model, so their entries are carried over rather than dropped.
        const hiddenColumns = Object.entries(kanban.arrangement.columns).filter(([, entry]) => entry.hidden === true);
        kanban.arrangement = {
          order: arrangement.map(({ columnValue }) => columnValue),
          columns: Object.fromEntries([
            ...hiddenColumns.map(([columnValue, entry]) => [columnValue, { ids: [...entry.ids], hidden: true }]),
            ...arrangement.map(({ columnValue, cards }) => [columnValue, { ids: cards.map(model.getItemId) }]),
          ]),
        };
      });
      return true;
    },
    // The target has already moved the card out of this column, since both are in one arrangement.
    onRelease: () => {},
  });
}
