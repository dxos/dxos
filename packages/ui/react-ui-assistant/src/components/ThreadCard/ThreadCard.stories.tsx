//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React from 'react';
import { expect } from 'storybook/test';

import { withLayout, withTheme } from '@dxos/react-ui/testing';

import { translations } from '../../translations.ts';
import { ThreadCard } from './ThreadCard.tsx';

const started = new Date(Date.now() - 4 * 60_000).toISOString();

const lines = [
  { role: 'user', name: 'Rich', text: 'Collect the beta sign-ups from the form.' },
  { role: 'tool', text: '→ read_document' },
  { role: 'assistant', text: 'The form has about 300 responses.' },
  { role: 'tool', text: '→ search' },
  { role: 'assistant', text: 'I have read 120 responses and removed 8 duplicates.' },
];

const meta = {
  title: 'ui/react-ui-assistant/components/ThreadCard',
  component: ThreadCard,
  decorators: [withLayout({ layout: 'column', classNames: 'w-[40rem] p-4' }), withTheme()],
  parameters: { layout: 'centered', translations },
} satisfies Meta<typeof ThreadCard>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {
    lane: { id: 'signups', hue: 'fuchsia', title: 'Collect beta sign-ups', status: 'running', started },
    lines,
  },
};

export const Waiting: Story = {
  args: {
    lane: {
      id: 'freeze',
      hue: 'amber',
      title: 'Check the API freeze',
      status: 'waiting',
      waitingOn: { hue: 'sky', title: 'Draft the announcement' },
      started,
    },
    lines,
  },
};

/** Both titles longer than the row: the thread keeps its own, and the other's is cut short. */
export const WaitingLongTitles: Story = {
  args: {
    lane: {
      id: 'repository-access',
      hue: 'amber',
      title: 'Check whether the agent can read the private repository from this machine',
      status: 'waiting',
      waitingOn: { hue: 'sky', title: 'Give the agent access to the repository and list what it can read there' },
      started,
    },
    lines,
  },
};

/** The same row in a narrow plank. */
export const WaitingNarrow: Story = {
  args: WaitingLongTitles.args,
  decorators: [
    (Story) => (
      <div className='w-80'>
        <Story />
      </div>
    ),
  ],
  play: async ({ canvas, canvasElement }) => {
    const own = await canvas.findByText(/^Check whether/);
    const other = canvas.getByText(/^Give the agent/);
    // Both are cut short, the thread's own the least, and the other one not to a letter.
    await expect(other.clientWidth).toBeGreaterThan(60);
    await expect(own.clientWidth).toBeGreaterThan(other.clientWidth);
    const row = canvasElement.querySelector('[data-lane-status]');
    await expect(row?.scrollWidth).toBe(row?.clientWidth);
  },
};
