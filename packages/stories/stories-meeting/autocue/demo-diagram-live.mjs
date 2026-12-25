//
// Copyright 2026 DXOS.org
//

/**
 * The Diagram story with nothing faked but the speakers: Astrid and Kofi join a real call, RealtimeKit transcribes
 * them, and the real model answers for Kai. Kofi asks for one architecture diagram; Kai's chat shows the work, the
 * drawing appears above it, and Kai replies in the transcript.
 *
 * Run it after a change to the call, the hand-off or the session: the scripted story runs offline, so it cannot show
 * that Kai's session starts where the chat can see it.
 *
 * @title Kai draws a diagram on a real call
 * @mdl packages/plugins/plugin-meeting/PLUGIN.mdl test QA-20
 * @app storybook-react via `VITE_DX_DISABLE_ANIMATIONS=true moon run storybook-react:serve-nodeps -- --port=9012`
 * @template DXOS Architecture
 * @driver `--url 'http://localhost:9012/iframe.html?id=stories-stories-meeting-demos-diagram--default&viewMode=story&args=call:real;model:real' --ready '[data-testid="product-demo.control"][data-status="ready"]' --ready-timeout 180000 --chromium-args --autoplay-policy=no-user-gesture-required`
 */

const CONTROL = '[data-testid="product-demo.control"]';
const MEETING = '[data-testid="product-demo.meeting"]';
const CHAT = '[data-testid="product-demo.chat"]';
const ARTIFACT = '[data-testid="product-demo.artifact"]';
const TRANSCRIPT_VIEW = `${MEETING} [data-testid="meeting.tab.transcript"]`;
const SOURCE = 'from plugin-meeting/PLUGIN.mdl';

/** Waits for `predicate` in the page, and fails at once when the story reports that its call failed. */
const until = async (page, predicate, arg, timeout, failure) => {
  const deadline = Date.now() + timeout;
  while (!(await page.evaluate(predicate, arg))) {
    if (await page.locator(`${CONTROL}[data-status="failed"]`).isVisible()) {
      throw new Error(`The call failed. ${failure}`);
    }
    if (Date.now() > deadline) {
      throw new Error(failure);
    }
    await page.waitForTimeout(500);
  }
};

const shows = ([selector, pattern]) =>
  new RegExp(pattern, 'i').test(document.querySelector(selector)?.innerText.replace(/\s+/g, ' ') ?? '');

export const steps = [
  {
    name: 'Prep (off camera): seed DXOS Architecture and show the transcript',
    setup: true,
    run: async ({ demo, page }) => {
      await page.locator(`${CONTROL}[data-status="ready"]`).waitFor({ state: 'visible', timeout: 180_000 });
      await demo.click({ selector: TRANSCRIPT_VIEW, hud: false });
    },
  },
  {
    name: 'Play the call',
    run: async ({ demo, page }) => {
      await demo.caption({ value: 'A real call, transcribed as it is spoken', subtitle: SOURCE, position: 'top' });
      await demo.click({ selector: '[data-testid="product-demo.play"]', label: 'Play the call' });
      // Only what the recognizer hears reliably.
      await until(page, shows, [MEETING, 'architecture diagram'], 120_000, 'Kofi was not transcribed.');
    },
  },
  {
    name: 'Watch Kai work',
    run: async ({ demo, page }) => {
      await demo.caption({ value: "Kai's chat shows the work", subtitle: SOURCE, position: 'top' });
      await until(page, shows, [CHAT, 'architecture diagram'], 60_000, "Kai's chat never showed the question.");
      await until(page, (selector) => !!document.querySelector(selector), ARTIFACT, 600_000, 'Kai made no drawing.');
    },
  },
  {
    name: "Read Kai's reply",
    run: async ({ demo, page }) => {
      await until(
        page,
        (selector) => document.querySelector(selector)?.dataset.status === 'done',
        CONTROL,
        600_000,
        'Kai did not reply in the transcript.',
      );
      await demo.caption({ value: 'Kai replies with the diagram', subtitle: SOURCE, position: 'top' });
      await demo.sleep({ ms: 4_000 });
    },
  },
];
