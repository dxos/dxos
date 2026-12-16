//
// Copyright 2026 DXOS.org
//

/**
 * Write a talk as a document split by `---`, preview it as slides beside the editor, then present it full screen.
 *
 * @mdl packages/plugins/plugin-presenter/PLUGIN.mdl test QA-1
 * @app composer-app bundled dev build, served by `vite preview` on :4173
 *
 *   export DX_PWA=false VITE_DX_DISABLE_ANIMATIONS=true
 *   moon run composer-app:bundle
 *   pnpm exec vite preview --configLoader native --port 4173 --strictPort
 *
 * Record on a fresh profile and run it with `"countdown": false`; trim with no ident, as the website shows it:
 *
 *   node .agents/skills/autocue/scripts/trim-static.mjs --in <out>/session.webm --out presenter-document.webm --mp4
 */

import { prep } from '../../../../tools/autocue/showcase/steps.mjs';

/** A beat for the viewer after a visible change. */
const BEAT = 1_500;

const NAME = 'Spring launch';

const PLANK = '[data-testid="deck.plank"]';
const EDITOR = `${PLANK} .cm-content`;

/** The talk, one slide per section. */
const SLIDES = [
  '# Spring launch\n\nA new seasonal blend, in cafés by May',
  '# What we tasted\n\nBright citrus, honey and a long finish',
  '# The plan\n\nCupping in March, labels in April, preorders on May 1',
  '# Next step\n\nTaste the samples this week',
];

export const steps = [
  prep(['markdown', 'presenter']),
  {
    name: 'Write the talk as a document',
    narration: 'Write a talk as an ordinary document. A line of three dashes starts the next slide.',
    done: async ({ page }) => (await page.locator(EDITOR, { hasText: 'Taste the samples' }).count()) > 0,
    run: async ({ demo, page }) => {
      await demo.click({ selector: '[data-testid="spacePlugin.createObject"] >> nth=0', label: 'Add to space' });
      await demo.click({
        selector: '[data-testid="create-object-form.type.org.dxos.type.document"]',
        label: 'Document',
      });
      const name = page.locator('[role="dialog"] input[placeholder="Name"]');
      if (await name.isVisible({ timeout: 2_000 }).catch(() => false)) {
        await demo.type({ selector: '[role="dialog"] input[placeholder="Name"]', value: NAME, label: 'Name' });
        await demo.click({ selector: '[role="dialog"] [data-testid="save-button"]', label: 'Create' });
      }
      await page.locator(EDITOR).last().waitFor({ timeout: 15_000 });
      await demo.click({ selector: `${EDITOR} >> nth=-1`, hud: false });
      await page.keyboard.type(SLIDES.join('\n\n---\n\n'), { delay: 12 });
      await page.waitForTimeout(BEAT);
    },
  },
  {
    name: 'Preview the slides beside the document',
    narration: 'The Presenter companion shows the document as slides as you write.',
    run: async ({ demo, page }) => {
      await demo.click({ selector: '[data-testid="plankHeading.companion"] >> nth=0', label: 'Companion' });
      await demo.click({ selector: '[data-testid="deck.companion.tab.presenter"]', label: 'Presenter' });
      await page.waitForTimeout(BEAT * 2);
    },
  },
  {
    name: 'Present it full screen',
    narration: 'Present it full screen and step through the slides.',
    run: async ({ demo, page }) => {
      await demo.click({ selector: `${EDITOR} >> nth=-1`, hud: false });
      // Present is Shift+Cmd+P on macOS and Shift+Alt+P elsewhere (PLUGIN.mdl, Enter presentation mode).
      await demo.press({ key: process.platform === 'darwin' ? 'Shift+Meta+P' : 'Shift+Alt+P' });
      // Presentation mode replaces the deck and its companion strip; stepping before it is up would move the cursor.
      await page.waitForSelector('[data-testid="deck.companion.tab.presenter"]', {
        state: 'detached',
        timeout: 10_000,
      });
      await page.waitForTimeout(BEAT * 2);
      for (let slide = 1; slide < SLIDES.length; slide++) {
        await demo.press({ key: 'ArrowRight' });
        await page.waitForTimeout(BEAT * 1.5);
      }
    },
  },
  {
    name: 'Back to the document',
    narration: 'Escape returns to the document, just as you left it.',
    run: async ({ demo, page }) => {
      await demo.press({ key: 'Escape' });
      await page.waitForTimeout(BEAT * 2);
    },
  },
];
