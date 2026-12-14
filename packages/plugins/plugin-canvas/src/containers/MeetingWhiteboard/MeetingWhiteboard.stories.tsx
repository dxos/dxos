//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import * as Effect from 'effect/Effect';
import React, { useCallback } from 'react';
import { expect, fireEvent, userEvent, waitFor, within } from 'storybook/test';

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
import * as Tldraw from '@dxos/plugin-tldraw/Tldraw';
import { RecordBuilder } from '@dxos/plugin-tldraw/TldrawModel';
import * as TldrawPlugin from '@dxos/plugin-tldraw/TldrawPlugin';
import { useSpaces } from '@dxos/react-client/echo';
import { DEFAULT_CELL } from '@dxos/react-ui-canvas';
import { nodeKey } from '@dxos/react-ui-canvas/headless';
import { withLayout } from '@dxos/react-ui/testing';
import { Text } from '@dxos/schema';
import { Transcript } from '@dxos/types';

import * as CanvasPlugin from '#meta';
import { translations } from '#translations';

import types from '../../capabilities/schema.ts';
import { addTestCanvas } from '../../testing/canvas.ts';
import { MeetingWhiteboard } from './MeetingWhiteboard.tsx';

type StoryArgs = {
  /** Attach a drawing to the meeting before the tab opens: a canvas, or a tldraw sketch from before the tab was one. */
  sketched?: 'canvas' | 'tldraw';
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
    <>
      <MeetingWhiteboard
        attendableId='story'
        subject={meeting}
        attachment={attachments.filter(Obj.isObject).find(Drawing.isDrawing)}
        attach={handleAttach}
      />
      {/* What the meeting holds, for the play functions to read. */}
      <span hidden data-testid='meeting-attachments'>
        {attachments.length}
      </span>
    </>
  );
};

const DefaultStory = () => {
  const [space] = useSpaces();
  const [meeting] = useQuery(space?.db, Query.type(Meeting.Meeting));
  return <>{meeting && <Whiteboard meeting={meeting} />}</>;
};

const meta = {
  title: 'plugins/plugin-canvas/containers/MeetingWhiteboard',
  render: DefaultStory,
  decorators: [
    withLayout({ layout: 'fullscreen' }),
    withPluginManager<StoryArgs>(({ args: { sketched } }) => ({
      plugins: [
        ...CorePlugins.make(),
        StorybookPlugin.make({}),
        IllustratorPlugin.make(),
        CanvasPlugin.make(),
        TldrawPlugin.make(),
        ClientPlugin.make({
          types: [
            Drawing.Drawing,
            Drawing.Canvas,
            Feed.Feed,
            Meeting.Meeting,
            Text.Text,
            Transcript.Transcript,
            ...types,
          ],
          onClientInitialized: ({ client }) =>
            Effect.gen(function* () {
              const { defaultSpace: space } = yield* initializeIdentity(client);
              const feed = space.db.add(Feed.make());
              const tldraw = () =>
                space.db.add(
                  Drawing.make({
                    canvas: Drawing.makeCanvas({
                      schema: Tldraw.TLDRAW_SCHEMA,
                      content: new RecordBuilder()
                        .rectangle({ id: 'plank', x: 0, y: 0, text: 'Plank', color: 'blue', fill: 'solid' })
                        .build(),
                    }),
                  }),
                );
              const drawing =
                sketched === 'tldraw'
                  ? tldraw()
                  : sketched === 'canvas'
                    ? space.db.add(
                        Drawing.make({
                          canvas: addTestCanvas(space.db, (content, scene) => {
                            content[nodeKey('plank')] = {
                              kind: 'node',
                              scene,
                              node: {
                                id: 'plank',
                                kind: 'rect',
                                z: 'a0',
                                label: 'Plank',
                                center: { x: 0, y: 0 },
                                size: { width: 4 * DEFAULT_CELL, height: 2 * DEFAULT_CELL },
                              },
                            };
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
    translations,
  },
} satisfies Meta<StoryArgs>;

export default meta;

type Story = StoryObj<StoryArgs>;

/** An empty whiteboard: opening the tab attaches nothing to the meeting until someone draws. */
export const Default: Story = {};

/**
 * Test:
 * 1. The tab opens on an empty whiteboard, and the meeting holds nothing.
 * 2. Press R and drag: a rectangle lands, and the meeting holds one drawing.
 * 3. Press R and drag elsewhere: a second rectangle lands in the same drawing, and the meeting still holds one.
 */
export const FirstStroke: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId('scene-view', undefined, { timeout: 30_000 });
    // Attaching the drawing re-renders the editor, so the view is looked up afresh each time.
    const view = () => canvas.getByTestId('scene-view', { suggest: false });
    const attachments = () => canvas.getByTestId('meeting-attachments', { suggest: false }).textContent;
    const nodes = () => view().querySelectorAll('[data-node-id]').length;
    // A rectangle is dragged out: a click alone draws nothing.
    const draw = async (dx: number) => {
      const target = view();
      const frame = target.getBoundingClientRect();
      const at = (x: number, y: number) => ({
        clientX: frame.left + frame.width / 2 + x,
        clientY: frame.top + frame.height / 2 + y,
        button: 0,
        buttons: 1,
        pointerId: 1,
      });
      target.focus();
      await userEvent.keyboard('r');
      await fireEvent.pointerMove(target, at(dx, 0));
      await fireEvent.pointerDown(target, at(dx, 0));
      for (const step of [1, 2, 3, 4, 5]) {
        await fireEvent.pointerMove(target, at(dx + step * 20, step * 20));
      }
      await fireEvent.pointerUp(target, at(dx + 100, 100));
    };

    // 1.
    await expect(nodes()).toBe(0);
    await expect(attachments()).toBe('0');

    // 2.
    await draw(-250);
    await waitFor(() => expect(nodes()).toBe(1));
    await waitFor(() => expect(attachments()).toBe('1'));

    // 3.
    await draw(150);
    await waitFor(() => expect(nodes()).toBe(2));
    await expect(attachments()).toBe('1');
  },
};

/** The meeting's attached drawing. */
export const Sketched: Story = {
  args: { sketched: 'canvas' },
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement.querySelector('[data-node-id="plank"]')).not.toBeNull(), {
      timeout: 15_000,
    });
  },
};

/** A tldraw whiteboard attached before the tab drew a canvas opens in tldraw's own article. */
export const SketchedInTldraw: Story = {
  args: { sketched: 'tldraw' },
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement.querySelector('.tl-shape')).not.toBeNull(), { timeout: 15_000 });
  },
};
