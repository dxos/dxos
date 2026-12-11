//
// Copyright 2026 DXOS.org
//

/**
 * The product demo distilled to one piece of work: on a call, Astrid asks Kai for the quarter's sales report, and Kai
 * builds a sheet from the Stripe receipts in the inbox.
 *
 * Left, the meeting as Composer shows it. Right, Kai's chat, and above it the sheet from the moment Kai creates it.
 *
 * Faked, each at its boundary and each switched by a story arg (`product-demo/README.md`): the call (`simulated`: the
 * scripted lines arrive as the call's transcription, with no sound, since this story has no tracks) and the model
 * (`scripted`: `reportJob`). Real: the participant process, the hand-off to Kai's session, the session's tools (tasks,
 * inbox, sheet), the Annotate nouns routine, and everything they write.
 */

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React from 'react';

import { Filter } from '@dxos/echo';
import * as ConnectorPlugin from '@dxos/plugin-connector/ConnectorPlugin';
import * as InboxPlugin from '@dxos/plugin-inbox/InboxPlugin';
import * as Mailbox from '@dxos/plugin-inbox/Mailbox';
import * as ProjectSkill from '@dxos/plugin-projects/ProjectSkill';
import * as ProjectsPlugin from '@dxos/plugin-projects/ProjectsPlugin';
import * as Sheet from '@dxos/plugin-sheet/Sheet';
import * as SheetPlugin from '@dxos/plugin-sheet/SheetPlugin';
import * as TasksPlugin from '@dxos/plugin-tasks/TasksPlugin';

import {
  DEFAULT_ARGS,
  type DemoArgs,
  type DemoArtifact,
  DemoPanels,
  defineDemo,
  demoArgTypes,
  demoDecorators,
} from './product-demo/harness.ts';
import { reportJob } from './product-demo/jobs.ts';
import { REPORT } from './product-demo/script.ts';
import { TEMPLATE_ID, makeTemplate } from './product-demo/seed.ts';
import { SCRIPT } from './product-demo/spreadsheet/script.ts';

const demo = defineDemo({
  name: 'spreadsheet',
  script: SCRIPT,
  jobs: [reportJob],
  skills: [ProjectSkill.key, Sheet.SKILL_KEY, Mailbox.SKILL_KEY],
  templateId: TEMPLATE_ID,
  template: makeTemplate,
  // The receipts Kai reads, the task it files, and the sheet it builds.
  plugins: () => [
    ConnectorPlugin.make(),
    InboxPlugin.make(),
    ProjectsPlugin.make(),
    SheetPlugin.make(),
    TasksPlugin.make(),
  ],
});

const SHEET: DemoArtifact = {
  label: `Sheet: ${REPORT.sheet}`,
  filter: Filter.type(Sheet.Sheet, { name: REPORT.sheet }),
};

const DefaultStory = (args: DemoArgs) => <DemoPanels demo={demo} artifact={SHEET} {...args} />;

const meta = {
  title: 'plugins/plugin-meeting/stories/demos/Spreadsheet',
  render: DefaultStory,
  decorators: demoDecorators(demo),
  args: DEFAULT_ARGS,
  argTypes: demoArgTypes,
  parameters: {
    layout: 'fullscreen',
  },
  // The call takes a minute of real time, so it is for watching rather than for the test runner.
  tags: ['!test'],
} satisfies Meta<typeof DefaultStory>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {
  name: 'Spreadsheet',
};
