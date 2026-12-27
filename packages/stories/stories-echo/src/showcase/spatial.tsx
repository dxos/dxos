//
// Copyright 2026 DXOS.org
//

import React, { useMemo, useState } from 'react';

import { Board, type Layout as BoardLayout } from '@dxos/react-ui-board';
import { Dashboard } from '@dxos/react-ui-dashboard';
import { Dnd } from '@dxos/react-ui-dnd';
import { Masonry } from '@dxos/react-ui-masonry';
import * as Card from '@dxos/react-ui/Card';
import * as ScrollArea from '@dxos/react-ui/ScrollArea';

import { CompanyCard } from './CompanyTile.tsx';
import { type Company, STATUSES, useShowcase } from './ShowcaseProvider.tsx';

const MasonryTile = ({ data }: { data: Company }) => <CompanyCard company={data} />;

/** `Masonry`: columns packed by the height of each card. */
export const MasonryView = () => {
  const { companies, itemProps } = useShowcase();
  return (
    <Masonry.Root Tile={MasonryTile}>
      <Masonry.Content>
        <Masonry.Viewport items={companies} getId={({ id }: Company) => id} itemProps={itemProps} />
      </Masonry.Content>
    </Masonry.Root>
  );
};

const BOARD_COLUMNS = 6;

/** `Board` (spatial): cards placed in cells; a drag moves a card to any cell. */
export const SpatialBoardView = () => {
  const { companies } = useShowcase();
  const [layout, setLayout] = useState<BoardLayout>(() => ({
    items: Object.fromEntries(
      companies.map(({ id }, index) => [id, { x: index % BOARD_COLUMNS, y: Math.floor(index / BOARD_COLUMNS) }]),
    ),
  }));
  return (
    <Dnd.Root>
      <Board.Root
        layout={layout}
        onChange={setLayout}
        bounds={{ columns: BOARD_COLUMNS, rows: Math.ceil(companies.length / BOARD_COLUMNS) }}
      >
        <Board.Container>
          <Board.Viewport>
            <Board.Backdrop borders />
            <Board.Content>
              {companies.map((company) => (
                <Board.Cell
                  key={company.id}
                  item={company}
                  layout={layout.items[company.id]}
                  title={<Card.Title truncate>{company.name}</Card.Title>}
                >
                  <Card.Body>
                    <Card.Description>{company.description}</Card.Description>
                  </Card.Body>
                </Board.Cell>
              ))}
            </Board.Content>
          </Board.Viewport>
        </Board.Container>
      </Board.Root>
    </Dnd.Root>
  );
};

/** `Dashboard`: the same companies counted rather than listed. */
export const DashboardView = () => {
  const { companies } = useShowcase();
  const activity = useMemo(
    () => companies.map(({ engagement, value }) => ({ date: engagement.start, value: Math.ceil(value / 10) })),
    [companies],
  );
  const endDate = useMemo(
    () => new Date(Math.max(...companies.map(({ engagement }) => engagement.end.getTime()))),
    [companies],
  );
  return (
    <Dashboard.Root>
      <ScrollArea.Root orientation='vertical'>
        <ScrollArea.Viewport>
          <Dashboard.Content>
            <Dashboard.Stats>
              {STATUSES.map(({ id, title }) => (
                <Dashboard.Stat key={id}>
                  <Dashboard.StatLabel>{title}</Dashboard.StatLabel>
                  <Dashboard.StatValue value={companies.filter(({ status }) => status === id).length} />
                </Dashboard.Stat>
              ))}
            </Dashboard.Stats>
            <Dashboard.Activity data={activity} weeks={26} endDate={endDate} />
          </Dashboard.Content>
        </ScrollArea.Viewport>
      </ScrollArea.Root>
    </Dashboard.Root>
  );
};
