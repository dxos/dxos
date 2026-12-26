//
// Copyright 2026 DXOS.org
//

import { monitorForElements } from '@atlaskit/pragmatic-drag-and-drop/element/adapter';
import React, { type PropsWithChildren, createContext, useContext, useEffect, useMemo, useState } from 'react';

import { getSourceData } from '@dxos/react-ui-dnd';
import { Mosaic, type MosaicStackTileComponent, type MosaicTileProps } from '@dxos/react-ui-mosaic';
import * as DragHandle from '@dxos/react-ui/DragHandle';
import * as Focus from '@dxos/react-ui/Focus';
import * as Panel from '@dxos/react-ui/Panel';
import * as Tag from '@dxos/react-ui/Tag';
import * as Toolbar from '@dxos/react-ui/Toolbar';

import { CardFull, CardRow } from './CardForm.tsx';
import { ALL_KINDS, type CardData, type CardKind, type ColumnKind, KINDS, type Rules, isCard } from './cards.ts';

type DragOptions = {
  rules: Rules;
  /** Draws the dragged card in the form of the container it is over, in place of the browser's fixed drag image. */
  morph: boolean;
};

type DragOptionsContextValue = DragOptions & {
  /** Changes the kinds that a container accepts. */
  setAccepted: (column: ColumnKind, kinds: readonly CardKind[]) => void;
  /** The card being dragged, also while it is over nothing that accepts it. */
  dragged?: CardData;
};

const DragOptionsContext = createContext<DragOptionsContextValue | undefined>(undefined);

export const useDragOptions = (): DragOptionsContextValue => {
  const value = useContext(DragOptionsContext);
  if (!value) {
    throw new Error('missing DragOptionsProvider');
  }
  return value;
};

export const DragOptionsProvider = ({ rules: defaultRules, morph, children }: PropsWithChildren<DragOptions>) => {
  const [rules, setRules] = useState(defaultRules);
  const [dragged, setDragged] = useState<CardData>();
  useEffect(
    () =>
      monitorForElements({
        onDragStart: ({ source }) => {
          const card = getSourceData(source)?.data;
          setDragged(isCard(card) ? card : undefined);
        },
        onDrop: () => setDragged(undefined),
      }),
    [],
  );

  const value = useMemo<DragOptionsContextValue>(
    () => ({
      rules,
      morph,
      dragged,
      setAccepted: (column, kinds) => setRules((rules) => ({ ...rules, [column]: kinds })),
    }),
    [rules, morph, dragged],
  );
  return <DragOptionsContext.Provider value={value}>{children}</DragOptionsContext.Provider>;
};

/** Whether a container accepts what is dragged over it. */
export const useAccepts = (column: ColumnKind) => {
  const { rules } = useDragOptions();
  return useMemo(
    () =>
      ({ source }: { source: { data: unknown } }) =>
        isCard(source.data) && rules[column].includes(source.data.kind),
    [rules, column],
  );
};

export type ColumnProps = PropsWithChildren<{ column: ColumnKind; title: string }>;

const KIND_ITEMS = ALL_KINDS.map((id) => ({ id, ...KINDS[id] }));

/** A titled column with a toggle for each kind of card, on for those it accepts, that fades while a card that it refuses is dragged. */
export const Column = ({ column, title, children }: ColumnProps) => {
  const { rules, dragged, setAccepted } = useDragOptions();
  const refused = dragged !== undefined && !rules[column].includes(dragged.kind);
  return (
    <Panel.Root
      classNames={['min-w-0 bg-base-surface transition-opacity', refused && 'opacity-40']}
      data-testid={`drag.${column}`}
      data-column={column}
      data-refused={refused ? '' : undefined}
    >
      <Panel.Header>
        <Toolbar.Root>
          <Toolbar.Text classNames='grow'>{title}</Toolbar.Text>
          <Tag.IconGroup
            items={KIND_ITEMS}
            value={rules[column]}
            onValueChange={(value) =>
              setAccepted(
                column,
                ALL_KINDS.filter((kind) => value.includes(kind)),
              )
            }
            aria-label='Accepts'
          />
        </Toolbar.Root>
      </Panel.Header>
      <Panel.Body classNames='grid grid-cols-1 grid-rows-1'>{children}</Panel.Body>
    </Panel.Root>
  );
};

const Tile = ({ Form, ...props }: MosaicTileProps<CardData> & { Form: typeof CardRow }) => {
  const { morph } = useDragOptions();
  // State rather than a ref: the tile must render again once the handle exists.
  const [dragHandle, setDragHandle] = useState<HTMLButtonElement | null>(null);
  return (
    <Mosaic.Tile {...props} asChild dragHandle={dragHandle} nativeDragPreview={!morph}>
      <Focus.Item asChild>
        <Form
          card={props.data}
          handle={<DragHandle.DragHandle ref={setDragHandle} data-testid={`drag.handle.${props.id}`} />}
        />
      </Focus.Item>
    </Mosaic.Tile>
  );
};

export const RowTile: MosaicStackTileComponent<CardData> = (props) => <Tile {...props} Form={CardRow} />;

export const CardTile: MosaicStackTileComponent<CardData> = (props) => <Tile {...props} Form={CardFull} />;
