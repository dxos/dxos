//
// Copyright 2026 DXOS.org
//

/**
 * An agent builds a Cloudflare Worker from a spec, and its steps follow the work. The chat starts beside the spec. A
 * planning turn, which can only change steps, records the request as one step and hands over. The worker then reads
 * the spec, states each of its features as a step, and does them in a coding sandbox on EDGE: it writes the handler,
 * checks it, and deploys it. The model and the sandbox are live.
 *
 * @title Steps on a real build
 * @mdl packages/plugins/plugin-assistant/PLUGIN.mdl test QA-12
 * @app storybook via `DX_STORIES=stories/stories-assistant moon run storybook-react:serve` on :9009,
 *   story `stories-stories-assistant-chat-steps--live` in isolation mode, talking to EDGE preview
 */

const STEP = '[data-testid="taskList.step.status"]';
const PROGRESS = '[data-testid="assistant.chat-tasks.progress"]';
const SUGGESTION = '[data-testid="chat.suggestion"]';

/** The spec states three features, so the worker's list is the supervisor's step and at least those. */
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
      await demo.title({ value: 'Steps on a real build', subtitle: 'plugin-assistant QA-11', hold: 3_600 });
      await demo.caption({ value: 'A spec of a Worker', subtitle: 'three features, F-1 to F-3', position: 'top' });
      const feature = page.getByText('Greeting endpoint', { exact: false }).first();
      await feature.scrollIntoViewIfNeeded();
      await demo.sleep({ ms: 4_000 });
    },
  },
  {
    name: 'Ask the assistant to build what the spec describes, in a sandbox',
    narration: 'The planning turn can only change steps. It records the request as one step and hands over.',
    run: async ({ demo, page }) => {
      await demo.caption({
        value: 'Ask for the build',
        subtitle: 'the planning turn records one step, then hands over',
        position: 'top',
      });
      await demo.click({ selector: SUGGESTION, label: 'Build what the spec describes, in a sandbox.' });
      await page.locator(STEP).first().waitFor({ state: 'visible', timeout: 120_000 });
      await demo.hover({ selector: `${STEP} >> nth=0`, label: 'Step' });
      await demo.sleep({ ms: 2_500 });
    },
  },
  {
    name: 'Wait for the steps list to grow',
    narration: 'The worker reads the spec and states each feature as a step of its own.',
    run: async ({ demo, page }) => {
      await demo.caption({
        value: 'The worker reads the spec',
        subtitle: 'each feature becomes a step',
        position: 'top',
      });
      await page.locator(STEP).nth(SPEC_FEATURES).waitFor({ state: 'visible', timeout: 180_000 });
      await demo.hover({ selector: `${STEP} >> nth=1`, label: 'F-1' });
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
          const rows = [...document.querySelectorAll(selector)];
          return rows.length > 0 && rows.every((row) => row.textContent === 'Done');
        },
        STEP,
        { timeout: 600_000 },
      );
      await page.getByText('Generating', { exact: true }).first().waitFor({ state: 'hidden', timeout: 180_000 });
      await demo.speed({ factor: 1 });
    },
  },
  {
    name: 'Read the finished list',
    narration: 'The steps came from the spec, and the list the reader sees is the one the model is shown.',
    run: async ({ demo }) => {
      await demo.caption({
        value: 'Every step is done',
        subtitle: 'the Worker is deployed and answers',
        position: 'top',
      });
      await demo.hover({ selector: PROGRESS, label: 'Progress' });
      await demo.sleep({ ms: 10_000 });
    },
  },
];
