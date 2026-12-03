//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React, { useMemo, useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import { type Layout } from '@dxos/react-ui-board';
import { Dnd } from '@dxos/react-ui-dnd';
import { withLayout, withTheme } from '@dxos/react-ui/testing';

import { translations } from '#translations';

import { type DashboardView, DEFAULT_VIEW, buildDashboard } from '../../dashboard/model.ts';
import { makeSamplePortfolio } from '../../testing/sample.ts';
import { PortfolioDashboard, dashboardLayout } from './PortfolioDashboard.tsx';

// Fictional accounts and generated prices only.
const sample = makeSamplePortfolio();

type StoryArgs = { privacy?: boolean; view?: Partial<DashboardView> };

const DefaultStory = ({ privacy: initialPrivacy = false, view: initialView }: StoryArgs) => {
  const [view, setView] = useState<DashboardView>({ ...DEFAULT_VIEW, ...initialView });
  const [privacy, setPrivacy] = useState(initialPrivacy);
  const [currency, setCurrency] = useState<string>();
  const [layout, setLayout] = useState<Layout>(dashboardLayout());
  const model = useMemo(() => buildDashboard(sample, view), [view]);
  return (
    <Dnd.Root>
      <PortfolioDashboard
        model={model}
        view={view}
        onViewChange={setView}
        layout={layout}
        onLayoutChange={setLayout}
        privacy={privacy}
        onPrivacyChange={setPrivacy}
        displayCurrency={currency}
        onDisplayCurrencyChange={setCurrency}
      />
    </Dnd.Root>
  );
};

const meta = {
  title: 'plugins/plugin-finance/PortfolioDashboard',
  render: DefaultStory,
  decorators: [withTheme(), withLayout({ layout: 'fullscreen' })],
  parameters: { layout: 'fullscreen', translations },
} satisfies Meta<typeof DefaultStory>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const value = await canvas.findByTestId('finance.dashboard.kpi.value');
    await expect(value.textContent).toMatch(/\$/);
    await expect(await canvas.findByTestId('finance.dashboard.chart')).toBeVisible();
    await expect(await canvas.findByTestId('finance.dashboard.holdings')).toBeVisible();
  },
};

export const Privacy: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByTestId('finance.dashboard.privacy'));
    await waitFor(async () => {
      const masked = canvasElement.querySelectorAll('[data-private]');
      await expect(masked.length).toBeGreaterThan(5);
    });
  },
};

export const TimeWeighted: Story = {
  args: { view: { mode: 'twr', range: 'all' } },
};

export const RetirementOnly: Story = {
  args: { view: { accounts: new Set(['retirement']), composition: 'currency' } },
};

export const StocksOnly: Story = {
  args: { view: { classes: new Set(['stock']), composition: 'holding', ledger: 'trades' } },
};

export const Empty: Story = {
  render: () => {
    const model = buildDashboard(
      { baseCurrency: 'USD', accounts: [], lots: [], transactions: [], valuations: [], today: '2026-11-30' },
      DEFAULT_VIEW,
    );
    return (
      <Dnd.Root>
        <PortfolioDashboard model={model} view={DEFAULT_VIEW} onViewChange={() => {}} />
      </Dnd.Root>
    );
  },
};
