//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';

import * as Process from '@dxos/compute/Process';
import { withLayout, withTheme } from '@dxos/react-ui/testing';

import { translations } from '../../translations.ts';
import { type SessionEntry, SessionList } from './SessionList.tsx';

const SESSION = { icon: 'ph--sparkle--regular', iconHue: 'amber' };
const DOCUMENT = { icon: 'ph--text-aa--regular', iconHue: 'indigo' };
const TASK = { icon: 'ph--check-circle--regular', iconHue: 'green' };

const offsite = { ...DOCUMENT, id: 'offsite', uri: 'echo:/offsite', label: 'Lisbon offsite' };

const sessions: SessionEntry[] = [
  {
    ...SESSION,
    id: 'plan',
    uri: 'echo:/plan',
    label: 'Plan the Lisbon offsite',
    state: Process.State.RUNNING,
    objects: [
      { ...offsite, relations: ['companion', 'context'] },
      { ...TASK, id: 'venue', uri: 'echo:/venue', label: 'Book the venue', relations: ['task'] },
    ],
  },
  {
    ...SESSION,
    id: 'budget',
    uri: 'echo:/budget',
    label: 'Budget review',
    objects: [{ ...offsite, relations: ['context'] }],
  },
  { ...SESSION, id: 'landlord', uri: 'echo:/landlord', label: 'Reply to the landlord', objects: [] },
];

const meta = {
  title: 'ui/react-ui-trace/SessionList',
  component: SessionList,
  decorators: [withTheme(), withLayout({ layout: 'column', classNames: 'w-(--dx-complementary-sidebar-size)' })],
  parameters: { layout: 'fullscreen', translations },
} satisfies Meta<typeof SessionList>;

export default meta;

type Story = StoryObj<typeof meta>;

/** One document in two sessions, held two ways by the first, and a session that holds nothing. */
export const Default: Story = {
  args: { sessions, onOpen: fn() },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findAllByText('Lisbon offsite')).toHaveLength(2);
    await expect(canvas.getByText('Companion, Context')).toBeVisible();
    await userEvent.click(canvas.getByText('Book the venue'));
    await expect(args.onOpen).toHaveBeenCalledWith('echo:/venue');
  },
};

export const Empty: Story = {
  args: { sessions: [] },
};
