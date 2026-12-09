//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import * as Effect from 'effect/Effect';
import React, { useEffect } from 'react';
import { expect, screen, userEvent, waitFor, within } from 'storybook/test';

import * as Surface from '@dxos/app-framework/Surface';
import { withPluginManager } from '@dxos/app-framework/testing';
import * as AppGraph from '@dxos/app-graph/AppGraph';
import * as AppSurface from '@dxos/app-toolkit/AppSurface';
import * as GraphPath from '@dxos/app-toolkit/GraphPath';
import * as ToolkitHooks from '@dxos/app-toolkit/Hooks';
import { Database, Feed, Filter, Obj, Query, Ref } from '@dxos/echo';
import { useQuery } from '@dxos/echo-react';
import { invariant } from '@dxos/invariant';
import * as CallsPlugin from '@dxos/plugin-calls/CallsPlugin';
import { ClientPlugin, initializeIdentity } from '@dxos/plugin-client/testing';
import * as Calendar from '@dxos/plugin-inbox/Calendar';
import * as InboxPlugin from '@dxos/plugin-inbox/InboxPlugin';
import { MarkdownPlugin } from '@dxos/plugin-markdown/testing';
import { PreviewPlugin } from '@dxos/plugin-preview/testing';
import { SpacePlugin } from '@dxos/plugin-space/testing';
import * as CorePlugins from '@dxos/plugin-testing/CorePlugins';
import * as StorybookPlugin from '@dxos/plugin-testing/StorybookPlugin';
import * as TranscriptionPlugin from '@dxos/plugin-transcription/TranscriptionPlugin';
import { Config } from '@dxos/react-client';
import { useSpaces } from '@dxos/react-client/echo';
import { useAttentionAttributes } from '@dxos/react-ui-attention';
import { Loading, withLayout } from '@dxos/react-ui/testing';
import { TagIndex, Text } from '@dxos/schema';
import { Actor, AnchoredTo, Event, Transcript } from '@dxos/types';

import * as MeetingPlugin from '#meta';
import { Meeting } from '#types';

// plugin-inbox keeps its path helpers private; this is the same path its graph builder files calendars under.
const { getObjectPath: getCalendarPath } = GraphPath.createTypeSectionPaths(Calendar.Calendar, {
  groupId: GraphPath.GroupSegments.communications,
});

/**
 * Opens the event toolbar's overflow menu and returns the named item. The graph expands the event's node
 * after first render, and an open menu does not pick up actions added later, so reopen until it shows.
 */
const findOverflowItem = async (canvasElement: HTMLElement, name: string): Promise<HTMLElement> => {
  // Two articles render and either toolbar may appear first, so scope to the event's pane; its toolbar has
  // other menu triggers (the view menu), so pick the overflow by name.
  const eventPane = await within(canvasElement).findByTestId('event-pane', undefined, { timeout: 10_000 });
  const eventToolbar = await within(eventPane).findByRole('toolbar', undefined, { timeout: 10_000 });
  const more = await within(eventToolbar).findByRole('button', { name: 'More' });
  return waitFor(
    async () => {
      await userEvent.click(more);
      const item = screen.queryByRole('menuitem', { name });
      if (!item) {
        await userEvent.keyboard('{Escape}');
        throw new Error(`menu item not shown: ${name}`);
      }
      return item;
    },
    { timeout: 10_000, interval: 500 },
  );
};

type StoryArgs = {
  /** Seed a Meeting already linked to the event (toolbar shows "Open meeting"); otherwise "Create meeting". */
  withMeeting?: boolean;
};

const DefaultStory = (_: StoryArgs) => {
  const [space] = useSpaces();
  const db = space?.db;
  const [calendar] = useQuery(db, Filter.type(Calendar.Calendar));

  // Events live in the calendar's feed (simulating Google sync), so query from the feed, not the db.
  const feed = calendar?.feed?.target;
  const events = useQuery(
    db,
    feed ? Query.select(Filter.type(Event.Event)).from(feed) : Query.select(Filter.nothing()),
  );
  const [meeting] = useQuery(db, Filter.type(Meeting.Meeting));

  // The selected feed event (first by chronological order from the builder).
  const event = events[0];

  // The event's node in the app graph, where plugin-meeting files its "Open/Create meeting" action.
  const { graph } = ToolkitHooks.useAppGraph();
  const nodeId = space && calendar && event ? `${getCalendarPath(space.id, calendar.id)}/${event.id}` : undefined;
  useEffect(() => {
    if (nodeId) {
      // Graph nodes are built lazily; the deck's navtree normally expands the path.
      AppGraph.expandPath(graph, nodeId);
    }
  }, [graph, nodeId]);

  // Each pane is its own attention target, so its toolbar enables when the pane is clicked.
  const eventAttention = useAttentionAttributes(event && Obj.getURI(event));
  const meetingAttention = useAttentionAttributes(meeting && Obj.getURI(meeting));

  if (!db || !calendar || !event) {
    return <Loading data={{ db: !!db, calendar, event, meeting }} />;
  }

  return (
    <div className='dx-expand grid grid-cols-2 gap-2'>
      <div className='dx-expand' data-testid='event-pane' {...eventAttention}>
        <Surface.Surface
          type={AppSurface.Article}
          data={{ subject: event, attendableId: Obj.getURI(event), nodeId, companionTo: calendar }}
          limit={1}
        />
      </div>
      {meeting && (
        <div className='dx-expand' {...meetingAttention}>
          <Surface.Surface
            type={AppSurface.Article}
            data={{ subject: meeting, attendableId: Obj.getURI(meeting) }}
            limit={1}
          />
        </div>
      )}
    </div>
  );
};

const meta = {
  title: 'plugins/plugin-meeting/stories/MeetingFromCalendar',
  render: DefaultStory,
  decorators: [
    withLayout({ layout: 'fullscreen' }),
    withPluginManager<StoryArgs>(({ args }) => ({
      plugins: [
        ...CorePlugins.make(),
        ClientPlugin.make({
          types: [
            Feed.Feed,
            Calendar.Calendar,
            Event.Event,
            Transcript.Transcript,
            Meeting.Meeting,
            AnchoredTo.AnchoredTo,
            Text.Text,
            // Calendar.make() creates a child TagIndex (for starred events); register so it persists.
            TagIndex.TagIndex,
          ],
          // CallManager requires the edge service config to construct (it throws otherwise).
          config: new Config({
            runtime: {
              services: {
                edge: { url: 'https://dev.dxos.network/' },
                iceProviders: [{ urls: 'https://dxos.network/ice' }],
              },
            },
          }),
          onClientInitialized: ({ client }) =>
            Effect.gen(function* () {
              const { defaultSpace: space } = yield* initializeIdentity(client);

              // Calendar with a backing feed. Events are appended to the feed to simulate the
              // Google Calendar sync (synced events live in the feed, not the db).
              const calendar = space.db.add(Calendar.make({ name: 'My Calendar' }));
              yield* Effect.promise(() => space.db.flush({ indexes: true }));
              const feed = yield* Effect.tryPromise(() => calendar.feed!.tryLoad());
              invariant(feed, 'Calendar is feed-backed.');

              const now = new Date();
              const owner: Actor.Actor = { name: 'Alice', email: 'alice@example.com' };
              const hour = 60 * 60 * 1000;
              // Stamp a Google foreign key so these read as *synced* (read-only) events, not local drafts.
              // Without it `DraftEvent.isDraft` is true and EventArticle renders the live editor, which
              // throws on a feed snapshot ("expect obj to be a LiveObject").
              const makeSyncedEvent = (id: string, props: Parameters<typeof Event.make>[0]) =>
                Obj.make(Event.Event, {
                  [Obj.Meta]: { keys: [{ source: 'google.com', id }] },
                  attendees: [],
                  ...props,
                });
              const events = [
                makeSyncedEvent('event-1', {
                  title: 'Quarterly Planning',
                  description: 'Plan the next quarter.',
                  owner,
                  attendees: [owner, { name: 'Bob', email: 'bob@example.com' }],
                  startDate: now.toISOString(),
                  endDate: new Date(now.getTime() + hour).toISOString(),
                }),
                makeSyncedEvent('event-2', {
                  title: 'Design Review',
                  owner,
                  attendees: [owner],
                  startDate: new Date(now.getTime() + 2 * hour).toISOString(),
                  endDate: new Date(now.getTime() + 3 * hour).toISOString(),
                }),
              ];
              yield* Feed.append(feed, events).pipe(Effect.provide(Database.layer(space.db)));
              yield* Effect.promise(() => space.db.flush({ indexes: true }));
              // Re-read via the feed query so the event objects have their full echo URI set (via
              // hydrateObject → SelfURIId), allowing Ref.fromURI(Obj.getURI(event)) to produce a
              // space-qualified ref that findMeetingForEvent can match.
              const synced = yield* Feed.query(feed, Filter.type(Event.Event)).run.pipe(
                Effect.provide(Database.layer(space.db)),
              );
              const event = synced[0];

              // The "Create meeting" variant seeds no meeting, so the contributed action resolves to its
              // create form rather than "Open meeting".
              if (args.withMeeting === false) {
                yield* Effect.promise(() => space.db.flush({ indexes: true }));
                return;
              }

              // The Meeting hub owns notes + summary + transcript; the MeetingArticle reads them.
              const transcriptFeed = space.db.add(Feed.make());
              const transcript = space.db.add(Transcript.make(Ref.make(transcriptFeed)));
              const meetingNotes = space.db.add(
                Text.make({ content: 'Discussed the roadmap and assigned action items.' }),
              );
              const meetingSummary = space.db.add(
                Text.make({ content: '## Summary\n\n- Roadmap reviewed.\n- Owners assigned.\n- Follow-up scheduled.' }),
              );
              // Use Ref.fromURI with the full space-qualified URI so findMeetingForEvent can match
              // the stored ref against Obj.getURI(event) (both return the full echo://SPACEID/ENTITYID form).
              const meeting = space.db.add(
                Obj.make(Meeting.Meeting, {
                  name: 'Standup',
                  participants: [],
                  transcript: Ref.make(transcript),
                  notes: Ref.make(meetingNotes),
                  summary: Ref.make(meetingSummary),
                  ...(event ? { event: Ref.fromURI(Obj.getURI(event)) } : {}),
                }),
              );

              yield* Effect.promise(() => space.db.flush({ indexes: true }));
            }),
        }),
        StorybookPlugin.make({}),
        SpacePlugin.make({}),
        InboxPlugin.make(),
        CallsPlugin.make(),
        TranscriptionPlugin.make(),
        MeetingPlugin.make(),
        MarkdownPlugin.make(),
        PreviewPlugin.make(),
      ],
    })),
  ],
  parameters: {
    layout: 'fullscreen',
  },
} satisfies Meta<typeof DefaultStory>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {
    withMeeting: true,
  },
};

/**
 * Asserts plugin-meeting's contributed "Open meeting" action renders in the Event-article toolbar.
 * The story seeds a Meeting already linked to the event, so the action resolves to its open variant.
 */
export const MeetingAction: Story = {
  args: {
    withMeeting: true,
  },
  play: async ({ canvasElement }) => {
    // A meeting exists, so the action reads "Open meeting" (not "Create meeting"); items render in a portal.
    await expect(await findOverflowItem(canvasElement, 'Open meeting')).toBeInTheDocument();
    await expect(screen.queryByRole('menuitem', { name: 'Create meeting' })).toBeNull();
  },
};

/**
 * Asserts the contributed action resolves to "Create meeting" when the event has no meeting yet.
 */
export const CreateMeetingAction: Story = {
  args: {
    withMeeting: false,
  },
  play: async ({ canvasElement }) => {
    // No meeting yet → the contributed action in the event toolbar's overflow reads "Create meeting".
    await expect(await findOverflowItem(canvasElement, 'Create meeting')).toBeInTheDocument();
    await expect(screen.queryByRole('menuitem', { name: 'Open meeting' })).toBeNull();
  },
};
