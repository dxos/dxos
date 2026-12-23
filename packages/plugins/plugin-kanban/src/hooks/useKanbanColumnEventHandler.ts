//
// Copyright 2025 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';

import { type DndContainerHandler, moveItems, useContainerId, useMove } from '@dxos/react-ui-dnd';
import type { BoardModel } from '@dxos/react-ui-mosaic';
import type { ProjectionModel } from '@dxos/schema';
import { shallowEqual } from '@dxos/util';

import { KanbanConstants, KanbanLayout } from '#types';

/**
 * Builds the column drag-and-drop handler for the kanban board (reorder columns).
 *
 * @template T - Item type (extends KanbanLayout.BaseKanbanItem).
 * @param listId - Names the board's list of columns, the same for every view of the kanban.
 * @param model - Board model for getColumns / getColumnId.
 * @param projection - ProjectionModel for pivot field options (column order).
 * @param pivotFieldId - Pivot field id; undefined disables drop.
 * @param change - Callback to persist kanban.arrangement.order.
 * @returns DndContainerHandler for column tiles.
 */
export function useKanbanColumnEventHandler<T extends KanbanLayout.BaseKanbanItem>({
  listId,
  model,
  projection,
  pivotFieldId,
  change,
}: {
  listId: string;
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

      // Persist reordered options to projection (pivot field options = column order).
      const fieldProjection = projection.getFieldProjection(pivotFieldId);
      const currentOptions = [...(fieldProjection.props.options ?? [])];
      const optionsInNewOrder = reorderedColumnIds
        .map((columnId) => currentOptions.find((o) => o.id === columnId))
        .filter((o): o is NonNullable<typeof o> => o != null);

      projection.setFieldProjection({
        ...fieldProjection,
        props: { ...fieldProjection.props, options: optionsInNewOrder },
      });

      // Persist column order to kanban.arrangement so the board UI reflects the new order.
      change.kanban((kanban) => {
        kanban.arrangement.order = reorderedColumnIds.filter(
          (columnId) => columnId !== KanbanConstants.UNCATEGORIZED_VALUE,
        );
      });
      return true;
    },
  });
}
