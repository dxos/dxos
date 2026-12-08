//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React, { useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import * as Budget from '@dxos/compute/Budget';
import * as Layout from '@dxos/react-ui/Layout';
import { withLayout, withTheme } from '@dxos/react-ui/testing';

import { translations } from '#translations';

import { BudgetStrip } from './BudgetStrip.tsx';

type StoryArgs = {
  spentUsd: number;
  budget?: Budget.Budget;
};

/** The strip above a prompt-shaped box, editable: a saved budget re-derives the status. */
const DefaultStory = ({ spentUsd, budget: initial }: StoryArgs) => {
  const [budget, setBudget] = useState(initial);
  return (
    <Layout.Flex column classNames='w-[36rem] rounded-sm border border-separator-subtle dx-group-surface'>
      <BudgetStrip status={Budget.status(budget, spentUsd)} budget={budget} onChange={setBudget} />
      <div className='px-3 py-4 text-fg-subtle border-t border-separator-subtle'>Ask anything…</div>
    </Layout.Flex>
  );
};

const meta = {
  title: 'plugins/plugin-budget/components/BudgetStrip',
  render: DefaultStory,
  decorators: [withTheme(), withLayout({ layout: 'centered' })],
  parameters: { translations },
} satisfies Meta<typeof DefaultStory>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Unbudgeted: Story = { args: { spentUsd: 0 } };

export const UnbudgetedWithSpend: Story = { args: { spentUsd: 2.4 } };

export const Ok: Story = { args: { spentUsd: 3.42, budget: { limitUsd: 10 } } };

export const Warning: Story = { args: { spentUsd: 8.7, budget: { limitUsd: 10 } } };

export const Exceeded: Story = { args: { spentUsd: 12.15, budget: { limitUsd: 10, policy: 'block' } } };

/** Setting a limit on an unbudgeted conversation that has already spent turns the strip into a meter. */
export const SetBudget: Story = {
  args: { spentUsd: 4 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByTestId('budget.strip'));
    const body = within(document.body);
    // The test id marks the number field's root; typing goes to the input inside it.
    const limit = within(await body.findByTestId('budget.editor.limit')).getByRole('spinbutton');
    await userEvent.clear(limit);
    await userEvent.type(limit, '10');
    await userEvent.click(body.getByTestId('budget.editor.save'));
    await waitFor(() => expect(canvas.getByTestId('budget.strip')).toHaveAttribute('data-level', 'ok'));
    await expect(canvas.getByTestId('budget.strip')).toHaveTextContent('$4.00 of $10.00');
  },
};
