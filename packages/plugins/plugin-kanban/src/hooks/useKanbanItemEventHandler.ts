//
// Copyright 2025 DXOS.org
//

import { useMemo } from 'react';

import type { DndContainerHandler, DndTileData } from '@dxos/react-ui-dnd';
import type { BoardModel } from '@dxos/react-ui-mosaic';

import { KanbanConstants, KanbanLayout } from '#types';

function findColumn<T extends KanbanLayout.BaseKanbanItem>(
  id: string,
  arrangement: KanbanLayout.ArrangedCards<T>,
): { columnValue: string; cards: T[] } | undefined {
  return arrangement.find(({ columnValue, cards }) => columnValue === id || cards.some((card) => card.id === id));
}

/**
 * Builds the item drag-and-drop handler for a single column (reorder and move between columns).
 *
 * @template T - Item type (extends KanbanLayout.BaseKanbanItem).
 * @param column - Column structure for this tile.
 * @param columnFieldPath - Item property path for the pivot field (used when moving to another column).
 * @param model - Board model for getColumns / getItems.
 * @param change - Callback to persist arrangement and item field updates.
 * @returns DndContainerHandler for item tiles in this column.
 */
export function useKanbanItemEventHandler<T extends KanbanLayout.BaseKanbanItem>({
  column,
  columnFieldPath,
  model,
  change,
}: {
  column: KanbanLayout.ColumnStructure;
  columnFieldPath: string | undefined;
  model: BoardModel<KanbanLayout.ColumnStructure, T>;
  change: KanbanLayout.KanbanChangeCallback<T>;
}): DndContainerHandler<T> {
  return useMemo<DndContainerHandler<T>>(
    () => ({
      id: column.columnValue,
      canDrop: ({ source }) => model.isItem(source.data),
      onTake: ({ source }, cb) => {
        void cb(source.data as T);
      },
      onDrop: ({ source, target }) => {
        // 1. Snapshot current arrangement from model (read-only).
        const columns = model.getColumns();
        const currentArrangement: KanbanLayout.ArrangedCards<T> = columns.map((col) => ({
          columnValue: col.columnValue,
          cards: model.getItems(col) ?? [],
        }));
        const sourceColumnInSnapshot = findColumn(source.id, currentArrangement);
        if (!sourceColumnInSnapshot) {
          return false;
        }

        // 2. Working copy to mutate, then persist.
        const workingArrangement = currentArrangement.map((col) => ({
          columnValue: col.columnValue,
          cards: [...col.cards],
        }));
        const sourceColumnInWorking = workingArrangement.find(
          (c) => c.columnValue === sourceColumnInSnapshot.columnValue || c.cards.some((card) => card.id === source.id),
        );
        const targetColumnInWorking = workingArrangement.find((c) => c.columnValue === column.columnValue);
        if (!sourceColumnInWorking || !targetColumnInWorking) {
          return false;
        }

        // 3. Remove card from source column in working copy.
        const sourceIndex = sourceColumnInWorking.cards.findIndex((card) => card.id === source.id);
        if (sourceIndex === -1) {
          return false;
        }
        const [movedCard] = sourceColumnInWorking.cards.splice(sourceIndex, 1);

        // 4. Update card's pivot field to target column value.
        if (columnFieldPath !== undefined) {
          const newValue =
            targetColumnInWorking.columnValue === KanbanConstants.UNCATEGORIZED_VALUE
              ? undefined
              : targetColumnInWorking.columnValue;
          change.setItemField(movedCard, columnFieldPath, newValue);
        }

        // 5. Compute insert index in target column, then insert.
        const existingTargetIndex =
          target?.type === 'tile'
            ? targetColumnInWorking.cards.findIndex((card) => model.getItemId(card) === (target as DndTileData<T>).id)
            : -1;
        const closestEdge: 'top' | 'bottom' =
          target?.type === 'placeholder' && typeof target.location === 'number'
            ? target.location <= targetColumnInWorking.cards.length / 2
              ? 'top'
              : 'bottom'
            : 'bottom';

        let insertIndex: number;
        if (target?.type === 'placeholder' && typeof target.location === 'number') {
          insertIndex = Math.max(0, Math.min(targetColumnInWorking.cards.length, Math.floor(target.location)));
        } else if (target?.type === 'container' || existingTargetIndex === -1) {
          insertIndex = targetColumnInWorking.cards.length;
        } else if (sourceColumnInWorking.columnValue === targetColumnInWorking.columnValue) {
          insertIndex = closestEdge === 'bottom' ? existingTargetIndex + 1 : existingTargetIndex;
          if (sourceIndex < existingTargetIndex) {
            insertIndex -= 1;
          }
        } else {
          insertIndex = closestEdge === 'bottom' ? existingTargetIndex + 1 : existingTargetIndex;
        }
        targetColumnInWorking.cards.splice(insertIndex, 0, movedCard);

        // 6. Persist arrangement to kanban.
        change.kanban((kanban) => {
          // Hidden columns are absent from the model, so their entries are carried over rather than dropped.
          const hiddenColumns = Object.entries(kanban.arrangement.columns).filter(([, entry]) => entry.hidden === true);
          kanban.arrangement = {
            order: workingArrangement.map(({ columnValue }) => columnValue),
            columns: Object.fromEntries([
              ...hiddenColumns.map(([columnValue, entry]) => [columnValue, { ids: [...entry.ids], hidden: true }]),
              ...workingArrangement.map(({ columnValue, cards }) => [columnValue, { ids: cards.map((c) => c.id) }]),
            ]),
          };
        });
        return true;
      },
    }),
    [column, columnFieldPath, model, change],
  );
}
