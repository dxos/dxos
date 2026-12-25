//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React from 'react';

import { testId } from '@dxos/qa';
import { withLayout, withTheme } from '@dxos/react-ui/testing';

import { translations } from '#translations';

import { DashboardStory, type DashboardStoryProps } from '../../testing/DashboardStory.tsx';
import { ResultsTrends } from './ResultsTrends.tsx';

const DefaultStory = (props: Omit<DashboardStoryProps, 'dashboard'>) => (
  <DashboardStory dashboard={ResultsTrends} {...props} />
);

const meta = {
  title: 'plugins/plugin-qa/components/ResultsTrends',
  render: DefaultStory,
  decorators: [withTheme(), withLayout({ layout: 'fullscreen' })],
  parameters: {
    layout: 'fullscreen',
    translations,
  },
} satisfies Meta<typeof DefaultStory>;

export default meta;

type Story = StoryObj<typeof meta>;

const PROJECTS = testId({ path: ['composer-app', 'perf', 'Projects with tasks'], variant: 'chromium' });

/** "open project" climbs out of its band; the other stages stay in theirs. */
export const StagesByDuration: Story = {
  args: { view: { kind: 'perf', measure: 'durationMs' }, selection: { testId: PROJECTS } },
};

export const StagesByScore: Story = {
  args: { view: { kind: 'perf', measure: 'score' }, selection: { testId: PROJECTS } },
};

export const Metrics: Story = {
  args: { view: { kind: 'perf', axis: 'metrics' }, selection: { testId: PROJECTS } },
};

export const Score: Story = {
  args: { view: { kind: 'perf', axis: 'score' }, selection: { testId: PROJECTS } },
};

/** Failures, a flaky test, a skipped one and one that was added midway. */
export const UnitTests: Story = {
  args: {
    view: { kind: 'unit', measure: 'durationMs' },
    selection: { testId: testId({ path: ['@dxos/echo-client', 'Replication', 'resumes from a stored cursor'] }) },
  },
};

export const SelectedRun: Story = {
  args: {
    view: { kind: 'perf', measure: 'durationMs' },
    selection: { testId: PROJECTS, stage: 'open project', runId: String(20380000000 + 20 * 7919) },
  },
};

/** Nothing selected, by metric: opens on the test that got worse the most. */
export const NothingSelected: Story = { args: { view: { kind: 'perf', axis: 'metrics' } } };
