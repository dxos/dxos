//
// Copyright 2026 DXOS.org
//

/**
 * Give a script a name and call it from a sheet: the Forex template becomes `FX`, with no deploy step, and a sheet
 * of green-coffee costs in dollars converts them with `=ROUND(B2*FX($B$1,$C$1),2)`, the currencies read from the
 * header row. Changing the header from EUR to JPY reconverts the whole column.
 *
 * @title Custom functions in a sheet
 * @mdl packages/plugins/plugin-sheet/PLUGIN.mdl test QA-7
 * @app composer-app dev server via `moon run composer-app:serve` on :5180
 *
 * Record on a fresh profile and run it with `"countdown": false`; trim with no ident, as the website shows it:
 *
 *   node .agents/skills/autocue/scripts/trim-static.mjs --in <out>/session.webm --out sheet-fx.webm --mp4
 */

import { prep } from '../../../../tools/autocue/showcase/steps.mjs';

/** A beat for the viewer after a visible change. */
const BEAT = 1_200;

const PLANK = '[data-testid="deck.plank"]';
const COMPANION = '[data-testid="deck.companion"]';
const BINDING = `${COMPANION} input[placeholder^="Name a sheet formula"]`;

/** The name the sheet calls the script by. */
const NAME = 'FX';

/** Green-coffee lots and what each cost in dollars; the third column converts it to the currency in its header. */
const ROWS = [
  ['Lot', 'USD', 'EUR'],
  ['Ethiopia Guji', '1840'],
  ['Colombia Huila', '2260'],
  ['Sumatra Mandheling', '1525'],
];
const CONVERT = (row) => `=ROUND(B${row + 1}*${NAME}($B$1,$C$1),2)`;

/** The currency the column switches to once it has converted. */
const SWITCH_TO = 'JPY';

/** A sheet cell, by zero-based column and row. */
const CELL = (col, row) => `.dx-grid [data-dx-grid-plane="grid"] [aria-colindex="${col}"][aria-rowindex="${row}"]`;

const EDITOR = '[data-testid="grid.cell-editor"]';

/**
 * Replaces the focused cell's content. Enter opens the editor on the cell's content, which is selected and typed over:
 * typing straight into the grid opens it with the first key as its content, and that key is sometimes lost while
 * the editor mounts.
 */
const editCell = async (page, value, commit) => {
  await page.keyboard.press('Enter');
  await page.waitForFunction((editor) => document.activeElement?.closest(editor), EDITOR, { timeout: 5_000 });
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.type(value, { delay: 45 });
  await page.waitForTimeout(400);
  await page.keyboard.press(commit);
  await page.locator(EDITOR).waitFor({ state: 'detached', timeout: 5_000 });
  await page.waitForTimeout(200);
};

/** Types a row of values from its first cell, moving right with Tab and ending with Enter. */
const enterRow = async (demo, page, row, values) => {
  await demo.click({ selector: `${CELL(0, row)} >> nth=0`, hud: false });
  for (const [col, value] of values.entries()) {
    await editCell(page, value, col < values.length - 1 ? 'Tab' : 'Enter');
  }
};

/** The converted costs, as numbers, or undefined while any cell is not yet a number. */
const converted = (page) =>
  page.evaluate(
    (selectors) => {
      const values = selectors.map((selector) => document.querySelector(selector)?.textContent?.trim() ?? '');
      return values.every((value) => /^\d[\d,.]*$/.test(value))
        ? values.map((value) => Number(value.replaceAll(',', '')))
        : undefined;
    },
    ROWS.slice(1).map((_, index) => CELL(2, index + 1)),
  );

export const steps = [
  prep(['script', 'sheet']),
  {
    name: 'Start a script from the Forex template',
    narration: 'A script is TypeScript in the space. The Forex template looks up an exchange rate.',
    run: async ({ demo, page }) => {
      await demo.click({ selector: '[data-testid="spacePlugin.createObject"] >> nth=0', label: 'Add to space' });
      await demo.click({
        selector: '[data-testid="create-object-form.type.org.dxos.type.script"]',
        label: 'Script',
      });
      await demo.fill({ selector: '[role="dialog"] [data-testid="name"] >> nth=-1', value: 'Exchange rate' });
      await demo.click({ selector: '[role="dialog"] [data-testid="initialTemplateId"] >> nth=-1', label: 'Template' });
      // Listed before `forex-effect`, which also contains this text.
      await demo.click({ selector: '[role="option"]:has-text("script.forex") >> nth=0', label: 'Forex' });
      await demo.click({ selector: '[role="dialog"] [data-testid="save-button"]', label: 'Create' });
      await page.locator(`${PLANK} .cm-content:has-text("frankfurter")`).first().waitFor({ timeout: 15_000 });
      await page.waitForTimeout(BEAT * 2);
    },
  },
  {
    name: `Name it ${NAME}`,
    narration: 'Its name in the properties is what a sheet calls it by. Nothing is deployed.',
    run: async ({ demo, page }) => {
      await demo.click({ selector: '[data-testid="plankHeading.companion"] >> nth=0', label: 'Properties' });
      await demo.click({ selector: '[data-testid="deck.companion.tab.settings"]', hud: false });
      await page.locator(BINDING).first().waitFor({ timeout: 15_000 });
      await demo.click({ selector: BINDING, label: 'Function binding' });
      await page.keyboard.type(NAME, { delay: 120 });
      // The name is saved when the field loses focus.
      await page.keyboard.press('Tab');
      await page.waitForTimeout(BEAT * 1.5);
      await demo.click({ selector: '[data-testid="plankHeading.closeCompanion"] >> nth=0', hud: false });
    },
  },
  {
    name: 'Enter costs in a sheet',
    narration: 'A sheet of green-coffee lots and what each cost in dollars.',
    run: async ({ demo, page }) => {
      await demo.click({ selector: '[data-testid="spacePlugin.createObject"] >> nth=0', label: 'Add to space' });
      await demo.click({ selector: '[data-testid="create-object-form.type.org.dxos.type.sheet"]', label: 'Sheet' });
      await page.locator(CELL(0, 0)).first().waitFor({ state: 'visible', timeout: 15_000 });
      for (const [row, values] of ROWS.entries()) {
        await enterRow(demo, page, row, values);
      }
      await page.waitForTimeout(BEAT);
    },
  },
  {
    name: `Convert them with ${NAME}`,
    narration: `${NAME} works like any built-in function, even inside ROUND, and takes its currencies from the header.`,
    run: async ({ demo, page }) => {
      for (let row = 1; row < ROWS.length; row++) {
        await demo.click({ selector: `${CELL(2, row)} >> nth=0`, hud: false });
        await editCell(page, CONVERT(row), 'Enter');
      }
      // Each converted cost is a number once the call returns.
      await page.waitForFunction(
        (selectors) =>
          selectors.every((selector) =>
            /^\d[\d,.]*$/.test(document.querySelector(selector)?.textContent?.trim() ?? ''),
          ),
        ROWS.slice(1).map((_, index) => CELL(2, index + 1)),
        { timeout: 60_000 },
      );
      await page.waitForTimeout(BEAT * 2);
    },
  },
  {
    name: 'Switch the column to yen',
    narration: 'Change the header to yen and every cell that reads it calls the script again.',
    run: async ({ demo, page }) => {
      const before = await converted(page);
      await demo.click({ selector: `${CELL(2, 0)} >> nth=0`, label: 'EUR' });
      await editCell(page, SWITCH_TO, 'Enter');
      // A yen amount is far larger than the dollar cost it converts, where a euro amount is close to it.
      await page.waitForFunction(
        ({ selectors, costs }) =>
          selectors.every((selector, index) => {
            const value = Number(document.querySelector(selector)?.textContent?.trim().replaceAll(',', '') ?? NaN);
            return value > costs[index] * 10;
          }),
        { selectors: ROWS.slice(1).map((_, index) => CELL(2, index + 1)), costs: before ?? [] },
        { timeout: 60_000 },
      );
      await page.waitForTimeout(BEAT);
    },
  },
  {
    name: 'The result',
    narration: 'The script ran right in the app, on the same space the sheet lives in, with no deploy step.',
    run: async ({ page }) => {
      await page.waitForTimeout(10_000);
    },
  },
];
