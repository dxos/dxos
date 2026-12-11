//
// Copyright 2026 DXOS.org
//

/**
 * A real call with one other participant, and it is not a person: a realtime talking head that answers what you say.
 * You join with your own microphone; the avatar is a HeyGen LiveAvatar session whose voice, picture and model are
 * HeyGen's, played into the room's RealtimeKit meeting by an `AvatarProcess` on the page's one client, as a guest of
 * your identity.
 *
 * Left, the meeting on its call view, where you see the avatar, and under it the call simulator, with the avatar's
 * process and how long its last answer took to start. Right, the meeting's transcript as the product shows one, with
 * the people and companies both of you name linked as the routine links them.
 *
 * The avatar hears you through the product: RealtimeKit transcribes the call into the meeting's transcript, each new
 * line is told to the avatar's process, and the process has the avatar's model answer the lines that are not the
 * avatar's own (`product-demo/avatar/forwarding.ts`). The Annotate nouns routine links the people and companies both
 * of you name. Your microphone goes to the call only, never to HeyGen.
 *
 * Nothing is faked, and the boundaries are in the legend: the call is real (RealtimeKit on EDGE preview); the avatar
 * is HeyGen's streaming service, external and real; its model is HeyGen's too, so it is not Kai and reads nothing of
 * the space: what it knows of Alien Labs is the paragraph in `product-demo/avatar/knowledge.ts`, sent with each line.
 * The transcript names each line by its sender as the product does: a calls-service that names guests gives the
 * avatar's lines under its name, and one that does not gives them under yours, which the avatar's row then says.
 *
 * The story is given session tokens, never the API key. Before opening it:
 *
 *   set -a; . .secrets/heygen.env; set +a
 *   node packages/plugins/plugin-meeting/autocue/avatar-session.mjs
 *
 * which writes them where storybook serves them (gitignored). They are sandbox sessions by default: free, one avatar
 * (Wayne), a minute each, so the process starts the next when one ends. Without tokens the story still loads and the
 * avatar's row says what to run.
 */

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React from 'react';

import * as Surface from '@dxos/app-framework/Surface';
import * as AppSurface from '@dxos/app-toolkit/AppSurface';
import { useResolveRef } from '@dxos/echo-react';
import * as ModuleContainer from '@dxos/storybook-testing/ModuleContainer';

import { makeAvatarCall } from './product-demo/avatar/avatar-call.ts';
import { INTRODUCTION, KNOWLEDGE } from './product-demo/avatar/knowledge.ts';
import {
  type Boundary,
  type DemoArgs,
  DemoCell,
  DemoPanels,
  type Scene,
  defineDemo,
  demoDecorators,
} from './product-demo/harness.ts';
import { TEMPLATE_ID, makeTemplate } from './product-demo/seed.ts';

const demo = defineDemo({
  name: 'avatar',
  // Nothing is scripted: the call is whatever you and the avatar say.
  script: { cues: [], replies: {} },
  jobs: [],
  skills: [],
  // Alien Labs, so there are people and companies for the routine to link.
  templateId: TEMPLATE_ID,
  template: makeTemplate,
  makeCall: (options) => makeAvatarCall({ ...options, knowledge: KNOWLEDGE, introduction: INTRODUCTION }),
});

const BOUNDARIES: readonly Boundary[] = [
  { name: 'Call', kind: 'real', fake: false },
  { name: 'Avatar', kind: 'HeyGen streaming, an external service', fake: false },
  { name: 'Avatar’s LLM', kind: 'HeyGen’s, not Kai, no access to the space', fake: false },
];

/** The transcript as the meeting's own transcript view shows it: a section, so with no recording toolbar. */
const TranscriptCell = ({ object, attendableId }: ModuleContainer.ResolvedCellProps) => (
  <DemoCell testId='product-demo.avatar-transcript'>
    <Surface.Surface type={AppSurface.Section} data={{ subject: object, attendableId }} limit={1} />
  </DemoCell>
);

const useCells = (scene: Scene) => {
  const transcript = useResolveRef(scene.meeting.transcript);
  return transcript ? [{ object: transcript, component: TranscriptCell }] : [];
};

const DefaultStory = (args: DemoArgs) => (
  <DemoPanels demo={demo} useCells={useCells} boundaries={BOUNDARIES} meetingView='call' {...args} />
);

const meta = {
  title: 'plugins/plugin-meeting/stories/demos/Avatar',
  render: DefaultStory,
  decorators: demoDecorators(demo),
  // No controls: the avatar is heard and transcribed only in a real call.
  args: { call: 'real', model: 'scripted' },
  parameters: {
    layout: 'fullscreen',
  },
  // Live: each render binds a Hub account, joins a RealtimeKit meeting and starts a HeyGen session.
  tags: ['!test'],
} satisfies Meta<typeof DefaultStory>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {
  name: 'Avatar',
};
