//
// Copyright 2026 DXOS.org
//

/**
 * The service-discovery demo in Composer itself: the space's Services page lists the registries its agents reach
 * (Apify, APIs.guru, the MCP Registry and the Composer Plugin Registry) and searches them, then the assistant, on a real
 * model in code mode with a $2 budget on the chat, plans a weekend in Victoria, BC from services it was never written
 * against. It finds a Google Maps scraper on the Apify Store through the service broker and runs it, makes a
 * 3-second teaser with a Cloudflare video model. Every broker call writes a priced `Trace.ServiceCall` to the space's
 * trace, so each tool row that made a paid call shows what it cost, a run of several calls shows their total in its
 * header, and the budget strip by the prompt shows what the chat spent against its $2.
 *
 * @title Service discovery in Composer
 * @mdl packages/plugins/plugin-registry/PLUGIN.mdl test QA-1
 * @app composer-app via `DX_PWA=false VITE_DX_DISABLE_ANIMATIONS=true moon run composer-app:serve -- --port 4173`,
 *   driver started with `APIFY_TOKEN` (`op read op://eng-dev/com.apify/credential`) and `CLOUDFLARE_API_TOKEN` in its
 *   environment, which the setup step stores in the space as access tokens off camera; driver
 *   `--action-timeout 15000 --ready-timeout 180000` (a cold dev server takes minutes to serve the first load)
 */

const SUBTITLE = 'from plugin-registry/PLUGIN.mdl QA-1';

/** What the demo's agent may spend. */
const BUDGET_USD = '2';

/**
 * The request, as the storybook demo makes it, with the scraper named and capped so a take stays cents: a scraper the
 * model picks for itself can bill dimes per run whatever its listed price.
 */
const PROMPT =
  'Plan a weekend in Victoria, BC for me. Find what you need through the service broker, spend under $2, ' +
  'and make a 3-second teaser clip if one fits the budget. For places, run the Apify actor ' +
  'compass/crawler-google-places exactly once, capped at 10 places.';

/** Plugins off by default that the demo needs: the three registries, the video models, and budgets. */
const PLUGINS = [
  'org.dxos.plugin.apify',
  'org.dxos.plugin.apisGuru',
  'org.dxos.plugin.modelcontextprotocol',
  'org.dxos.plugin.cloudflareAi',
  'org.dxos.plugin.budget',
];

const PLANK = '[data-testid="deck.plank"]';
const PROMPT_EDITOR = '[data-testid="assistant.prompt"] .cm-content';
const ACTIVITY = '[data-testid="assistant.chat-activity"]';
const SEARCH = 'input[placeholder="Search every registry…"]';

const BEAT = 1_200;

const visible = (page, selector, timeout = 30_000) =>
  page.locator(selector).first().waitFor({ state: 'visible', timeout });

/** Resolves once the chat's activity line has been empty for `quiet` ms. */
const agentIdle = async (page, { quiet = 10_000, timeout = 900_000 } = {}) => {
  const deadline = Date.now() + timeout;
  let since = Date.now();
  while (Date.now() < deadline) {
    const busy = await page.evaluate(
      (selector) => (document.querySelector(selector)?.textContent?.trim() ?? '') !== '',
      ACTIVITY,
    );
    if (busy) {
      since = Date.now();
    } else if (Date.now() - since >= quiet) {
      return;
    }
    await page.waitForTimeout(500);
  }
  throw new Error('The agent was still working after the timeout.');
};

const typeSlowly = async (page, text, delay = 25) => {
  for (const char of text) {
    await page.keyboard.type(char);
    await page.waitForTimeout(delay);
  }
};

export const steps = [
  {
    name: 'Prep (off camera): enable the plugins, store the tokens, turn on code mode',
    setup: true,
    run: async ({ demo, page }) => {
      // The tokens go from the driver's environment straight into the page, never through a caption, log or field.
      const stored = await page.evaluate(
        async ({ plugins, apify, cloudflare }) => {
          await composer.invoke('org.dxos.operation.registry.enablePlugins', { ids: plugins });
          const space = window.__DXOS__.client.spaces
            .get()
            .find((candidate) => candidate.properties?.name === 'My Space');
          const accessToken = 'org.dxos.type.accessToken';
          // A token is labelled by its account, which is set to its source, so a rerun on the same profile adds none.
          const { results } = await composer.invoke(
            'org.dxos.operation.space.queryObjects',
            { typename: accessToken },
            { spaceId: space.id },
          );
          const labels = new Set(results.map((result) => result.label));
          for (const [source, token] of [
            ['apify.com', apify],
            ['cloudflare.com', cloudflare],
          ]) {
            if (token && !labels.has(source)) {
              await composer.invoke(
                'org.dxos.operation.space.addObject',
                { object: { '@type': accessToken, source, 'account': source, token } },
                { spaceId: space.id },
              );
            }
          }
          return Boolean(apify) && Boolean(cloudflare);
        },
        { plugins: PLUGINS, apify: process.env.APIFY_TOKEN, cloudflare: process.env.CLOUDFLARE_API_TOKEN },
      );
      if (!stored) {
        throw new Error('Start the driver with APIFY_TOKEN and CLOUDFLARE_API_TOKEN in its environment.');
      }

      const notice = page.locator(
        '[data-testid="org.dxos.plugin.observability.notice"] button:not(:has-text("Settings"))',
      );
      if (
        await notice
          .first()
          .isVisible()
          .catch(() => false)
      ) {
        await notice.first().click();
      }

      // Code mode is what lets the model write programs against the service broker.
      await demo.click({ selector: '[data-testid="treeView.appSettings"]', hud: false });
      await visible(page, 'text=Code mode (experimental)');
      await page.evaluate(() => {
        const toggle = [...document.querySelectorAll('[role=switch]')].find((element) =>
          (element.closest('[class]')?.parentElement?.textContent ?? '').startsWith('Code mode'),
        );
        if (toggle && !toggle.checked) {
          toggle.click();
        }
      });

      await demo.click({ selector: '[data-testid="spacePlugin.space"] >> nth=0', hud: false });
      await demo.click({ selector: '[data-testid="spacePlugin.spaceHome"]', hud: false });
      await visible(page, `${PLANK}[data-attendable-id$="/home"]`);
      const close = page.locator('role=button[name="Close companion"]').first();
      if (await close.isVisible().catch(() => false)) {
        await close.click();
      }
      // A fresh profile starts with the space's Settings branch folded, which hides the Services page.
      const settings = page.locator('[role=treeitem][aria-expanded="false"]:has([data-testid="spacePlugin.settings"])');
      if (await settings.isVisible().catch(() => false)) {
        await settings.first().locator('[data-testid="spacePlugin.settings"]').click();
      }
      await visible(page, 'text=Services');
    },
  },
  {
    name: 'Open the Services page: every registry the space reaches, with its size',
    run: async ({ demo, page }) => {
      await demo.title({
        value: 'Service discovery in Composer',
        subtitle: 'A weekend in Victoria, BC for under $2',
        hold: 3_000,
      });
      await demo.caption({
        value: "Space settings → Services: the registries this space's agents reach",
        subtitle: SUBTITLE,
      });
      await demo.click({ text: 'Services', exact: true, label: 'Services' });
      await visible(
        page,
        '[data-testid="services.registry.apify.com"] [data-testid="services.registry.count"]',
        60_000,
      );
      await visible(
        page,
        '[data-testid="services.registry.apis.guru"] [data-testid="services.registry.count"]',
        60_000,
      );
      await page.waitForTimeout(BEAT * 2);
    },
  },
  {
    name: 'Search every registry for google maps and open the Apify scraper',
    run: async ({ demo, page }) => {
      await demo.caption({
        value: 'One search across Apify, APIs.guru, the MCP Registry and the app itself',
        subtitle: SUBTITLE,
      });
      await demo.click({ selector: SEARCH, label: 'Search' });
      await typeSlowly(page, 'google maps', 70);
      const scraper = '[data-testid="services.result.apify.com/compass/crawler-google-places"]';
      await visible(page, scraper, 60_000);
      await page.waitForTimeout(BEAT * 2);
      await demo.caption({
        value: 'Each listing states its methods, its price and whether the space holds its token',
        subtitle: SUBTITLE,
      });
      await demo.click({ selector: scraper, label: 'Google Maps Scraper' });
      await visible(page, '[data-testid="services.detail.credential"][data-state="present"]');
      await page.waitForTimeout(BEAT * 3);
    },
  },
  {
    name: 'Give the chat a $2 budget',
    run: async ({ demo, page }) => {
      await demo.caption({ value: 'Back on Home, put a $2 budget on the chat', subtitle: SUBTITLE, position: 'top' });
      await demo.click({ selector: '[data-testid="spacePlugin.spaceHome"]', label: 'Home' });
      await visible(page, '[data-testid="budget.strip"]');
      await demo.click({ text: 'Set budget', exact: true, label: 'Set budget' });
      await demo.click({
        selector: '[data-testid="budget.editor.limit"] input, input[data-testid="budget.editor.limit"]',
        hud: false,
      });
      await typeSlowly(page, BUDGET_USD, 120);
      await demo.click({ selector: '[data-testid="budget.editor.save"]', label: 'Save' });
      await page.waitForTimeout(BEAT * 2);
    },
  },
  {
    name: 'Ask the assistant to plan a weekend in Victoria',
    run: async ({ demo, page }) => {
      await demo.caption({
        value: 'A real model in code mode, finding every service it calls through the broker',
        subtitle: SUBTITLE,
      });
      await demo.click({ selector: `${PROMPT_EDITOR} >> nth=0`, label: 'Prompt' });
      await typeSlowly(page, PROMPT, 18);
      await page.waitForTimeout(BEAT);
      await page.keyboard.press('Enter');
      await visible(page, ACTIVITY, 60_000);
    },
  },
  {
    name: 'Wait while it discovers, scrapes and makes the teaser',
    run: async ({ demo, page }) => {
      await demo.caption({
        value: 'It searches the registries, runs the Apify scraper and makes a teaser on Cloudflare',
        subtitle: SUBTITLE,
        position: 'top',
      });
      await demo.speed({ factor: 8 });
      try {
        await agentIdle(page);
      } finally {
        await demo.speed({ factor: 1 });
      }
      // A paid call's cost reaches its row once the trace feed is indexed, a few seconds after the call.
      await visible(page, '[data-testid="budget.cost-badge"]', 60_000);
    },
  },
  {
    name: 'Scroll the run: the programs it wrote and what it said between them',
    run: async ({ demo, page }) => {
      await demo.caption({
        value: 'Each tool row is a program that called a service through the broker, with what the call cost',
        subtitle: SUBTITLE,
        position: 'top',
      });
      const viewport = '[data-testid="feed.viewport"]';
      await page.evaluate((selector) => {
        const element = [...document.querySelectorAll(selector)].pop();
        element?.scrollTo({ top: 0 });
      }, viewport);
      await page.waitForTimeout(BEAT * 2);
      // Stepped scrolling reads as a pan, where one smooth jump would skip past the rows.
      for (let index = 0; index < 12; index++) {
        await page.evaluate((selector) => {
          const element = [...document.querySelectorAll(selector)].pop();
          element?.scrollBy({ top: element.clientHeight / 3, behavior: 'smooth' });
        }, viewport);
        await page.waitForTimeout(BEAT);
      }
    },
  },
  {
    name: 'Hold the plan',
    run: async ({ demo, page }) => {
      await demo.caption({
        value: 'Places scraped live from Google Maps and a teaser clip; the strip shows what they cost against $2',
        subtitle: SUBTITLE,
        position: 'top',
      });
      await page.evaluate(() => {
        const viewport = [...document.querySelectorAll('[data-testid="feed.viewport"]')].pop();
        viewport?.scrollTo({ top: viewport.scrollHeight, behavior: 'smooth' });
      });
      await page.waitForTimeout(10_000);
    },
  },
];
