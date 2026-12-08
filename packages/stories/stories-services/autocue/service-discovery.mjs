//
// Copyright 2026 DXOS.org
//

/**
 * An agent with a $2 budget plans a weekend in Victoria, BC from services it was never written against. It finds each
 * one through a single ServiceBroker, which searches four registries that plugins contribute: APIs.guru, the MCP
 * Registry, the Apify Store and the space's own services. Scripts stack up in the middle, the services they touched
 * show their methods, calls and cost below, and the forecast, places, teaser and itinerary land on the right. An Apify
 * scraper chosen by price is refused for want of a token and costs nothing; a free source takes its place.
 *
 * @title Service discovery
 * @mdl packages/stories/stories-services/SPEC.mdl test QA-1
 * @app storybook via `DX_STORIES=stories/stories-services VITE_DX_DISABLE_ANIMATIONS=true moon run storybook-react:serve` on :9009,
 *   story `stories-stories-services-servicediscovery--default` in isolation mode
 */

const SUBTITLE = 'from stories-services/SPEC.mdl QA-1';
const TOGGLE = '[data-testid="playback-toggle"]';
const POSITION = '[data-testid="playback-position"]';

/** Pauses the replay the moment `cursor` events have rendered, so a step ends exactly on its phase's last event. */
const armPause = (page, cursor) =>
  page.evaluate(
    ([toggle, position, cursor]) => {
      const read = () => Number.parseInt(document.querySelector(position)?.textContent ?? '0', 10);
      const check = () => {
        const button = document.querySelector(toggle);
        if (read() >= cursor && button?.getAttribute('aria-label') === 'Pause') {
          observer.disconnect();
          button.click();
        }
      };
      const observer = new MutationObserver(check);
      observer.observe(document.querySelector('[data-testid="playback"]'), {
        subtree: true,
        childList: true,
        characterData: true,
        attributes: true,
      });
    },
    [TOGGLE, POSITION, cursor],
  );

/** Waits until the replay has stopped at or past `cursor`. */
const waitForCursor = (page, cursor, timeout = 30_000) =>
  page.waitForFunction(
    ([toggle, position, cursor]) =>
      Number.parseInt(document.querySelector(position)?.textContent ?? '0', 10) >= cursor &&
      document.querySelector(toggle)?.getAttribute('aria-label') === 'Play',
    [TOGGLE, POSITION, cursor],
    { timeout },
  );

/** Plays the replay on camera until `cursor` events have rendered, then holds there. */
const playTo = async ({ demo, page }, cursor, { clear = true } = {}) => {
  await armPause(page, cursor);
  await demo.click({ selector: TOGGLE, label: 'Play' });
  await waitForCursor(page, cursor);
  if (clear) {
    // The caption sits over the service cards, so it goes once the phase has rendered and the result is what is read.
    await demo.clearCaption({});
  }
};

/** Scrolls a service's card to the top of the services panel, clear of the caption at the bottom of the frame. */
const reveal = async ({ demo, page }, key) => {
  await page.evaluate((selector) => {
    document.querySelector(selector)?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }, `[data-testid="service-${key}"]`);
  await demo.sleep({ ms: 700 });
};

const visible = (page, selector, timeout = 10_000) =>
  page.locator(selector).first().waitFor({ state: 'visible', timeout });

const hasText = async (page, selector, text) => {
  const content = await page.locator(selector).first().textContent({ timeout: 5_000 });
  if (!content?.includes(text)) {
    throw new Error(`${selector} reads ${JSON.stringify(content)}, not ${JSON.stringify(text)}`);
  }
};

export const steps = [
  {
    name: 'Open the story',
    setup: true,
    run: async ({ page }) => {
      await visible(page, TOGGLE, 120_000);
      // Off camera: stop the autoplaying replay, then rewind it to its first event and hold it there.
      if ((await page.locator(TOGGLE).getAttribute('aria-label')) === 'Pause') {
        await page.locator(TOGGLE).click();
      }
      await armPause(page, 1);
      await page.locator('[data-testid="playback-restart"]').click();
      await waitForCursor(page, 1);
    },
  },
  {
    name: 'See the registries',
    narration: 'One ServiceBroker searches four registries that plugins contribute.',
    run: async ({ demo, page }) => {
      await demo.title({ value: 'Service discovery', subtitle: 'A weekend in Victoria, BC for under $2', hold: 3_600 });
      await demo.caption({ value: 'Open the story, pause it and restart the session', subtitle: SUBTITLE });
      await playTo({ demo, page }, 7);
      await visible(page, '[data-testid="registry-local"]');
      await hasText(page, '[data-testid="registry-apify.com"]', '133,122');
      await hasText(page, '[data-testid="message-user"]', 'Victoria, BC for under $2');
      await demo.sleep({ ms: 1_500 });
    },
  },
  {
    name: 'Geocode Victoria',
    narration: 'The first script finds the province’s geocoder in APIs.guru.',
    run: async ({ demo, page }) => {
      await demo.caption({ value: 'Play until the first script finishes', subtitle: SUBTITLE });
      await playTo({ demo, page }, 16);
      await visible(page, '[data-testid="script-s1"][data-status="done"]');
      await visible(page, '[data-testid="service-apis.guru/gov.bc.ca:geocoder"]');
      await demo.sleep({ ms: 1_000 });
    },
  },
  {
    name: 'Find the weather across registries',
    narration: 'A weather search spans every registry; the forecast comes from an MCP server.',
    run: async ({ demo, page }) => {
      await demo.caption({ value: 'Play until the forecast appears', subtitle: SUBTITLE });
      await playTo({ demo, page }, 32);
      await visible(page, '[data-testid="service-registry.modelcontextprotocol.io/ai.sidetrip.connect/weather"]');
      await visible(page, '[data-testid="artifact-forecast"]');
      await demo.sleep({ ms: 1_000 });
    },
  },
  {
    name: 'Look up holidays and the CAD rate',
    narration: 'Two keyless APIs give the holidays and the exchange rate.',
    run: async ({ demo, page }) => {
      await demo.caption({ value: 'Play until the third script finishes', subtitle: SUBTITLE });
      // Bring the service's card into view as it is found, so its call lands on screen.
      await playTo({ demo, page }, 34, { clear: false });
      await reveal({ demo, page }, 'apis.guru/canada-holidays.ca');
      await playTo({ demo, page }, 42);
      await visible(page, '[data-testid="script-s3"][data-status="done"]');
      await hasText(page, '[data-testid="script-s3-output"]', '1 USD = 1.42 CAD');
      await demo.sleep({ ms: 1_000 });
    },
  },
  {
    name: 'Price an Apify scraper and be blocked for a token',
    narration: 'It picks the cheapest Apify scraper, but with no token the run is refused, at no cost.',
    run: async ({ demo, page }) => {
      await demo.caption({ value: 'Play until the fourth script fails', subtitle: SUBTITLE });
      await playTo({ demo, page }, 49, { clear: false });
      await reveal({ demo, page }, 'apify.com/epctex/google-maps-scraper');
      await playTo({ demo, page }, 54);
      await visible(page, '[data-testid="script-s4"][data-status="failed"]');
      await hasText(page, '[data-testid="service-apify.com/epctex/google-maps-scraper"]', '1 failed');
      await hasText(page, '[data-testid="budget"]', '$0.00 of $2.00');
      await demo.sleep({ ms: 2_000 });
    },
  },
  {
    name: 'Fall back to free places',
    narration: 'It falls back to a free search for places nearby.',
    run: async ({ demo, page }) => {
      await demo.caption({ value: 'Play until the places table appears', subtitle: SUBTITLE });
      await reveal({ demo, page }, 'apis.guru/gov.bc.ca:geocoder');
      await playTo({ demo, page }, 67);
      await visible(page, '[data-testid="artifact-places"]');
      await hasText(page, '[data-testid="script-s5-output"]', '8 attractions within 3 km');
      await demo.sleep({ ms: 1_000 });
    },
  },
  {
    name: 'Make the teaser',
    narration: 'The teaser comes from the space’s own video generator, at two cents a second.',
    run: async ({ demo, page }) => {
      await demo.caption({ value: 'Play until the teaser clip appears', subtitle: SUBTITLE });
      await playTo({ demo, page }, 73, { clear: false });
      await reveal({ demo, page }, 'org.dxos.service.studio.videoGenerator#pruna/p-video');
      await playTo({ demo, page }, 78);
      await visible(page, '[data-testid="artifact-teaser"]');
      await hasText(page, '[data-testid="service-org.dxos.service.studio.videoGenerator#pruna/p-video"]', '$0.06');
      await demo.sleep({ ms: 1_000 });
    },
  },
  {
    name: 'Read the itinerary and the spend',
    narration: 'The itinerary lands.',
    run: async ({ demo, page }) => {
      await demo.caption({ value: 'Play to the end of the session', subtitle: SUBTITLE });
      await playTo({ demo, page }, 80);
      await visible(page, '[data-testid="artifact-itinerary"]');
      await hasText(page, '[data-testid="budget"]', '$0.06 of $2.00');
      await demo.sleep({ ms: 1_000 });
    },
  },
  {
    name: 'Six services, four registries, $0.06 of $2.00',
    narration:
      'The agent was written against none of these services: it found all six through one ServiceBroker, across four plugin registries, within budget.',
    run: async ({ demo }) => {
      // A caption with a hold keeps its still frames through the trim; at the top it leaves the cards and the budget clear.
      await demo.caption({
        value: 'Six services, four registries, $0.06 of $2.00',
        subtitle: 'found at run time through one ServiceBroker',
        position: 'top',
        hold: 10_000,
      });
    },
  },
];
