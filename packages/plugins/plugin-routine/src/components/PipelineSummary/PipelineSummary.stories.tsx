//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';

import { withLayout, withTheme } from '@dxos/react-ui/testing';

import { translations } from '#translations';

import { type PipelineStage } from '../PipelinePanel/index.ts';
import { PipelineSummary } from './PipelineSummary.tsx';

const stages = (messages: number, companies: number): PipelineStage[] => [
  { id: 'has-sender', kind: 'filter', in: messages, out: messages },
  { id: 'company', kind: 'map', in: messages, out: messages },
  { id: 'skip-free-mail', kind: 'filter', in: messages, out: messages - 1 },
  { id: 'tally', kind: 'batch', in: messages - 1, out: companies },
  { id: 'Email counts', kind: 'sink', in: companies, out: companies, created: companies },
];

const meta = {
  title: 'plugins/plugin-routine/components/PipelineSummary',
  component: PipelineSummary,
  decorators: [withTheme(), withLayout({ layout: 'column', classNames: 'p-4' })],
  parameters: {
    layout: 'fullscreen',
    translations,
  },
  args: { runs: 0, source: 'Support inbox', pending: 9, total: 9, onDetails: fn() },
} satisfies Meta<typeof PipelineSummary>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Just created: the agent is still writing the script. */
export const Draft: Story = {
  args: { state: 'draft' },
};

/** The last run failed: its error takes the place of the source line. */
export const Failing: Story = {
  args: { state: 'failing', error: "No sheet named 'Email counts'.", runs: 1 },
};

/** A test passed and nothing runs it yet: a test reads the feed without moving its position. */
export const Tested: Story = {
  args: { state: 'tested', stages: stages(9, 4), runs: 1, outputs: 4 },
};

/** Deployed: the same four fields however many stages the pipeline has, and Details opens them. */
export const Live: Story = {
  args: { state: 'live', stages: stages(9, 4), runs: 5, pending: 4, outputs: 14 },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('routine.pipeline.state').textContent).toBe('Live');
    await expect(canvas.getByText('Support inbox → Email counts')).toBeDefined();
    await expect(canvas.getByText('5/9')).toBeDefined();
    await userEvent.click(canvas.getByTestId('routine.pipeline.details'));
    await expect(args.onDetails).toHaveBeenCalledOnce();
  },
};
