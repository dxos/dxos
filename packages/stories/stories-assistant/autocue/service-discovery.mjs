//
// Copyright 2026 DXOS.org
//

/**
 * Composer's assistant plans a weekend in Victoria, BC with a $2 budget, from services it was never written against.
 * Each program it writes finds what it calls through one ServiceBroker, which searches the registries that plugins
 * contribute: APIs.guru, the MCP Registry, the Apify Store and the Composer Plugin Registry. Every program runs in the
 * real code-mode sandbox against the real services; only the model's words and programs are scripted. Scripts stack up
 * in the middle with a pill for each service call, the services they touched sit below with their calls and cost, and
 * the forecast, the attractions and the teaser land on the right. The cheapest Google Maps scraper on the Apify Store
 * really runs, capped at 10 places, and Cloudflare's P-Video really makes the 3-second teaser; the budget strip shows
 * what both cost.
 *
 * @title Service discovery
 * @mdl packages/stories/stories-services/SPEC.mdl test QA-1
 * @app storybook via `DX_STORIES=stories/stories-assistant VITE_DX_DISABLE_ANIMATIONS=true moon run storybook-react:serve`,
 *   started with `VITE_APIFY_TOKEN` and `VITE_CLOUDFLARE_API_TOKEN` in its environment for the real run and teaser
 *   (without them both calls fail, and say why), story `stories-stories-assistant-services-servicediscovery--scripted`
 *   in isolation mode, driver `--ready 'text=Plan a weekend in Victoria' --settle 800 --action-timeout 30000` (a cold
 *   preview takes longer than the default 5 s to load, and the boot is cut only after a load that succeeds)
 */

const SUBTITLE = 'from stories-services/SPEC.mdl QA-1';

/** The session runs on its own, so a step waits for what its expectation names rather than driving it. */
const SESSION_TIMEOUT = 120_000;

const visible = (page, selector, timeout = SESSION_TIMEOUT) =>
  page.locator(selector).first().waitFor({ state: 'visible', timeout });

/** The script that makes the teaser: the fifth, or the sixth when a failed scraper run needs a free fallback. */
let teaserScript = 5;

const script = (index, status) => `[data-testid="script-${index}"][data-status="${status}"]`;

/** The call pill under script `index` for `method`, once it has answered or failed. */
const call = (index, method) =>
  `[data-testid="script-${index}-calls"] [data-testid="call"]:not([data-status="pending"]):has-text("${method}")`;

/**
 * Plays a wait on a running script faster, since only the model's pause, a spinner and the run's timer move while it
 * runs; the trimmer shows the factor while it plays.
 */
const fastForward = async (demo, wait, factor = 2) => {
  await demo.speed({ factor });
  try {
    await wait();
  } finally {
    await demo.speed({ factor: 1 });
  }
};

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
      teaserScript = 5;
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
      await fastForward(demo, () => visible(page, script(1, 'done')));
      await visible(page, call(1, 'getAddresses'));
      await hasText(page, '[data-testid="script-1-output"]', 'is at 48.');
      await reveal({ demo, page }, '[data-testid="service-apis.guru/gov.bc.ca:geocoder"]');
    },
  },
  {
    name: 'Find the weather across registries',
    run: async ({ demo, page }) => {
      await demo.caption({ value: 'Wait for the forecast', subtitle: SUBTITLE });
      await fastForward(demo, () => visible(page, script(2, 'done')));
      await visible(page, call(2, 'dailyForecast'));
      await visible(page, '[data-testid="artifacts"] >> text=Forecast');
      await demo.sleep({ ms: 1_000 });
      await reveal({ demo, page }, '[data-testid^="service-registry.modelcontextprotocol.io/"]');
    },
  },
  {
    name: 'Look up holidays and the CAD rate',
    run: async ({ demo, page }) => {
      await demo.caption({ value: 'Wait for the third script to finish', subtitle: SUBTITLE });
      await fastForward(demo, () => visible(page, script(3, 'done')));
      await visible(page, call(3, 'province'));
      await visible(page, call(3, 'getLatest'));
      await hasText(page, '[data-testid="script-3-output"]', 'CAD on');
      await demo.sleep({ ms: 1_000 });
    },
  },
  {
    name: 'Run the cheapest Apify scraper for ten attractions',
    run: async ({ demo, page }) => {
      await demo.caption({ value: 'Wait for the Apify run', subtitle: SUBTITLE });
      await fastForward(demo, () => visible(page, script(4, 'done')));
      await visible(page, call(4, 'run'));
      const status = await page.locator(call(4, 'run')).first().getAttribute('data-status');
      if (status === 'ok') {
        await hasText(page, '[data-testid="script-4-output"]', 'places for $');
        await visible(page, '[data-testid="artifacts"] >> text=Attractions');
      } else {
        // Without a token the run fails before it is sent, and the free BC geocoder stands in.
        teaserScript = 6;
        await hasText(page, '[data-testid="script-4-output"]', 'run failed');
        await fastForward(demo, () => visible(page, script(5, 'done')));
        await visible(page, '[data-testid="artifacts"] >> text=Places nearby');
      }
      await reveal({ demo, page }, '[data-testid^="service-apify.com/"]');
      await demo.sleep({ ms: 3_000 });
    },
  },
  {
    name: 'Make the teaser, or show why not',
    run: async ({ demo, page }) => {
      await demo.caption({ value: 'Wait for the teaser', subtitle: SUBTITLE });
      // The generator holds the call open while it renders; nothing on screen changes but the spinner.
      await fastForward(demo, () => visible(page, script(teaserScript, 'done')), 4);
      await visible(page, call(teaserScript, 'generate'));
      // The caption sits over the lower cards, where the generator's cost appears.
      await demo.clearCaption({});
      await reveal({ demo, page }, '[data-testid^="service-org.dxos.service.studio.videoGenerator"]');
      const status = await page.locator(call(teaserScript, 'generate')).first().getAttribute('data-status');
      if (status === 'ok') {
        await visible(page, '[data-testid="artifacts"] video', 10_000);
        await page.waitForFunction(
          () => {
            const video = document.querySelector('[data-testid="artifacts"] video');
            return video instanceof HTMLVideoElement && video.currentTime > 0.5 && !video.paused;
          },
          undefined,
          { timeout: 30_000 },
        );
        // Long enough to watch the clip loop once or twice.
        await demo.sleep({ ms: 6_000 });
      } else {
        await hasText(page, `[data-testid="script-${teaserScript}-output"]`, 'generate failed');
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
        // Mid-page, so the registry bar above and the spend below stay in view.
        position: 'middle',
        hold: 10_000,
      });
    },
  },
];
