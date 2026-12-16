//
// Copyright 2026 DXOS.org
//

/**
 * Make a board over the Bramble Coffee Roasters tasks, choose the field its columns come from, then move work along.
 *
 * @mdl packages/plugins/plugin-kanban/PLUGIN.mdl test QA-4
 * @app composer-app bundled dev build, served by `vite preview` on :4173
 *
 *   export DX_PWA=false VITE_DX_DISABLE_ANIMATIONS=true
 *   moon run composer-app:bundle
 *   pnpm exec vite preview --configLoader native --port 4173 --strictPort
 *
 * Record on a fresh profile and run it with `"countdown": false`; trim with no ident, as the website shows it:
 *
 *   node .agents/skills/autocue/scripts/trim-static.mjs --in <out>/session.webm --out kanban-tasks.webm --mp4
 */

import { closeCompanion, fromTemplate, prep } from '../../../../tools/autocue/showcase/steps.mjs';

/** A beat for the viewer after a visible change. */
const BEAT = 1_500;

const BOARD = 'Roastery board';

const PLANK = '[data-testid="deck.plank"]';

const column = (title) =>
  `${PLANK} [data-testid="board-column"]:has([data-testid="mosaicBoard.columnTitle"]:text-is("${title}"))`;

const cardIn = (title) => `[data-testid="board-item"]:has([data-testid="mosaicBoard.cardTitle"]:text-is("${title}"))`;

const card = (title) => `${PLANK} ${cardIn(title)}`;

const inColumn = async (page, title, stage) => (await page.locator(`${column(stage)} ${cardIn(title)}`).count()) > 0;

/** Drags a card by its handle onto `to`. */
const move = (demo, title, to) =>
  demo.drag({ from: `${card(title)} [data-testid="mosaicBoard.cardDragHandle"]`, to, steps: 30, label: title });

const START = 'Schedule launch cuppings (Oakland + remote)';
const REVIEW = 'Finalize roast curve (v3)';

/** The column a board shows for cards with no value in its column field, until its settings hide it. */
const UNCATEGORIZED = 'Uncategorized';

export const steps = [
  prep(['onboarding', 'kanban']),
  {
    name: 'Setup (off camera): create the Bramble Coffee Roasters space',
    setup: true,
    // On replay, a Bramble Coffee Roasters space already open with its Database is reused rather than made again.
    done: async ({ page }) =>
      (await page.locator('text="Bramble Coffee Roasters" >> visible=true').count()) > 0 &&
      (await page.locator('[data-testid="treeItem.heading"]:visible:text-is("Database")').count()) > 0,
    run: async ({ demo, page }) => {
      await fromTemplate(page, 'Bramble Coffee Roasters');
      await page
        .locator('[data-testid="treeItem.heading"]:visible:text-is("Database")')
        .first()
        .waitFor({ timeout: 60_000 });
      await closeCompanion(page);
      // The take opens on the new space, not on making it.
      await demo.cut();
    },
  },
  {
    name: 'Create a board over tasks',
    narration: 'Create a board and pick what goes on its cards: here, the space’s tasks.',
    done: async ({ page }) => (await page.locator(PLANK, { hasText: BOARD }).count()) > 0,
    run: async ({ demo, page }) => {
      await demo.click({ selector: '[data-testid="spacePlugin.createObject"] >> nth=0', label: 'Add to space' });
      await demo.click({ selector: '[data-testid="create-object-form.type.org.dxos.type.kanban"]', label: 'Kanban' });
      await demo.type({ selector: '[role="dialog"] input[placeholder="Name"]', value: BOARD, label: 'Name' });
      await demo.click({ selector: '[role="dialog"] button[role="combobox"]', label: 'Card type' });
      await demo.click({ selector: '[role="option"] >> text="Task" >> nth=-1', label: 'Task' });
      await demo.click({ selector: '[role="dialog"] [data-testid="save-button"]', label: 'Create' });
      await page.locator(PLANK, { hasText: 'Select a pivot column' }).first().waitFor({ timeout: 15_000 });
      await page.waitForTimeout(BEAT);
    },
  },
  {
    name: 'Choose the field the columns come from',
    narration: 'In the board’s properties, choose the field its columns come from. Status gives one column per stage.',
    // Both settings, read off the board: the cards are grouped by status, and the Uncategorized column is gone.
    done: async ({ page }) =>
      (await page.locator(card(START)).count()) > 0 && (await page.locator(column(UNCATEGORIZED)).count()) === 0,
    run: async ({ demo, page }) => {
      await demo.click({ selector: '[data-testid="plankHeading.companion"] >> nth=0', label: 'Companion' });
      await demo.click({ selector: '[data-testid="deck.companion.tab.settings"]', label: 'Properties' });
      // Each setting is changed only if it is not already set, so a replay never toggles one back.
      if ((await page.locator(card(START)).count()) === 0) {
        await demo.click({ selector: '[data-testid="columnFieldId"]', label: 'Column field' });
        await demo.click({ selector: '[role="option"] >> text="status" >> nth=-1', label: 'status' });
        await page.locator(card(START)).first().waitFor({ timeout: 15_000 });
        await page.waitForTimeout(BEAT);
      }
      if ((await page.locator(column(UNCATEGORIZED)).count()) > 0) {
        await demo.click({ selector: '[data-testid="hideUncategorized"]', label: 'Hide uncategorized column' });
        await page.locator(column(UNCATEGORIZED)).first().waitFor({ state: 'detached', timeout: 10_000 });
        await page.waitForTimeout(BEAT);
      }
      await demo.click({ selector: '[data-testid="plankHeading.closeCompanion"]', label: 'Close' });
      await page.waitForTimeout(BEAT);
    },
  },
  {
    name: 'Start a task',
    narration: 'Drag a card to another column and its status changes with it.',
    done: async ({ page }) => inColumn(page, START, 'Started'),
    run: async ({ demo, page }) => {
      await move(demo, START, `${column('Started')} [data-testid="board-item"] >> nth=0`);
      await page.waitForTimeout(BEAT);
    },
  },
  {
    name: 'Send work for review',
    narration: 'Finished work goes to review.',
    done: async ({ page }) => inColumn(page, REVIEW, 'In Review'),
    run: async ({ demo, page }) => {
      await move(demo, REVIEW, column('In Review'));
      await page.waitForTimeout(BEAT * 2);
    },
  },
];
