//
// Copyright 2026 DXOS.org
//

/**
 * The product demo distilled to one piece of work: on a call, Astrid asks Kai to look a customer up on the web, and
 * Kai searches and answers in the transcript with what it found.
 *
 * Left, the meeting as Composer shows it. Right, Kai's chat, with the search tool's call and the pages it returned.
 *
 * Faked, each at its boundary and each switched by a story arg (`product-demo/README.md`): the call (`simulated`: the
 * scripted lines arrive as the call's transcription, with no sound, since this story has no tracks) and the model
 * (`scripted`: `searchJob`). Web search has no boundary of its own here: it is the model provider's server-side tool,
 * run inside the model call, so the scripted model's response carries the search's call and result blocks as the
 * provider's would, and a real model's search is the provider's. The legend says so. Real: the participant process,
 * the hand-off to Kai's session, the web search skill and the tool it offers the model, the meeting's reply operation,
 * and everything they write.
 */

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React from 'react';

import {
  DEFAULT_ARGS,
  type DemoArgs,
  DemoPanels,
  defineDemo,
  demoArgTypes,
  demoDecorators,
} from './product-demo/harness.ts';
import { TEMPLATE_ID, makeTemplate } from './product-demo/seed.ts';
import { WEB_SEARCH_SKILL, searchJob } from './product-demo/web-search/jobs.ts';
import { SCRIPT } from './product-demo/web-search/script.ts';

const demo = defineDemo({
  name: 'web-search',
  script: SCRIPT,
  jobs: [searchJob],
  skills: [WEB_SEARCH_SKILL],
  templateId: TEMPLATE_ID,
  template: makeTemplate,
  // The search runs where the model does, so it is as fake as the model is.
  services: ({ model }) => [
    {
      name: 'Web search',
      kind: model === 'scripted' ? 'in the scripted model' : "the model provider's",
      fake: model === 'scripted',
    },
  ],
});

const DefaultStory = (args: DemoArgs) => <DemoPanels demo={demo} {...args} />;

const meta = {
  title: 'plugins/plugin-meeting/stories/demos/WebSearch',
  render: DefaultStory,
  decorators: demoDecorators(demo),
  args: DEFAULT_ARGS,
  argTypes: demoArgTypes,
  parameters: {
    layout: 'fullscreen',
  },
  // The call takes most of a minute of real time, so it is for watching rather than for the test runner.
  tags: ['!test'],
} satisfies Meta<typeof DefaultStory>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {
  name: 'Web search',
};
