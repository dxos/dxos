//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import * as Effect from 'effect/Effect';
import React, { useState } from 'react';

import { withLayout, withTheme } from '@dxos/react-ui/testing';

import { translations } from '#translations';

import { QaNamespace } from '../../namespace.ts';
import { seedClient } from '../../testing/DashboardStory.tsx';
import { RunChart, type RunChartProps, type RunPoint } from './RunChart.tsx';
import { resultsTrendsTranslations } from './translations.ts';

const { runs } = Effect.runSync(seedClient.getMatrix({}));

const DefaultStory = (props: Pick<RunChartProps, 'label' | 'points' | 'info' | 'height'>) => {
  const [activeRunId, setActiveRunId] = useState<string>();
  const [selectedRunId, setSelectedRunId] = useState<string>();
  return (
    <RunChart
      {...props}
      runs={runs}
      activeRunId={activeRunId}
      onActiveRunChange={setActiveRunId}
      selectedRunId={selectedRunId}
      onSelectRun={setSelectedRunId}
    />
  );
};

const MISSING = new Set([6, 7, 18, 20]);
const FAILED = new Set([10, 11, 12, 28]);

const points = runs.map((_, index): RunPoint | null =>
  MISSING.has(index)
    ? null
    : {
        status: FAILED.has(index) ? 'failed' : index === 23 ? 'flaky' : 'passed',
        value: 1200 + 90 * Math.sin(index * 1.7) + (FAILED.has(index) ? 900 : 0),
      },
);

const meta = {
  title: 'plugins/plugin-qa/components/ResultsTrends/RunChart',
  render: DefaultStory,
  decorators: [withTheme(), withLayout({ layout: 'centered', classNames: 'w-[48rem] p-4' })],
  parameters: {
    translations: [...translations, { 'en-US': { [QaNamespace.key]: resultsTrendsTranslations } }],
  },
} satisfies Meta<typeof DefaultStory>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Gaps where a run is missing, a run alone between two gaps, failures and a flaky run. */
export const GapsAndFailures: Story = { args: { label: 'Duration', points, info: { unit: 'ms' }, height: 240 } };

/** Too few runs for a band. */
export const FewRuns: Story = {
  args: {
    label: 'Duration',
    points: points.map((point, index) => (index > 24 ? point : null)),
    info: { unit: 'ms' },
    height: 240,
  },
};
