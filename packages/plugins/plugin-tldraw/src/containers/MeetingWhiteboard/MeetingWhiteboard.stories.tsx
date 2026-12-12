//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import * as Effect from 'effect/Effect';
import React, { useCallback } from 'react';
import { expect, waitFor } from 'storybook/test';

import { withPluginManager } from '@dxos/app-framework/testing';
import { Feed, Filter, Obj, Query, Ref } from '@dxos/echo';
import { useQuery } from '@dxos/echo-react';
import { invariant } from '@dxos/invariant';
import { ClientPlugin, initializeIdentity } from '@dxos/plugin-client/testing';
import * as Drawing from '@dxos/plugin-illustrator/Drawing';
import * as IllustratorPlugin from '@dxos/plugin-illustrator/IllustratorPlugin';
import * as Meeting from '@dxos/plugin-meeting/Meeting';
import * as CorePlugins from '@dxos/plugin-testing/CorePlugins';
import * as StorybookPlugin from '@dxos/plugin-testing/StorybookPlugin';
import { useSpaces } from '@dxos/react-client/echo';
import { withLayout } from '@dxos/react-ui/testing';
import { Text } from '@dxos/schema';
import { Transcript } from '@dxos/types';

import * as TldrawPlugin from '#meta';
import { RecordBuilder } from '#model';
import { Tldraw } from '#types';

import { MeetingWhiteboard } from './MeetingWhiteboard.tsx';

type StoryArgs = {
  /** Attach a drawing to the meeting before the tab opens. */
  sketched?: boolean;
};

/** The meeting article's side of the tab: its attachments, and attaching to the meeting. */
const Whiteboard = ({ meeting }: { meeting: Meeting.Meeting }) => {
  const db = Obj.getDatabase(meeting);
  const attachments = useQuery(db, Query.select(Filter.id(meeting.id)).reference('attachments'));
  const handleAttach = useCallback(
    (object: Obj.Unknown) => {
      invariant(db, 'Meeting is not in a database.');
      db.add(object);
      Obj.update(meeting, (meeting) => {
        meeting.attachments = [...(meeting.attachments ?? []), Ref.make(object)];
      });
    },
    [db, meeting],
  );

  return (
    <MeetingWhiteboard
      attendableId='story'
      subject={meeting}
      attachment={attachments.filter(Obj.isObject).find(Drawing.isDrawing)}
      attach={handleAttach}
    />
  );
};

const DefaultStory = () => {
  const [space] = useSpaces();
  const [meeting] = useQuery(space?.db, Query.type(Meeting.Meeting));
  return <>{meeting && <Whiteboard meeting={meeting} />}</>;
};

const meta = {
  title: 'plugins/plugin-tldraw/containers/MeetingWhiteboard',
  render: DefaultStory,
  decorators: [
    withLayout({ layout: 'fullscreen' }),
    withPluginManager<StoryArgs>(({ args: { sketched = false } }) => ({
      plugins: [
        ...CorePlugins.make(),
        StorybookPlugin.make({}),
        IllustratorPlugin.make(),
        TldrawPlugin.make(),
        ClientPlugin.make({
          types: [Drawing.Canvas, Drawing.Drawing, Feed.Feed, Meeting.Meeting, Text.Text, Transcript.Transcript],
          onClientInitialized: ({ client }) =>
            Effect.gen(function* () {
              const { defaultSpace: space } = yield* initializeIdentity(client);
              const feed = space.db.add(Feed.make());
              const drawing = sketched
                ? space.db.add(
                    Drawing.make({
                      canvas: Drawing.makeCanvas({
                        schema: Tldraw.TLDRAW_SCHEMA,
                        content: new RecordBuilder()
                          .rectangle({ id: 'plank', x: 0, y: 0, text: 'Plank', color: 'blue', fill: 'solid' })
                          .build(),
                      }),
                    }),
                  )
                : undefined;
              space.db.add(
                Obj.make(Meeting.Meeting, {
                  name: 'Standup',
                  participants: [],
                  transcript: Ref.make(space.db.add(Transcript.make(Ref.make(feed)))),
                  notes: Ref.make(space.db.add(Text.make({ content: '' }))),
                  summary: Ref.make(space.db.add(Text.make({ content: '' }))),
                  attachments: drawing ? [Ref.make(drawing)] : undefined,
                }),
              );
              yield* Effect.promise(() => space.db.flush({ indexes: true }));
            }),
        }),
      ],
    })),
  ],
  parameters: {
    layout: 'fullscreen',
  },
} satisfies Meta<StoryArgs>;

export default meta;

type Story = StoryObj<StoryArgs>;

/** An empty whiteboard: opening the tab attaches nothing to the meeting until someone draws. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement.querySelector('.tl-container')).not.toBeNull(), { timeout: 15_000 });
    await expect(canvasElement.querySelector('.tl-shape')).toBeNull();
  },
};

/** The meeting's attached drawing. */
export const Sketched: Story = {
  args: { sketched: true },
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement.querySelector('.tl-shape')).not.toBeNull(), { timeout: 15_000 });
  },
};
