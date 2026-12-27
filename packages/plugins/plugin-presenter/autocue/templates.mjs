//
// Copyright 2026 DXOS.org
//

/**
 * Edit the page of a slide template: size a track with a guide and on the ruler, edit the grid in a cell, and set the
 * page's size. Every edit is written to the template the presentation keeps.
 *
 * @title Edit a slide template
 * @mdl packages/plugins/plugin-presenter/PLUGIN.mdl test QA-5
 * @app storybook via `moon run storybook-react:serve-nodeps -- --port=9011`, story
 *   `/iframe.html?id=plugins-plugin-presenter-containers-templatearticle--default&viewMode=story`
 */

const testId = (id) => `[data-testid="${id}"]`;

const TITLE_ROW = 'button[aria-label="Row 2"]';
const TITLE_GUIDE = `${testId('grid-editor.guide.rows')}[data-index="1"]`;
const FIRST_COLUMN = 'button[aria-label="Column 1"]';
const PATH = testId('grid-editor.path');
const STORED = testId('presenter.template.stored');

/**
 * Waits until an element's text, or the data attribute named by `read`, passes the test, so a gesture that did nothing
 * fails its step.
 */
const until = (page, selector, read, test, expected) =>
  page.waitForFunction(
    ({ selector, read, test, expected }) => {
      const element = document.querySelector(selector);
      if (!element) {
        return false;
      }
      const value = read === 'text' ? element.textContent.trim() : (element.dataset[read] ?? '');
      switch (test) {
        case 'is':
          return value === expected;
        case 'is-not':
          return value !== expected;
        case 'ends-with':
          return value.endsWith(expected);
        default:
          return false;
      }
    },
    { selector, read, test, expected },
    { timeout: 10_000 },
  );

// Each step ends on a pause for the viewer to read the result; the step's own chapter names it.
export const steps = [
  {
    name: 'Open the template',
    run: async ({ demo, page }) => {
      await page.locator(testId('grid-editor.content')).waitFor({ state: 'visible', timeout: 30_000 });
      await until(page, TITLE_ROW, 'text', 'is', '8rem');
      await demo.hover({ selector: TITLE_ROW });
      await demo.sleep({ ms: 4_000 });
    },
  },
  {
    name: 'Drag a guide',
    done: async ({ page }) => (await page.locator(TITLE_ROW).innerText()).trim() !== '8rem',
    run: async ({ demo, page }) => {
      const box = await page.locator(TITLE_GUIDE).boundingBox();
      const row = await page.locator(TITLE_ROW).boundingBox();
      const from = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      // Half the row again, which is a whole number of rem on the page's unit.
      const to = { x: from.x, y: from.y + row.height / 2 };
      await demo.drag({ fromXY: from, toXY: to, label: 'Row guide', steps: 40, stepDelay: 30 });
      await until(page, TITLE_ROW, 'text', 'is', '12rem');
      await demo.sleep({ ms: 4_000 });
    },
  },
  {
    name: "Type a track's size",
    run: async ({ demo, page }) => {
      await demo.click({ selector: TITLE_ROW, label: 'Row 2' });
      // A click selects the track; its size is typed after a double click.
      await page.locator(TITLE_ROW).dblclick();
      const size = `input${testId('grid-editor.track-size')}`;
      await page.locator(size).waitFor({ state: 'visible' });
      await demo.type({ selector: size, value: '8rem', delay: 120 });
      await demo.press({ key: 'Enter' });
      await until(page, TITLE_ROW, 'text', 'is', '8rem');
      await demo.sleep({ ms: 4_000 });
    },
  },
  {
    name: 'Edit the grid in a cell',
    done: async ({ page }) => (await page.locator(PATH).getAttribute('data-depth')) === '1',
    run: async ({ demo, page }) => {
      await demo.click({ selector: `${testId('grid-editor.cell')}[data-cell="cards"]`, label: 'cards' });
      await demo.click({ selector: testId('grid-editor.enter'), label: 'Edit the grid in the cell' });
      await until(page, PATH, 'depth', 'is', '1');
      await demo.sleep({ ms: 4_500 });
    },
  },
  {
    name: 'Size a column of it',
    done: async ({ page }) => (await page.locator(FIRST_COLUMN).innerText()).trim() !== '1fr',
    run: async ({ demo, page }) => {
      const box = await page.locator(`${testId('grid-editor.guide.cols')}[data-index="0"]`).boundingBox();
      const column = await page.locator(FIRST_COLUMN).boundingBox();
      const from = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      // Two fifths of the column ends clear of the share stops a guide snaps to, so the size is stated in rem.
      const to = { x: from.x + column.width * 0.4, y: from.y };
      await demo.drag({ fromXY: from, toXY: to, label: 'Column guide', steps: 40, stepDelay: 30 });
      await until(page, FIRST_COLUMN, 'text', 'ends-with', 'rem');
      await demo.sleep({ ms: 4_500 });
    },
  },
  {
    name: 'Edit the outer grid',
    done: async ({ page }) => (await page.locator(PATH).getAttribute('data-depth')) === '0',
    run: async ({ demo, page }) => {
      await demo.click({ selector: testId('grid-editor.leave'), label: 'Edit the outer grid' });
      await until(page, PATH, 'depth', 'is', '0');
      await demo.sleep({ ms: 4_000 });
    },
  },
  {
    name: "Set the page's size",
    narration: 'The template is an object the presentation owns, so every slide laid out on it follows the edit.',
    done: async ({ page }) => (await page.locator(STORED).getAttribute('data-width')) !== '2560',
    run: async ({ demo, page }) => {
      await demo.click({ selector: testId('template-editor.size'), label: 'Page size' });
      await demo.click({ selector: testId('template-editor.size.4-3'), label: '4:3' });
      await until(page, STORED, 'width', 'is-not', '2560');
      await demo.sleep({ ms: 10_000 });
    },
  },
];
