//
// Copyright 2026 DXOS.org
//

import * as Atom from 'effect/reactivity/Atom';
import React, { type Dispatch, type SetStateAction, createContext, useContext, useMemo, useState } from 'react';

import { moveItems, useContainerId, useMove } from '@dxos/react-ui-dnd';
import { Board, type BoardModel, type MosaicTileProps } from '@dxos/react-ui-mosaic';

import { type CardData, getCards, getId, isCard } from './cards.ts';
import { CardTile, Column, useAccepts } from './Column.tsx';

type Stage = { id: string; title: string };

const STAGES: Stage[] = [
  { id: 'todo', title: 'To do' },
  { id: 'done', title: 'Done' },
];

type Stages = Record<string, readonly string[]>;

const StagesContext = createContext<[Stages, Dispatch<SetStateAction<Stages>>]>([{}, () => {}]);

const StageTile = ({ data, location }: MosaicTileProps<Stage>) => {
  const [stages, setStages] = useContext(StagesContext);
  const ids = stages[data.id] ?? [];
  const eventHandler = useMove<CardData>({
    id: useContainerId(data.id),
    listId: data.id,
    ids,
    canDrop: useAccepts('board'),
    allowLink: true,
    onMove: (move) => {
      const next = [...ids];
      const moved = moveItems(next, { getId: (id) => id, move, insert: () => move.id });
      if (moved) {
        setStages((stages) => ({ ...stages, [data.id]: next }));
      }
      return moved;
    },
    onRelease: (id) =>
      setStages((stages) => ({ ...stages, [data.id]: (stages[data.id] ?? []).filter((other) => other !== id) })),
  });

  return (
    <Board.Column.Root
      data={data}
      location={location}
      draggable={false}
      // The gap is a card's height, whatever the form of the card that is dragged in.
      classNames='grid grid-rows-[min-content_1fr] [&_[data-mosaic-container-state]]:[--mosaic-placeholder-height:6.375rem]!'
    >
      <Board.Column.Header label={data.title} />
      <Board.Column.Body data={data} eventHandler={eventHandler} Tile={CardTile} />
    </Board.Column.Root>
  );
};

export type CardBoardProps = { defaultStages: Stages };

/** Cards in the stages of a kanban. */
export const CardBoard = ({ defaultStages }: CardBoardProps) => {
  const state = useState(defaultStages);
  const [stages] = state;
  const model = useMemo<BoardModel<Stage, CardData>>(() => {
    const getItems = ({ id }: Stage) => getCards(stages[id] ?? []);
    const items = new Map(STAGES.map((stage) => [stage.id, Atom.make(getItems(stage))]));
    const none = Atom.make<CardData[]>([]);
    return {
      getColumnId: ({ id }) => id,
      getItemId: getId,
      isColumn: (value): value is Stage => STAGES.some((stage) => stage === value),
      isItem: isCard,
      columns: Atom.make<Stage[]>(STAGES),
      items: ({ id }) => items.get(id) ?? none,
      getColumns: () => STAGES,
      getItems,
    };
  }, [stages]);

  return (
    <Column column='board' title='Kanban'>
      <StagesContext.Provider value={state}>
        <Board.Root model={model}>
          <Board.Content Tile={StageTile} />
        </Board.Root>
      </StagesContext.Provider>
    </Column>
  );
};
