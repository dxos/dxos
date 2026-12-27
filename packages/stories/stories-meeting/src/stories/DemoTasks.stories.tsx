//
// Copyright 2026 DXOS.org
//

/**
 * The product demo distilled to action items: on a call, two tasks are agreed and Kai is asked to track them, then to
 * mark one done, then to move the other. Two variants play the same lines over the same call and harness, and differ
 * only in where Kai keeps the tasks:
 *
 * - `Projects`: as tasks of the Revenue review project, with the project skill's own tools. Right, the project's task
 *   list above Kai's chat.
 * - `Notes`: as a Markdown checklist in the meeting's own notes, with no projects or tasks plugin. What makes Kai do
 *   that is an instruction, the skill in `product-demo/tasks/NotesTasksSkill.ts`, bound to the meeting's session. Right,
 *   the meeting's notes above Kai's chat.
 *
 * Faked, each at its boundary and each switched by a story arg (`product-demo/README.md`): the call (`simulated`: the
 * scripted lines arrive as the call's transcription, with no sound, since this story has no tracks) and the model
 * (`scripted`: `product-demo/tasks/jobs.ts`). Real: the participant process, the hand-off to Kai's session, the skills
 * bound to it and their instructions, the tools they name, and everything those write.
 */

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React from 'react';

import * as Capability from '@dxos/app-framework/Capability';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import * as Project from '@dxos/compute/Project';
import { Filter, Obj } from '@dxos/echo';
import * as Meeting from '@dxos/plugin-meeting/Meeting';
import * as ProjectSkill from '@dxos/plugin-projects/ProjectSkill';
import * as ProjectsPlugin from '@dxos/plugin-projects/ProjectsPlugin';
import * as TasksPlugin from '@dxos/plugin-tasks/TasksPlugin';

import {
  DEFAULT_ARGS,
  type DemoArgs,
  type DemoArtifact,
  DemoPanels,
  MEETING_NAME,
  PROJECT_NAME,
  defineDemo,
  demoArgTypes,
  demoDecorators,
} from './product-demo/harness.ts';
import { TEMPLATE_ID, makeTemplate } from './product-demo/seed.ts';
import { noteJobs, projectJobs } from './product-demo/tasks/jobs.ts';
import * as NotesTasksSkill from './product-demo/tasks/NotesTasksSkill.ts';
import { SCRIPT } from './product-demo/tasks/script.ts';

// What both variants share: the call's lines, and the seeded space with its meeting and its project.
const shared = { script: SCRIPT, templateId: TEMPLATE_ID, template: makeTemplate };

const projectsDemo = defineDemo({
  ...shared,
  name: 'tasks',
  jobs: projectJobs,
  skills: [ProjectSkill.key],
  // The project and its task list, and the skill that files tasks into it.
  plugins: () => [ProjectsPlugin.make(), TasksPlugin.make()],
});

const notesDemo = defineDemo({
  ...shared,
  name: 'tasks-notes',
  jobs: noteJobs,
  skills: [NotesTasksSkill.key],
  // The instruction is a skill of the story's own, registered as a plugin registers one; no plugin is added.
  capabilities: () => [Capability.contribute(AppCapabilities.SkillDefinition, NotesTasksSkill.definition)],
});

/** The project's task set, which is the list Kai files the tasks into. */
const TASK_LIST: DemoArtifact = {
  label: `Tasks: ${PROJECT_NAME}`,
  filter: Filter.type(Project.Project, { name: PROJECT_NAME }),
  select: (projects) =>
    projects.flatMap((project) => (Obj.instanceOf(Project.Project, project) ? [project.taskSet?.target] : [])).at(0),
};

/** The meeting's notes: the same text its Notes tab shows. */
const NOTES: DemoArtifact = {
  label: `Notes: ${MEETING_NAME}`,
  filter: Filter.type(Meeting.Meeting, { name: MEETING_NAME }),
  select: (meetings) =>
    meetings.flatMap((meeting) => (Obj.instanceOf(Meeting.Meeting, meeting) ? [meeting.notes.target] : [])).at(0),
};

const DefaultStory = (args: DemoArgs) => <DemoPanels demo={projectsDemo} artifact={TASK_LIST} {...args} />;

const NotesStory = (args: DemoArgs) => <DemoPanels demo={notesDemo} artifact={NOTES} {...args} />;

const meta = {
  title: 'stories/stories-meeting/demos/Tasks',
  // Each variant has its own plugins and its own panel, so its story sets its decorators and overrides this.
  render: DefaultStory,
  args: DEFAULT_ARGS,
  argTypes: demoArgTypes,
  parameters: {
    layout: 'fullscreen',
  },
  // The call takes over a minute of real time, so it is for watching rather than for the test runner.
  tags: ['!test'],
} satisfies Meta<typeof DefaultStory>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Kai keeps the action items as tasks of a project. */
export const Projects: Story = {
  decorators: demoDecorators(projectsDemo),
};

/** Kai keeps the action items as a checklist in the meeting's notes. */
export const Notes: Story = {
  render: NotesStory,
  decorators: demoDecorators(notesDemo),
};
