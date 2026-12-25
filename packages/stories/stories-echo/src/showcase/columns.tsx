//
// Copyright 2026 DXOS.org
//

import * as Atom from 'effect/reactivity/Atom';
import React, { useMemo } from 'react';

import { Dnd, type DndContainerHandler } from '@dxos/react-ui-dnd';
import { Board, type BoardModel, type MosaicTileProps } from '@dxos/react-ui-mosaic';

import { CompanyBoardTile } from './CompanyTile.tsx';
import { type Company, type CompanyStatus, STATUSES, useShowcase } from './ShowcaseProvider.tsx';
import { resolveBefore } from './stacks.tsx';

type Column = { id: CompanyStatus; title: string };

const isColumn = (value: unknown): value is Column => STATUSES.some((status) => status === value);

const ColumnTile = ({ data, location }: MosaicTileProps<Column>) => {
  const { companies, onPlace } = useShowcase();
  const eventHandler = useMemo<DndContainerHandler<Company>>(
    () => ({
      id: `column-${data.id}`,
      canDrop: ({ source }) => companies.some(({ id }) => id === source.id),
      // The card leaves the other column because its stage changes, so that column has nothing left to remove.
      onTake: ({ source }, drop) => void drop(source.data),
      onDrop: ({ source, target }) => {
        const items = companies.filter(({ status }) => status === data.id);
        const before = resolveBefore(items, source.id, target);
        if (before === false) {
          return false;
        }
        onPlace(source.id, before, data.id);
        return true;
      },
    }),
    [data, companies, onPlace],
  );
  return (
    <Board.Column.Root data={data} location={location} draggable={false} classNames='grid grid-rows-[min-content_1fr]'>
      <Board.Column.Header label={data.title} />
      <Board.Column.Body data={data} eventHandler={eventHandler} Tile={CompanyBoardTile} />
    </Board.Column.Root>
  );
};

/** `Board` (kanban): a column for each stage; a card dragged to another column changes stage. */
export const KanbanView = () => {
  const { companies, itemProps } = useShowcase();
  const model = useMemo<BoardModel<Column, Company>>(() => {
    const getItems = (column: Column) => companies.filter(({ status }) => status === column.id);
    const items = new Map(STATUSES.map((status) => [status.id, Atom.make(getItems(status))]));
    const none = Atom.make<Company[]>([]);
    return {
      getColumnId: ({ id }) => id,
      getItemId: ({ id }) => id,
      isColumn,
      isItem: (value): value is Company => companies.some((company) => company === value),
      columns: Atom.make<Column[]>(STATUSES),
      items: ({ id }) => items.get(id) ?? none,
      getColumns: () => STATUSES,
      getItems,
    };
  }, [companies]);
  return (
    <Dnd.Root>
      <Board.Root model={model} itemProps={itemProps}>
        <Board.Content Tile={ColumnTile} />
      </Board.Root>
    </Dnd.Root>
  );
};
