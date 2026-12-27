//
// Copyright 2026 DXOS.org
//

/**
 * An agent that keeps steps. A planning turn, which can only change steps, turns the request into three of them
 * before any work starts. The agent then works the list: it finishes one step, parks another as blocked and asks for
 * what it needs. The answer unblocks that step and withdraws the third, and the list above the prompt follows every
 * change.
 *
 * @title Steps and the supervisor
 * @mdl packages/plugins/plugin-assistant/PLUGIN.mdl test QA-11
 * @app storybook via `DX_STORIES=stories/stories-assistant moon run storybook-react:serve` on :9009,
 *   story `stories-stories-assistant-chat-steps--default` in isolation mode
 */

const STEP = '[data-testid="taskList.step.status"]';
const PROGRESS = '[data-testid="assistant.chat-tasks.progress"]';
const SUGGESTION = '[data-testid="chat.suggestion"]';

/** Waits until the steps, in the order listed, are in `states`. */
const waitForStates = (page, states, timeout = 60_000) =>
  page.waitForFunction(
    ([selector, expected]) =>
      [...document.querySelectorAll(selector)].map((row) => row.textContent).join() === expected,
    [STEP, states.join()],
    { timeout },
  );

export const steps = [
  {
    name: 'Open the story',
    setup: true,
    run: async ({ page }) => {
      await page.locator(SUGGESTION).first().waitFor({ state: 'visible', timeout: 120_000 });
    },
  },
  {
    name: 'Ask the assistant to plan the product launch',
    narration: 'The request first reaches a planning turn, which can only change steps.',
    run: async ({ demo, page }) => {
      await demo.title({ value: 'Steps and the supervisor', subtitle: 'plugin-assistant QA-11', hold: 3_600 });
      await demo.caption({
        value: 'Ask for a plan',
        subtitle: 'a planning turn records it as steps',
        position: 'top',
      });
      await demo.sleep({ ms: 1_500 });
      await demo.click({ selector: SUGGESTION, label: 'Plan the product launch.' });
      await page.locator(STEP).first().waitFor({ state: 'visible', timeout: 60_000 });
      await page.locator(STEP).nth(2).waitFor({ state: 'visible', timeout: 60_000 });
      await demo.hover({ selector: `${STEP} >> nth=0`, label: 'Step' });
      await demo.sleep({ ms: 2_000 });
    },
  },
  {
    name: 'Wait for the turn to finish',
    narration: 'The agent then works the list: one step is done, and one waits for an answer only a person has.',
    run: async ({ demo, page }) => {
      await demo.caption({
        value: 'The agent works the steps',
        subtitle: 'one done, one blocked on a question',
        position: 'top',
      });
      await waitForStates(page, ['Done', 'Blocked', 'Backlog']);
      await page.getByText('What is it?', { exact: false }).first().waitFor({ state: 'visible', timeout: 30_000 });
      await demo.hover({ selector: `${STEP}:has-text("Done")`, label: 'Done' });
      await demo.sleep({ ms: 2_500 });
      await demo.hover({ selector: `${STEP}:has-text("Blocked")`, label: 'Blocked' });
      await demo.sleep({ ms: 3_500 });
    },
  },
  {
    name: 'Give the price the agent asked for, and tell it to cancel the webinar',
    narration: 'The answer unblocks the pricing page, and withdraws the webinar.',
    run: async ({ demo, page }) => {
      await demo.caption({
        value: 'Answer, and withdraw a step',
        subtitle: 'the planning turn updates the list first',
        position: 'top',
      });
      await page.locator(SUGGESTION).first().waitFor({ state: 'visible', timeout: 30_000 });
      await demo.sleep({ ms: 1_500 });
      await demo.click({ selector: SUGGESTION, label: 'The price is $29. And cancel the webinar.' });
      await waitForStates(page, ['Done', 'Done', 'Cancelled']);
      await page
        .getByText('The launch is ready', { exact: false })
        .first()
        .waitFor({ state: 'visible', timeout: 30_000 });
      await demo.hover({ selector: `${STEP}:has-text("Cancelled")`, label: 'Cancelled' });
      await demo.sleep({ ms: 3_000 });
    },
  },
  {
    name: 'Read the steps list',
    narration:
      'The steps are events of the conversation itself, so the list the reader sees is the one the model is shown.',
    run: async ({ demo, page }) => {
      await demo.caption({
        value: 'Every step is settled',
        subtitle: 'the list is read from the conversation the model sees',
        position: 'top',
      });
      await page.locator(PROGRESS).getByText('3 of 3 done').waitFor({ state: 'visible', timeout: 10_000 });
      await demo.hover({ selector: PROGRESS, label: 'Progress' });
      await demo.sleep({ ms: 10_000 });
    },
  },
];
