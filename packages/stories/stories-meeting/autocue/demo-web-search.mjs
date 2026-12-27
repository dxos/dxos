//
// Copyright 2026 DXOS.org
//

/**
 * On a revenue call, Astrid asks Kai to look a customer's funding round up on the web. The meeting is on the left; on
 * the right Kai's chat shows the search tool's call and the pages it returned, and Kai answers in the transcript.
 *
 * The call is simulated and Kai's model is scripted, as the story's legend says. Web search is the model provider's
 * own server-side tool, so the scripted model's response carries the search and its (invented) results; the session,
 * the web search skill and the meeting's reply operation are real.
 *
 * @title Kai searches the web
 * @mdl packages/plugins/plugin-meeting/PLUGIN.mdl test QA-9
 * @app storybook-react via `VITE_DX_DISABLE_ANIMATIONS=true moon run storybook-react:serve-nodeps -- --port=9012`
 * @template Alien Labs
 * @driver `--url 'http://localhost:9012/iframe.html?id=stories-stories-meeting-demos-websearch--default&viewMode=story' --ready '[data-testid="product-demo.control"][data-status="ready"]' --ready-timeout 180000`
 *
 * The speakers' tracks are the hosted ones the story's `tracks.json` names; the recording has no sound.
 */

const CONTROL = '[data-testid="product-demo.control"]';
const LEGEND = '[data-testid="product-demo.legend"]';
const MEETING = '[data-testid="product-demo.meeting"]';
const CHAT = '[data-testid="product-demo.chat"]';
// The meeting opens on its notes; the transcript is the second of its three views.
const TRANSCRIPT_VIEW = `${MEETING} [data-testid="meeting.tab.transcript"]`;
const SEARCH_CALL = `${CHAT} >> text=AnthropicWebSearch`;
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
      await page
        .locator(`${LEGEND} [data-boundary="Web search"][data-fake="true"]`)
        .waitFor({ state: 'visible', timeout: 30_000 });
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
      await seen(page, MEETING, 'I heard they raised money last month', 60_000);
    },
  },
  {
    name: 'Ask Kai to search the web',
    narration: 'Astrid asks Kai to look up the funding round. Kai calls the web search tool, in the chat on the right.',
    run: async ({ demo, page }) => {
      await seen(page, MEETING, 'search the web for the latest funding round', 60_000);
      await demo.caption({ value: 'Astrid asks Kai to search the web', subtitle: SOURCE, position: 'top' });
      await seen(page, CHAT, 'Searching the web for the funding round', 60_000);
    },
  },
  {
    name: 'Read what Kai found',
    done: shows(CHAT, 'press.okapipay.example'),
    narration: 'The chat shows the search and what Kai read in its results, with a link to each page.',
    run: async ({ demo, page }) => {
      await seen(page, CHAT, 'led by Tidewater Ventures', 60_000);
      await demo.caption({ value: 'Kai reads the search results', subtitle: SOURCE, position: 'top' });
      await seen(page, CHAT, 'press release', 30_000);
      // The tool block is collapsed; opened, it shows the query and the pages the search returned.
      await demo.click({ selector: SEARCH_CALL, label: 'Open the search' });
      await seen(page, CHAT, 'press.okapipay.example', 30_000);
    },
  },
  {
    name: "Read Kai's reply",
    narration: 'Kai answers in the transcript with what it found, and the call ends.',
    run: async ({ demo, page }) => {
      await seen(page, MEETING, 'closed a 40 million dollar Series B', 120_000);
      await page.locator(`${CONTROL}[data-status="done"]`).waitFor({ state: 'visible', timeout: 60_000 });
      await demo.caption({ value: 'Kai replies on the call', subtitle: SOURCE, position: 'top' });
      await demo.sleep({ ms: 6_000 });
    },
  },
];
