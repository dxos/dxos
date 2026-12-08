//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import * as Budget from '@dxos/compute/Budget';
import * as Icon from '@dxos/react-ui/Icon';
import * as Layout from '@dxos/react-ui/Layout';
import { withLayout, withTheme } from '@dxos/react-ui/testing';

import { MockServices } from '#testing';
import { translations } from '#translations';

import { CostBadge } from './CostBadge.tsx';

const linesFor = (...records: Budget.CostRecord[]) => Budget.lines(records);

type StoryArgs = {
  rows: { title: string; lines: readonly Budget.Line[] }[];
};

/** Tool rows as the thread draws them: icon, title, then the cost the slot carries. */
const DefaultStory = ({ rows }: StoryArgs) => (
  <Layout.Flex column gap='sm' classNames='w-[28rem] p-4'>
    {rows.map(({ title, lines }) => (
      <Layout.Flex key={title} align='center' gap='sm' classNames='text-sm text-fg-muted'>
        <Icon.Icon icon='ph--wrench--regular' size='sm' />
        <span className='truncate'>{title}</span>
        <CostBadge lines={lines} />
      </Layout.Flex>
    ))}
  </Layout.Flex>
);

const meta = {
  title: 'plugins/plugin-budget/components/CostBadge',
  render: DefaultStory,
  decorators: [withTheme(), withLayout({ layout: 'centered' })],
  parameters: { translations },
} satisfies Meta<typeof DefaultStory>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {
    rows: [
      {
        title: 'Generate trailer clips',
        lines: linesFor(
          MockServices.call('video', { seconds: 8 }),
          MockServices.call('video', { seconds: 4 }),
          MockServices.call('search'),
          MockServices.call('search'),
        ),
      },
      { title: 'Scrape competitor pricing', lines: linesFor(MockServices.call('web-scraper')) },
      { title: 'Check the weather', lines: linesFor(MockServices.call('weather')) },
      { title: 'Query tasks', lines: linesFor(MockServices.call('database')) },
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const badges = await canvas.findAllByTestId('budget.cost-badge');
    // The free database call shows no badge.
    await expect(
      (await canvas.findAllByTestId('budget.cost-badge.amount')).map((amount) => amount.textContent),
    ).toEqual(['$1.45', '$0.25', '$0.0015']);
    await userEvent.hover(badges[0]);
    await waitFor(() => expect(within(document.body).getByText('mock/video')).toBeVisible());
  },
};
