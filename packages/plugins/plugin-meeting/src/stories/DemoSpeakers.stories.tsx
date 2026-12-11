//
// Copyright 2026 DXOS.org
//

/**
 * A real call whose other participants are not people: each speaker of the script is a fake speaker, one
 * `FakeSpeakerProcess` on the page's one client. It joins the room's RealtimeKit meeting through calls-service as a
 * guest of the user's identity, under a participant id and name of its own, and publishes a pre-rendered track as its
 * camera and microphone.
 *
 * Left, the meeting on its transcript (the lines are what RealtimeKit's transcription heard) and under it the call
 * simulator, with each speaker's process. Right, the call as plugin-calls shows a room.
 *
 * Nothing is faked under the default args: the call is `real` (RealtimeKit on EDGE preview), and no line names Kai, so
 * the model is never asked. `call: simulated` has the same processes play plugin-calls' simulated participants over
 * the same tracks, with the scripted lines as the transcript (`product-demo/README.md`). The speakers' tracks are the
 * product demo's, and their first four lines.
 */

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React from 'react';

import {
  type DemoArgs,
  DemoPanels,
  type Scene,
  defineDemo,
  demoArgTypes,
  demoDecorators,
  roomCell,
} from './product-demo/harness.ts';
import { SCRIPT } from './product-demo/speakers/script.ts';
import { TEMPLATE_ID, makeTemplate } from './product-demo/speakers/seed.ts';

const demo = defineDemo({
  // Its timeline is a cut of the product demo's, and names that demo's tracks.
  name: 'speakers',
  script: SCRIPT,
  jobs: [],
  skills: [],
  templateId: TEMPLATE_ID,
  template: makeTemplate,
  // A speaker is its track, on a real call and on a simulated one.
  requireTracks: true,
});

const useCells = (scene: Scene) => [roomCell(scene)];

// The call is this story's own cell, so the simulator does not show its tiles a second time.
const DefaultStory = (args: DemoArgs) => <DemoPanels demo={demo} useCells={useCells} tiles={false} {...args} />;

const meta = {
  title: 'plugins/plugin-meeting/stories/demos/Speakers',
  render: DefaultStory,
  decorators: demoDecorators(demo),
  args: { call: 'real', model: 'scripted' },
  argTypes: demoArgTypes,
  parameters: {
    layout: 'fullscreen',
  },
  // Live: each render binds a Hub account and joins a RealtimeKit meeting, which CI's smoke run must not do.
  tags: ['!test'],
} satisfies Meta<typeof DefaultStory>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {
  name: 'Speakers',
};
