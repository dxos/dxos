//
// Copyright 2025 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';

import { type DndContainerHandler, moveItems, useContainerId, useMove } from '@dxos/react-ui-dnd';
import type { BoardModel } from '@dxos/react-ui-mosaic';
import type { ProjectionModel } from '@dxos/schema';
import { shallowEqual } from '@dxos/util';

import { KanbanConstants, KanbanLayout } from '#types';

import { computeColumnStructure } from '../util/index.ts';

/**
 * Builds the column drag-and-drop handler for the kanban board (reorder columns).
 *
 * @template T - Item type (extends KanbanLayout.BaseKanbanItem).
 * @param listId - Names the board's list of columns, the same for every view of the kanban.
 * @param getColumnOrder - Reads the stored column order, hidden columns included.
 * @param model - Board model for getColumns / getColumnId.
 * @param projection - ProjectionModel for pivot field options (column order).
 * @param pivotFieldId - Pivot field id; undefined disables drop.
 * @param change - Callback to persist kanban.arrangement.order.
 * @returns DndContainerHandler for column tiles.
 */
export function useKanbanColumnEventHandler<T extends KanbanLayout.BaseKanbanItem>({
  listId,
  getColumnOrder,
  model,
  projection,
  pivotFieldId,
  change,
}: {
  listId: string;
  getColumnOrder: () => string[];
  model: BoardModel<KanbanLayout.ColumnStructure, T>;
  projection: ProjectionModel | undefined;
  pivotFieldId: string | undefined;
  change: KanbanLayout.KanbanChangeCallback<T>;
}): DndContainerHandler<KanbanLayout.ColumnStructure> {
  return useMove<KanbanLayout.ColumnStructure>({
    id: useContainerId(listId),
    listId,
    ids: useAtomValue(model.columns).map(model.getColumnId),
    canDrop: ({ source }) =>
      projection !== undefined && model.isColumn(source.data) && source.id !== KanbanConstants.UNCATEGORIZED_VALUE,
    onMove: (move) => {
      if (!projection || pivotFieldId === undefined || move.id === KanbanConstants.UNCATEGORIZED_VALUE) {
        return false;
      }

      const currentColumnIds = model.getColumns().map(model.getColumnId);
      const reorderedColumnIds = [...currentColumnIds];
      if (!moveItems(reorderedColumnIds, { getId: (columnId) => columnId, move })) {
        return false;
      }
      if (shallowEqual(currentColumnIds, reorderedColumnIds)) {
        return true;
      }

      const fieldProjection = projection.getFieldProjection(pivotFieldId);
      const options = [...(fieldProjection.props.options ?? [])];

      // Hidden columns are absent from the model, so the move is applied to all columns rather than to the visible ones.
      const columnIds = computeColumnStructure(getColumnOrder(), {}, options).map(model.getColumnId);
      moveItems(columnIds, { getId: (columnId) => columnId, move });

      // The options keep the same order as the columns, and go first since a static schema refuses the change.
      projection.setFieldProjection({
        ...fieldProjection,
        props: {
          ...fieldProjection.props,
          options: options.toSorted((a, b) => columnIds.indexOf(a.id) - columnIds.indexOf(b.id)),
        },
      });
      change.kanban((kanban) => {
        kanban.arrangement.order = columnIds.filter((columnId) => columnId !== KanbanConstants.UNCATEGORIZED_VALUE);
      });
      return true;
    },
  });
}
