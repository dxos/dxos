//
// Copyright 2026 DXOS.org
//

/**
 * A support inbox whose pipeline is built from stages you pick. Every message runs through entity extraction, RDF
 * facts, research, a drafted reply, a document update and tasks; then the same inbox runs with only three of them.
 *
 * @title Support pipeline stages to pick from
 * @mdl packages/stories/stories-support/STORIES.mdl test QA-1
 * @app storybook-react, narrowed to stories-support, on :9009
 *
 *   DX_STORIES=stories/stories-support VITE_DX_DISABLE_ANIMATIONS=true moon run storybook-react:serve
 *   node .agents/skills/autocue/scripts/driver.mjs --port 7333 --out /tmp/demo \
 *     --url 'http://127.0.0.1:9009/iframe.html?id=stories-stories-support-support--default&viewMode=story'
 */

const SUBTITLE = 'from stories-support/STORIES.mdl QA-1';
// The loopback address, not `localhost`: Chromium tries IPv6 first, where storybook does not listen.
const ORIGIN = 'http://127.0.0.1:9009';
const story = (name) => `${ORIGIN}/iframe.html?id=stories-stories-support-support--${name}&viewMode=story`;

const STEP = '[data-testid="support.step"]';
const PLAY = '[data-testid="support.play"]';
const RUN = '[data-testid="support.run"]';
const item = (list) => `[data-testid="support.${list}.item"]`;
/** The newest card's row for a stage, once the stage has ended with `status`. */
const stage = (id, status) => `${RUN} >> nth=0 >> [data-stage="${id}"][data-status="${status}"]`;

/** A beat for the viewer after a visible change. */
const BEAT = 2_000;
/** The corpus the generators send. */
const MESSAGES = 12;

const caption = (demo, step, text) => demo.caption({ value: `Step ${step} — ${text}`, subtitle: SUBTITLE });

/** Waits until a list holds `total` rows; a step that did nothing fails here. */
const rows = async (page, list, total) => {
  for (let waited = 0; waited < 30_000; waited += 250) {
    if ((await page.locator(item(list)).count()) === total) {
      return;
    }
    await page.waitForTimeout(250);
  }
  throw new Error(`${list}: expected ${total} rows, found ${await page.locator(item(list)).count()}`);
};

export const steps = [
  {
    name: 'Prep (off camera): load the story',
    setup: true,
    run: async ({ demo, page }) => {
      await demo.goto({ url: story('default') });
      await page.locator(`${STEP}:not([disabled])`).waitFor({ timeout: 120_000 });
      await page.waitForTimeout(500);
      await demo.cut();
    },
  },
  {
    name: 'Send a question the documents answer',
    narration: 'A customer asks about the CPU time limit. The message runs through seven stages.',
    run: async ({ demo, page }) => {
      await demo.title({ value: 'Support pipeline', subtitle: 'Stages to pick from', hold: 3_600 });
      await caption(demo, 1, 'Click "Send next message"');
      await demo.click({ selector: STEP, label: 'Send next message' });
      await page.locator(stage('triage', 'success')).waitFor({ timeout: 30_000 });
      await rows(page, 'drafts', 1);
      await page.locator(`${item('drafts')}:has-text("Cites Workers platform limits: CPU time")`).waitFor();
      await demo.sleep({ ms: BEAT });
    },
  },
  {
    name: 'Send a question the documents cannot answer',
    narration:
      'No document answers the next question, so it is recorded in the document about its topic and becomes a task.',
    run: async ({ demo, page }) => {
      await caption(demo, 2, 'Click "Send next message" again');
      await demo.click({ selector: STEP, label: 'Send next message' });
      await page.locator(stage('triage', 'success')).waitFor({ timeout: 30_000 });
      await page.locator(`${stage('update', 'success')}:has-text("1 document updated")`).waitFor();
      await rows(page, 'tasks', 1);
      await rows(page, 'drafts', 1);
      await demo.hover({ selector: stage('update', 'success'), label: 'Update documents' });
      await demo.sleep({ ms: BEAT });
    },
  },
  {
    name: 'Let the rest arrive',
    narration:
      'The rest of the mail arrives. People and organizations are matched or created, and requests become tasks.',
    run: async ({ demo, page }) => {
      await caption(demo, 3, 'Click "Start the generators" and wait for the last message');
      await demo.click({ selector: PLAY, label: 'Start the generators' });
      // The generators send a message every 2.5 s; nothing new is shown while they do.
      await demo.speed({ factor: 4 });
      for (let waited = 0; waited < 90_000 && (await page.locator(RUN).count()) < MESSAGES; waited += 500) {
        await page.waitForTimeout(500);
      }
      await demo.speed({ factor: 1 });
      if ((await page.locator(RUN).count()) !== MESSAGES) {
        throw new Error(`expected ${MESSAGES} cards, found ${await page.locator(RUN).count()}`);
      }
      // The last message's research is made to fail; it still ends in a task.
      await page.locator(stage('research', 'failed')).waitFor({ timeout: 30_000 });
      await page.locator(stage('triage', 'success')).waitFor({ timeout: 30_000 });
      await demo.hover({ selector: stage('research', 'failed'), label: 'Research failed' });
      await demo.sleep({ ms: BEAT });
    },
  },
  {
    name: 'Pick three stages',
    narration:
      'The same inbox with three stages picked: with no research and no drafts, the question goes to a person.',
    run: async ({ demo, page }) => {
      await demo.clearCaption();
      // The story loads on camera, so the blank page is played fast.
      await demo.speed({ factor: 10 });
      await demo.goto({ url: story('picked'), hud: false });
      await page.locator(`${STEP}:not([disabled])`).waitFor({ timeout: 120_000 });
      // The story's own play test sends the first message as it loads.
      await rows(page, 'tasks', 1);
      await demo.speed({ factor: 1 });
      await caption(demo, 4, 'Open the Picked story and click "Send next message"');
      await demo.click({ selector: STEP, label: 'Send next message' });
      await rows(page, 'tasks', 2);
      await page.locator(stage('triage', 'success')).waitFor({ timeout: 30_000 });
      const stages = await page.locator(`${RUN} >> nth=0 >> [data-testid="support.run.stage"]`).count();
      if (stages !== 4) {
        throw new Error(`expected 4 stage rows, found ${stages}`);
      }
      await rows(page, 'drafts', 0);
      await demo.sleep({ ms: BEAT });
    },
  },
  {
    name: 'Close',
    narration: 'Each stage is a plain pipeline stage over the same message, so mail and Discord posts share them.',
    run: async ({ demo }) => {
      await demo.caption({
        value: 'Any subset of the six stages composes',
        subtitle: '@dxos/pipeline-support',
      });
      await demo.sleep({ ms: 10_000 });
    },
  },
];
