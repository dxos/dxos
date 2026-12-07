//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';

import { withLayout, withTheme } from '@dxos/react-ui/testing';

import { translations } from '#translations';

import { PipelinePanel, type PipelineStage } from './PipelinePanel.tsx';

const stages = (messages: number, companies: number, sink = 'sink'): PipelineStage[] => [
  { id: 'has-sender', kind: 'filter', in: messages, out: messages },
  { id: 'company', kind: 'map', in: messages, out: messages },
  { id: 'skip-free-mail', kind: 'filter', in: messages, out: messages - 1 },
  { id: 'tally', kind: 'batch', in: messages - 1, out: companies },
  { id: sink, kind: 'sink', in: companies, out: companies, created: companies },
];

const meta = {
  title: 'plugins/plugin-routine/components/PipelinePanel',
  component: PipelinePanel,
  // As narrow as the companion it lives in, so the chain runs down.
  decorators: [withTheme(), withLayout({ layout: 'column', classNames: 'w-[25rem]' })],
  parameters: {
    layout: 'fullscreen',
    translations,
  },
  args: { runs: 0 },
} satisfies Meta<typeof PipelinePanel>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Just created: the script is empty, so there is nothing to test or deploy. */
export const Draft: Story = {
  args: { state: 'draft' },
};

/** The agent wrote the script and has not run it. */
export const Untested: Story = {
  args: { state: 'untested' },
};

/** The test failed: the error is the row to read, and the stages are absent because no pipeline ran. */
export const Failing: Story = {
  args: { state: 'failing', error: "No sheet named 'Email counts'.", runs: 1 },
};

/** The test passed: each stage shows what reached it and what it passed on. */
export const Tested: Story = {
  args: {
    state: 'tested',
    stages: stages(6, 3),
    runs: 2,
    pending: 6,
    total: 6,
    outputs: 6,
    source: 'Inbox',
    sourceIcon: 'ph--tray--regular',
    sourceHue: 'rose',
    onOpenSource: () => {},
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('routine.pipeline.panel.state').textContent).toBe('Tested');
    const chain = canvas.getByTestId('routine.pipeline.panel').getAttribute('data-stages')?.split(',') ?? [];
    await expect(chain.map((stage) => stage.split(' ')[0])).toEqual([
      'has-sender',
      'company',
      'skip-free-mail',
      'tally',
      'sink',
    ]);
    await expect(chain[2]).toBe('skip-free-mail 6 5');
    // Every stage is a card of its own, after the source.
    await expect(canvasElement.querySelectorAll('[data-hypercube-item]')).toHaveLength(6);
  },
};

/** Deployed: the counts are those of the newest run on new data. */
export const Live: Story = {
  args: {
    state: 'live',
    stages: stages(9, 4, 'Email counts'),
    source: 'Inbox',
    runs: 5,
    pending: 4,
    total: 9,
    outputs: 14,
  },
};
