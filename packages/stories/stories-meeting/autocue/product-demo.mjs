//
// Copyright 2026 DXOS.org
//

/**
 * A revenue review call in Composer. Astrid and Kofi talk through the quarter, and the transcript links the people
 * and companies they name. Astrid asks Kai for a sales report: Kai files a task, builds the sheet from the Stripe
 * receipts in the inbox, and answers in the transcript with a link to it. Then Kai drafts the follow-up email the
 * same way.
 *
 * @title Kai on a revenue call
 * @mdl packages/plugins/plugin-meeting/PLUGIN.mdl test QA-6
 * @app storybook-react via `VITE_DX_DISABLE_ANIMATIONS=true moon run storybook-react:serve-nodeps -- --port=9012`
 * @template Alien Labs
 * @driver `--url 'http://localhost:9012/iframe.html?id=stories-stories-meeting-productdemo--default&viewMode=story' --chromium-args --autoplay-policy=no-user-gesture-required --ready '[data-testid="product-demo.control"][data-status="ready"]' --ready-timeout 180000`
 *
 * The speakers' tracks are the hosted ones `tracks.json` names (`product-demo-tracks.mjs` makes them). The recording has no sound.
 */

const CONTROL = '[data-testid="product-demo.control"]';
const TRANSCRIPT_VIEW = '[data-testid="meeting.tab.transcript"]';
const SOURCE = 'from plugin-meeting/PLUGIN.mdl';

/** Waits for `text` to show anywhere on the page: a transcript line, a chat message, a sheet's title. */
const seen = (page, text, timeout) => page.getByText(text).first().waitFor({ state: 'visible', timeout });

/** Whether the call has been played: a replay on the same page then skips seeding it and pressing Play. */
const played = ({ page }) =>
  page.locator(`${CONTROL}[data-status="playing"], ${CONTROL}[data-status="done"]`).isVisible();

export const steps = [
  {
    name: 'Prep (off camera): seed Alien Labs and open the meeting',
    setup: true,
    done: played,
    run: async ({ demo, page }) => {
      await page.locator(`${CONTROL}[data-status="ready"]`).waitFor({ state: 'visible', timeout: 180_000 });
      // The meeting opens on its notes; the transcript is the second of its three views.
      await demo.click({ selector: TRANSCRIPT_VIEW, hud: false });
    },
  },
  {
    name: 'Play the call',
    done: played,
    narration: 'A revenue review call. Each line is transcribed, and the people and companies it names become links.',
    run: async ({ demo, page }) => {
      await demo.caption({ value: 'Play the call', subtitle: SOURCE, position: 'top' });
      await demo.click({ selector: '[data-testid="product-demo.play"]', label: 'Play the call' });
      await seen(page, 'Okapi paid the September invoice', 90_000);
    },
  },
  {
    name: 'Ask Kai for the report',
    narration: 'Astrid asks Kai for a sales report. Kai files a task, reads the receipts, and builds the sheet.',
    run: async ({ demo, page }) => {
      await seen(page, 'put together a report of third quarter sales', 60_000);
      await demo.caption({ value: 'Astrid asks Kai for a sales report', subtitle: SOURCE, position: 'top' });
      await seen(page, '12 receipts from 5 customers', 60_000);
    },
  },
  {
    name: "Read Kai's reply",
    narration: 'Kai answers in the transcript with a link to the report it made.',
    run: async ({ demo, page }) => {
      await seen(page, 'The report is ready', 120_000);
      await demo.caption({ value: 'Kai replies with the report', subtitle: SOURCE, position: 'top' });
      await demo.sleep({ ms: 4_000 });
    },
  },
  {
    name: 'Ask Kai for the follow-up',
    narration: 'A second ask: Kai drafts the follow-up email and links the draft.',
    run: async ({ demo, page }) => {
      await seen(page, 'draft a note to Nadia', 60_000);
      await demo.caption({ value: 'Astrid asks Kai to draft a follow-up', subtitle: SOURCE, position: 'top' });
      await seen(page, 'I drafted the note to Nadia Petrov', 120_000);
    },
  },
  {
    name: 'End the call',
    narration:
      'Kai worked on the same objects as the people in the call: the task, the sheet and the draft are theirs to edit.',
    run: async ({ demo, page }) => {
      await page.locator(`${CONTROL}[data-status="done"]`).waitFor({ state: 'visible', timeout: 60_000 });
      await demo.caption({
        value: 'The call ends with the report and the draft ready',
        subtitle: SOURCE,
        position: 'top',
      });
      await demo.sleep({ ms: 8_000 });
    },
  },
];
