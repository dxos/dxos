//
// Copyright 2026 DXOS.org
//

/**
 * Move leads along the Bramble Coffee Roasters sales pipeline, then open the same organizations as a table.
 *
 * @mdl packages/plugins/plugin-kanban/PLUGIN.mdl test QA-3
 * @app composer-app bundled dev build, served by `vite preview` on :4173
 *
 *   export DX_PWA=false VITE_DX_DISABLE_ANIMATIONS=true
 *   moon run composer-app:bundle
 *   pnpm exec vite preview --configLoader native --port 4173 --strictPort
 *
 * Record on a fresh profile and run it with `"countdown": false`; trim with no ident, as the website shows it:
 *
 *   node .agents/skills/autocue/scripts/trim-static.mjs --in <out>/session.webm --out kanban-pipeline.webm --mp4
 */

import { closeCompanion, fromTemplate, prep } from '../../../../tools/autocue/showcase/steps.mjs';

/** A beat for the viewer after a visible change. */
const BEAT = 1_500;

const PLANK = '[data-testid="deck.plank"]';

/** The navtree row's expand control, by its heading. */
const expander = (label) =>
  `[data-part="branch-control"]:visible:has([data-testid="treeItem.heading"]:text-is("${label}")) [data-part="branch-trigger"]`;

const heading = (label) => `[data-testid="treeItem.heading"]:visible:text-is("${label}")`;

const column = (title) =>
  `${PLANK} [data-testid="board-column"]:has([data-testid="mosaicBoard.columnTitle"]:text-is("${title}"))`;

const card = (title) =>
  `${PLANK} [data-testid="board-item"]:has([data-testid="mosaicBoard.cardTitle"]:text-is("${title}"))`;

/** Whether the card titled `title` sits in the column titled `stage`. */
const inColumn = async (page, title, stage) =>
  (await page.locator(`${column(stage)} ${card(title).slice(PLANK.length + 1)}`).count()) > 0;

/** Drags a card by its handle onto the first card of a column, which drops it at the top. */
const move = (demo, title, stage) =>
  demo.drag({
    from: `${card(title)} [data-testid="mosaicBoard.cardDragHandle"]`,
    to: `${column(stage)} [data-testid="board-item"] >> nth=0`,
    steps: 30,
    label: title,
  });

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
      await page.locator(heading('Database')).first().waitFor({ timeout: 60_000 });
      await closeCompanion(page);
      // The take opens on the new space, not on making it.
      await demo.cut();
    },
  },
  {
    name: 'Open the pipeline board',
    narration: 'A board shows objects in columns by one of their fields. Here, organizations by their sales stage.',
    done: async ({ page }) => (await page.locator(column('Prospect')).count()) > 0,
    run: async ({ demo, page }) => {
      for (const label of ['Database', 'Organizations']) {
        const row = page.locator(`[data-part="branch-control"]:visible:has(${heading(label)})`).first();
        if ((await row.getAttribute('data-state')) !== 'open') {
          await demo.click({ selector: expander(label), label });
        }
      }
      await demo.click({ selector: heading('Kanban'), label: 'Kanban' });
      await page.locator(card('Olive & Vine')).first().waitFor({ timeout: 30_000 });
      await page.waitForTimeout(BEAT);
    },
  },
  {
    name: 'Move a lead to the next stage',
    narration: 'Drag a card to another column to change its stage.',
    done: async ({ page }) => inColumn(page, 'Olive & Vine', 'Qualified'),
    run: async ({ demo, page }) => {
      await move(demo, 'Olive & Vine', 'Qualified');
      await page.waitForTimeout(BEAT);
    },
  },
  {
    name: 'Win a customer',
    narration: 'A qualified lead becomes an active customer.',
    done: async ({ page }) => inColumn(page, 'Hatch Bakery', 'Active'),
    run: async ({ demo, page }) => {
      await move(demo, 'Hatch Bakery', 'Active');
      await page.waitForTimeout(BEAT);
    },
  },
  {
    name: 'Open the same organizations as a table',
    narration: 'The board and the table are views of the same objects, so the new stages show in the table too.',
    run: async ({ demo, page }) => {
      await demo.click({ selector: heading('Table'), label: 'Table' });
      await page.locator(`${PLANK} .dx-grid`).first().waitFor({ timeout: 30_000 });
      await page.locator(`${PLANK} .dx-grid`, { hasText: 'Olive & Vine' }).first().waitFor({ timeout: 15_000 });
      await page.waitForTimeout(BEAT * 2);
    },
  },
];
