//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';

import { withLayout, withTheme } from '@dxos/react-ui/testing';

import { translations } from '#translations';

import { seedClient } from '../../testing/DashboardStory.tsx';
import { QaDashboard } from './Dashboard.tsx';

/** What Composer shows: a design with the selected test's detail beside it, over the seeded service. */
const meta: Meta<typeof QaDashboard> = {
  title: 'plugins/plugin-qa/components/Dashboard',
  component: QaDashboard,
  decorators: [withTheme(), withLayout({ layout: 'fullscreen', classNames: 'flex bg-base-surface' })],
  parameters: { layout: 'fullscreen', translations },
  args: { client: seedClient },
};

export default meta;

type Story = StoryObj<typeof QaDashboard>;

export const Triage: Story = { args: { design: 'triage' } };

export const Grid: Story = { args: { design: 'grid' } };

export const Trends: Story = { args: { design: 'trends' } };
