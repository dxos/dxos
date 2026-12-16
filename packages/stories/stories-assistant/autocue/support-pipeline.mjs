//
// Copyright 2026 DXOS.org
//

/**
 * The agent grows a support inbox's pipeline a stage at a time. It writes a first pipeline that only matches each
 * sender to a person and an organization, and tests it; more mail arrives and the user asks for the facts stage; then
 * for triage. The pipeline keeps its own position in the feed, so each test reads only the mail since the last, and
 * each message's card in the routine shows the stages it went through. The last column shows what they made.
 *
 * @title Grow a support pipeline, a stage at a time
 * @mdl packages/plugins/plugin-script/PLUGIN.mdl test QA-10
 * @app storybook via `DX_STORIES=stories/stories-assistant,stories/stories-support VITE_DX_DISABLE_ANIMATIONS=true moon run storybook-react:serve`
 *   on :9009, story `stories-stories-assistant-chat-supportpipeline--default` in isolation mode
 * @driver `run` with `"countdown": false`
 */

const SUBTITLE = 'plugin-script/PLUGIN.mdl · QA-10';
const STEP = '[data-testid="support.step"]';
const MESSAGES = '[data-testid="support.messages.item"]';
const COMPOSER = '[data-testid="assistant.prompt"] .cm-content';
const PIPELINE = '[data-testid="routine.pipeline"]';
const ITEM = '[data-testid="routine.pipeline.item"]';
const PANEL = '[data-testid="routine.pipeline.items.panel"]';
const ITEMS_TAB = '[data-testid="routine.tab.items"]';
const PIPELINE_TAB = '[data-testid="routine.tab.pipeline"]';
const STAGES = '[data-testid="routine.pipeline.stages"]';
const FIRST =
  'Build a pipeline over the support inbox from the support stages. For now it should only match each sender to a person and an organization.';
const FACTS = "Add the facts stage, so it reads each message's statements, questions and requests.";
const TRIAGE = 'Now add triage: file a task in the Support list for each request and question.';
const AGENT_TIMEOUT = 420_000;
const BEAT = 1_200;

const caption = async (demo, value, position = 'middle') => {
  await demo.caption({ value, subtitle: SUBTITLE, position });
  await demo.sleep({ ms: 1_800 });
};

/** Whether a line of the chat thread, not the composer, holds `text`; runs in the page. */
const inThread = (text) =>
  [...document.querySelectorAll('.cm-line')].some(
    (line) => !line.closest('[data-testid="assistant.prompt"]') && line.textContent?.includes(text),
  );

/** Waits until the routine has `runs` tested runs, opens its Items tab, and waits for `count` cards with `stages`. */
const waitForTest = async (demo, page, runs, stages, count) => {
  // The Overview carries the state; once the Items tab is open only its panel is there, with the same counts.
  await page.waitForFunction(
    ({ pipeline, panel, runs }) => {
      const overview = document.querySelector(pipeline);
      const element = overview ?? document.querySelector(panel);
      return (
        (overview === null || overview.getAttribute('data-state') === 'tested') &&
        Number(element?.getAttribute('data-runs')) >= runs
      );
    },
    { pipeline: PIPELINE, panel: PANEL, runs },
    { timeout: AGENT_TIMEOUT, polling: 500 },
  );
  // The Items tab is hidden while its per-item view is broken; the Pipeline tab's chain shows the stages instead.
  if ((await page.locator(ITEMS_TAB).count()) === 0) {
    await demo.click({ selector: PIPELINE_TAB, label: 'Pipeline' });
    await page.waitForFunction(
      ({ chain, stages }) => {
        const text = document.querySelector(chain)?.textContent ?? '';
        return stages.every((stage) => text.includes(stage));
      },
      { chain: STAGES, stages },
      { timeout: 60_000, polling: 500 },
    );
    return;
  }
  // The routine opens on its Overview; the cards are on the Items tab.
  if ((await page.locator(ITEM).count()) === 0) {
    await demo.click({ selector: ITEMS_TAB, label: 'Items' });
  }
  await page.waitForFunction(
    ({ item, stages, count }) =>
      [...document.querySelectorAll(item)].filter((card) =>
        stages.every((stage) =>
          card.querySelector(
            `[data-testid="routine.pipeline.item.stage"][data-stage="${stage}"][data-status="success"]`,
          ),
        ),
      ).length >= count,
    { item: ITEM, stages, count },
    { timeout: 60_000, polling: 500 },
  );
};

/** Types a prompt into the chat and sends it. */
const ask = async (demo, page, prompt) => {
  await demo.click({ selector: COMPOSER, label: 'Prompt' });
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.press('Backspace');
  await page.keyboard.type(prompt, { delay: 25 });
  await page.waitForTimeout(600);
  await demo.press({ key: 'Enter', hud: false });
  await page.waitForFunction(inThread, prompt, { timeout: 30_000, polling: 250 });
  await page.waitForTimeout(BEAT);
};

/** Clicks "Send next message" until the inbox holds `total` messages, waiting for each to land. */
const sendMessages = async (demo, page, total, beat = BEAT) => {
  for (let before = await page.locator(MESSAGES).count(); before < total; before++) {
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

/** Runs at 8x while the agent works, then lets its reply finish at normal speed. */
const whileAgentWorks = async (demo, page, wait) => {
  await demo.speed({ factor: 8 });
  await wait();
  await page.waitForTimeout(15_000);
  await demo.speed({ factor: 1 });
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
    done: async ({ page }) => (await page.locator(MESSAGES).count()) >= 3,
    run: async ({ demo, page }) => {
      await demo.cut();
      await demo.title({ value: 'Support pipeline', subtitle: 'Grown a stage at a time', hold: 3_000 });
      await caption(demo, 'Support mail arrives');
      await sendMessages(demo, page, 3, BEAT / 2);
    },
  },
  {
    name: 'Ask for a pipeline that matches the senders',
    done: async ({ page }) => page.evaluate(inThread, FIRST),
    run: async ({ demo, page }) => {
      await caption(demo, 'Ask for a first, simple pipeline');
      await ask(demo, page, FIRST);
    },
  },
  {
    name: 'The agent builds it and tests it',
    run: async ({ demo, page }) => {
      await caption(demo, 'The agent writes the script and tests it');
      await whileAgentWorks(demo, page, () => waitForTest(demo, page, 1, ['ingest', 'entities'], 3));
      await caption(demo, 'Each message, through ingest and entities');
      await page.waitForTimeout(BEAT * 3);
    },
  },
  {
    name: 'Add the facts stage',
    run: async ({ demo, page }) => {
      await caption(demo, 'More mail, and a second stage');
      await sendMessages(demo, page, 5);
      await ask(demo, page, FACTS);
      await whileAgentWorks(demo, page, () => waitForTest(demo, page, 2, ['ingest', 'entities', 'facts'], 2));
      await caption(demo, 'Only the new mail runs, now through facts');
      await page.waitForTimeout(BEAT * 3);
    },
  },
  {
    name: 'Add triage',
    run: async ({ demo, page }) => {
      await caption(demo, 'More mail, and triage');
      await sendMessages(demo, page, 7);
      await ask(demo, page, TRIAGE);
      await whileAgentWorks(demo, page, () => waitForTest(demo, page, 3, ['ingest', 'entities', 'facts', 'triage'], 2));
      await caption(demo, 'Four stages: people, facts and tasks');
      await page.waitForTimeout(BEAT * 6);
    },
  },
];
