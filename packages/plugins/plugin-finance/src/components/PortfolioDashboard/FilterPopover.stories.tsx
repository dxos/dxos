//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React, { useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import { withLayout, withTheme } from '@dxos/react-ui/testing';

import { FilterPopover } from './FilterPopover.tsx';

const OPTIONS = [
  { id: 'brokerage', label: 'Brokerage · Example Bank', weight: 0.62 },
  { id: 'retirement', label: 'Retirement · Example Trust', weight: 0.31 },
  { id: 'cash', label: 'Checking · Example Bank', weight: 0.07 },
];

const DefaultStory = () => {
  const [selected, setSelected] = useState<ReadonlySet<string>>();
  return (
    <FilterPopover
      label='Accounts'
      icon='ph--bank--regular'
      testId='filter'
      resetLabel='Show all'
      options={OPTIONS.map((option) => ({ ...option, selected: selected?.has(option.id) ?? true }))}
      onChange={setSelected}
    />
  );
};

const meta = {
  title: 'plugins/plugin-finance/FilterPopover',
  render: DefaultStory,
  decorators: [withTheme(), withLayout({ layout: 'centered' })],
} satisfies Meta<typeof DefaultStory>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const trigger = await canvas.findByTestId('filter.trigger');
    await userEvent.click(trigger);
    const body = within(canvasElement.ownerDocument.body);
    const [first] = await body.findAllByTestId('filter.option');
    await userEvent.click(first);
    await waitFor(() => expect(trigger.textContent).toContain('2/3'));
  },
};
