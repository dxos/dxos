//
// Copyright 2026 DXOS.org
//

/**
 * The results of every test run, inside Composer. A test is broken: the overview says so, and its detail names the
 * four commits that can have done it. Then the same tests by metric, where one step of a performance test turned slow,
 * and the flows of the specs, with those that no test covers.
 *
 * @title Find what broke a test
 * @mdl packages/plugins/plugin-qa/PLUGIN.mdl test QA-2
 * @app composer-app via `DX_PWA=false DX_DEV=true moon run composer-app:serve -- --port 5180`, with a space connected to a QA service that holds the seeded reports of `@dxos/qa/testing`
 */

const BEAT = 2_600;
const SUBTITLE = 'plugin-qa/PLUGIN.mdl QA-2';

const nav = (name) => `[data-testid="treeItem.heading"]:text-is("${name}")`;

const row = (name) => `[role=row]:has-text("${name}")`;

const caption = (demo, value) => demo.caption({ value, subtitle: SUBTITLE });

export const steps = [
  {
    name: 'Open the overview of the space with the connection',
    setup: true,
    run: async ({ demo, page }) => {
      const testing = page.locator(nav('Testing')).first();
      await testing.waitFor({ state: 'visible', timeout: 60_000 }).catch(() => {
        throw new Error('This profile has no space with a connection to a QA service. Add one, then run again.');
      });
      if ((await page.locator(nav('Flows')).count()) === 0) {
        const item = page.locator('[data-part=branch-control]').filter({ hasText: 'Testing' }).last();
        await item.locator('[data-part=branch-trigger]').first().click();
      }
      await page.locator(nav('Flows')).first().waitFor({ state: 'visible' });
      // The browser keeps the selectors, so an earlier take would leave the metrics on.
      await demo.click({ selector: `${nav('Tests')} >> nth=0`, hud: false });
      await demo.click({ selector: 'role=radio[name="Runs"] >> nth=0', hud: false });
      await demo.click({ selector: `${nav('Testing')} >> nth=0`, hud: false });
      await page.getByText('Broken now').first().waitFor({ state: 'visible', timeout: 30_000 });
      await page.waitForTimeout(BEAT);
    },
  },
  {
    name: 'Open “Testing” and find what is broken.',
    narration: 'The overview starts with what needs someone: what is broken, flaky, or getting worse.',
    run: async ({ demo, page }) => {
      await caption(demo, 'Testing starts with what needs someone');
      await page.waitForTimeout(2 * BEAT);
      await demo.hover({ selector: 'text="sends a reply" >> nth=0' });
      await page.waitForTimeout(BEAT);
    },
  },
  {
    name: 'Open the broken test and see which commits can have broken it.',
    narration: 'It passed in one run and failed in the next. These four commits came in between.',
    run: async ({ demo, page }) => {
      await caption(demo, 'Its detail names the commits that can have broken it');
      await demo.click({ text: 'sends a reply' });
      await page.getByText('one of these 4 commits').first().waitFor({ state: 'visible', timeout: 15_000 });
      await demo.thumbnail();
      await page.waitForTimeout(2 * BEAT);
    },
  },
  {
    name: 'Open “Tests” and show the metrics as columns.',
    narration: 'All tests are one table. Its columns are the runs, or the latest of every metric.',
    run: async ({ demo, page }) => {
      await caption(demo, 'Every test in one table, by run or by metric');
      await demo.click({ selector: `${nav('Tests')} >> nth=0`, label: 'Tests' });
      await page.getByRole('treegrid').first().waitFor({ state: 'visible' });
      await page.waitForTimeout(BEAT);
      await demo.click({ selector: 'role=radio[name="Metrics"] >> nth=0', label: 'Metrics' });
      await page.getByRole('columnheader', { name: 'heapBytes' }).waitFor({ state: 'visible' });
      await page.waitForTimeout(2 * BEAT);
    },
  },
  {
    name: 'Put a package in focus, and open the stage that got slower.',
    narration: 'A button on a row shows only that package. The red cells are far from what is usual for their row.',
    run: async ({ demo, page }) => {
      await caption(demo, 'Focus on one package, then on the step that got slower');
      await demo.hover({ selector: `${row('composer-app')} >> nth=0` });
      await demo.click({ selector: 'role=button[name="Show only composer-app"]', label: 'Show only composer-app' });
      await page.getByRole('navigation', { name: 'What is shown' }).getByText('composer-app').waitFor();
      await page.waitForTimeout(BEAT);
      await demo.click({ selector: `${row('open project')} >> nth=0 >> text="open project"`, label: 'open project' });
      const charts = page.getByText('Metrics of “open project” over runs').first();
      await charts.waitFor({ state: 'visible', timeout: 15_000 });
      await page.waitForTimeout(BEAT);
      await charts.evaluate((element) => element.scrollIntoView({ block: 'start', behavior: 'smooth' }));
      await page.waitForTimeout(2 * BEAT);
    },
  },
  {
    name: 'Open “Flows” and see which flow no test covers.',
    narration: 'The flows are those of the specs, so one that nothing tests stays in sight.',
    run: async ({ demo, page }) => {
      await caption(demo, 'Flows come from the specs, tested or not');
      await demo.click({ selector: `${nav('Flows')} >> nth=0`, label: 'Flows' });
      await page.getByText('no test', { exact: true }).first().waitFor({ state: 'visible', timeout: 15_000 });
      await page.waitForTimeout(4 * BEAT);
    },
  },
];
