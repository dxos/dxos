//
// Copyright 2026 DXOS.org
//

import React from 'react';

import { Dnd } from '@dxos/react-ui-dnd';

import { CardBoard } from './CardBoard.tsx';
import { CardEditor } from './CardEditor.tsx';
import { CardList } from './CardList.tsx';
import { type Rules } from './cards.ts';
import { DragOptionsProvider } from './Column.tsx';
import { DragOverlay } from './DragOverlay.tsx';

const TEXT = `# Account notes

Met with [Ada Moreno](card:ada) about the renewal for [Riverbend Foods](card:riverbend). They want to see the new plan before the end of the month.

Next step is to [Draft the pricing](card:pricing) and send it over.

Drag a card from any column into this text.
`;

export type DragColumnsProps = {
  /** The kinds of card that each container accepts at first; its toggles change them. */
  rules: Rules;
  /** Whether the dragged card takes the form of the container it is over. */
  morph?: boolean;
};

/** One `Dnd.Root` over an editor, a list and a kanban, which hand cards to each other. */
export const DragColumns = ({ rules, morph = false }: DragColumnsProps) => (
  <DragOptionsProvider rules={rules} morph={morph}>
    <Dnd.Root>
      <div className='dx-fill grid grid-cols-[1fr_20rem_2fr] gap-1 bg-deck-surface'>
        <CardEditor defaultValue={TEXT} />
        <CardList defaultIds={['northwind', 'tomas', 'contract']} />
        <CardBoard defaultStages={{ todo: ['demo', 'harbor'], done: ['review'] }} />
      </div>
      {morph && <DragOverlay />}
    </Dnd.Root>
  </DragOptionsProvider>
);
