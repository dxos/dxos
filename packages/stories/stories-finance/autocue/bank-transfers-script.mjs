//
// Copyright 2026 DXOS.org
//

/**
 * Bank mail into a portfolio with a script: the Script runs its own @dxos/pipeline stages over the mailbox and records
 * only the bank transfers, in and out, through plugin-finance's AddTransactions, resolved by key. Run once imports the mail so far, then
 * a routine runs the script on each new message.
 *
 * @title Finance: bank transfers from mail, with a pipeline script
 * @mdl packages/plugins/plugin-script/PLUGIN.mdl test QA-6
 * @app storybook via `DX_STORIES=stories/stories-finance VITE_DX_DISABLE_ANIMATIONS=true moon run storybook-react:serve`
 *   on :9009, story `stories-stories-finance-banktransfersscript--default` in isolation mode
 */

const SUBTITLE = 'plugin-script/PLUGIN.mdl · QA-6';
const RUN_ONCE = '[data-testid="script.run"]';
const DELIVER = '[data-testid="bank.deliver"]';
const AUTOMATE = '[data-testid="bank.automate"]';
const MAIL = '[data-testid="bank.mail.item"]';
const TRANSFERS = '[data-testid="bank.transfers.item"]';
const RETAIL = `${TRANSFERS}:not([data-kind="deposit"]):not([data-kind="transfer"])`;
/** Transfers in the mail present when the story opens, and in the whole fixture mailbox. */
const INITIAL_TRANSFERS = 7;
const ALL_TRANSFERS = 9;
const ALL_MAIL = 35;
const BEAT = 1_200;

const caption = async (demo, value, position = 'bottom') => {
  await demo.caption({ value, subtitle: SUBTITLE, position });
  await demo.sleep({ ms: 1_800 });
};

/** Waits for the portfolio to list `count` transactions and none of them retail. */
const waitForTransfers = async (page, count, timeout = 60_000) => {
  await page.waitForFunction(
    ({ selector, count }) => document.querySelectorAll(selector).length === count,
    { selector: TRANSFERS, count },
    { timeout, polling: 250 },
  );
  if ((await page.locator(RETAIL).count()) > 0) {
    throw new Error('A retail transaction was recorded.');
  }
};

export const steps = [
  {
    name: 'Open the story',
    setup: true,
    run: async ({ page }) => {
      await page.locator(DELIVER).first().waitFor({ state: 'visible', timeout: 180_000 });
      await page.locator(RUN_ONCE).first().waitFor({ state: 'visible', timeout: 60_000 });
      await page.waitForTimeout(2_000);
    },
  },
  {
    name: 'Run the script once',
    done: async ({ page }) => (await page.locator(TRANSFERS).count()) >= INITIAL_TRANSFERS,
    narration:
      'Bank mail sits in a mailbox. The script beside it runs a pipeline over the messages: keep the bank transfers, parse them, and record them in the Bank portfolio.',
    run: async ({ demo, page }) => {
      await demo.title({ value: 'Bank transfers from mail', subtitle: 'A pipeline in a script', hold: 3_000 });
      await caption(demo, 'Bank mail: transfers, card payments, codes, statements, offers');
      await page.waitForTimeout(BEAT);
      await caption(demo, 'Run once: the script pipelines the mail into transfers', 'middle');
      await demo.click({ selector: RUN_ONCE, label: 'Run once' });
      await waitForTransfers(page, INITIAL_TRANSFERS);
      await caption(demo, 'Only transfers in and out are recorded; retail is skipped');
      await page.waitForTimeout(BEAT * 2);
    },
  },
  {
    name: 'Run it on new mail',
    done: async ({ page }) => page.locator(AUTOMATE).isDisabled(),
    narration:
      'Now have it run by itself: a routine whose trigger on the mailbox fires the Script on every new message.',
    run: async ({ demo, page }) => {
      await caption(demo, 'Have the script run on every new message');
      await demo.click({ selector: AUTOMATE, label: 'Run on new mail' });
      await page.waitForFunction((selector) => document.querySelector(selector)?.disabled === true, AUTOMATE, {
        timeout: 30_000,
      });
      await page.waitForTimeout(BEAT);
    },
  },
  {
    name: 'Deliver the rest of the mail',
    done: async ({ page }) => (await page.locator(MAIL).count()) >= ALL_MAIL,
    narration:
      'New mail arrives. Each transfer lands in the portfolio with no one clicking Run once; the card payments do not.',
    run: async ({ demo, page }) => {
      await caption(demo, 'New mail arrives; the routine runs the script', 'middle');
      while ((await page.locator(MAIL).count()) < ALL_MAIL) {
        const before = await page.locator(MAIL).count();
        await demo.click({ selector: DELIVER, label: 'Deliver next mail' });
        await page.waitForFunction(
          ({ selector, before }) => document.querySelectorAll(selector).length > before,
          { selector: MAIL, before },
          { timeout: 15_000 },
        );
        await page.waitForTimeout(BEAT * 2);
      }
    },
  },
  {
    // No `done`: the check runs on every replay, so a restart cannot skip it.
    name: 'See only the transfers recorded',
    run: async ({ demo, page }) => {
      await waitForTransfers(page, ALL_TRANSFERS);
      await caption(demo, `${ALL_TRANSFERS} transfers recorded, and no retail`);
      await page.waitForTimeout(BEAT * 2);
    },
  },
  {
    name: 'Close on the portfolio',
    narration:
      'The importer is a script in the space: it runs here in the page, on local data, and an agent can read, change and rerun it.',
    run: async ({ page }) => {
      await page.waitForTimeout(BEAT * 8);
    },
  },
];
