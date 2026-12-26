//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import { expect, screen, userEvent, waitFor, within } from 'storybook/test';

import { ScriptedScene } from '@dxos/ai/testing';
import * as PlanningSkill from '@dxos/assistant-toolkit/PlanningSkill';
import * as Agent from '@dxos/compute/Agent';
import { type Database, Filter, Obj } from '@dxos/echo';
import * as MarkdownSkill from '@dxos/plugin-document/MarkdownSkill';
import * as ModuleContainer from '@dxos/storybook-testing/ModuleContainer';
import { Task } from '@dxos/types';

import { type ChatModuleData, StoryRole, type TasksModuleData } from '../../modules/index.ts';
import { LAUNCH_TASKS, Scripts, TASK_STEPS } from '../../scripts/index.ts';
import { createDecorators, launchProjectPlugins, seedLaunchProject, storyParameters } from '../../testing/index.ts';

/**
 * A task and the steps a session breaks it into. The project's task list is on the left and a session on the right.
 * Assigning a task to an agent opens a session for it, which adds its own steps under the task: they show in the panel
 * above the session's prompt, with the time spent on each, and never in the project's list, since a step is not an
 * object and lives only in its session.
 *
 * Compare `sessions/Delegation`, where an agent does the assigning.
 */
const meta: Meta<typeof ModuleContainer.Root> = {
  title: 'stories/stories-assistant/sessions/TaskSteps',
  render: ModuleContainer.Root,
  parameters: storyParameters,
};

export default meta;

type Story = StoryObj<typeof meta>;

// Captured when the project is seeded, so the play can check what was stored rather than read it off the page.
let storyDb: Database.Database | undefined;

const taskSteps: Story = {
  decorators: createDecorators({
    onChatCreated: async ({ db, chat }) => {
      storyDb = db;
      await seedLaunchProject({ db, chat });
      // The project's tasks are the reader's to assign, so no session starts out holding them.
      Obj.update(chat, (chat) => {
        chat.tasks.splice(0, chat.tasks.length);
      });
    },
    lazyPlugins: async () => {
      const [{ plugins, types }, ProjectsPlugin] = await Promise.all([
        launchProjectPlugins(),
        import('@dxos/plugin-projects/ProjectsPlugin'),
      ]);
      // Projects contributes the "Default agent" entry of a task's assignee menu.
      return { plugins: [...plugins, ProjectsPlugin.make()], types };
    },
    skills: [MarkdownSkill.key, PlanningSkill.key],
    scripted: ScriptedScene.play(Scripts.taskSteps),
    assistantSettings: { steps: true },
  }),
  args: {
    layout: [
      [{ type: StoryRole.Tasks, data: { source: 'project' } satisfies TasksModuleData }],
      [{ type: StoryRole.Chat, data: { defaultDrawer: 'tasks' } satisfies ChatModuleData }],
    ],
  },
};

/**
 * Scripted (offline), for a person or a recorded walkthrough to drive.
 *
 * Test:
 * 1. Look left: the project's task list holds the four launch tasks.
 * 2. Open the assignee menu of a task and choose "Default agent": a session opens on the right with the task in its panel.
 * 3. Wait: the session adds five steps under the task, two of them under another step, and none in the project's list.
 * 4. Watch the panel: the time of each started row counts up, and holds still once the row is done or cancelled.
 */
export const Default: Story = { ...taskSteps, tags: ['!test'] };

const [{ title: TASK }] = LAUNCH_TASKS;

const rowOf = (title: HTMLElement): HTMLElement => {
  const row = title.closest<HTMLElement>('[data-object-id]');
  if (!row) {
    throw new Error(`No row for ${title.textContent}`);
  }
  return row;
};

/** {@link Default} driven by a play function. */
export const Scripted: Story = {
  ...taskSteps,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const project = within(await canvas.findByTestId('tasks-module.project', {}, { timeout: 60_000 }));
    const taskRow = rowOf(await project.findByText(TASK, {}, { timeout: 60_000 }));
    await userEvent.click(await within(taskRow).findByTestId('taskList.item.assignee.unset'));
    await userEvent.click(await screen.findByRole('menuitem', { name: /Default agent/ }, { timeout: 10_000 }));

    // Looked up each time: the panel mounts again when the assignment's session takes the place of the empty chat.
    const session = () => within(canvas.getByTestId('chat-module'));
    const step = async (title: string) =>
      within(rowOf(await waitFor(() => session().getByText(title), { timeout: 30_000 })));
    const status = async (title: string) => (await step(title)).getByTestId('taskList.step.status').textContent;
    const time = async (title: string) => (await step(title)).getByTestId('taskList.item.time');

    // The steps are the session's: they are rows of its panel, and none is in the project's list.
    for (const title of Object.values(TASK_STEPS)) {
      await step(title);
    }
    await expect(project.queryAllByTestId('taskList.step.title')).toHaveLength(0);

    // A started step counts up, and so does the step it is part of.
    await waitFor(async () => expect(await time(TASK_STEPS.outline)).toHaveAttribute('data-running', 'true'), {
      timeout: 60_000,
    });
    await expect(await time(TASK_STEPS.draft)).toHaveAttribute('data-running', 'true');
    await waitFor(async () => expect((await time(TASK_STEPS.outline)).textContent).toMatch(/^[1-9]/), {
      timeout: 10_000,
    });

    // Once every step is finished and the task is handed back, every clock has stopped.
    await waitFor(async () => expect(await status(TASK_STEPS.draft)).toBe('Done'), { timeout: 90_000 });
    await expect(await status(TASK_STEPS.images)).toBe('Cancelled');
    await waitFor(
      async () => {
        const times = session().getAllByTestId('taskList.item.time');
        await expect(times).toHaveLength(1 + Object.keys(TASK_STEPS).length);
        await expect(times.every((time) => time.dataset.running === 'false')).toBe(true);
      },
      { timeout: 60_000 },
    );
    const frozen = session()
      .getAllByTestId('taskList.item.time')
      .map((time) => time.textContent);
    await new Promise((resolve) => setTimeout(resolve, 2_500));
    await expect(
      session()
        .getAllByTestId('taskList.item.time')
        .map((time) => time.textContent),
    ).toEqual(frozen);

    // Nothing was stored for the steps: the space holds the project's tasks alone, one of them the session's.
    await expect(storyDb).toBeDefined();
    const tasks = storyDb ? await storyDb.query(Filter.type(Task.Task)).run() : [];
    await expect(tasks.map(({ title }) => title).sort()).toEqual(LAUNCH_TASKS.map(({ title }) => title).sort());
    const delegate = await tasks.find(({ title }) => title === TASK)?.delegate?.subject?.load();
    await expect(delegate && Obj.instanceOf(Agent.Session, delegate)).toBe(true);
  },
};
