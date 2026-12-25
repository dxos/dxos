//
// Copyright 2026 DXOS.org
//

/**
 * An agent builds a Cloudflare Worker from a spec, and its goals follow the work. The chat starts beside the spec. A
 * planning turn, which can only change goals, records the request as one goal and hands over. The worker then reads
 * the spec, states each of its features as a goal, and does them in a coding sandbox on EDGE: it writes the handler,
 * checks it, and deploys it. The model and the sandbox are live.
 *
 * @title Goals on a real build
 * @mdl packages/plugins/plugin-assistant/PLUGIN.mdl test QA-12
 * @app storybook via `DX_STORIES=stories/stories-assistant moon run storybook-react:serve` on :9009,
 *   story `stories-stories-assistant-chat-goals--live` in isolation mode, talking to EDGE preview
 */

const GOALS = '[data-testid="assistant.chat-goals"]';
const GOAL = '[data-testid="assistant.chat-goals"] [data-testid="taskList.item.status"]';
const PROGRESS = '[data-testid="assistant.chat-goals.progress"]';
const SUGGESTION = '[data-testid="chat.suggestion"]';

/** The spec states three features, so the worker's list is the supervisor's goal and at least those. */
const SPEC_FEATURES = 3;

export const steps = [
  {
    name: 'Open the story',
    setup: true,
    run: async ({ page }) => {
      await page.locator(SUGGESTION).first().waitFor({ state: 'visible', timeout: 180_000 });
      await page.getByText('Greeting endpoint', { exact: false }).first().waitFor({ timeout: 60_000 });
    },
  },
  {
    name: 'Read the spec beside the chat',
    narration: 'The chat starts beside a spec: a Cloudflare Worker, in three features.',
    run: async ({ demo, page }) => {
      await demo.title({ value: 'Goals on a real build', subtitle: 'plugin-assistant QA-11', hold: 3_600 });
      await demo.caption({ value: 'A spec of a Worker', subtitle: 'three features, F-1 to F-3', position: 'top' });
      const feature = page.getByText('Greeting endpoint', { exact: false }).first();
      await feature.scrollIntoViewIfNeeded();
      await demo.sleep({ ms: 4_000 });
    },
  },
  {
    name: 'Ask the assistant to build what the spec describes, in a sandbox',
    narration: 'The planning turn can only change goals. It records the request as one goal and hands over.',
    run: async ({ demo, page }) => {
      await demo.caption({
        value: 'Ask for the build',
        subtitle: 'the planning turn records one goal, then hands over',
        position: 'top',
      });
      await demo.click({ selector: SUGGESTION, label: 'Build what the spec describes, in a sandbox.' });
      await page.locator(GOALS).waitFor({ state: 'visible', timeout: 120_000 });
      await demo.hover({ selector: `${GOAL} >> nth=0`, label: 'Goal' });
      await demo.sleep({ ms: 2_500 });
    },
  },
  {
    name: 'Wait for the goals list to grow',
    narration: 'The worker reads the spec and states each feature as a goal of its own.',
    run: async ({ demo, page }) => {
      await demo.caption({
        value: 'The worker reads the spec',
        subtitle: 'each feature becomes a goal',
        position: 'top',
      });
      await page.locator(GOAL).nth(SPEC_FEATURES).waitFor({ state: 'visible', timeout: 180_000 });
      await demo.hover({ selector: `${GOAL} >> nth=1`, label: 'F-1' });
      await demo.sleep({ ms: 3_000 });
    },
  },
  {
    name: 'Wait for the turn to finish',
    narration: 'It writes the handler in a sandbox on EDGE, checks it, and deploys it.',
    run: async ({ demo, page }) => {
      await demo.caption({
        value: 'Build, check, deploy',
        subtitle: 'in a coding sandbox on EDGE',
        position: 'top',
      });
      await demo.speed({ factor: 4 });
      await page.waitForFunction(
        (selector) => {
          const goals = [...document.querySelectorAll(selector)];
          return goals.length > 0 && goals.every((goal) => goal.textContent === 'Done');
        },
        GOAL,
        { timeout: 600_000 },
      );
      await page.getByText('Generating', { exact: true }).first().waitFor({ state: 'hidden', timeout: 180_000 });
      await demo.speed({ factor: 1 });
    },
  },
  {
    name: 'Read the finished list',
    narration: 'The goals came from the spec, and the list the reader sees is the one the model is shown.',
    run: async ({ demo }) => {
      await demo.caption({
        value: 'Every goal is done',
        subtitle: 'the Worker is deployed and answers',
        position: 'top',
      });
      await demo.hover({ selector: PROGRESS, label: 'Progress' });
      await demo.sleep({ ms: 10_000 });
    },
  },
];
