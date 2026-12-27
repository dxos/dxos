//
// Copyright 2026 DXOS.org
//

/**
 * A session breaks its task into steps. A task of a project is assigned to an agent, which opens a session for it. The
 * session adds steps of its own under the task, two of them under another step, and works them: the panel above its
 * prompt shows the tree with the time spent on every row, counting while the row is worked on and frozen once it is
 * done or cancelled. The project's own list never shows the steps.
 *
 * @title Tasks, steps and time spent
 * @mdl packages/plugins/plugin-assistant/PLUGIN.mdl test QA-14
 * @app storybook via `DX_STORIES=stories/stories-assistant moon run storybook-react:serve` on :9009,
 *   story `stories-stories-assistant-sessions-tasksteps--default` in isolation mode
 */

const PROJECT = '[data-testid="tasks-module.project"]';
const SESSION = '[data-testid="chat-module"]';
const STEP = `${SESSION} [data-testid="taskList.step"]`;
const TIME = '[data-testid="taskList.item.time"]';
const TASK = 'Blog post';

const row = (title) => `${STEP}:has-text("${title}")`;

/** Waits until the time of the step called `title` runs or, with `running` false, holds still. */
const waitForClock = (page, title, running) =>
  page
    .locator(`${row(title)} ${TIME}[data-running="${running}"]`)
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
    narration: 'A project has four tasks. Assigning one to an agent opens a session for it.',
    run: async ({ demo, page }) => {
      await demo.title({ value: 'Tasks, steps and time spent', subtitle: 'plugin-assistant QA-14', hold: 3_600 });
      await demo.caption({
        position: 'middle',
        value: 'Assign a task to an agent',
        subtitle: 'the project is on the left, the session on the right',
      });
      await demo.sleep({ ms: 1_500 });
      await demo.click({
        selector: `${PROJECT} [data-object-id]:has-text("${TASK}") [data-testid="taskList.item.assignee.unset"]`,
        label: 'Assignee',
      });
      await demo.sleep({ ms: 800 });
      await demo.click({ selector: '[role="menuitem"]:has-text("Default agent")', label: 'Default agent' });
    },
  },
  {
    name: 'Wait for the session to add its steps',
    narration:
      'The session breaks the task into steps of its own. They stay in the session, so the project does not list them.',
    run: async ({ demo, page }) => {
      await demo.caption({
        position: 'middle',
        value: 'The session adds its steps under the task',
        subtitle: 'they stay in the session: the project list is unchanged',
      });
      await page.locator(STEP).nth(4).waitFor({ state: 'visible', timeout: 60_000 });
      await demo.hover({ selector: row('Write the draft'), label: 'Step' });
      await demo.sleep({ ms: 1_000 });
    },
  },
  {
    name: 'Watch the timers count',
    narration: 'Each row counts the time spent on it, and a parent runs for as long as anything beneath it does.',
    run: async ({ demo, page }) => {
      await waitForClock(page, 'Settle who it is for', false);
      await waitForClock(page, 'Outline the sections', true);
      await demo.caption({
        position: 'middle',
        value: 'Every row counts its own time',
        subtitle: 'a parent runs while a step beneath it does; a finished one is frozen',
      });
      await demo.hover({ selector: row('Outline the sections'), label: 'Running' });
      await demo.sleep({ ms: 2_500 });
      await demo.thumbnail();
      await demo.hover({ selector: row('Settle who it is for'), label: 'Frozen' });
    },
  },
  {
    name: 'Wait for a step to be cancelled',
    narration: 'A step the agent withdraws freezes too.',
    run: async ({ demo, page }) => {
      await page.locator(`${row('Commission an illustration')}:has-text("Cancelled")`).waitFor({ timeout: 60_000 });
      await demo.caption({
        position: 'middle',
        value: 'A cancelled step freezes too',
        subtitle: 'with a note that says why',
      });
      await demo.hover({ selector: row('Commission an illustration'), label: 'Frozen' });
      await demo.sleep({ ms: 2_000 });
    },
  },
  {
    name: 'Read the finished tree',
    narration: 'The task is handed back, every clock has stopped, and what is left says where the time went.',
    run: async ({ demo, page }) => {
      await page.waitForFunction(
        (selector) => {
          const times = [...document.querySelectorAll(selector)];
          return times.length === 6 && times.every((time) => time.dataset.running === 'false');
        },
        `${SESSION} ${TIME}`,
        { timeout: 60_000 },
      );
      await demo.caption({
        position: 'middle',
        value: 'Every clock has stopped',
        subtitle: 'the tree says where the time went',
      });
      await demo.hover({ selector: `${SESSION} [data-testid="taskList.item"] >> nth=0`, label: 'The whole task' });
      await demo.sleep({ ms: 9_000 });
    },
  },
];
