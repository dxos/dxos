//
// Copyright 2026 DXOS.org
//

/**
 * On a revenue call, each line that is transcribed has its facts extracted into the space's memory. The meeting is on
 * the left; on the right is the memory's list of facts, which grows as the Annotate nouns routine reads each line.
 *
 * The call is simulated and the extraction model is scripted, as the story's legend says; the routine, the extraction
 * pipeline and the memory are real.
 *
 * @title Facts are extracted from a call
 * @mdl packages/plugins/plugin-meeting/PLUGIN.mdl test QA-11
 * @app storybook-react via `VITE_DX_DISABLE_ANIMATIONS=true moon run storybook-react:serve-nodeps -- --port=9012`
 * @template Alien Labs
 * @driver `--url 'http://localhost:9012/iframe.html?id=stories-stories-meeting-demos-facts--default&viewMode=story' --ready '[data-testid="product-demo.control"][data-status="ready"]' --ready-timeout 180000`
 *
 * The speakers' tracks are the hosted ones the story's `tracks.json` names; the recording has no sound.
 */

const CONTROL = '[data-testid="product-demo.control"]';
const MEETING = '[data-testid="product-demo.meeting"]';
const FACTS = '[data-testid="product-demo.facts"]';
// The viewer's rows are virtualised, so a fact is found by its words and the facts are counted by `data-count`.
const FACT = `${FACTS} [data-scope="listbox"][data-part="item"]`;
// The meeting opens on its notes; the transcript is the second of its three views.
const TRANSCRIPT_VIEW = `${MEETING} [data-testid="meeting.tab.transcript"]`;
const SOURCE = 'from plugin-meeting/PLUGIN.mdl';
// A row of the call simulator whose speaker has joined the call.
const SPEAKER_IN_CALL =
  '[data-testid="product-demo.speaker"][data-status="live"], [data-testid="product-demo.speaker"][data-status="speaking"]';

/** Waits for `text` to show inside the panel at `scope`. */
const seen = (page, scope, text, timeout) =>
  page.locator(scope).getByText(text).first().waitFor({ state: 'visible', timeout });

/** Waits for a fact that reads `subject`, then `predicate`, then `object`. */
const fact = (page, [subject, predicate, object], timeout) =>
  page
    .locator(FACT)
    .filter({ hasText: subject })
    .filter({ hasText: predicate })
    .filter({ hasText: object })
    .first()
    .waitFor({ state: 'visible', timeout });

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
      await page.locator(`${FACTS}[data-count="0"]`).waitFor({ state: 'visible', timeout: 30_000 });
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
      await seen(page, MEETING, 'I want to go through third quarter revenue', 60_000);
    },
  },
  {
    name: 'Watch the first facts land in the memory',
    narration: 'The routine reads the line and stores what it states as a fact: subject, predicate, object.',
    run: async ({ demo, page }) => {
      await fact(page, ['Astrid Holm', 'reviews', 'third quarter revenue'], 60_000);
      await demo.caption({ value: 'A fact is extracted from the line', subtitle: SOURCE, position: 'top' });
      await seen(page, MEETING, 'Northpine Robotics is still our largest account', 60_000);
      await fact(page, ['Grace Liu', 'confirmed renewal of', 'Northpine Robotics'], 60_000);
    },
  },
  {
    name: 'See a negated fact, and companies the space knows',
    narration: 'A line that says someone was not happy is stored as a negated fact. Known companies are linked.',
    run: async ({ demo, page }) => {
      await seen(page, MEETING, 'Nadia Petrov was not happy', 60_000);
      await fact(page, ['Nadia Petrov', 'is happy about', 'cache incident'], 60_000);
      await demo.caption({ value: 'Facts link the people and companies the space knows', subtitle: SOURCE });
      await page.locator(`${FACTS}:not([data-linked="0"])`).waitFor({ state: 'visible', timeout: 30_000 });
    },
  },
  {
    name: 'The call ends with every line read',
    narration: 'When the call ends, the memory holds the facts of all four lines.',
    run: async ({ demo, page }) => {
      await page.locator(`${CONTROL}[data-status="done"]`).waitFor({ state: 'visible', timeout: 120_000 });
      await fact(page, ['Lumen Biotech', 'signed in', 'September'], 60_000);
      await page.locator(`${FACTS}[data-count="8"]`).waitFor({ state: 'visible', timeout: 30_000 });
      await demo.caption({ value: 'Eight facts from four lines', subtitle: SOURCE, position: 'top' });
      await demo.sleep({ ms: 5_000 });
    },
  },
];
