//
// Copyright 2026 DXOS.org
//

/**
 * Build a Presentation slide by slide, each in its own layout (cover, fact, two columns, quote), then present it.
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
 *   node .agents/skills/autocue/scripts/trim-static.mjs --in <out>/session.webm --out presenter-layouts.webm --mp4
 */

import { openObjectIds, prep } from '../../../../tools/autocue/showcase/steps.mjs';

/** A beat for the viewer after a visible change. */
const BEAT = 1_500;

const PLANK = '[data-testid="deck.plank"]';
const EDITOR = `${PLANK} .cm-content:visible`;
const TOOL = (id) => `${PLANK} [data-testid="presenter.slide-toolbar.${id}"]`;
const ADD = `${PLANK} [data-testid="presenter.add-slide"]`;

/**
 * Each slide: the layout picked for it, and its text. `columns` are typed after a column break each, so a column
 * layout's regions fill in turn.
 */
const SLIDES = [
  { layout: 'Cover', text: '# Spring launch\n\nBramble Coffee Roasters, May' },
  { layout: 'Fact', text: '# 18 bags\n\nof Finca Esperanza, booked for the blend' },
  {
    layout: 'Two columns',
    text: '# In the cup\n\nCitrus, honey and stone fruit',
    columns: ['# On the roaster\n\nMedium, eleven minutes'],
  },
  { layout: 'Quote', text: '> The best lot we have cupped this year.' },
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

/** The last line typed into a slide, which is in it only once the whole slide was written. */
const lastLine = ({ text, columns = [] }) => (columns.at(-1) ?? text).trim().split('\n').at(-1);

/** Picks the layout new slides take, adds a slide, and writes it in place of its placeholder. */
const addSlide = async (demo, page, { layout, text, columns = [] }) => {
  await demo.click({ selector: `${PLANK} [data-testid="presenter.add-slide.layout"] >> nth=0`, label: 'Layout' });
  // The picker closes on a pick.
  await demo.click({ selector: `[role="option"]:has-text("${layout}") >> nth=0`, label: layout });
  await demo.click({ selector: `${ADD} >> nth=0`, label: 'Add slide' });
  // A new slide opens in the mode the last one was left in.
  await page.locator(TOOL('mode.markdown')).first().waitFor({ timeout: 15_000 });
  if (!(await page.locator(EDITOR).count())) {
    await demo.click({ selector: TOOL('mode.markdown'), label: 'Markdown' });
  }
  await page.locator(EDITOR).last().waitFor({ timeout: 15_000 });
  await demo.click({ selector: `${EDITOR} >> nth=-1`, hud: false });
  // Replace the placeholder title and keep the layout above it.
  await page.keyboard.press('ControlOrMeta+ArrowDown');
  await page.keyboard.press('Shift+Home');
  await page.keyboard.type(text, { delay: 25 });
  for (const column of columns) {
    // The column break goes in at the caret, which the editor keeps through the toolbar click.
    await demo.click({ selector: TOOL('column'), label: 'Next column' });
    await page.locator(EDITOR).last().focus();
    await page.keyboard.press('ControlOrMeta+ArrowDown');
    await page.keyboard.type(column, { delay: 25 });
  }
  await demo.click({ selector: TOOL('mode.slide'), label: 'Slide' });
  await page.waitForTimeout(BEAT * 1.5);
};

export const steps = [
  prep(['markdown', 'presenter']),
  {
    name: 'Create a presentation',
    narration: 'A presentation is its own object in the space: a deck of slides.',
    done: async ({ page }) => (await page.locator(ADD).count()) > 0,
    run: async ({ demo, page }) => {
      await demo.click({ selector: '[data-testid="spacePlugin.createObject"] >> nth=0', label: 'Add to space' });
      await demo.click({
        selector: '[data-testid="create-object-form.type.org.dxos.type.presentation"]',
        label: 'Presentation',
      });
      await page.locator(ADD).first().waitFor({ timeout: 15_000 });
      await page.waitForTimeout(BEAT);
    },
  },
  {
    name: 'Open with a cover',
    narration: 'Pick a layout for the next slide, add it, and write it.',
    done: async ({ page }) => hasSlide(page, [lastLine(SLIDES[0])]),
    run: async ({ demo, page }) => addSlide(demo, page, SLIDES[0]),
  },
  {
    name: 'Make a point with a fact',
    narration: 'A fact slide puts one number front and centre.',
    done: async ({ page }) => hasSlide(page, [lastLine(SLIDES[1])]),
    run: async ({ demo, page }) => addSlide(demo, page, SLIDES[1]),
  },
  {
    name: 'Compare in two columns',
    narration: 'A column break moves the text that follows into the next column.',
    done: async ({ page }) => hasSlide(page, [lastLine(SLIDES[2])]),
    run: async ({ demo, page }) => addSlide(demo, page, SLIDES[2]),
  },
  {
    name: 'Close on a quote',
    narration: 'A quote to finish.',
    done: async ({ page }) => hasSlide(page, [lastLine(SLIDES[3])]),
    run: async ({ demo, page }) => addSlide(demo, page, SLIDES[3]),
  },
  {
    name: 'See the whole deck',
    narration: 'The gallery shows every slide in order.',
    run: async ({ demo, page }) => {
      await demo.click({ selector: TOOL('gallery'), label: 'Slides' });
      await page.locator(`${PLANK} [data-testid="presenter.play"]`).first().waitFor({ timeout: 10_000 });
      await page.waitForTimeout(BEAT * 2);
    },
  },
  {
    name: 'Present it',
    narration: 'Present it full screen and step through the slides.',
    run: async ({ demo, page }) => {
      await demo.click({ selector: `${PLANK} [data-testid="presenter.play"]`, label: 'Present' });
      await page.waitForTimeout(BEAT * 2);
      for (let slide = 1; slide < SLIDES.length; slide++) {
        await demo.press({ key: 'ArrowRight' });
        await page.waitForTimeout(BEAT * 1.5);
      }
      await demo.press({ key: 'Escape' });
      await page.waitForTimeout(BEAT);
    },
  },
];
