//
// Copyright 2026 DXOS.org
//

/**
 * The product demo distilled to the transcript being annotated: on a call, Astrid and Kofi name people and companies
 * of the space, and the Annotate nouns routine links each mention to its object.
 *
 * Left, the meeting as Composer shows it. Right, the object the transcript named last, and below it the routine's
 * runs. Nothing is asked of Kai, so there is no agent work and no chat.
 *
 * Faked, at its boundary and switched by the story's one arg (`product-demo/README.md`): the call (`simulated`: the
 * scripted lines arrive as the call's transcription, with no sound, since this story has no tracks). There is no model
 * boundary: the routine matches names against the space's people and organizations, and its fact extraction, the one
 * part that asks a model, is off in the seeded routine. Real: the participant process, the routine and its trigger, the
 * annotations it appends, and the transcript that folds them into chips.
 */

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React from 'react';

import { withPluginManager } from '@dxos/app-framework/testing';

import { EntitiesPanels, toDemoArgs } from './product-demo/entities/EntitiesPanels.tsx';
import { SCRIPT } from './product-demo/entities/script.ts';
import {
  type CallKind,
  defineDemo,
  demoArgTypes,
  demoCapabilities,
  demoPlugins,
  remountOnArgs,
} from './product-demo/harness.ts';
import { TEMPLATE_ID, makeTemplate } from './product-demo/seed.ts';

const demo = defineDemo({
  name: 'entities',
  script: SCRIPT,
  // Nothing is asked of Kai: no scripted work, and no tools beyond the meeting's own.
  jobs: [],
  skills: [],
  templateId: TEMPLATE_ID,
  template: makeTemplate,
});

type StoryArgs = { call: CallKind };

const DefaultStory = ({ call }: StoryArgs) => <EntitiesPanels demo={demo} call={call} />;

const meta = {
  title: 'plugins/plugin-meeting/stories/demos/Entities',
  render: DefaultStory,
  decorators: [
    remountOnArgs(
      withPluginManager<StoryArgs>(({ args }) => ({
        capabilities: demoCapabilities(demo, toDemoArgs(args.call)),
        plugins: demoPlugins(demo, toDemoArgs(args.call)),
      })),
      ['call'],
    ),
  ],
  args: { call: 'simulated' },
  argTypes: { call: demoArgTypes.call },
  parameters: {
    layout: 'fullscreen',
  },
  // The call takes half a minute of real time, so it is for watching rather than for the test runner.
  tags: ['!test'],
} satisfies Meta<typeof DefaultStory>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {
  name: 'Entities',
};
