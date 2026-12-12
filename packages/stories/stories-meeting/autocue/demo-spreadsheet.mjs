//
// Copyright 2026 DXOS.org
//

/**
 * On a revenue call, Astrid asks Kai for the quarter's sales report. The meeting is on the left; on the right Kai's
 * chat shows the work, and the sheet appears above it as Kai builds it from the Stripe receipts in the inbox.
 *
 * The call is simulated and Kai's model is scripted, as the story's legend says; the session, its tools and the sheet
 * are real.
 *
 * @title Kai builds a sales report
 * @mdl packages/plugins/plugin-meeting/PLUGIN.mdl test QA-7
 * @app storybook-react via `VITE_DX_DISABLE_ANIMATIONS=true moon run storybook-react:serve-nodeps -- --port=9012`
 * @template Alien Labs
 * @driver `--url 'http://localhost:9012/iframe.html?id=stories-stories-meeting-demos-spreadsheet--default&viewMode=story' --ready '[data-testid="product-demo.control"][data-status="ready"]' --ready-timeout 180000`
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
const seen = (page, scope, text, timeout) =>
  page.locator(scope).getByText(text).first().waitFor({ state: 'visible', timeout });

/** Whether the call has been played: a replay on the same page then skips seeding it and pressing Play. */
const played = ({ page }) =>
  page.locator(`${CONTROL}[data-status="playing"], ${CONTROL}[data-status="done"]`).isVisible();

export const steps = [
  {
    name: 'Prep (off camera): seed Alien Labs and show the transcript',
    setup: true,
    done: played,
    run: async ({ demo, page }) => {
      await page.locator(`${CONTROL}[data-status="ready"]`).waitFor({ state: 'visible', timeout: 180_000 });
      await demo.click({ selector: TRANSCRIPT_VIEW, hud: false });
      await page.locator(CHAT).waitFor({ state: 'visible', timeout: 30_000 });
    },
  },
  {
    name: 'Play the call',
    done: played,
    narration: 'A revenue review call. Each line is transcribed into the meeting on the left.',
    run: async ({ demo, page }) => {
      await demo.caption({ value: 'Play the call', subtitle: SOURCE, position: 'top' });
      await demo.click({ selector: '[data-testid="product-demo.play"]', label: 'Play the call' });
      await page.locator(SPEAKER_IN_CALL).first().waitFor({ state: 'visible', timeout: 60_000 });
      await seen(page, MEETING, 'Northpine is still our largest account', 60_000);
    },
  },
  {
    name: 'Ask Kai for the report',
    narration: 'Astrid asks Kai for a sales report. Kai files a task and reads the receipts, in the chat on the right.',
    run: async ({ demo, page }) => {
      await seen(page, MEETING, 'put together a report of third quarter sales', 60_000);
      await demo.caption({ value: 'Astrid asks Kai for a sales report', subtitle: SOURCE, position: 'top' });
      await seen(page, CHAT, 'Reading the receipts in the inbox', 60_000);
    },
  },
  {
    name: 'Watch Kai build the sheet',
    narration: 'The sheet appears beside the meeting as soon as Kai creates it, and fills as Kai writes to it.',
    run: async ({ demo, page }) => {
      await page.locator(ARTIFACT).waitFor({ state: 'visible', timeout: 60_000 });
      await demo.caption({ value: 'Kai builds the sheet from the receipts', subtitle: SOURCE, position: 'top' });
      await seen(page, ARTIFACT, 'Northpine Robotics', 60_000);
    },
  },
  {
    name: "Read Kai's reply",
    narration: 'Kai answers in the transcript with a link to the report it made, and the call ends.',
    run: async ({ demo, page }) => {
      await seen(page, MEETING, 'The report is ready', 120_000);
      await page.locator(`${CONTROL}[data-status="done"]`).waitFor({ state: 'visible', timeout: 60_000 });
      await demo.caption({ value: 'Kai replies with the report', subtitle: SOURCE, position: 'top' });
      await demo.sleep({ ms: 6_000 });
    },
  },
];
