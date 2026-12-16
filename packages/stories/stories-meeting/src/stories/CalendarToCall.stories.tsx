//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import * as Effect from 'effect/Effect';
import React, { type PropsWithChildren } from 'react';

import { Database, Feed, Tag } from '@dxos/echo';
import * as EffectEx from '@dxos/effect/EffectEx';
import * as CallsPlugin from '@dxos/plugin-calls/CallsPlugin';
import { useTestAccount } from '@dxos/plugin-client/testing';
import * as Calendar from '@dxos/plugin-inbox/Calendar';
import * as InboxPlugin from '@dxos/plugin-inbox/InboxPlugin';
import { MarkdownPlugin } from '@dxos/plugin-markdown/testing';
import * as Meeting from '@dxos/plugin-meeting/Meeting';
import * as MeetingPlugin from '@dxos/plugin-meeting/MeetingPlugin';
import { PreviewPlugin } from '@dxos/plugin-preview/testing';
import { SpacePlugin } from '@dxos/plugin-space/testing';
import * as TranscriptionPlugin from '@dxos/plugin-transcription/TranscriptionPlugin';
import { Config } from '@dxos/react-client';
import { Loading } from '@dxos/react-ui/testing';
import { TagIndex, Text } from '@dxos/schema';
import * as ModuleContainer from '@dxos/storybook-testing/ModuleContainer';
import * as ModuleSurfacesPlugin from '@dxos/storybook-testing/ModuleSurfacesPlugin';
import * as StoryHarness from '@dxos/storybook-testing/StoryHarness';
import { Event, Transcript } from '@dxos/types';

import { StoryRole, moduleSurfaces } from '../modules/index.ts';

const EDGE_URL = 'https://preview.dxos.network/';
const HUB_URL = new URL('hub/', EDGE_URL).href;

/** Where the meeting comes from, the meeting with its call, and the meeting beside the call. */
const LAYOUT: ModuleContainer.Layout = [
  [StoryRole.Calendar, StoryRole.Event],
  [StoryRole.Meeting],
  [StoryRole.MeetingCompanion],
];

const ORGANIZER = { name: 'Astrid Holm', email: 'astrid@example.com' };
const ATTENDEES = [
  { name: 'Bruno Okafor', email: 'bruno@example.com' },
  { name: 'Chiara Rossi', email: 'chiara@example.com' },
];

/** An hour-long event `days` from today, starting at `hour`. */
const makeEvent = (title: string, days: number, hour: number): Event.Event => {
  const start = new Date();
  start.setDate(start.getDate() + days);
  start.setHours(hour, 0, 0, 0);
  const end = new Date(start.getTime() + 60 * 60 * 1000);
  return Event.make({
    title,
    owner: ORGANIZER,
    attendees: ATTENDEES,
    startDate: start.toISOString(),
    endDate: end.toISOString(),
  });
};

/** Calls need EDGE signaling, which a preview Hub account authorizes; the cells wait until it is bound. */
const TestAccount = ({ children }: PropsWithChildren) => {
  const account = useTestAccount(HUB_URL);
  if (account !== 'bound') {
    return <Loading data={{ account: account instanceof Error ? account.message : account }} />;
  }

  return <>{children}</>;
};

const DefaultStory = () => <ModuleContainer.Root layout={LAYOUT} columns='1fr_2fr_1fr' />;

const meta = {
  title: 'stories/stories-meeting/CalendarToCall',
  render: DefaultStory,
  decorators: StoryHarness.decorators({
    types: [
      Calendar.Calendar,
      Event.Event,
      Feed.Feed,
      Meeting.Meeting,
      Tag.Tag,
      TagIndex.TagIndex,
      Text.Text,
      Transcript.Transcript,
    ],
    // As Composer sets them: the call's swarm needs EDGE signaling.
    config: new Config({
      runtime: {
        client: { edgeFeatures: { signaling: true } },
        services: { edge: { url: EDGE_URL } },
      },
    }),
    plugins: [
      CallsPlugin.make(),
      InboxPlugin.make(),
      MarkdownPlugin.make(),
      MeetingPlugin.make(),
      PreviewPlugin.make(),
      // Builds the space and object nodes of the app graph, under which the event's meeting actions hang.
      SpacePlugin.make({}),
      TranscriptionPlugin.make(),
      ModuleSurfacesPlugin.make('org.dxos.stories.meeting.modules', moduleSurfaces),
    ],
    Wrapper: TestAccount,
    onInit: async ({ space }) => {
      const calendar = space.db.add(Calendar.make({ name: 'Team calendar' }));
      await space.db.flush({ indexes: true });
      const feed = await calendar.feed.load();
      await EffectEx.runPromise(
        Feed.append(feed, [
          makeEvent('Standup', 1, 10),
          makeEvent('Design review', 1, 14),
          makeEvent('1:1 with Bruno', 2, 9),
          makeEvent('Retro', 3, 16),
        ]).pipe(Effect.provide(Database.layer(space.db))),
      );
    },
  }),
  parameters: {
    layout: 'fullscreen',
    controls: { disable: true },
  },
  // Live: each render binds a preview Hub account, which CI's smoke run must not do.
  tags: ['!test'],
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};
