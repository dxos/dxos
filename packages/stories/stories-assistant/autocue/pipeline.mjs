//
// Copyright 2026 DXOS.org
//

/**
 * The life of a pipeline over the support inbox. The chat asks for one; the agent creates it, writes its script and
 * tests it against the mail already there. The pipeline shows what each stage did, and the sheet fills. The chat asks
 * for a change and sees the new result. Then the user deploys it, each new message is a run, and Reset runs it over the
 * inbox from the beginning.
 *
 * @title Pipelines: ask, test, change, deploy
 * @mdl packages/plugins/plugin-script/PLUGIN.mdl test QA-8
 * @app storybook via `DX_STORIES=stories/stories-assistant,stories/stories-support VITE_DX_DISABLE_ANIMATIONS=true moon run storybook-react:serve`
 *   on :9009, story `stories-stories-assistant-chat-pipeline--default` in isolation mode
 * @driver `run` with `"countdown": false`: the countdown cues a person recording by hand, and the take opens on its
 *   title instead
 */

const SUBTITLE = 'plugin-script/PLUGIN.mdl · QA-8';
const STEP = '[data-testid="support.step"]';
const MESSAGES = '[data-testid="support.messages.item"]';
const COMPOSER = '[data-testid="assistant.prompt"] .cm-content';
const PIPELINE = '[data-testid="routine.pipeline"]';
const STAGES = '[data-testid="routine.pipeline.stage"]';
const RESET = '[data-testid="routine.toolbar.reset"]';
const DEPLOY = '[data-testid="routine.toolbar.deploy"]';
const GRID = '.dx-grid';
const PROMPT = 'Build a pipeline that counts the support mail from each sender into the Email counts sheet.';
const CHANGE =
  'Change it: count by company instead, using the domain of the sender address, and skip personal addresses like gmail.com.';
const AGENT_TIMEOUT = 420_000;
const BEAT = 1_200;

const caption = async (demo, value, position = 'middle') => {
  await demo.caption({ value, subtitle: SUBTITLE, position });
  await demo.sleep({ ms: 1_800 });
};

/** The senders' names, since the prompt does not say whether a row is keyed by a sender's address or name. */
const NAMES = {
  'ada@lumenlabs.example': 'Ada Okafor',
  'ben@lumenlabs.example': 'Ben Ruiz',
  'chen@northwind.example': 'Chen Wei',
  'dara@quantahealth.example': 'Dara Singh',
};

/** Whether each key's row in the Email counts sheet, by the key or its other name, holds the count; runs in the page. */
const countsShown = ({ grid, expected, names }) => {
  const cells = [...document.querySelectorAll(`${grid} [data-dx-grid-plane="grid"] [aria-rowindex]`)];
  const rows = new Map();
  for (const cell of cells) {
    const row = cell.getAttribute('aria-rowindex');
    rows.set(row, [...(rows.get(row) ?? []), (cell.textContent ?? '').trim()]);
  }
  return Object.entries(expected).every(([key, count]) =>
    [...rows.values()].some((row) => (row.includes(key) || row.includes(names[key])) && row.includes(String(count))),
  );
};

const waitForCounts = (page, expected, timeout = 30_000) =>
  page.waitForFunction(countsShown, { grid: GRID, expected, names: NAMES }, { timeout, polling: 250 });

const hasCounts = (page, expected) => page.evaluate(countsShown, { grid: GRID, expected, names: NAMES });

/** Whether a line of the chat thread, not the composer, holds `text`; runs in the page. */
const inThread = (text) =>
  [...document.querySelectorAll('.cm-line')].some(
    (line) => !line.closest('[data-testid="assistant.prompt"]') && line.textContent?.includes(text),
  );

/** The first six messages of the generator's corpus, by sender. */
const BY_SENDER = {
  'ada@lumenlabs.example': 1,
  'chen@northwind.example': 2,
  'ben@lumenlabs.example': 2,
  'dara@quantahealth.example': 1,
};

/** The same six, by the company of the sender's address. */
const BY_COMPANY = { 'lumenlabs.example': 3, 'northwind.example': 2, 'quantahealth.example': 1 };

/** Messages 7 to 9, from Ada, Dara and Eli, whose gmail address the pipeline skips. */
const BY_COMPANY_AFTER = { 'lumenlabs.example': 4, 'northwind.example': 2, 'quantahealth.example': 2 };

const pipelineState = (page) =>
  page.evaluate((selector) => document.querySelector(selector)?.getAttribute('data-state'), PIPELINE);

/** Waits until the pipeline has `runs` runs, the newest passed, and the sheet holds `expected`. */
const waitForTest = async (page, runs, expected) => {
  await page.waitForFunction(
    ({ pipeline, runs }) =>
      document.querySelector(pipeline)?.getAttribute('data-state') === 'tested' &&
      Number(document.querySelector(pipeline)?.getAttribute('data-runs')) >= runs,
    { pipeline: PIPELINE, runs },
    { timeout: AGENT_TIMEOUT, polling: 500 },
  );
  await waitForCounts(page, expected, AGENT_TIMEOUT);
};

/** Types a prompt into the chat and sends it. */
const ask = async (demo, page, prompt) => {
  await demo.click({ selector: COMPOSER, label: 'Prompt' });
  // Cleared first, so a step that is run again does not add to what its last try typed.
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.press('Backspace');
  // Typed through the keyboard, which has no per-gesture timeout: a long prompt outlasts one on a busy machine.
  await page.keyboard.type(prompt, { delay: 25 });
  await page.waitForTimeout(600);
  await demo.press({ key: 'Enter', hud: false });
  // Sent once a line of the thread, not the composer, holds it.
  await page.waitForFunction(inThread, prompt, { timeout: 30_000, polling: 250 });
  await page.waitForTimeout(BEAT);
};

/**
 * Clicks "Send next message" until the inbox holds `total` messages, waiting for each to land, so a step that
 * restarts partway sends only the rest.
 */
const sendMessages = async (demo, page, total, beat = BEAT) => {
  for (let before = await page.locator(MESSAGES).count(); before < total; before++) {
    // The button is disabled while the last message is still being delivered.
    await page.waitForFunction((selector) => document.querySelector(selector)?.disabled === false, STEP, {
      timeout: 30_000,
    });
    await demo.click({ selector: STEP, label: 'Send next message' });
    await page.waitForFunction(
      ({ selector, before }) => document.querySelectorAll(selector).length > before,
      { selector: MESSAGES, before },
      { timeout: 15_000 },
    );
    await page.waitForTimeout(beat);
  }
};

export const steps = [
  {
    name: 'Open the story',
    setup: true,
    run: async ({ page }) => {
      await page.locator(STEP).first().waitFor({ state: 'visible', timeout: 180_000 });
      await page.locator('[data-testid="assistant.prompt"]').first().waitFor({ state: 'visible', timeout: 60_000 });
    },
  },
  {
    name: 'Mail arrives',
    done: async ({ page }) => (await page.locator(MESSAGES).count()) >= 6,
    narration: 'Support mail arrives in the inbox: six messages from four senders. There is no pipeline yet.',
    run: async ({ demo, page }) => {
      // The story's boot is not the demo: the take starts here.
      await demo.cut();
      await demo.title({ value: 'Pipelines', subtitle: 'Ask, test, change, deploy', hold: 3_000 });
      await caption(demo, 'Support mail arrives');
      await sendMessages(demo, page, 6, BEAT / 3);
    },
  },
  {
    name: 'Ask the chat for a pipeline',
    done: async ({ page }) => page.evaluate(inThread, PROMPT),
    narration: 'The chat asks for a pipeline that counts the mail from each sender into the sheet.',
    run: async ({ demo, page }) => {
      await caption(demo, 'Ask the chat for a pipeline');
      await ask(demo, page, PROMPT);
    },
  },
  {
    name: 'The agent builds the pipeline and tests it',
    narration:
      'The agent creates the pipeline, writes its script and tests it against the mail already there. The pipeline shows each stage with what went in and what came out, how many items wait and how many outputs it made, and the sheet fills.',
    run: async ({ demo, page }) => {
      await caption(demo, 'The agent builds it and tests it on the mail so far');
      await demo.speed({ factor: 8 });
      await waitForTest(page, 1, BY_SENDER);
      // Let the agent finish its reply before the clock runs at normal speed again.
      await page.waitForTimeout(15_000);
      await demo.speed({ factor: 1 });
      if ((await page.locator(STAGES).count()) === 0) {
        throw new Error('The pipeline shows no stages: the script ran no @dxos/pipeline stage.');
      }
      await caption(demo, 'Tested: each stage, with what went in and what came out');
      await page.waitForTimeout(BEAT * 3);
    },
  },
  {
    name: 'Ask for a change',
    done: async ({ page }) => page.evaluate(inThread, CHANGE),
    narration: 'The result is one row per sender. The user wants companies instead, without personal addresses.',
    run: async ({ demo, page }) => {
      await caption(demo, 'Ask for a change');
      await ask(demo, page, CHANGE);
    },
  },
  {
    name: 'The agent changes the pipeline and tests it again',
    narration:
      'The agent rewrites the script and tests it again. The stages and their counts change, and the sheet now holds a row per company.',
    run: async ({ demo, page }) => {
      await caption(demo, 'The agent changes it and tests again');
      await demo.speed({ factor: 8 });
      await waitForTest(page, 2, BY_COMPANY);
      await page.waitForTimeout(15_000);
      await demo.speed({ factor: 1 });
      await caption(demo, 'New stages, new result: a row per company');
      await page.waitForTimeout(BEAT * 3);
    },
  },
  {
    name: 'Deploy the pipeline',
    done: async ({ page }) => (await pipelineState(page)) === 'live',
    narration: 'Deploy switches the pipeline on. It catches up on the mail already there, then waits for more.',
    run: async ({ demo, page }) => {
      await caption(demo, 'Deploy it');
      await demo.click({ selector: DEPLOY, label: 'Deploy' });
      await page.waitForFunction(
        (selector) => document.querySelector(selector)?.getAttribute('data-state') === 'live',
        PIPELINE,
        { timeout: 30_000 },
      );
      await page.waitForFunction(
        (selector) => document.querySelector(selector)?.getAttribute('data-pending') === '0',
        PIPELINE,
        { timeout: 30_000 },
      );
      await caption(demo, 'Live: nothing left to process');
      await page.waitForTimeout(BEAT * 2);
    },
  },
  {
    name: 'New mail runs the pipeline',
    done: async ({ page }) => (await page.locator(MESSAGES).count()) >= 9 && hasCounts(page, BY_COMPANY_AFTER),
    narration:
      'Three more messages arrive. Each is a run of the pipeline, with no one clicking Test: the counts follow, and the mail from a gmail address adds no row.',
    run: async ({ demo, page }) => {
      await caption(demo, 'New mail runs the pipeline by itself');
      await sendMessages(demo, page, 9);
      await waitForCounts(page, BY_COMPANY_AFTER, 60_000);
      if (await hasCounts(page, { 'gmail.com': 1 })) {
        throw new Error('The sheet holds a row for gmail.com, which the pipeline was asked to skip.');
      }
      await page.waitForTimeout(BEAT * 2);
    },
  },
  {
    name: 'Reset the pipeline to the beginning',
    narration: 'Reset sends the pipeline back to the first message, so it runs over the whole inbox again.',
    run: async ({ demo, page }) => {
      await caption(demo, 'Reset it: it runs over the inbox from the beginning');
      const runs = () =>
        page.evaluate((selector) => Number(document.querySelector(selector)?.getAttribute('data-runs')), PIPELINE);
      const before = await runs();
      await demo.click({ selector: RESET, label: 'Reset' });
      await page.waitForFunction(
        ({ selector, before }) => {
          const panel = document.querySelector(selector);
          return Number(panel?.getAttribute('data-runs')) > before && panel?.getAttribute('data-pending') === '0';
        },
        { selector: PIPELINE, before },
        { timeout: 60_000 },
      );
      await waitForCounts(page, BY_COMPANY_AFTER, 60_000);
      await page.waitForTimeout(BEAT * 2);
    },
  },
  {
    name: 'Close on the pipeline',
    narration:
      'A pipeline is a routine backed by a script: built and tested by the agent, inspected and changed by the user, and run on every new item once deployed.',
    run: async ({ page }) => {
      await page.waitForTimeout(BEAT * 8);
    },
  },
];
