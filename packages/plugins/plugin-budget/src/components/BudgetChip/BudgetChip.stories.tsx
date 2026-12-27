//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React, { useState } from 'react';

import * as Budget from '@dxos/compute/Budget';
import * as Layout from '@dxos/react-ui/Layout';
import { withLayout, withTheme } from '@dxos/react-ui/testing';

import { translations } from '#translations';

import { BudgetChip } from './BudgetChip.tsx';

type Row = { title: string; spentUsd: number; budget?: Budget.Budget };

const Chip = ({ spentUsd, budget: initial }: Omit<Row, 'title'>) => {
  const [budget, setBudget] = useState(initial);
  return <BudgetChip status={Budget.status(budget, spentUsd)} budget={budget} onChange={setBudget} />;
};

/** Chips on the second line of task-shaped rows, one per level; the unbudgeted, unspent row shows none. */
const DefaultStory = ({ rows }: { rows: Row[] }) => (
  <Layout.Flex column gap='md' classNames='w-[24rem] p-4'>
    {rows.map(({ title, ...props }) => (
      <Layout.Flex key={title} column gap='xs'>
        <span className='text-sm'>{title}</span>
        <Chip {...props} />
      </Layout.Flex>
    ))}
  </Layout.Flex>
);

const meta = {
  title: 'plugins/plugin-budget/components/BudgetChip',
  render: DefaultStory,
  decorators: [withTheme(), withLayout({ layout: 'centered' })],
  parameters: { translations },
} satisfies Meta<typeof DefaultStory>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {
    rows: [
      { title: 'Cut the launch trailer', spentUsd: 1.2, budget: { limitUsd: 5 } },
      { title: 'Research competitor pricing', spentUsd: 4.3, budget: { limitUsd: 5 } },
      { title: 'Generate product shots', spentUsd: 7.9, budget: { limitUsd: 5, policy: 'block' } },
      { title: 'Summarize interviews', spentUsd: 0.42 },
      { title: 'Write release notes', spentUsd: 0 },
    ],
  },
};
