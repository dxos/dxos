//
// Copyright 2026 DXOS.org
//

/**
 * On a revenue call, two action items are agreed and Kai is asked to track them, then to mark the first done, then to
 * move the second. The meeting is on the left; on the right the project's task list shows each change, above Kai's
 * chat, which shows the task tools it calls.
 *
 * The call is simulated and Kai's model is scripted, as the story's legend says; the session, the project skill, its
 * task tools and the tasks are real.
 *
 * @title Kai tracks action items as project tasks
 * @mdl packages/plugins/plugin-meeting/PLUGIN.mdl test QA-13
 * @app storybook-react via `VITE_DX_DISABLE_ANIMATIONS=true moon run storybook-react:serve-nodeps -- --port=9012`
 * @template Alien Labs
 * @driver `--url 'http://localhost:9012/iframe.html?id=stories-stories-meeting-demos-tasks--projects&viewMode=story' --ready '[data-testid="product-demo.control"][data-status="ready"]' --ready-timeout 180000`
 *
 * The speakers' tracks are the hosted ones the story's `tracks.json` names; the recording has no sound.
 */

const CONTROL = '[data-testid="product-demo.control"]';
const MEETING = '[data-testid="product-demo.meeting"]';
const CHAT = '[data-testid="product-demo.chat"]';
const ARTIFACT = '[data-testid="product-demo.artifact"]';
// The meeting opens on its notes; the transcript is the second of its three views.
const TRANSCRIPT_VIEW = `${MEETING} [data-testid="meeting.tab.transcript"]`;
const SOURCE = 'from plugin-meeting/PLUGIN.mdl';
// A row of the call simulator whose speaker has joined the call.
const SPEAKER_IN_CALL =
  '[data-testid="product-demo.speaker"][data-status="live"], [data-testid="product-demo.speaker"][data-status="speaking"]';

/** Waits for `text` to show inside the panel at `scope`. */
const seen = (page, scope, text, timeout = 60_000) =>
  page.locator(scope).getByText(text).first().waitFor({ state: 'visible', timeout });

/** Whether the call has been played: a replay on the same page then skips seeding it and pressing Play. */
const played = ({ page }) =>
  page.locator(`${CONTROL}[data-status="playing"], ${CONTROL}[data-status="done"]`).isVisible();

/** Whether `text` shows inside the panel at `scope` now: a step whose result is already there is not replayed. */
const shows =
  (scope, text) =>
  ({ page }) =>
    page.locator(scope).getByText(text).first().isVisible();

export const steps = [
  {
    name: 'Prep (off camera): seed Alien Labs and show the transcript',
    setup: true,
    done: played,
    run: async ({ demo, page }) => {
      await page.locator(`${CONTROL}[data-status="ready"]`).waitFor({ state: 'visible', timeout: 180_000 });
      await demo.click({ selector: TRANSCRIPT_VIEW, hud: false });
      await page.locator(CHAT).waitFor({ state: 'visible', timeout: 30_000 });
      await page.locator(ARTIFACT).waitFor({ state: 'visible', timeout: 30_000 });
    },
  },
  {
    name: 'Play the call',
    done: played,
    narration: 'A revenue review call. Two people agree who does what, and each line is transcribed on the left.',
    run: async ({ demo, page }) => {
      await demo.caption({ value: 'Play the call', subtitle: SOURCE, position: 'bottom' });
      await demo.click({ selector: '[data-testid="product-demo.play"]', label: 'Play the call' });
      await page.locator(SPEAKER_IN_CALL).first().waitFor({ state: 'visible', timeout: 60_000 });
      await seen(page, MEETING, 'I will chase the Okapi invoice by Friday');
    },
  },
  {
    name: 'Ask Kai to track both',
    done: shows(MEETING, 'Tracked both'),
    narration: "Astrid asks Kai to track both. Kai files a task for each owner in the project's task list.",
    run: async ({ demo, page }) => {
      await seen(page, MEETING, 'track both of those');
      await demo.caption({ value: 'Astrid asks Kai to track both action items', subtitle: SOURCE, position: 'bottom' });
      await seen(page, CHAT, 'Filing one task for each owner');
      await seen(page, ARTIFACT, 'Chase the Okapi invoice by Friday');
      await seen(page, ARTIFACT, 'Call Nadia Petrov about the seats by Monday');
      await seen(page, MEETING, 'Tracked both', 120_000);
    },
  },
  {
    name: 'Ask Kai to mark the first one done',
    done: shows(MEETING, 'The Okapi invoice is marked complete'),
    narration: 'The invoice is paid, so Kofi asks Kai to mark the first one done. Kai closes that task.',
    run: async ({ demo, page }) => {
      await seen(page, MEETING, 'mark the first one done');
      await demo.caption({ value: 'Kofi asks Kai to mark the first one done', subtitle: SOURCE, position: 'bottom' });
      await seen(page, CHAT, 'Closing the invoice task');
      await seen(page, MEETING, 'The Okapi invoice is marked complete', 120_000);
    },
  },
  {
    name: 'Ask Kai to move the call',
    narration: 'Astrid asks Kai to move the call with Nadia to Tuesday. Kai edits the task, and the call ends.',
    run: async ({ demo, page }) => {
      await seen(page, MEETING, 'move my call with her to Tuesday');
      await demo.caption({
        value: 'Astrid asks Kai to move the call with Nadia to Tuesday',
        subtitle: SOURCE,
        position: 'bottom',
      });
      await seen(page, ARTIFACT, 'Call Nadia Petrov about the seats by Tuesday');
      await seen(page, MEETING, 'Astrid will now call Nadia Petrov on Tuesday', 120_000);
      await page.locator(`${CONTROL}[data-status="done"]`).waitFor({ state: 'visible', timeout: 60_000 });
      await demo.sleep({ ms: 6_000 });
    },
  },
];
