//
// Copyright 2026 DXOS.org
//

/**
 * The screen Lucía shares in the four-person meeting: the Alien Labs template's "Cache hit rate, last 60 days" sheet,
 * whose chart she opens and runs the pointer along.
 *
 * @app composer-app dev build (plugin-debug's Alien Labs template on), via
 *   `DX_ENVIRONMENT=dev DX_PWA=false VITE_DX_DISABLE_ANIMATIONS=true moon run composer-app:serve -- --port 4173`
 *
 * Recorded without the action feed or captions, since it plays inside a call tile as a screenshare:
 *
 *   node .agents/skills/autocue/scripts/driver.mjs --url http://localhost:4173 --out temp/meeting/screenshare \
 *     --theme light --captions off --overlay off --width 1600 --height 1000
 *
 * Trim it, then hand the result to `conversation.mjs` as `--screenshare lucia=<demo.webm>`.
 */

const TEMPLATE = 'Alien Labs';
const SHEET = 'Cache hit rate, last 60 days';
/** An entry in the Alien Labs Home's Recent list. */
const HOME_ENTRY = 'Okapi incident timeline';
/** Contributes the Alien Labs space template. */
const DEBUG = 'org.dxos.plugin.debug';
const SHEETS = 'org.dxos.plugin.sheet';
const PLUGINS = [DEBUG, SHEETS];
const PLANK = '[data-testid="deck.plank"]';
const COMPANION = '[data-testid="deck.companion"]';

/** A beat for the viewer after a visible change. */
const BEAT = 1_500;

const appears = (locator, timeout) =>
  locator.waitFor({ state: 'visible', timeout }).then(
    () => true,
    () => false,
  );

export const steps = [
  {
    name: 'Prep (off camera): the Alien Labs space, with its cache hit rate sheet open',
    setup: true,
    run: async ({ demo, page }) => {
      const notice = page.locator(
        '[data-testid="org.dxos.plugin.observability.notice"] button:not(:has-text("Settings"))',
      );
      if (await appears(notice.first(), 8_000)) {
        await notice
          .first()
          .click({ timeout: 10_000 })
          .catch(() => {});
      }
      await page.evaluate((ids) => composer.invoke('org.dxos.operation.registry.enablePlugins', { ids }), PLUGINS);
      await page.waitForFunction(
        (ids) => composer.plugins().filter((plugin) => ids.includes(plugin.id) && plugin.enabled).length === ids.length,
        PLUGINS,
        { timeout: 60_000, polling: 500 },
      );

      await page.keyboard.press('Escape');
      await demo.click({ selector: '[data-testid="spacePlugin.addSpace"]', hud: false });
      await demo.click({ selector: 'role=menuitem[name="Create space"]', hud: false });
      await demo.click({
        selector: `[data-testid="create-space-dialog"] [role="option"]:has-text("${TEMPLATE}")`,
        hud: false,
      });
      await page
        .locator('[data-testid="create-space-dialog"] button:has-text("Create"):not([disabled])')
        .waitFor({ timeout: 30_000 });
      await demo.click({ selector: '[data-testid="create-space-dialog"] button:has-text("Create")', hud: false });
      // The template ends by opening the space's Home, after its last partial has made the sheet; a sheet opened
      // before then would be replaced. The Home's Recent list shows this entry once it is open.
      await page.locator(`${PLANK} :text-is("${HOME_ENTRY}")`).first().waitFor({ timeout: 180_000 });
      const [spaceId, sheetId] = await page.evaluate(
        async ([template, name]) => {
          const space = dxos.client.spaces
            .get()
            .filter((space) => {
              try {
                return space.properties?.name === template;
              } catch {
                return false;
              }
            })
            .at(-1);
          const objects = await space.db.query(dxos.Filter.everything()).run();
          return [space.id, objects.find((object) => object.name === name)?.id];
        },
        [TEMPLATE, SHEET],
      );
      if (!sheetId) {
        throw new Error(`no sheet named "${SHEET}"`);
      }
      await page.evaluate(
        ([spaceId, sheetId]) =>
          composer.invoke('org.dxos.operation.appToolkit.open', {
            subject: [`root/${spaceId}/system/database/org.dxos.type.sheet/${sheetId}`],
          }),
        [spaceId, sheetId],
      );
      await page.locator(`${PLANK} [data-testid="grid.0.0"]`).waitFor({ timeout: 30_000 });
      // The shared screen is about the sheet, so the navigation sidebar goes.
      await page.locator('button[data-type="action"][data-object-id$="updateSidebar.nav"]').first().click();
      await page.waitForTimeout(BEAT);
      await demo.cut();
    },
  },
  {
    name: 'Open the chart and run along it',
    run: async ({ demo, page }) => {
      await page.waitForTimeout(BEAT * 2);
      await demo.click({ selector: '[data-testid="deck.companion.tab.charts"]', label: 'Charts' });
      await page.waitForTimeout(BEAT * 2);
      // The pointer runs along the chart, so its tooltip reads out the days. Observable Plot marks its SVG with a
      // `plot-` class, which sets it apart from the companion's icons.
      const plot = page.locator(`${COMPANION} svg[class^="plot-"]`).first();
      await plot.waitFor({ state: 'visible', timeout: 15_000 });
      const chart = await plot.boundingBox();
      if (chart) {
        const y = chart.y + chart.height / 2;
        for (let step = 1; step <= 20; step++) {
          await page.mouse.move(chart.x + (chart.width * step) / 21, y, { steps: 8 });
          await page.waitForTimeout(250);
        }
      }
      await page.mouse.move(300, 600);
      await page.waitForTimeout(BEAT * 2);
    },
  },
];
