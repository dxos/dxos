//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React from 'react';

import * as ScrollArea from '@dxos/react-ui/ScrollArea';
import { withTheme } from '@dxos/react-ui/testing';

import { translations } from '#translations';

import { companyFixture } from '../../testing/company.ts';
import { CompanyDashboard, type CompanyDashboardProps } from './CompanyDashboard.tsx';

const DefaultStory = (props: CompanyDashboardProps) => (
  <ScrollArea.Root orientation='vertical' classNames='h-full'>
    <ScrollArea.Viewport classNames='p-4'>
      <CompanyDashboard {...props} />
    </ScrollArea.Viewport>
  </ScrollArea.Root>
);

const meta = {
  title: 'plugins/plugin-finance/CompanyDashboard',
  component: CompanyDashboard,
  render: DefaultStory,
  decorators: [withTheme()],
  parameters: { layout: 'fullscreen', translations },
} satisfies Meta<typeof CompanyDashboard>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Apple from its SEC filings and Yahoo prices, as fetched once. */
export const Default: Story = {
  args: { ...companyFixture(), onRefresh: () => {} },
};

/** Filings only: no market-data plugin, so no price or valuation multiples. */
export const FilingsOnly: Story = {
  args: { financials: companyFixture().financials },
};

export const Loading: Story = {
  args: { loading: true },
};

export const NoProvider: Story = {
  args: {},
};
