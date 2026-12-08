//
// Copyright 2026 DXOS.org
//

/**
 * Composer's assistant plans a weekend in Victoria, BC with a $2 budget, from services it was never written against.
 * Each program it writes finds what it calls through one ServiceBroker, which searches the registries that plugins
 * contribute: APIs.guru, the MCP Registry, the Apify Store and the Composer Plugin Registry. Every program runs in the
 * real code-mode sandbox against the real services; only the model's words and programs are scripted. Scripts stack up
 * in the middle with a pill for each service call, the services they touched sit below with their calls and cost, and
 * the forecast, the places and the teaser land on the right. An Apify scraper chosen by price is refused for want of a
 * token and costs nothing, and a free source takes its place.
 *
 * @title Service discovery
 * @mdl packages/stories/stories-services/SPEC.mdl test QA-1
 * @app storybook via `DX_STORIES=stories/stories-assistant VITE_DX_DISABLE_ANIMATIONS=true moon run storybook-react:serve`
 *   (`VITE_CLOUDFLARE_API_TOKEN` set for a real teaser), story `stories-stories-assistant-services-servicediscovery--scripted`
 *   in isolation mode, driver `--ready '[data-testid="registry-count"]' --settle 500`
 */

const SUBTITLE = 'from stories-services/SPEC.mdl QA-1';

/** The session runs on its own, so a step waits for what its expectation names rather than driving it. */
const SESSION_TIMEOUT = 120_000;

const visible = (page, selector, timeout = SESSION_TIMEOUT) =>
  page.locator(selector).first().waitFor({ state: 'visible', timeout });

const script = (index, status) => `[data-testid="script-${index}"][data-status="${status}"]`;

/** The call pill under script `index` for `method`, once it has answered or failed. */
const call = (index, method) =>
  `[data-testid="script-${index}-calls"] [data-testid="call"]:not([data-status="pending"]):has-text("${method}")`;

const hasText = async (page, selector, text) => {
  const content = await page.locator(selector).first().textContent({ timeout: 5_000 });
  if (!content?.includes(text)) {
    throw new Error(`${selector} reads ${JSON.stringify(content)}, not ${JSON.stringify(text)}`);
  }
};

/** Scrolls a service's card to the top of the services panel, so its call count is on screen. */
const reveal = async ({ demo, page }, selector) => {
  await page.evaluate((selector) => {
    document.querySelector(selector)?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }, selector);
  await demo.sleep({ ms: 700 });
};

export const steps = [
  {
    name: 'See the registries',
    run: async ({ demo, page }) => {
      await demo.title({ value: 'Service discovery', subtitle: 'A weekend in Victoria, BC for under $2', hold: 3_000 });
      await demo.caption({ value: 'Open the story; the assistant starts on its own', subtitle: SUBTITLE });
      await visible(page, '[data-testid="registry-apis.guru"] [data-testid="registry-count"]');
      await visible(page, '[data-testid="registry-apify.com"] [data-testid="registry-count"]');
      await visible(page, '[data-testid="registry-composer"] [data-testid="registry-count"]');
      const mcp = page.locator(
        '[data-testid="registry-registry.modelcontextprotocol.io"] [data-testid="registry-count"]',
      );
      if ((await mcp.count()) !== 0) {
        throw new Error('The MCP Registry shows a count, but it states no size.');
      }
      await visible(page, 'text=Plan a weekend in Victoria, BC');
    },
  },
  {
    name: 'Locate Victoria',
    run: async ({ demo, page }) => {
      await demo.caption({ value: 'Wait for the first script to finish', subtitle: SUBTITLE });
      await visible(page, script(1, 'done'));
      await visible(page, call(1, 'getAddresses'));
      await hasText(page, '[data-testid="script-1-output"]', 'is at 48.');
      await reveal({ demo, page }, '[data-testid="service-apis.guru/gov.bc.ca:geocoder"]');
    },
  },
  {
    name: 'Find the weather across registries',
    run: async ({ demo, page }) => {
      await demo.caption({ value: 'Wait for the forecast', subtitle: SUBTITLE });
      await visible(page, script(2, 'done'));
      await visible(page, call(2, 'dailyForecast'));
      await visible(page, '[data-testid="artifacts"] >> text=Forecast');
      await reveal({ demo, page }, '[data-testid^="service-registry.modelcontextprotocol.io/"]');
    },
  },
  {
    name: 'Look up holidays and the CAD rate',
    run: async ({ demo, page }) => {
      await demo.caption({ value: 'Wait for the third script to finish', subtitle: SUBTITLE });
      await visible(page, script(3, 'done'));
      await visible(page, call(3, 'province'));
      await visible(page, call(3, 'getLatest'));
      await hasText(page, '[data-testid="script-3-output"]', 'CAD on');
    },
  },
  {
    name: 'Price an Apify scraper and be refused for want of a token',
    run: async ({ demo, page }) => {
      await demo.caption({ value: 'Wait for the scraper run to be refused', subtitle: SUBTITLE });
      await visible(page, script(4, 'done'));
      await visible(page, `[data-testid="script-4-calls"] [data-testid="call"][data-status="failed"]:has-text("run")`);
      await hasText(page, '[data-testid="script-4-output"]', 'Add an Apify access token');
      await reveal({ demo, page }, '[data-testid^="service-apify.com/"]');
      await hasText(page, '[data-testid="budget"]', '$0.00 of $2.00');
      await demo.sleep({ ms: 1_500 });
    },
  },
  {
    name: 'Fall back to free places',
    run: async ({ demo, page }) => {
      await demo.caption({ value: 'Wait for the places table', subtitle: SUBTITLE });
      await visible(page, script(5, 'done'));
      await visible(page, call(5, 'getOccupantsNear'));
      await visible(page, '[data-testid="artifacts"] >> text=Places nearby');
    },
  },
  {
    name: 'Make the teaser, or show why not',
    run: async ({ demo, page }) => {
      await demo.caption({ value: 'Wait for the teaser', subtitle: SUBTITLE });
      await visible(page, script(6, 'done'));
      await visible(page, call(6, 'generate'));
      await reveal({ demo, page }, '[data-testid^="service-org.dxos.service.studio.videoGenerator"]');
      const status = await page.locator(call(6, 'generate')).first().getAttribute('data-status');
      if (status === 'ok') {
        await visible(page, '[data-testid="artifacts"] video', 10_000);
      } else {
        await hasText(page, '[data-testid="script-6-output"]', 'generate failed');
        if ((await page.locator('[data-testid="artifacts"] video').count()) !== 0) {
          throw new Error('A clip appeared although the generator was refused.');
        }
      }
    },
  },
  {
    name: 'Read the answer and the spend',
    run: async ({ demo, page }) => {
      await demo.caption({ value: 'Wait for the answer', subtitle: SUBTITLE });
      await visible(page, 'text=Here is your weekend in Victoria');
      await demo.clearCaption({});
      await demo.caption({
        value: 'Found at run time through one ServiceBroker',
        subtitle: 'real services, a scripted model',
        position: 'top',
        hold: 8_000,
      });
    },
  },
];
