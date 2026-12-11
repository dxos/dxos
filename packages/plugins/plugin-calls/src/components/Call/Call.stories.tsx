//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React from 'react';

import { withLayout } from '@dxos/react-ui/testing';

import { CallsService } from '#types';

import { AGENT_NAME, type GlobalState } from '../../calls/index.ts';
import { makeCallState, makeUser, useSeedCallManager, withCallManager } from '../../testing/index.ts';
import { Call } from './Call.tsx';

const self = makeUser('self', 'Alice');
const users = [self, makeUser('bob', 'Bob'), makeUser('carol', 'Carol', { raisedHand: true })];
/** The meeting's agent, as RealtimeKit lists it: no camera, no microphone, no shared presence. */
const agent = makeUser(`${CallsService.AGENT_ID_PREFIX}meeting`, AGENT_NAME, {
  tracks: { audioEnabled: false, videoEnabled: false },
});

const DefaultStory = ({ state }: { state: GlobalState }) => {
  useSeedCallManager(state);
  return (
    <Call.Root>
      <Call.Viewport>
        <Call.Grid />
        <Call.Toolbar onLeave={() => {}} />
      </Call.Viewport>
    </Call.Root>
  );
};

const meta = {
  title: 'plugins/plugin-calls/components/Call',
  render: DefaultStory,
  decorators: [withCallManager(), withLayout({ layout: 'fullscreen' })],
  parameters: { layout: 'fullscreen' },
  args: { state: makeCallState(self, users) },
} satisfies Meta<typeof DefaultStory>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const WithAgent: Story = {
  args: { state: makeCallState(self, [...users, agent]) },
};
