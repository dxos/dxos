//
// Copyright 2026 DXOS.org
//

/**
 * A real call whose other participants are not people: Astrid and Lucía are peers running in this page, each with its
 * own DXOS client and identity, admitted to the meeting's space, joined to the room through calls-service with a
 * RealtimeKit session of its own, and publishing a pre-rendered track as its camera and microphone.
 *
 * Left, the meeting on its transcript: the lines are what RealtimeKit's transcription heard. Right, the call.
 *
 * Nothing is faked under the default args: the call is `real` (RealtimeKit on EDGE preview), and no line names Kai, so
 * the model is never asked. `call: simulated` swaps the call for plugin-calls' simulated participants over the same
 * tracks, with the scripted lines as the transcript (`product-demo/README.md`). The speakers' tracks are the product
 * demo's, and their first four lines.
 */

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React from 'react';

import { type DemoArgs, defineDemo, demoArgTypes, demoDecorators } from './product-demo/harness.ts';
import { SCRIPT } from './product-demo/speakers/script.ts';
import { TEMPLATE_ID, makeTemplate } from './product-demo/speakers/seed.ts';
import { SpeakersPanels } from './product-demo/speakers/SpeakersPanels.tsx';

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

const DefaultStory = (args: DemoArgs) => <SpeakersPanels demo={demo} {...args} />;

const meta = {
  title: 'plugins/plugin-meeting/stories/demos/Speakers',
  render: DefaultStory,
  decorators: demoDecorators(demo),
  args: { call: 'real', model: 'scripted' },
  argTypes: demoArgTypes,
  parameters: {
    layout: 'fullscreen',
  },
  // Live: each render binds three Hub accounts and joins a RealtimeKit meeting, which CI's smoke run must not do.
  tags: ['!test'],
} satisfies Meta<typeof DefaultStory>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {
  name: 'Speakers',
};
