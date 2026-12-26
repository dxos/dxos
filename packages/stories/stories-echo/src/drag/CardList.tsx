//
// Copyright 2026 DXOS.org
//

import React, { useState } from 'react';

import { moveItems, useContainerId, useMove } from '@dxos/react-ui-dnd';
import { Mosaic } from '@dxos/react-ui-mosaic';
import * as Focus from '@dxos/react-ui/Focus';
import * as ScrollArea from '@dxos/react-ui/ScrollArea';

import { type CardData, getCards, getId } from './cards.ts';
import { Column, RowTile, useAccepts } from './Column.tsx';

export type CardListProps = { defaultIds: readonly string[] };

/** Cards as the rows of a list. */
export const CardList = ({ defaultIds }: CardListProps) => {
  const [ids, setIds] = useState(defaultIds);
  const [viewport, setViewport] = useState<HTMLElement | null>(null);
  const eventHandler = useMove<CardData>({
    id: useContainerId('list'),
    listId: 'list',
    ids,
    canDrop: useAccepts('list'),
    allowLink: true,
    onMove: (move) => {
      const next = [...ids];
      const moved = moveItems(next, { getId: (id) => id, move, insert: () => move.id });
      if (moved) {
        setIds(next);
      }
      return moved;
    },
    onRelease: (id) => setIds((ids) => ids.filter((other) => other !== id)),
  });

  return (
    <Column column='list' title='List'>
      <Focus.Group asChild>
        {/* The gap is a row's height, whatever the form of the card that is dragged in. */}
        <Mosaic.Container
          asChild
          withFocus
          orientation='vertical'
          autoScroll={viewport}
          eventHandler={eventHandler}
          classNames='[--mosaic-placeholder-height:2.875rem]!'
        >
          <ScrollArea.Root orientation='vertical'>
            <ScrollArea.Viewport classNames='px-2' ref={setViewport}>
              <Mosaic.Stack items={getCards(ids)} getId={getId} Tile={RowTile} />
            </ScrollArea.Viewport>
          </ScrollArea.Root>
        </Mosaic.Container>
      </Focus.Group>
    </Column>
  );
};
