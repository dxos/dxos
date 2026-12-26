//
// Copyright 2026 DXOS.org
//

import React, { type PropsWithChildren, useMemo, useState } from 'react';

import { Dnd, type DndContainerHandler, type DndData } from '@dxos/react-ui-dnd';
import { Mosaic } from '@dxos/react-ui-mosaic';
import { Thread } from '@dxos/react-ui-thread';
import { Window, useListModel } from '@dxos/react-ui-virtual';
import * as Focus from '@dxos/react-ui/Focus';
import * as ScrollArea from '@dxos/react-ui/ScrollArea';
import { Message } from '@dxos/types';
import { toFallback } from '@dxos/util';

import { CompanyCard, CompanyTile } from './CompanyTile.tsx';
import { type Company, useShowcase } from './ShowcaseProvider.tsx';

const getId = ({ id }: Company) => id;

/**
 * The id a drop goes before: a drop on a tile goes after it, and a gap is numbered without the dragged item.
 * `false` when the drop names no position, and `undefined` for the end of the list.
 */
export const resolveBefore = (
  items: readonly Company[],
  sourceId: string,
  target: DndData | undefined,
): string | undefined | false => {
  const rest = items.filter(({ id }) => id !== sourceId);
  switch (target?.type) {
    case 'container':
      return undefined;
    case 'placeholder':
      return typeof target.location === 'number' && rest[Math.floor(target.location)]?.id;
    case 'tile': {
      const index = rest.findIndex(({ id }) => id === target.id);
      return index !== -1 && rest[index + 1]?.id;
    }
    default:
      return false;
  }
};

const useStackHandler = (id: string): DndContainerHandler<Company> => {
  const { companies, onPlace } = useShowcase();
  return useMemo(
    () => ({
      id,
      canDrop: ({ source }) => source.containerId === id,
      onDrop: ({ source, target }) => {
        const before = resolveBefore(companies, source.id, target);
        if (before === false) {
          return false;
        }
        onPlace(source.id, before);
        return true;
      },
    }),
    [id, companies, onPlace],
  );
};

type StackContainerProps = PropsWithChildren<{ id: string; viewport: HTMLElement | null }>;

const StackContainer = ({ id, viewport, children }: StackContainerProps) => {
  const { itemProps } = useShowcase();
  const eventHandler = useStackHandler(id);
  return (
    <Dnd.Root>
      <Focus.Group asChild>
        <Mosaic.Container
          asChild
          itemProps={itemProps}
          orientation='vertical'
          autoScroll={viewport}
          eventHandler={eventHandler}
        >
          <ScrollArea.Root orientation='vertical'>{children}</ScrollArea.Root>
        </Mosaic.Container>
      </Focus.Group>
    </Dnd.Root>
  );
};

/** `Mosaic.Stack`: every tile is mounted. */
export const StackView = () => {
  const { companies } = useShowcase();
  const [viewport, setViewport] = useState<HTMLElement | null>(null);
  return (
    <StackContainer id='stack' viewport={viewport}>
      <ScrollArea.Viewport ref={setViewport}>
        <Mosaic.Stack items={companies} getId={getId} Tile={CompanyTile} />
      </ScrollArea.Viewport>
    </StackContainer>
  );
};

/** Close to a card's height, so the scrollbar is about right before the cards are measured. */
const CARD_EXTENT = 170;

/** `Mosaic.VirtualStack`: only the tiles near the viewport are mounted. */
export const VirtualStackView = () => {
  const { companies } = useShowcase();
  const [viewport, setViewport] = useState<HTMLElement | null>(null);
  return (
    <StackContainer id='virtual-stack' viewport={viewport}>
      <ScrollArea.Viewport ref={setViewport}>
        <Mosaic.VirtualStack
          items={companies}
          getId={getId}
          Tile={CompanyTile}
          getScrollElement={() => viewport}
          estimateSize={() => CARD_EXTENT}
        />
      </ScrollArea.Viewport>
    </StackContainer>
  );
};

/** `Window`: the windowing engine under the feeds, with no selection or keys of its own. */
export const WindowView = () => {
  const { companies } = useShowcase();
  const model = useListModel(companies, getId);
  const extents = useMemo(() => ({ of: () => CARD_EXTENT, exact: false }), []);
  return (
    <Window classNames='dx-grow' model={model} extents={extents}>
      {(index) => {
        const company = model.at(index);
        return company && <CompanyCard company={company} />;
      }}
    </Window>
  );
};

/** `Thread`: each company as a message from the first person there. */
export const ThreadView = () => {
  const { companies } = useShowcase();
  const messages = useMemo(
    () =>
      companies
        .map(({ name, description, people, meeting }) =>
          Message.make({
            created: meeting.start.toISOString(),
            sender: { role: 'user', name: people[0]?.name, identityDid: people[0]?.id },
            blocks: [{ _tag: 'text', text: `**${name}**: ${description}` }],
          }),
        )
        // `Thread.Messages` requires ascending order.
        .sort((left, right) => left.created.localeCompare(right.created)),
    [companies],
  );
  const avatars = useMemo(
    () => new Map(companies.map(({ people }, index) => [people[0]?.id ?? '', toFallback(index)])),
    [companies],
  );
  return (
    <Thread.Root
      getMetadata={({ id, created, sender }) => ({
        id,
        timestamp: created,
        authorId: sender.identityDid,
        authorName: sender.name,
        authorAvatarProps: avatars.get(sender.identityDid ?? ''),
      })}
    >
      <Thread.Content classNames='dx-grow'>
        <Thread.Messages messages={messages} />
      </Thread.Content>
    </Thread.Root>
  );
};
