//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React from 'react';

import * as ScrollArea from '@dxos/react-ui/ScrollArea';
import { withTheme } from '@dxos/react-ui/testing';

import { translations } from '#translations';

import { buildPosition } from '../../dashboard/position.ts';
import { makeSamplePortfolio } from '../../testing/sample.ts';
import { InstrumentPosition, type InstrumentPositionProps } from './InstrumentPosition.tsx';

// Fictional accounts and generated prices only.
const sample = makeSamplePortfolio();

const accountNames = Object.fromEntries(sample.accounts.map((account) => [account.id, account.name]));

const positionOf = (symbol: string) =>
  buildPosition({
    instrument: { id: symbol.toLowerCase(), symbol },
    lots: sample.lots,
    transactions: sample.transactions,
    today: sample.today,
  });

const DefaultStory = (props: InstrumentPositionProps) => (
  <ScrollArea.Root orientation='vertical' classNames='h-full'>
    <ScrollArea.Viewport classNames='p-trim-md'>
      <InstrumentPosition {...props} />
    </ScrollArea.Viewport>
  </ScrollArea.Root>
);

const meta = {
  title: 'plugins/plugin-finance/InstrumentPosition',
  component: InstrumentPosition,
  render: DefaultStory,
  decorators: [withTheme()],
  parameters: { layout: 'fullscreen', translations },
} satisfies Meta<typeof InstrumentPosition>;

export default meta;

type Story = StoryObj<typeof meta>;

/** A position held across the sample portfolio's accounts. */
export const Default: Story = {
  args: { model: positionOf('AAPL'), accountNames },
};

/** An instrument the portfolio never traded. */
export const Empty: Story = {
  args: { model: positionOf('NONE') },
};
