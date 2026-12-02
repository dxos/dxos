//
// Copyright 2026 DXOS.org
//

/**
 * The support inbox, automated with a script: mail arrives, the script runs once and counts each sender's email into a
 * sheet, then a routine runs it on every new message — its trigger fires the Script object itself. The script reads the
 * mailbox from a cursor it keeps on the sheet, so each run adds only the mail since the last.
 *
 * @title Support: a script on every new message
 * @mdl packages/plugins/plugin-script/PLUGIN.mdl test QA-5
 * @app storybook via `DX_STORIES=stories/stories-assistant,stories/stories-support VITE_DX_DISABLE_ANIMATIONS=true moon run storybook-react:serve`
 *   on :9009, story `stories-stories-assistant-chat-sendertally--run-on-new-mail` in isolation mode
 */

const SUBTITLE = 'plugin-script/PLUGIN.mdl · QA-5';
const STEP = '[data-testid="support.step"]';
const RUN_ONCE = '[data-testid="script.run"]';
const AUTOMATE = '[data-testid="support.automate"]';
const ROUTINES = '[data-testid="support.routines.item"]';
const MESSAGES = '[data-testid="support.messages.item"]';
const GRID = '.dx-grid';
const BEAT = 1_200;

const caption = async (demo, value, position = 'bottom') => {
  await demo.caption({ value, subtitle: SUBTITLE, position });
  await demo.sleep({ ms: 1_800 });
};

/** Each sender's row in the Email counts sheet holds the count. */
const waitForCounts = (page, expected, timeout = 30_000) =>
  page.waitForFunction(
    ({ grid, expected }) => {
      const cells = [...document.querySelectorAll(`${grid} [data-dx-grid-plane="grid"] [aria-rowindex]`)];
      const rows = new Map();
      for (const cell of cells) {
        const row = cell.getAttribute('aria-rowindex');
        rows.set(row, [...(rows.get(row) ?? []), (cell.textContent ?? '').trim()]);
      }
      return Object.entries(expected).every(([email, count]) =>
        [...rows.values()].some((row) => row.includes(email) && row.includes(String(count))),
      );
    },
    { grid: GRID, expected },
    { timeout, polling: 250 },
  );

/** Sends messages until the Messages column holds `target`, so a step replayed after a partial send tops up. */
const sendUntil = async (demo, page, target) => {
  while ((await page.locator(MESSAGES).count()) < target) {
    const before = await page.locator(MESSAGES).count();
    await demo.click({ selector: STEP, label: 'Send next message' });
    await page.waitForFunction(
      ({ selector, before }) => document.querySelectorAll(selector).length > before,
      { selector: MESSAGES, before },
      { timeout: 15_000 },
    );
    await page.waitForTimeout(BEAT);
  }
};

export const steps = [
  {
    name: 'Open the story',
    setup: true,
    run: async ({ page }) => {
      await page.locator(STEP).first().waitFor({ state: 'visible', timeout: 180_000 });
      await page.locator(RUN_ONCE).first().waitFor({ state: 'visible', timeout: 60_000 });
      await page.waitForTimeout(2_000);
    },
  },
  {
    name: 'Send a few messages',
    done: async ({ page }) => (await page.locator(MESSAGES).count()) >= 3,
    narration: 'Support mail arrives. The script beside it would count them into the sheet, but nothing runs it yet.',
    run: async ({ demo, page }) => {
      await demo.title({ value: 'Support', subtitle: 'A script on every new message', hold: 3_000 });
      await caption(demo, 'Mail arrives; nothing runs the script yet');
      await sendUntil(demo, page, 3);
      if ((await page.locator(ROUTINES).count()) > 0) {
        throw new Error('A routine exists before one was added.');
      }
      await page.waitForTimeout(BEAT);
    },
  },
  {
    name: 'Run the script once',
    done: async ({ page }) => (await page.locator(`${GRID} :text-is("ada@lumenlabs.example")`).count()) > 0,
    narration:
      'Run once runs the script here, in the page, against this space: it counts the mail so far into the sheet.',
    run: async ({ demo, page }) => {
      await caption(demo, 'Run once: the script counts the mail so far', 'middle');
      await demo.click({ selector: RUN_ONCE, label: 'Run once' });
      await waitForCounts(page, {
        'ada@lumenlabs.example': 1,
        'chen@northwind.example': 1,
        'ben@lumenlabs.example': 1,
      });
      await page.waitForTimeout(BEAT * 2);
    },
  },
  {
    name: 'Run it on new mail',
    done: async ({ page }) => (await page.locator(ROUTINES).count()) > 0,
    narration:
      'Now have it run by itself. The same operation the assistant calls adds a routine whose trigger, on the mailbox feed, fires the Script.',
    run: async ({ demo, page }) => {
      await caption(demo, 'Have it run on every new message');
      await demo.click({ selector: AUTOMATE, label: 'Run the script on new mail' });
      await page.locator(ROUTINES).first().waitFor({ state: 'visible', timeout: 30_000 });
      await caption(demo, 'A routine now fires the Script on each message');
      await page.waitForTimeout(BEAT);
    },
  },
  {
    name: 'Send more messages',
    done: async ({ page }) => (await page.locator(MESSAGES).count()) >= 6,
    narration:
      'Each new message fires the routine, and the script adds only that message to the sheet, with no one clicking Run once.',
    run: async ({ demo, page }) => {
      await caption(demo, 'New mail updates the sheet by itself', 'middle');
      await sendUntil(demo, page, 6);
    },
  },
  {
    // No `done`: the check runs on every replay, so a restart cannot skip it.
    name: 'See the sheet update',
    run: async ({ page }) => {
      await waitForCounts(page, {
        'ada@lumenlabs.example': 1,
        'chen@northwind.example': 2,
        'ben@lumenlabs.example': 2,
        'dara@quantahealth.example': 1,
      });
      await page.waitForTimeout(BEAT * 2);
    },
  },
  {
    name: 'Close on the sheet',
    narration: 'A script is an operation: a trigger fires the Script object itself, here in the page, on local data.',
    run: async ({ page }) => {
      await page.waitForTimeout(BEAT * 8);
    },
  },
];
