//
// Copyright 2026 DXOS.org
//

/**
 * An outline item that asks the assistant. Under "Book the venue" the author writes "@kai what are some good venues in
 * Florence" and carries on. Kai answers in the outline itself: it creates an organization in the space for each venue,
 * gives the item a short title, and nests the venues under it as references. Hovering over one shows its card. The
 * request runs in the outline's companion session, which appears beside it.
 *
 * @title Ask @Kai from an outline
 * @mdl packages/plugins/plugin-tasks/PLUGIN.mdl test QA-4
 * @app storybook via `DX_STORIES=stories/stories-assistant VITE_DX_DISABLE_ANIMATIONS=true
 *   moon run storybook-react:serve` on :9009, story `stories-stories-assistant-outline-outlinemention--default` in
 *   isolation mode. The story asks the real model.
 */

const OUTLINE = '[data-testid="story.outline"]';
const CHAT = '[data-testid="story.chat"]';
const LINE = `${OUTLINE} .cm-line`;
const PILL = `${OUTLINE} .cm-content dx-anchor`;
const REQUEST = '@kai what are some good venues in Florence';

export const steps = [
  {
    name: 'Open the story',
    setup: true,
    run: async ({ page }) => {
      await page.locator(LINE, { hasText: 'Book the venue' }).waitFor({ state: 'visible', timeout: 120_000 });
    },
  },
  {
    name: 'Add an item under "Book the venue"',
    narration: 'An outline for a launch, with a venue still to book.',
    run: async ({ demo }) => {
      await demo.caption({ value: 'Add an item under "Book the venue"', subtitle: 'Enter, then Tab to nest' });
      await demo.sleep({ ms: 2_000 });
      await demo.click({ selector: `${LINE}:has-text("Book the venue")`, label: 'Book the venue' });
      await demo.press({ key: 'End' });
      await demo.press({ key: 'Enter' });
      await demo.press({ key: 'Tab' });
    },
  },
  {
    name: 'Mention @kai and ask for venues',
    narration: 'Mention Kai in an item, and ask.',
    run: async ({ demo, page }) => {
      await demo.caption({ value: 'Mention @kai and ask for venues', subtitle: 'Enter sends it' });
      await demo.type({ selector: `${OUTLINE} .cm-content`, value: REQUEST, delay: 60 });
      await page.locator(OUTLINE).getByText('↵ to ask').waitFor({ state: 'visible', timeout: 10_000 });
      await demo.sleep({ ms: 1_500 });
      await demo.press({ key: 'Enter' });
      await page.locator(OUTLINE).getByText('Kai is working…').waitFor({ state: 'visible', timeout: 10_000 });
      await demo.sleep({ ms: 1_500 });
    },
  },
  {
    name: 'Wait for the answer',
    narration: 'Kai creates each venue in the space, and nests references to them under the item.',
    run: async ({ demo, page }) => {
      await demo.caption({
        value: 'Wait for the answer',
        subtitle: 'Kai creates each venue in the space, and links it here',
      });
      await demo.speed({ factor: 4 });
      await page.waitForFunction(
        ([line, pill, request]) =>
          ![...document.querySelectorAll(line)].some(({ textContent }) => textContent?.includes(request)) &&
          document.querySelectorAll(pill).length >= 3,
        [LINE, PILL, 'some good venues in Florence'],
        { timeout: 120_000 },
      );
      await demo.speed({ factor: 1 });
      await demo.sleep({ ms: 4_000 });
    },
  },
  {
    name: "Open a venue's card",
    narration: 'Each venue is an object of its own, with its details on a card.',
    run: async ({ demo, page }) => {
      await demo.caption({ value: "Open a venue's card", subtitle: 'each venue is an organization in the space' });
      await demo.hover({ selector: PILL, label: 'Venue' });
      await page.locator('[role="dialog"]').waitFor({ state: 'visible', timeout: 10_000 });
      await demo.sleep({ ms: 4_000 });
    },
  },
  {
    name: 'Read the session',
    narration: 'The conversation stays beside the outline, so a person and an agent work on the same list.',
    run: async ({ demo, page }) => {
      await demo.caption({
        value: 'Read the session',
        subtitle: 'it is the companion of the outline, ready for a follow-up',
      });
      await page.locator(OUTLINE).getByText('Kai is working…').waitFor({ state: 'detached', timeout: 120_000 });
      await demo.hover({ selector: CHAT, label: 'Companion session' });
      await demo.sleep({ ms: 8_000 });
    },
  },
];
