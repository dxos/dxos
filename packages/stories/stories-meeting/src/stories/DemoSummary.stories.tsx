//
// Copyright 2026 DXOS.org
//

/**
 * A call summarized while it goes on: four people review a launch, and the Meeting notes routine links the names they
 * say and keeps an outline of the meeting up to date with every batch of lines.
 *
 * Left, the meeting's transcript. Middle, the people on the call. Right, the outline in Composer's outliner, whose
 * links are to the space's people, companies and documents.
 *
 * The outline is kept in one of two ways, a story each: `rewrite` has the model write the whole outline again after
 * each batch, and `edit` has it change the outline in place with a find-and-replace tool.
 *
 * In the real call stories you can join alone with your own microphone, and the same routine works on what you say.
 *
 * Faked, each at its boundary and each switched by a story arg (`product-demo/README.md`): the call (`simulated`: the
 * speakers are played from tracks, and the scripted lines arrive as the call's transcription) and, except in the real
 * model stories, the model (`scripted`: `makeSummarizer` answers with outlines condensed from the real model's). Real: the
 * routine and its trigger, the script and the stages it assembles, and what they write.
 */

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React from 'react';

import * as TasksPlugin from '@dxos/plugin-tasks/TasksPlugin';

import {
  DEFAULT_ARGS,
  type Demo,
  type DemoArgs,
  defineDemo,
  demoArgTypes,
  demoDecorators,
} from './product-demo/harness.ts';
import { MEETING_NAME, SCRIPT } from './product-demo/summary/script.ts';
import { type SummaryOptions, makeTemplate, templateId } from './product-demo/summary/seed.ts';
import { makeSummarizer } from './product-demo/summary/summarizer.ts';
import { SummaryPanels } from './product-demo/summary/SummaryPanels.tsx';

const makeDemo = (options: SummaryOptions): Demo =>
  defineDemo({
    name: 'summary',
    script: SCRIPT,
    // Nothing is asked of Kai; the scripted model only answers the routine's requests.
    jobs: [],
    responders: [makeSummarizer()],
    skills: [],
    templateId: templateId(options),
    template: () => makeTemplate(options),
    meetingName: MEETING_NAME,
    plugins: () => [TasksPlugin.make()],
  });

const makeStory = (options: SummaryOptions, args: Partial<DemoArgs> = {}): Story => {
  const demo = makeDemo(options);
  return {
    render: (args) => <SummaryPanels demo={demo} {...args} />,
    decorators: demoDecorators(demo),
    args,
  };
};

const meta = {
  title: 'stories/stories-meeting/demos/Summary',
  args: DEFAULT_ARGS,
  argTypes: demoArgTypes,
  parameters: {
    layout: 'fullscreen',
  },
  // The call takes two minutes of real time, so it is for watching rather than for the test runner.
  tags: ['!test'],
} satisfies Meta<DemoArgs>;

export default meta;

type Story = StoryObj<DemoArgs>;

export const Rewrite: Story = {
  name: 'Rewrite',
  ...makeStory({ strategy: 'rewrite', names: true }),
};

export const Edit: Story = {
  name: 'Edit',
  ...makeStory({ strategy: 'edit', names: true }),
};

/** The script that summarizes and links no names in the transcript. */
export const SummaryOnly: Story = {
  name: 'Summary only',
  ...makeStory({ strategy: 'rewrite', names: false }),
};

export const RewriteRealModel: Story = {
  name: 'Rewrite, real model',
  ...makeStory({ strategy: 'rewrite', names: true }, { model: 'real' }),
};

export const EditRealModel: Story = {
  name: 'Edit, real model',
  ...makeStory({ strategy: 'edit', names: true }, { model: 'real' }),
};

/** A real call: join it from the call view to be in it alone and speak yourself, or play the scripted speakers into it. */
export const RewriteRealCall: Story = {
  name: 'Rewrite, real call',
  ...makeStory({ strategy: 'rewrite', names: true }, { call: 'real', model: 'real' }),
};

export const EditRealCall: Story = {
  name: 'Edit, real call',
  ...makeStory({ strategy: 'edit', names: true }, { call: 'real', model: 'real' }),
};
