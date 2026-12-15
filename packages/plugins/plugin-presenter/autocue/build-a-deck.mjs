//
// Copyright 2026 DXOS.org
//

/**
 * Build a Presentation in the Bramble Coffee Roasters space from slides that embed the space's own objects, a drawing
 * and a board, then present it.
 *
 * @mdl packages/plugins/plugin-presenter/PLUGIN.mdl test QA-3
 * @app composer-app bundled dev build, served by `vite preview` on :4173
 *
 *   export DX_PWA=false VITE_DX_DISABLE_ANIMATIONS=true
 *   moon run composer-app:bundle
 *   pnpm exec vite preview --configLoader native --port 4173 --strictPort
 *
 * Record on a fresh profile and run it with `"countdown": false`; trim with no ident, as the website shows it:
 *
 *   node .agents/skills/autocue/scripts/trim-static.mjs --in <out>/session.webm --out presenter-deck.webm --mp4
 */

import { closeCompanion, fromTemplate, openObjectIds, prep } from '../../../../tools/autocue/showcase/steps.mjs';

/** A beat for the viewer after a visible change. */
const BEAT = 1_500;

const PLANK = '[data-testid="deck.plank"]';
const EDITOR = `${PLANK} .cm-content`;
const TOOL = (id) => `${PLANK} [data-testid="presenter.slide-toolbar.${id}"]`;

/** Each slide: its markdown, then the object embedded under it. */
const SLIDES = [
  {
    text: '# Spring blend\n\nBright citrus, honey and a long finish\n\n',
    search: 'flavor',
    object: 'Spring blend flavor wheel',
  },
  { text: '# Wholesale pipeline\n\nFour cafés stocking it by May\n\n', search: 'kanban', object: 'Kanban' },
];

/**
 * Whether the presentation open in the deck has a slide whose text holds every one of `parts`, read from ECHO so a
 * replay skips a slide it already added to this deck. Another deck's slides do not count.
 */
const hasSlide = async (page, parts) => {
  const open = await openObjectIds(page);
  return page
    .evaluate(
      async ([open, parts]) => {
        for (const space of dxos.spaces()) {
          const decks = await space.db
            .query(dxos.Filter.type(dxos.DXN.make('org.dxos.type.presentation')))
            .run()
            .catch(() => []);
          const deck = decks.find((candidate) => open.includes(candidate.id));
          for (const ref of deck?.slides ?? []) {
            const slide = await ref.load().catch(() => undefined);
            const text = String((await slide?.content?.load().catch(() => undefined))?.content ?? '');
            if (parts.every((part) => text.includes(part))) {
              return true;
            }
          }
        }
        return false;
      },
      [open, parts],
    )
    .catch(() => false);
};

/** Replaces the new slide's placeholder with its text, then embeds an object from the space under it. */
const writeSlide = async (demo, page, { text, search, object }) => {
  // A new slide opens in the mode the last one was left in.
  await page.locator(TOOL('mode.markdown')).first().waitFor({ timeout: 15_000 });
  if (!(await page.locator(`${EDITOR}:visible`).count())) {
    await demo.click({ selector: TOOL('mode.markdown'), label: 'Markdown' });
  }
  await page.locator(`${EDITOR}:visible`).last().waitFor({ timeout: 15_000 });
  await demo.click({ selector: `${EDITOR}:visible >> nth=-1`, hud: false });
  await demo.press({ key: 'ControlOrMeta+A', hud: false });
  await page.keyboard.type(text, { delay: 25 });
  await demo.click({ selector: TOOL('object'), label: 'Insert object' });
  await demo.type({ selector: 'input[placeholder="Search"] >> nth=-1', value: search, label: 'Search' });
  await demo.click({ selector: `[role="option"]:has-text("${object}") >> nth=0`, label: object });
  await page.locator(`${EDITOR}:visible`, { hasText: '<Surface' }).last().waitFor({ timeout: 10_000 });
  await demo.click({ selector: TOOL('mode.slide'), label: 'Slide' });
  await page.waitForTimeout(BEAT * 2);
};

export const steps = [
  prep(['onboarding', 'markdown', 'presenter']),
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
      // The take opens on the space, not on making it.
      await demo.cut();
    },
  },
  {
    name: 'Create a presentation',
    narration: 'Create a presentation in the space.',
    done: async ({ page }) => (await page.locator(`${PLANK} [data-testid="presenter.add-slide"]`).count()) > 0,
    run: async ({ demo, page }) => {
      await demo.click({ selector: '[data-testid="spacePlugin.createObject"] >> nth=0', label: 'Add to space' });
      await demo.click({
        selector: '[data-testid="create-object-form.type.org.dxos.type.presentation"]',
        label: 'Presentation',
      });
      await page.locator(`${PLANK} [data-testid="presenter.add-slide"]`).first().waitFor({ timeout: 15_000 });
      await page.waitForTimeout(BEAT);
    },
  },
  {
    name: 'Add a slide with a drawing on it',
    narration: 'Write a slide in markdown and embed a drawing from the space. It stays live on the slide.',
    done: async ({ page }) => hasSlide(page, ['# Spring blend', '<Surface']),
    run: async ({ demo, page }) => {
      await demo.click({ selector: `${PLANK} [data-testid="presenter.add-slide"] >> nth=0`, label: 'Add slide' });
      await writeSlide(demo, page, SLIDES[0]);
    },
  },
  {
    name: 'Add a slide with a board on it',
    narration: 'Any object can go on a slide: here, the wholesale pipeline board.',
    done: async ({ page }) => hasSlide(page, ['# Wholesale pipeline', '<Surface']),
    run: async ({ demo, page }) => {
      await demo.click({ selector: `${PLANK} [data-testid="presenter.add-slide"] >> nth=0`, label: 'Add slide' });
      await writeSlide(demo, page, SLIDES[1]);
    },
  },
  {
    name: 'See every slide',
    narration: 'The gallery shows the whole deck.',
    run: async ({ demo, page }) => {
      await demo.click({ selector: TOOL('gallery'), label: 'Slides' });
      await page.waitForTimeout(BEAT * 2);
    },
  },
  {
    name: 'Present the deck',
    narration: 'Present it full screen and step through the slides.',
    run: async ({ demo, page }) => {
      await demo.click({ selector: `${PLANK} [data-testid="presenter.play"]`, label: 'Present' });
      await page.waitForTimeout(BEAT * 2);
      await demo.press({ key: 'ArrowRight' });
      await page.waitForTimeout(BEAT * 2);
      await demo.press({ key: 'Escape' });
      await page.waitForTimeout(BEAT);
    },
  },
];
