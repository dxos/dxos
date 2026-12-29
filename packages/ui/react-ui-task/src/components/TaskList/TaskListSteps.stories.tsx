//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React, { useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import { translations as formTranslations } from '@dxos/react-ui-form/translations';
import { withLayout, withTheme } from '@dxos/react-ui/testing';
import { Task } from '@dxos/types';

import { translations } from '#translations';

import { type TaskStep, type TaskTime } from './steps.ts';
import { TaskList } from './TaskList.tsx';
import { type TaskColumn } from './tracks.ts';
import { type TaskArrangement } from './tree-model.ts';

const COLUMNS: readonly TaskColumn[] = ['gutter', 'status', 'title', 'time'];

const MINUTE = 60_000;

/** One step in every status, under one another and under the task. */
const stepsOf = (task: Task.Task): readonly TaskStep[] => [
  { id: 's1', title: 'Settle who it is for', status: 'done', parent: task.id, note: 'Coffee people, not roasters.' },
  { id: 's2', title: 'Write the draft', status: 'started', parent: task.id },
  { id: 's3', title: 'Outline the sections', status: 'done', parent: 's2' },
  { id: 's4', title: 'Fill in the sections', status: 'started', parent: 's2' },
  { id: 's5', title: 'Quote the grower', status: 'blocked', parent: 's2', note: 'Waiting on a reply.' },
  { id: 's6', title: 'Commission an illustration', status: 'cancelled', parent: task.id },
  { id: 's7', title: 'Translate the post', status: 'failed', parent: task.id, note: 'The service was down.' },
  { id: 's8', title: 'Schedule the post', status: 'todo', parent: task.id },
  { id: 's9', title: 'Tidy the notes', status: 'backlog' },
];

const timingsOf = (task: Task.Task, now: number): Record<string, TaskTime> => ({
  [task.id]: { spent: 2 * MINUTE, since: now },
  s1: { spent: 42_000 },
  s2: { spent: MINUTE, since: now },
  s3: { spent: 64 * MINUTE },
  s4: { spent: 0, since: now },
  s6: { spent: 5_000 },
});

const StepsStory = ({ anchored = false, arrange }: { anchored?: boolean; arrange?: TaskArrangement }) => {
  const [tasks] = useState(() => [
    Task.make({ title: 'Write the launch post', status: 'started' }),
    Task.make({ title: 'Print the labels', status: 'todo' }),
  ]);
  const [steps, setSteps] = useState(() => stepsOf(tasks[0]));
  const [timings, setTimings] = useState(() => timingsOf(tasks[0], Date.now()));
  const handleFinish = () => {
    setSteps((steps) => steps.map((step) => (step.id === 's4' ? { ...step, status: 'done' } : step)));
    setTimings(({ s4, ...timings }) => ({ ...timings, s4: { spent: s4.spent + Date.now() - (s4.since ?? 0) } }));
  };

  return (
    <div>
      <TaskList.Root
        hierarchical
        tasks={tasks}
        steps={steps}
        timings={timings}
        anchor={anchored ? 's2' : undefined}
        arrange={arrange}
        showOrdinals={!!arrange}
        columns={COLUMNS}
        onTaskUpdate={Task.update}
      >
        <TaskList.Content />
      </TaskList.Root>
      <button onClick={handleFinish}>Finish</button>
    </div>
  );
};

const meta = {
  title: 'ui/react-ui-task/TaskListSteps',
  render: StepsStory,
  decorators: [withTheme(), withLayout({ layout: 'column' })],
  parameters: { translations: [...translations, ...formTranslations] },
} satisfies Meta<typeof StepsStory>;

export default meta;

type Story = StoryObj<typeof meta>;

const titles = (canvasElement: HTMLElement) =>
  within(canvasElement)
    .getAllByTestId('taskList.step.title')
    .map((title) => title.textContent);

/** The session's tasks and steps in one tree: a step has a status, a note and its time, and no control. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const statuses = canvas.getAllByTestId('taskList.step.status').map((status) => status.textContent);
    await expect(statuses).toEqual([
      'Done',
      'Started',
      'Done',
      'Started',
      'Blocked',
      'Cancelled',
      'Failed',
      'To Do',
      'Backlog',
    ]);
    // Only the tasks can be changed from the list.
    await expect(canvas.getAllByTestId('taskList.item.status')).toHaveLength(2);
    // An item no one worked on shows no time.
    await expect(canvas.getAllByTestId('taskList.item.time')).toHaveLength(6);
  },
};

/** The same list drawn from one step down. */
export const Anchored: Story = {
  args: { anchored: true },
  play: async ({ canvasElement }) => {
    await expect(titles(canvasElement)).toEqual([
      'Write the draft',
      'Outline the sections',
      'Fill in the sections',
      'Quote the grower',
    ]);
  },
};

const reverse: TaskArrangement = (root) => ({ ...root, children: [...root.children].reverse() });

/** A host's own order of the rows: each task keeps the number of its place in the list it was given. */
export const Arranged: Story = {
  args: { arrange: reverse },
  play: async ({ canvasElement }) => {
    const rows = within(canvasElement).getAllByTestId('taskList.item');
    await expect(rows[0]).toHaveTextContent('Print the labels');
    await expect(rows[0]).toHaveTextContent('2');
    await expect(rows[1]).toHaveTextContent('Write the launch post');
    await expect(rows[1]).toHaveTextContent('1');
  },
};

/** A running row counts up on its own, and holds still once its item is finished. */
export const TestTimer: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const time = () => {
      const row = canvas.getByText('Fill in the sections').closest<HTMLElement>('[data-testid="taskList.step"]');
      if (!row) {
        throw new Error('No row for the step.');
      }
      return within(row).getByTestId('taskList.item.time');
    };
    await expect(time()).toHaveAttribute('data-running', 'true');
    await waitFor(() => expect(time()).toHaveTextContent('2s'), { timeout: 5_000 });
    await userEvent.click(canvas.getByRole('button', { name: 'Finish' }));
    await waitFor(() => expect(time()).toHaveAttribute('data-running', 'false'));
    const frozen = time().textContent;
    await new Promise((resolve) => setTimeout(resolve, 1_500));
    await expect(time()).toHaveTextContent(frozen ?? '');
  },
};
