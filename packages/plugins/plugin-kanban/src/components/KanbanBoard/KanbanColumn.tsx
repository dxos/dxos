//
// Copyright 2025 DXOS.org
//

import React, { FC, forwardRef, useState } from 'react';

import type { Obj } from '@dxos/echo';
import { Board, type MosaicTileProps, useBoard } from '@dxos/react-ui-mosaic';

import { useKanbanItemEventHandler } from '#hooks';
import { KanbanConstants, KanbanLayout } from '#types';

import { type KanbanColumnProps, useKanbanBoard } from './context.ts';

export { type KanbanColumnProps };

const KANBAN_COLUMN_NAME = 'KanbanBoard.Column';

/**
 * Mosaic Tile for Kanban column.
 */
export const KanbanColumn = forwardRef<HTMLDivElement, KanbanColumnProps>(
  ({ data: column, location, debug, draggable }, forwardedRef) => {
    const { model } = useBoard<KanbanLayout.ColumnStructure, Obj.Unknown>(KANBAN_COLUMN_NAME);
    const { kanbanId, columnFieldPath, change, onCardAdd, getPivotAttributes, itemTile, readonly } =
      useKanbanBoard(KANBAN_COLUMN_NAME);

    const { title } = getPivotAttributes(column.columnValue);
    const uncategorized = column.columnValue === KanbanConstants.UNCATEGORIZED_VALUE;
    const [dragHandle, setDragHandle] = useState<HTMLButtonElement | null>(null);

    const eventHandler = useKanbanItemEventHandler({
      listId: `${kanbanId}-cards-${column.columnValue}`,
      column,
      columnFieldPath,
      model,
      change,
    });

    return (
      <Board.Column.Root
        data={column}
        location={location}
        classNames='grid grid-rows-[var(--dx-rail-action)_1fr_var(--dx-rail-action)]'
        debug={debug}
        draggable={draggable && !readonly}
        dragHandle={dragHandle}
        ref={forwardedRef}
      >
        <Board.Column.Header label={title} dragHandleRef={uncategorized || readonly ? undefined : setDragHandle} />
        <Board.Column.Body
          data={column}
          eventHandler={readonly ? undefined : eventHandler}
          Tile={itemTile as FC<MosaicTileProps<Obj.Unknown>>}
        />
        <Board.Column.Footer
          onAdd={
            onCardAdd
              ? () =>
                  onCardAdd(column.columnValue === KanbanConstants.UNCATEGORIZED_VALUE ? undefined : column.columnValue)
              : undefined
          }
        />
      </Board.Column.Root>
    );
  },
);

KanbanColumn.displayName = KANBAN_COLUMN_NAME;
