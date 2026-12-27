//
// Copyright 2026 DXOS.org
//

import { monitorForElements } from '@atlaskit/pragmatic-drag-and-drop/element/adapter';
import { type DragLocation, type Input } from '@atlaskit/pragmatic-drag-and-drop/types';
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';

import { getSourceData, useDndRootContext } from '@dxos/react-ui-dnd';
import * as DragHandle from '@dxos/react-ui/DragHandle';
import * as Icon from '@dxos/react-ui/Icon';
import * as Layout from '@dxos/react-ui/Layout';

import { CardForm } from './CardForm.tsx';
import { type CardData, type ColumnKind, isCard } from './cards.ts';
import { useDragOptions } from './Column.tsx';

type Point = { x: number; y: number };

/** What the pointer holds a card by: the handle of a tile, or the icon of a chip. */
const GRIP = '[data-drag-handle], svg';

/** Where the grip's centre is, from the corner of the card. */
const gripOffset = (card: Element): Point => {
  const { left, top } = card.getBoundingClientRect();
  const grip = card.querySelector(GRIP)?.getBoundingClientRect();
  return grip ? { x: grip.left + grip.width / 2 - left, y: grip.top + grip.height / 2 - top } : { x: 0, y: 0 };
};

/** The width of a column's cards, read from a gap between them, which is there when the column is empty too. */
const cardWidth = (column: ColumnKind): number | undefined =>
  document
    .querySelector(`[data-column="${column}"] [data-mosaic-placeholder-orientation="vertical"]`)
    ?.getBoundingClientRect().width;

const isColumn = (value: string | undefined): value is ColumnKind =>
  value === 'editor' || value === 'list' || value === 'board';

/** The column under the pointer, also one that refuses the card and so is no drop target. */
const columnAt = ({ clientX, clientY }: Input): ColumnKind | undefined => {
  const element = document.elementFromPoint(clientX, clientY)?.closest<HTMLElement>('[data-column]');
  const column = element?.dataset.column;
  return isColumn(column) ? column : undefined;
};

/** Only a list that accepts the card is a drop target. */
const isOverList = ({ dropTargets }: DragLocation): boolean =>
  dropTargets.some(({ data }) => data.type === 'container');

type OverlayState = {
  card: CardData;
  /** The last column that accepted the card, whose form it keeps until another one does. */
  form: ColumnKind;
  /** The width of that column's cards; a chip has its own. */
  width?: number;
  refused: boolean;
  /** Over a list that takes the card. */
  accepted: boolean;
  pointer: Point;
  /** The column it was taken from, and where it was held there, from the centre of the grip. */
  from: ColumnKind;
  held: Point;
};

/** The dragged card, held where it was picked up, in the form it would take in the container under the pointer. */
export const DragOverlay = () => {
  const { rules } = useDragOptions();
  const { dragging } = useDndRootContext('DragOverlay');
  const [state, setState] = useState<OverlayState>();
  const [grip, setGrip] = useState<Point>({ x: 0, y: 0 });
  const cardRef = useRef<HTMLDivElement>(null);

  useEffect(
    () =>
      monitorForElements({
        // Before `onDragStart`, by when the list has taken the card out of the page.
        onGenerateDragPreview: ({ source, location }) => {
          const card = getSourceData(source)?.data;
          const { clientX: x, clientY: y } = location.initial.input;
          const form = columnAt(location.initial.input);
          if (isCard(card) && form) {
            const { left, top } = source.element.getBoundingClientRect();
            const offset = gripOffset(source.element);
            setState({
              card,
              form,
              width: cardWidth(form),
              refused: false,
              accepted: true,
              pointer: { x, y },
              from: form,
              held: { x: x - left - offset.x, y: y - top - offset.y },
            });
          }
        },
        onDrag: ({ location }) => {
          const { input } = location.current;
          const column = columnAt(input);
          setState((state) => {
            if (!state) {
              return state;
            }
            const allowed = column !== undefined && rules[column].includes(state.card.kind);
            return {
              ...state,
              ...(allowed && column !== state.form && { form: column, width: cardWidth(column) }),
              refused: column !== undefined && !allowed,
              accepted: isOverList(location.current),
              pointer: { x: input.clientX, y: input.clientY },
            };
          });
        },
        onDrop: () => setState(undefined),
      }),
    [rules],
  );

  const form = state?.form;
  const width = state?.width;
  useLayoutEffect(() => {
    if (form && cardRef.current) {
      setGrip(gripOffset(cardRef.current));
    }
  }, [form, width]);

  if (!state) {
    return null;
  }

  const { card, refused, pointer, from, held } = state;
  // A drop here would leave the card where it was, too.
  const link = state.accepted && dragging?.link === true;
  // A chip is held anywhere along its text, which is no place on a tile, and the reverse.
  const { x, y } = (state.form === 'editor') === (from === 'editor') ? held : { x: 0, y: 0 };
  return (
    <Layout.Flex
      column
      classNames='fixed start-0 top-0 z-50 pointer-events-none'
      style={{ width, transform: `translate(${pointer.x - grip.x - x}px, ${pointer.y - grip.y - y}px)` }}
      data-testid='drag.overlay'
      data-over={refused ? 'refused' : state.form}
      data-link={link ? '' : undefined}
      ref={cardRef}
    >
      <CardForm card={card} column={state.form} handle={<DragHandle.DragHandle />} />
      {(refused || link) && (
        <Icon.Icon
          icon={refused ? 'ph--prohibit--regular' : 'ph--link--regular'}
          hue={refused ? 'red' : 'green'}
          classNames='absolute -start-2 -top-2 rounded-full bg-base-surface'
        />
      )}
    </Layout.Flex>
  );
};
