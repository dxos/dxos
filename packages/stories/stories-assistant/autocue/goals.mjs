//
// Copyright 2026 DXOS.org
//

/**
 * An agent that keeps goals. A planning turn, which can only change goals, turns the request into three of them
 * before any work starts. The agent then works the list: it finishes one goal, parks another as blocked and asks for
 * what it needs. The answer unblocks that goal and withdraws the third, and the list above the prompt follows every
 * change.
 *
 * @title Goals and the supervisor
 * @mdl packages/plugins/plugin-assistant/PLUGIN.mdl test QA-11
 * @app storybook via `DX_STORIES=stories/stories-assistant moon run storybook-react:serve` on :9009,
 *   story `stories-stories-assistant-chat-goals--default` in isolation mode
 */

const GOALS = '[data-testid="assistant.chat-goals"]';
const GOAL = '[data-testid="assistant.chat-goals.goal"]';
const PROGRESS = '[data-testid="assistant.chat-goals.progress"]';
const SUGGESTION = '[data-testid="chat.suggestion"]';

/** Waits until the goals, in the order listed, are in `states`. */
const waitForStates = (page, states, timeout = 60_000) =>
  page.waitForFunction(
    ([selector, expected]) =>
      [...document.querySelectorAll(selector)].map((goal) => goal.getAttribute('data-state')).join() === expected,
    [GOAL, states.join()],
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
    narration: 'The request first reaches a planning turn, which can only change goals.',
    run: async ({ demo, page }) => {
      await demo.title({ value: 'Goals and the supervisor', subtitle: 'plugin-assistant QA-10', hold: 3_600 });
      await demo.caption({
        value: 'Ask for a plan',
        subtitle: 'a planning turn records it as goals',
        position: 'top',
      });
      await demo.sleep({ ms: 1_500 });
      await demo.click({ selector: SUGGESTION, label: 'Plan the product launch.' });
      await page.locator(GOALS).waitFor({ state: 'visible', timeout: 60_000 });
      await page.locator(GOAL).nth(2).waitFor({ state: 'visible', timeout: 60_000 });
      await demo.hover({ selector: `${GOAL} >> nth=0`, label: 'Goal' });
      await demo.sleep({ ms: 2_000 });
    },
  },
  {
    name: 'Wait for the turn to finish',
    narration: 'The agent then works the list: one goal is done, and one waits for an answer only a person has.',
    run: async ({ demo, page }) => {
      await demo.caption({
        value: 'The agent works the goals',
        subtitle: 'one done, one blocked on a question',
        position: 'top',
      });
      await waitForStates(page, ['completed', 'blocked', 'backlog']);
      await page.getByText('What is it?', { exact: false }).first().waitFor({ state: 'visible', timeout: 30_000 });
      await demo.hover({ selector: `${GOAL}[data-state="completed"]`, label: 'Done' });
      await demo.sleep({ ms: 2_500 });
      await demo.hover({ selector: `${GOAL}[data-state="blocked"]`, label: 'Blocked' });
      await demo.sleep({ ms: 3_500 });
    },
  },
  {
    name: 'Give the price the agent asked for, and tell it to cancel the webinar',
    narration: 'The answer unblocks the pricing page, and withdraws the webinar.',
    run: async ({ demo, page }) => {
      await demo.caption({
        value: 'Answer, and withdraw a goal',
        subtitle: 'the planning turn updates the list first',
        position: 'top',
      });
      await page.locator(SUGGESTION).first().waitFor({ state: 'visible', timeout: 30_000 });
      await demo.sleep({ ms: 1_500 });
      await demo.click({ selector: SUGGESTION, label: 'The price is $29. And cancel the webinar.' });
      await waitForStates(page, ['completed', 'completed', 'cancelled']);
      await page
        .getByText('The launch is ready', { exact: false })
        .first()
        .waitFor({ state: 'visible', timeout: 30_000 });
      await demo.hover({ selector: `${GOAL}[data-state="cancelled"]`, label: 'Cancelled' });
      await demo.sleep({ ms: 3_000 });
    },
  },
  {
    name: 'Read the goals list',
    narration:
      'The goals are events of the conversation itself, so the list the reader sees is the one the model is shown.',
    run: async ({ demo, page }) => {
      await demo.caption({
        value: 'Every goal is settled',
        subtitle: 'the list is read from the conversation the model sees',
        position: 'top',
      });
      await page.locator(PROGRESS).getByText('3 of 3 done').waitFor({ state: 'visible', timeout: 10_000 });
      await demo.hover({ selector: PROGRESS, label: 'Progress' });
      await demo.sleep({ ms: 10_000 });
    },
  },
];
