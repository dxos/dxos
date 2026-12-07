//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React from 'react';
import { expect, within } from 'storybook/test';

import { withLayout, withTheme } from '@dxos/react-ui/testing';

import { translations } from '#translations';

import { PipelinePanel, type PipelineRun } from './PipelinePanel.tsx';

// Fixed so the listed times render the same on every load.
const BASE = new Date('2026-12-07T09:00:00Z').getTime();

const DESCRIPTION = 'Count the support email each company sends into the Email counts sheet.';

const passed = (id: string, minutes: number, messages: number, companies: number): PipelineRun => ({
  id,
  startedAt: BASE + minutes * 60_000,
  duration: 420,
  status: 'success',
  output: `counted ${messages} messages from ${companies} companies\n{ "rows": ${companies} }`,
  stages: [
    { id: 'has-sender', kind: 'filter', in: messages, out: messages },
    { id: 'company', kind: 'map', in: messages, out: messages },
    { id: 'skip-free-mail', kind: 'filter', in: messages, out: messages - 1 },
    { id: 'tally', kind: 'batch', in: messages - 1, out: companies },
  ],
});

const failed: PipelineRun = {
  id: 'failed',
  startedAt: BASE + 5 * 60_000,
  duration: 80,
  status: 'failure',
  output: "Error: No sheet named 'Email counts'.",
  error: "No sheet named 'Email counts'.",
};

const meta = {
  title: 'plugins/plugin-routine/components/PipelinePanel',
  component: PipelinePanel,
  decorators: [withTheme(), withLayout({ layout: 'column' })],
  parameters: {
    layout: 'fullscreen',
    translations,
  },
  args: {
    description: DESCRIPTION,
    script: 'Email counts by company',
    source: 'Support',
    deployed: false,
  },
} satisfies Meta<typeof PipelinePanel>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Just created: the script is empty, so there is nothing to test or deploy. */
export const Draft: Story = {
  args: { state: 'draft', script: undefined, runs: [] },
};

/** The agent wrote the script and has not run it. */
export const Untested: Story = {
  args: { state: 'untested', runs: [] },
};

/** The test failed: the error is the row to read, and the stages are absent because no pipeline ran. */
export const Failing: Story = {
  args: { state: 'failing', runs: [failed] },
};

/** The test passed: each stage shows what reached it and what it passed on. */
export const Tested: Story = {
  args: { state: 'tested', runs: [passed('test-2', 9, 6, 3), failed] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('routine.pipeline.state').textContent).toBe('Tested');
    const stages = canvas.getAllByTestId('routine.pipeline.stage');
    await expect(stages.map((stage) => stage.getAttribute('data-stage'))).toEqual([
      'has-sender',
      'company',
      'skip-free-mail',
      'tally',
    ]);
    await expect(within(stages[2]).getByTestId('routine.pipeline.stage.counts').textContent).toBe('6 → 5');
    await expect(canvas.getAllByTestId('routine.pipeline.run')).toHaveLength(2);
  },
};

/** Deployed: every new message is a run, newest first. */
export const Live: Story = {
  args: {
    state: 'live',
    deployed: true,
    runs: [
      passed('live-3', 31, 9, 4),
      passed('live-2', 24, 8, 4),
      passed('live-1', 16, 7, 3),
      passed('test-2', 9, 6, 3),
    ],
  },
};
