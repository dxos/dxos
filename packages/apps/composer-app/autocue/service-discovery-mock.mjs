//
// Copyright 2026 DXOS.org
//

/**
 * The service-discovery demo in Composer with nothing billed: a scripted model in code mode plans a weekend in
 * Victoria, BC against mock registries and a mock video model, and the flow ends on what it made. The app runs with
 * `?model=scripted:service-discovery`, which swaps the assistant's model for the script in
 * `src/demo/service-discovery/model.ts` and adds the app-local `ServiceDiscoveryDemoPlugin`: Apify, APIs.guru and MCP
 * registries answering canned data, and a video model returning a clip rendered locally. Every program still runs
 * through the real `eval` tool, service broker and operations, and each listing states a price, so the broker's meter
 * writes priced `Trace.ServiceCall`s and the cost badges, run totals and budget strip show what a live run would. The
 * agent saves the clip as a Composer File and writes the plan as a Markdown document; the flow opens both.
 *
 * @title Service discovery in Composer (mocked)
 * @mdl packages/plugins/plugin-registry/PLUGIN.mdl test QA-1
 * @app composer-app via `DX_PWA=false VITE_DX_DISABLE_ANIMATIONS=true moon run composer-app:serve -- --port 4173`,
 *   driver `--url 'http://localhost:4173/?model=scripted:service-discovery' --action-timeout 15000
 *   --ready-timeout 180000 --capture x11 --scale 1 --fps 60 --width 1920 --height 1080`, trimmed with `--fps 60`, a
 *   fresh profile, and no tokens in its environment: nothing it calls leaves the page
 */

const SUBTITLE = 'Scripted model, mock services — nothing billed';

/** What the demo's agent may spend. */
const BUDGET_USD = '2';

const PROMPT =
  'Plan a weekend in Victoria, BC for me. Find what you need through the service broker, spend under $2, ' +
  'and save a 3-second teaser clip and the plan in this space.';

/** The mock plugin, and budgets; the real registries and video models are off, since the mocks take their ids. */
const ENABLE = ['org.dxos.plugin.serviceDiscoveryDemo', 'org.dxos.plugin.budget'];
const DISABLE = [
  'org.dxos.plugin.apify',
  'org.dxos.plugin.apisGuru',
  'org.dxos.plugin.modelcontextprotocol',
  'org.dxos.plugin.cloudflareAi',
];

const PLAN = 'Weekend in Victoria, BC';
const CLIP = 'victoria-teaser.mp4';
const CHAT = 'Victoria trip planning';

const PLANK = '[data-testid="deck.plank"]';
const PROMPT_EDITOR = '[data-testid="assistant.prompt"] .cm-content';
const ACTIVITY = '[data-testid="assistant.chat-activity"]';
const SEARCH = 'input[placeholder="Search every registry…"]';
const VIEWPORT = '[data-testid="feed.viewport"]';
const REGISTRIES = '[data-testid="deck.companion"] [data-testid="services.registries"]';

const BEAT = 1_200;

const visible = (page, selector, timeout = 30_000) =>
  page.locator(selector).first().waitFor({ state: 'visible', timeout });

/** Resolves once the chat's activity line has been empty for `quiet` ms. */
const agentIdle = async (page, { quiet = 4_000, timeout = 180_000 } = {}) => {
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
    await page.waitForTimeout(250);
  }
  throw new Error('The agent was still working after the timeout.');
};

const typeSlowly = async (page, text, delay = 25) => {
  for (const char of text) {
    await page.keyboard.type(char);
    await page.waitForTimeout(delay);
  }
};

/** Opens an object of the space by its name, through the navtree, unfolding the Collections branch first. */
const openInTree = async (demo, page, name, label) => {
  const item = `[role=treeitem]:has-text("${name}")`;
  const folded = page.locator('[role=treeitem][aria-expanded="false"]:has-text("Collections")').first();
  if (await folded.isVisible().catch(() => false)) {
    await demo.click({
      selector: '[role=treeitem][aria-expanded="false"]:has-text("Collections") >> nth=0',
      hud: false,
    });
  }
  await visible(page, item, 30_000);
  await demo.click({ selector: `${item} >> nth=0`, label });
};

export const steps = [
  {
    name: 'Prep (off camera): enable the mock services, turn on code mode',
    setup: true,
    run: async ({ demo, page }) => {
      await page.evaluate(
        async ({ enable, disable }) => {
          await composer.invoke('org.dxos.operation.registry.enablePlugins', { ids: enable });
          await composer.invoke('org.dxos.operation.registry.disablePlugins', { ids: disable }).catch(() => {});
        },
        { enable: ENABLE, disable: DISABLE },
      );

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

      // An unflattened deck shows planks side by side, which the last step needs for the clip beside the chat.
      await demo.click({ selector: '[role=treeitem]:has-text("Layout") >> nth=0', hud: false });
      await visible(page, 'text=Flatten deck');
      await page.evaluate(() => {
        const toggle = [...document.querySelectorAll('[role=switch]')].find((element) =>
          (element.closest('[class]')?.parentElement?.textContent ?? '').startsWith('Flatten deck'),
        );
        if (toggle && toggle.checked) {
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
      // The preparation is not part of the demo.
      await demo.cut();
    },
  },
  {
    name: 'Open the Services page: the recommended services, and every registry the space reaches in its companion',
    run: async ({ demo, page }) => {
      await demo.title({ value: 'Service discovery in Composer (mocked)', subtitle: SUBTITLE, hold: 3_000 });
      await demo.caption({
        value: 'Space settings → Services: recommended services agents can call (mocks here)',
        subtitle: SUBTITLE,
      });
      await demo.click({ text: 'Services', exact: true, label: 'Services' });
      await visible(page, '[data-testid="services.tab.recommended"][data-state="on"]');
      await visible(page, '[data-testid="services.result.apify.com/compass/crawler-google-places"]');
      await page.waitForTimeout(BEAT);
      // The registries live in the page's companion; open it unless a companion is already showing.
      if (
        !(await page
          .locator(REGISTRIES)
          .first()
          .isVisible()
          .catch(() => false))
      ) {
        await demo.click({ selector: `${PLANK} [data-testid="plankHeading.companion"] >> nth=0`, label: 'Registries' });
      }
      await demo.caption({ value: 'The Registries companion: every source a search reaches', subtitle: SUBTITLE });
      await visible(
        page,
        `${REGISTRIES} [data-testid="services.registry.apify.com"] [data-testid="services.registry.count"]`,
      );
      await visible(
        page,
        `${REGISTRIES} [data-testid="services.registry.apis.guru"] [data-testid="services.registry.count"]`,
      );
      await page.waitForTimeout(BEAT * 2);
    },
  },
  {
    name: 'Search every registry for google maps and open the scraper listing',
    run: async ({ demo, page }) => {
      await demo.caption({ value: 'One search across every registry and the app itself', subtitle: SUBTITLE });
      await demo.click({ selector: SEARCH, label: 'Search' });
      await typeSlowly(page, 'google maps', 70);
      // Typing moves the page to its All tab, where the search reaches every registry.
      await visible(page, '[data-testid="services.tab.all"][data-state="on"]');
      const scraper = '[data-testid="services.result.apify.com/compass/crawler-google-places"]';
      await visible(page, scraper);
      await page.waitForTimeout(BEAT);
      await demo.caption({ value: 'Each listing states its methods and its price', subtitle: SUBTITLE });
      await demo.click({ selector: scraper, label: 'Google Maps Scraper' });
      await page.waitForTimeout(BEAT * 2);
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
      await page.waitForTimeout(BEAT);
    },
  },
  {
    name: 'Ask the assistant to plan a weekend in Victoria',
    run: async ({ demo, page }) => {
      await demo.caption({
        value: 'A scripted model in code mode finds each service via the broker',
        subtitle: SUBTITLE,
      });
      await demo.click({ selector: `${PROMPT_EDITOR} >> nth=0`, label: 'Prompt' });
      await typeSlowly(page, PROMPT, 12);
      await page.waitForTimeout(BEAT / 2);
      await page.keyboard.press('Enter');
      await visible(page, ACTIVITY, 60_000);
    },
  },
  {
    name: 'Wait while it scrapes, makes the teaser and writes the plan',
    run: async ({ demo, page }) => {
      await demo.caption({
        value: 'A mock scraper and a mock video model, each at its listed price',
        subtitle: SUBTITLE,
        position: 'top',
      });
      // The scripted model pauses between turns, which reads as dead air at full speed.
      await demo.speed({ factor: 4 });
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
    name: 'Scroll the run: the programs it wrote and what each call cost',
    run: async ({ demo, page }) => {
      await demo.caption({
        value: 'Each tool row: a program, the services it called, what they cost',
        subtitle: SUBTITLE,
        position: 'top',
      });
      await page.evaluate((selector) => {
        [...document.querySelectorAll(selector)].pop()?.scrollTo({ top: 0 });
      }, VIEWPORT);
      await page.waitForTimeout(BEAT);
      // Stepped scrolling reads as a pan, where one smooth jump would skip past the rows.
      for (let index = 0; index < 5; index++) {
        await page.evaluate((selector) => {
          const element = [...document.querySelectorAll(selector)].pop();
          element?.scrollBy({ top: element.clientHeight / 3, behavior: 'smooth' });
        }, VIEWPORT);
        await page.waitForTimeout(BEAT);
      }
    },
  },
  {
    name: 'Open the plan it wrote',
    run: async ({ demo, page }) => {
      await demo.caption({
        value: 'What it made: the plan, as a Markdown document in the space',
        subtitle: SUBTITLE,
        // Below the document, where it covers only the last line until it clears: at the top it would hide the title.
        position: 'bottom',
      });
      await openInTree(demo, page, PLAN, PLAN);
      // The table widget renders each cell's text in a hidden sizer beside the visible cell, so wait for it attached.
      await page.locator(`${PLANK} :text("Butchart Gardens")`).first().waitFor({ state: 'attached', timeout: 30_000 });
      await page.waitForTimeout(BEAT * 2);
      await demo.clearCaption();
      await page.waitForTimeout(BEAT * 2);
    },
  },
  {
    name: 'Open the teaser it saved as a file and play it',
    run: async ({ demo, page }) => {
      await demo.caption({
        value: 'And the teaser, saved as a File (a locally rendered mock clip)',
        subtitle: SUBTITLE,
        position: 'bottom',
      });
      await openInTree(demo, page, CLIP, CLIP);
      await visible(page, `${PLANK} video`, 30_000);
      await page.waitForTimeout(BEAT * 2);
      // Off the player's controls before the next step.
      await demo.clearCaption();
      await page.waitForTimeout(BEAT);
    },
  },
  {
    name: 'Play the teaser beside the chat, with what the run cost',
    run: async ({ demo, page }) => {
      await demo.caption({
        value: 'The clip beside the chat that made it: $0.14 of the $2 budget',
        subtitle: SUBTITLE,
        position: 'top',
      });
      await openInTree(demo, page, CHAT, 'Chat');
      await visible(page, '[data-testid="budget.strip"]');
      // Shift-click adds a plank beside the open one, where a plain click would replace it.
      await page.keyboard.down('Shift');
      try {
        await openInTree(demo, page, CLIP, `⇧ ${CLIP}`);
      } finally {
        await page.keyboard.up('Shift');
      }
      await page.locator(`${PLANK} video`).first().waitFor({ state: 'attached', timeout: 30_000 });
      await page.waitForFunction((selector) => document.querySelectorAll(selector).length >= 2, PLANK, {
        timeout: 30_000,
      });
      // Two planks of the default width fit beside each other only without the navigation sidebar.
      await demo.click({ selector: 'button:has-text("Close sidebar") >> nth=0', label: 'Close sidebar' });
      await page.waitForTimeout(BEAT);
      await page.evaluate(async (selector) => {
        const video = [...document.querySelectorAll(selector)].pop();
        if (video) {
          video.muted = true;
          video.loop = true;
          await video.play().catch(() => {});
        }
      }, `${PLANK} video`);
      await page.waitForTimeout(BEAT * 3);
      // The closing shot is the two planks themselves, which a caption would partly cover.
      await demo.clearCaption();
      await page.waitForTimeout(BEAT * 4);
    },
  },
];
