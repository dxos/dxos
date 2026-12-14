//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React from 'react';

import * as Button from '@dxos/react-ui/Button';
import * as Card from '@dxos/react-ui/Card';
import { withLayout, withTheme } from '@dxos/react-ui/testing';

import { translations } from '#translations';

import { CardTile } from './CardTile.tsx';

// CardTile.Header standalone inside the grid Card chrome CardTile.Root renders; CardTile.Root's mosaic shell is exercised by the
// EventStack / InboxStack stories (it requires a Mosaic.Container ancestor).
const DefaultStory = ({ action, menu, starred }: { action?: boolean; menu?: boolean; starred?: boolean }) => (
  <Card.Root grid border={false} classNames='p-1'>
    <CardTile.Header
      menu={menu}
      starred={starred}
      onToggleStar={() => {}}
      title={
        <>
          <span className='grow truncate font-medium'>Project kickoff — agenda and notes</span>
          <span className='text-xs text-fg-muted whitespace-nowrap shrink-0'>2:30 PM</span>
          {action && <Button.Root iconOnly variant='ghost' icon='ph--envelope-simple--regular' label='Mark as read' />}
        </>
      }
    />
    <Card.Body>
      <Card.Row>
        <Card.Text variant='muted'>Body content rendered beneath the tile header.</Card.Text>
      </Card.Row>
    </Card.Body>
  </Card.Root>
);

const meta = {
  title: 'ui/react-ui-card/CardTile',
  render: DefaultStory,
  decorators: [withTheme(), withLayout({ layout: 'column' })],
  parameters: {
    layout: 'fullscreen',
    translations,
  },
} satisfies Meta<typeof DefaultStory>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = { args: { starred: true, menu: true } };

export const NoStar: Story = {};

/** An icon-only Button in the title, as the inbox's read toggle: the title stays one block tall, level with the star. */
export const TitleAction: Story = { args: { action: true, menu: true } };
