//
// Copyright 2026 DXOS.org
//

/** The steps both summary flows drive: the same call and the same screen, with the outline kept another way. */

const CONTROL = '[data-testid="product-demo.control"]';
const MEETING = '[data-testid="product-demo.meeting"]';
const OUTLINE = '[data-testid="summary-demo.outline"] .cm-content';
const TRANSCRIPT_VIEW = `${MEETING} [data-testid="meeting.tab.transcript"]`;
const SOURCE = 'plugin-meeting, QA-17';

/** Waits until the element at `selector` shows text that matches `pattern`. */
const shows = (page, selector, pattern, timeout = 60_000) =>
  page.locator(selector).filter({ hasText: pattern }).first().waitFor({ state: 'visible', timeout });

/** Waits until the element at `selector` no longer shows text that matches `pattern`. */
const drops = (page, selector, pattern, timeout = 60_000) =>
  page.locator(selector).filter({ hasNotText: pattern }).first().waitFor({ state: 'visible', timeout });

/** Whether the call has been played: a replay on the same page then skips seeding it and pressing Play. */
const played = ({ page }) =>
  page.locator(`${CONTROL}[data-status="playing"], ${CONTROL}[data-status="done"]`).isVisible();

/**
 * `label` and `how` say how the model keeps the outline, for the first caption and its narration.
 *
 * Captions are short enough for the middle column, so they hide neither the transcript nor the outline.
 */
export const makeSteps = ({ label, how }) => [
  {
    name: 'Prep (off camera): seed Alien Labs and show the transcript',
    setup: true,
    done: played,
    run: async ({ demo, page }) => {
      await page.locator(`${CONTROL}[data-status="ready"]`).waitFor({ state: 'visible', timeout: 240_000 });
      await demo.click({ selector: TRANSCRIPT_VIEW, hud: false });
    },
  },
  {
    name: 'Play the call',
    done: played,
    narration: `Four people review a launch. The outline on the right follows what they say: ${how}.`,
    run: async ({ demo, page }) => {
      await demo.caption({ value: 'A live outline', subtitle: label, position: 'bottom' });
      await demo.click({ selector: '[data-testid="product-demo.play"]', label: 'Play the call' });
      await shows(page, MEETING, /Billing first/);
      await shows(page, OUTLINE, /billing/i);
    },
  },
  {
    name: 'People, companies and documents become links',
    narration: 'Names the space knows are links, in the transcript and in the outline.',
    run: async ({ demo, page }) => {
      await shows(page, OUTLINE, /Northpine|Grace Liu/);
      await demo.caption({ value: 'Names become links', subtitle: SOURCE, position: 'bottom' });
    },
  },
  {
    name: 'The launch date moves, and the outline with it',
    narration: 'The launch moves from the second to the sixteenth of November. The old date is replaced.',
    run: async ({ demo, page }) => {
      await shows(page, OUTLINE, /16 November|November 16/);
      await drops(page, OUTLINE, /\b2 November|November 2\b/);
      await demo.caption({ value: 'The date moves', subtitle: SOURCE, position: 'bottom' });
    },
  },
  {
    name: 'Decisions and action items collect at the end',
    narration: 'What was settled and what people took on are listed at the end, with owners and dates.',
    run: async ({ demo, page }) => {
      await shows(page, OUTLINE, /Action items[\s\S]*Omar Haddad[\s\S]*Thursday/);
      await demo.caption({ value: 'Work gets an owner', subtitle: SOURCE, position: 'bottom' });
    },
  },
  {
    name: 'A second topic gets its own place',
    narration: 'The talk turns to the cache, and what was said about billing stays as it is.',
    run: async ({ demo, page }) => {
      await shows(page, OUTLINE, /88%/);
      await demo.caption({ value: 'A second topic', subtitle: SOURCE, position: 'bottom' });
      await shows(page, OUTLINE, /\$600/);
    },
  },
  {
    name: 'A correction replaces the wrong number',
    narration: 'Omar corrects six hundred dollars to four hundred, and the outline follows.',
    run: async ({ demo, page }) => {
      await shows(page, MEETING, /four hundred dollars, not six hundred/, 90_000);
      await shows(page, OUTLINE, /\$400/);
      await drops(page, OUTLINE, /\$600/);
      await demo.caption({ value: '$600 becomes $400', subtitle: SOURCE, position: 'bottom' });
    },
  },
  {
    name: 'The call ends with its notes written',
    narration: 'When people hang up, the notes are already written, and anyone in the space can edit them.',
    run: async ({ demo, page }) => {
      await shows(page, OUTLINE, /Kofi Mensah[\s\S]*Nadia Petrov/);
      await page.locator(`${CONTROL}[data-status="done"]`).waitFor({ state: 'visible', timeout: 60_000 });
      // The model either says that it is done or ticks the action item.
      await page
        .locator(`${OUTLINE} .cm-line`)
        .filter({ hasText: /Meridian/ })
        .filter({ hasText: /switched on|is on\b/i })
        .or(page.locator(`${OUTLINE} .cm-line:has(input:checked)`).filter({ hasText: /Meridian/ }))
        .first()
        .waitFor({ state: 'visible', timeout: 60_000 });
      await demo.caption({ value: 'The notes are ready', subtitle: SOURCE, position: 'bottom' });
      await demo.sleep({ ms: 8_000 });
    },
  },
];
