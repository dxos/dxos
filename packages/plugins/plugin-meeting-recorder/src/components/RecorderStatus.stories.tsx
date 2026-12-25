//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import * as Atom from 'effect/reactivity/Atom';
import React from 'react';

import * as Capability from '@dxos/app-framework/Capability';
import { withPluginManager } from '@dxos/app-framework/testing';
import * as Feed from '@dxos/echo/Feed';
import * as Obj from '@dxos/echo/Obj';
import * as Ref from '@dxos/echo/Ref';
import * as Meeting from '@dxos/plugin-meeting/Meeting';
import * as StatusBar from '@dxos/plugin-status-bar/StatusBar';
import * as CorePlugins from '@dxos/plugin-testing/CorePlugins';
import * as Icon from '@dxos/react-ui/Icon';
import * as Layout from '@dxos/react-ui/Layout';
import { withTheme } from '@dxos/react-ui/testing';
import { Text } from '@dxos/schema';
import { Transcript } from '@dxos/types';

import { translations } from '#translations';
import { MeetingRecorderCapabilities } from '#types';

import { RecorderStatus } from './RecorderStatus.tsx';

const zoom: MeetingRecorderCapabilities.MicApp = { id: 'us.zoom.xos', name: 'zoom.us' };

const states: Record<string, () => MeetingRecorderCapabilities.RecorderState> = {
  Idle: () => ({ phase: 'idle' }),
  Detected: () => ({ phase: 'detected', app: zoom }),
  Recording: () => ({
    phase: 'recording',
    meeting: Obj.make(Meeting.Meeting, {
      participants: [],
      transcript: Ref.make(Transcript.make(Ref.make(Feed.make()))),
      notes: Ref.make(Text.make({ content: '' })),
      summary: Ref.make(Text.make({ content: '' })),
    }),
    startedAt: Date.now() - 18_000,
    systemAudio: true,
  }),
};

/** The deck's status rail (`ComplementarySidebar`), with an icon on each side to show the item's bounds. */
const DefaultStory = () => (
  <Layout.Grid
    cols={1}
    classNames='w-(--dx-rail-size) justify-items-center auto-rows-[minmax(var(--dx-rail-item),max-content)] py-0.5 gap-0.5'
  >
    <StatusBar.Item>
      <Icon.Icon icon='ph--bell--regular' />
    </StatusBar.Item>
    <RecorderStatus />
    <StatusBar.Item>
      <Icon.Icon icon='ph--cloud-check--regular' />
    </StatusBar.Item>
  </Layout.Grid>
);

const meta = {
  title: 'plugins/plugin-meeting-recorder/components/RecorderStatus',
  component: RecorderStatus,
  render: DefaultStory,
  decorators: [
    withTheme(),
    withPluginManager(({ name }) => ({
      plugins: CorePlugins.make(),
      capabilities: [
        Capability.contribute(MeetingRecorderCapabilities.State, Atom.make(states[name]()).pipe(Atom.keepAlive)),
      ],
    })),
  ],
  parameters: { layout: 'centered', translations },
} satisfies Meta<typeof RecorderStatus>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Idle: Story = {};

export const Detected: Story = {};

export const Recording: Story = {};
