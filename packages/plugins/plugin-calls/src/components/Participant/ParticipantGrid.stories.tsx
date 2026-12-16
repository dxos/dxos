//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React, { useMemo } from 'react';

import { withLayout } from '@dxos/react-ui/testing';

import { CallsService } from '#types';

import { AGENT_NAME } from '../../calls/index.ts';
import { makeCallState, makeUser, useSeedCallManager, withCallManager } from '../../testing/index.ts';
import { ParticipantGrid } from './ParticipantGrid.tsx';

const self = makeUser('self', 'Alice');
const everyone = [
  self,
  makeUser('bob', 'Bob'),
  makeUser('carol', 'Carol', { raisedHand: true }),
  makeUser('dave', 'Dave', { tracks: { audioEnabled: false, videoEnabled: true } }),
];
/** The meeting's agent, as RealtimeKit lists it: no camera, no microphone, no shared presence. */
const agent = makeUser(`${CallsService.AGENT_ID_PREFIX}meeting`, AGENT_NAME, {
  tracks: { audioEnabled: false, videoEnabled: false },
});

type StoryArgs = { debug?: boolean; solo?: boolean; withAgent?: boolean };

const DefaultStory = ({ debug, solo, withAgent }: StoryArgs) => {
  const users = useMemo(() => (solo ? [self] : withAgent ? [...everyone, agent] : everyone), [solo, withAgent]);
  const state = useMemo(() => makeCallState(self, users), [users]);
  useSeedCallManager(state);
  return <ParticipantGrid self={self} users={users} debug={debug} />;
};

const meta = {
  title: 'plugins/plugin-calls/components/ParticipantGrid',
  render: DefaultStory,
  decorators: [withCallManager(), withLayout({ layout: 'fullscreen' })],
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof DefaultStory>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Debug: Story = {
  args: { debug: true },
};

export const Solo: Story = {
  args: { solo: true },
};

/** The meeting's agent (Kai) among the participants, drawn as its ink avatar. */
export const WithAgent: Story = {
  args: { withAgent: true },
};
