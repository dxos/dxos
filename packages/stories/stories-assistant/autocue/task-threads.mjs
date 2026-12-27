//
// Copyright 2026 DXOS.org
//

/**
 * A session works a task and its subtasks in threads. A project task with three subtasks is assigned to an agent, which
 * opens one session for all of them. The session hands two subtasks to threads that run side by side and writes the
 * third itself. Each thread adds steps of its own under its subtask, so one panel shows the task, its subtasks and the
 * steps of every thread, with the time spent on each row.
 *
 * @title Tasks, subtasks and threads
 * @mdl packages/plugins/plugin-assistant/PLUGIN.mdl test QA-15
 * @app storybook via `DX_STORIES=stories/stories-assistant moon run storybook-react:serve` on :9009,
 *   story `stories-stories-assistant-sessions-tasksteps--threads` in isolation mode
 */

const PROJECT = '[data-testid="tasks-module.project"]';
const SESSION = '[data-testid="chat-module"]';
const STEP = `${SESSION} [data-testid="taskList.step"]`;
const TIME = '[data-testid="taskList.item.time"]';
const COLUMN = '[data-testid="chat-plane.column"]';
const TASK = 'Launch kit';

const step = (title) => `${STEP}:has-text("${title}")`;

/** Waits until the time of the step called `title` runs or, with `running` false, holds still. */
const waitForClock = (page, title, running) =>
  page
    .locator(`${step(title)} ${TIME}[data-running="${running}"]`)
    .first()
    .waitFor({ state: 'visible', timeout: 60_000 });

export const steps = [
  {
    name: 'Open the story',
    setup: true,
    run: async ({ page }) => {
      await page.locator(PROJECT).getByText(TASK).first().waitFor({ state: 'visible', timeout: 120_000 });
    },
  },
  {
    name: 'Assign the task to the default agent',
    narration: 'A project task has three subtasks. Assigning it hands all of them to one session.',
    run: async ({ demo }) => {
      await demo.title({ value: 'Tasks, subtasks and threads', subtitle: 'plugin-assistant QA-15', hold: 3_600 });
      await demo.caption({
        position: 'middle',
        value: 'Assign a task that has subtasks',
        subtitle: 'the project is on the left, the session beside it',
      });
      await demo.sleep({ ms: 2_000 });
      await demo.click({
        selector: `${PROJECT} [data-object-id]:has-text("${TASK}") [data-testid="taskList.item.assignee.unset"] >> nth=0`,
        label: 'Assignee',
      });
      await demo.sleep({ ms: 800 });
      await demo.click({ selector: '[role="menuitem"]:has-text("Default agent")', label: 'Default agent' });
    },
  },
  {
    name: 'Wait for the threads to start',
    narration: 'The session starts a thread for two of the subtasks, and writes the third itself.',
    run: async ({ demo, page }) => {
      await demo.caption({
        position: 'middle',
        value: 'Two subtasks go to threads of their own',
        subtitle: 'the session writes the third itself',
      });
      await page.locator(COLUMN).nth(1).waitFor({ state: 'visible', timeout: 60_000 });
      await demo.sleep({ ms: 1_000 });
    },
  },
  {
    name: 'Watch each thread add its steps',
    narration: 'Each thread adds its steps under its own subtask, so one panel shows what every thread is doing.',
    run: async ({ demo, page }) => {
      await waitForClock(page, 'Outline the post', true);
      await waitForClock(page, 'Group the changes', true);
      await demo.caption({
        position: 'middle',
        value: 'Each thread adds steps under its subtask',
        subtitle: 'the clocks of both threads run at once',
      });
      await demo.hover({ selector: step('Outline the post'), label: 'First thread' });
      await demo.sleep({ ms: 1_500 });
      await demo.hover({ selector: step('Group the changes'), label: 'Second thread' });
      await demo.sleep({ ms: 1_000 });
      await waitForClock(page, 'Write the notes', true);
      await demo.thumbnail();
    },
  },
  {
    name: 'Wait for the threads to report',
    narration: 'When a thread finishes, its column closes and the clocks of its steps and subtask stop.',
    run: async ({ demo, page }) => {
      await waitForClock(page, 'Write the post', false);
      await demo.caption({
        position: 'middle',
        value: 'A finished thread stops its clocks',
        subtitle: 'its column closes and its answer joins the session',
      });
      await page.waitForFunction((selector) => !document.querySelector(selector), COLUMN, { timeout: 90_000 });
    },
  },
  {
    name: 'Read the finished tree',
    narration: 'One tree holds the task, its subtasks and the steps of every thread, with the time each one took.',
    run: async ({ demo, page }) => {
      await page.waitForFunction(
        (selector) => {
          const times = [...document.querySelectorAll(selector)];
          return times.length === 8 && times.every((time) => time.dataset.running === 'false');
        },
        `${SESSION} ${TIME}`,
        { timeout: 60_000 },
      );
      await demo.caption({
        position: 'middle',
        value: 'Task, subtasks and every thread’s steps',
        subtitle: 'in one tree, with the time each one took',
      });
      await demo.hover({ selector: `${SESSION} [data-testid="taskList.item"] >> nth=0`, label: 'The whole task' });
      await demo.sleep({ ms: 9_000 });
    },
  },
];
