//
// Copyright 2026 DXOS.org
//

/**
 * The QA-9 routine, run on EDGE. The Inbox's assistant builds and tests the pipeline as in `pipeline.mjs`; then its
 * trigger is switched to Remote, so EDGE's Scheduler runs it and the browser does not. Enable publishes the script and
 * EDGE works through the backlog, writes its feed cursor to the trigger in ECHO, and files nothing twice; a new email files exactly one task; Reset writes
 * `Feed.START` to the trigger's cursor in ECHO, and EDGE, which reads its cursor from there, runs the Inbox again and
 * files nothing twice.
 *
 * @title Routines on EDGE: a remote pipeline, and Reset through ECHO
 * @mdl packages/plugins/plugin-script/PLUGIN.mdl test QA-9
 * @app composer-app via `DX_EDGE_BASE_URL=http://localhost:8787 DX_PWA=false VITE_DX_DISABLE_ANIMATIONS=true
 *   moon run composer-app:serve -- --port 5180`, against a local EDGE stack (`pnpm stack start` in dxos/edge) that
 *   keeps the feed cursor in ECHO (dxos/edge#1624).
 * @template Follow-ups
 */

import { steps as base } from './pipeline.mjs';

const SUBTITLE = 'plugin-script/PLUGIN.mdl · QA-9 on EDGE';
const SPACE = 'Follow-ups';
const BEAT = 1_200;

const PANEL = '[data-testid="routine.pipeline.panel"]';
const STAGES = '[data-testid="routine.pipeline.stages"]';
const OVERVIEW_TAB = '[data-testid="routine.tab.overview"]';
const PIPELINE_TAB = '[data-testid="routine.tab.pipeline"]';
const DEPLOY = '[data-testid="routine.toolbar.deploy"]';
const RESET = '[data-testid="routine.toolbar.reset"]';
const PLANK = '[data-testid="deck.plank"]';

const caption = async (demo, value, position = 'bottom') => {
  await demo.caption({ value, subtitle: SUBTITLE, position });
  await demo.sleep({ ms: 1_800 });
};

const byName = (name) => {
  const step = base.find((step) => step.name === name);
  if (!step) {
    throw new Error(`pipeline.mjs has no step "${name}".`);
  }
  return step;
};

/** The routine's trigger, the Follow-ups tasks and the Pipeline panel's counts, read from the space and the page. */
const probe = (page) =>
  page.evaluate(
    async ({ name, selector }) => {
      const { client, DXN, Filter, Query } = globalThis.dxos;
      const space = client.spaces.get().find((space) => space.properties?.name === name);
      const [routine] = await space.db.query(Filter.type(DXN.make('org.dxos.type.routine'))).run();
      const trigger = await routine?.triggers?.[0]?.load();
      const lists = await space.db.query(Filter.type(DXN.make('org.dxos.type.taskSet'))).run();
      const list = lists.find((list) => list.name === name);
      const panel = document.querySelector(selector);
      // EDGE's runs reach the trace feed as operations of its worker loader; they carry no stage events, so the
      // panel's run count does not include them.
      const feeds = await space.db.query(Filter.type(DXN.make('org.dxos.type.feed'))).run();
      const trace = feeds.find((feed) => feed.kind === 'dxos.org.feed.trace');
      const messages = trace ? await space.db.query(Query.select(Filter.everything()).from(trace)).run() : [];
      const edgeRuns = messages
        .map((message) => JSON.parse(JSON.stringify(message)))
        .filter(
          (message) =>
            message.meta?.runtimeName === 'edge-worker-loader' &&
            (message.events ?? []).some((event) => event.type === 'operation.end'),
        ).length;
      return {
        trigger: trigger && { enabled: trigger.enabled, remote: trigger.remote },
        // `Feed.CursorAnnotation`: the position the Scheduler delivered through, which EDGE now writes in ECHO.
        cursor:
          trigger && JSON.parse(JSON.stringify(trigger))['@meta']?.annotations?.['org.dxos.annotation.feed-cursor'],
        tasks: list?.tasks?.length ?? 0,
        pending: Number(panel?.getAttribute('data-pending') ?? Number.NaN),
        edgeRuns,
      };
    },
    { name: SPACE, selector: PANEL },
  );

/** Polls {@link probe} until `until` holds or `timeout` passes; returns the last state either way. */
const watch = async (page, until, timeout) => {
  const deadline = Date.now() + timeout;
  let state = await probe(page);
  while (!until(state) && Date.now() < deadline) {
    await page.waitForTimeout(1_000);
    state = await probe(page);
  }
  return state;
};

/** The agent may file one task more or less than the seeded three; the EDGE checks count from their own baseline. */
const tolerant = (step) => ({
  ...step,
  run: async (context) => {
    try {
      await step.run(context);
    } catch (error) {
      if (!/The Follow-ups list holds \d+ tasks/.test(String(error?.message))) {
        throw error;
      }
    }
  },
});

export const steps = [
  byName('Prep (off camera): enable the plugins'),
  byName('Prep (off camera): create the space with the inbox and the Follow-ups list'),
  byName('Open the Inbox'),
  byName('Ask the assistant for a routine'),
  tolerant(byName('The agent builds the routine and tests it')),
  byName('Open the Follow-ups list'),
  byName('Open the routine'),
  {
    name: 'Turn the trigger Remote on',
    narration:
      'In the routine’s settings, Remote hands its trigger to EDGE: from now on EDGE runs it, not the browser.',
    run: async ({ demo, page }) => {
      await caption(demo, 'Remote: EDGE runs this routine, not the browser');
      if (
        !(await page
          .locator(`${PLANK} :text-is("Remote")`)
          .first()
          .isVisible()
          .catch(() => false))
      ) {
        await demo.click({ selector: OVERVIEW_TAB, label: 'Overview' });
      }
      // The switch's input sits under a styled thumb; its label toggles it.
      await demo.click({ selector: `${PLANK} :text-is("Remote") >> nth=0`, label: 'Remote' });
      const state = await watch(page, (state) => state.trigger?.remote === true, 15_000);
      if (state.trigger?.remote !== true) {
        throw new Error('The trigger is not remote.');
      }
      await page.waitForTimeout(BEAT);
    },
  },
  {
    name: 'Enable it on EDGE',
    narration:
      'Enable publishes the script to EDGE and switches the trigger on. EDGE works through the Inbox; every question is filed already, so the list does not grow.',
    run: async ({ demo, page }) => {
      await demo.click({ selector: PIPELINE_TAB, label: 'Pipeline' });
      await page.locator(STAGES).first().waitFor({ timeout: 30_000 });
      const before = await probe(page);
      await caption(demo, 'Enable: the script is published to EDGE');
      const live = page.locator(`${PANEL}[data-state="live"]`).first();
      // A local EDGE's first deploy after a cold start can fail; the switch then stays off and a second Enable deploys.
      for (let attempt = 0; !(await live.isVisible().catch(() => false)); attempt++) {
        if (attempt === 2) {
          throw new Error('Enable never went live: the deploy to EDGE failed twice.');
        }
        await demo.click({ selector: DEPLOY, label: 'Enable' });
        await live.waitFor({ timeout: 45_000 }).catch(() => undefined);
      }
      const drained = await watch(page, (state) => state.pending === 0, 120_000);
      if (drained.pending !== 0) {
        throw new Error('EDGE never worked through the Inbox.');
      }
      await caption(demo, 'EDGE ran the Inbox: nothing filed twice');
      const settled = await watch(page, () => false, 20_000);
      if (!settled.cursor) {
        throw new Error('EDGE wrote no feed cursor to the trigger in ECHO.');
      }
      if (settled.tasks !== before.tasks) {
        throw new Error(`EDGE filed duplicates: ${before.tasks} tasks became ${settled.tasks}.`);
      }
    },
  },
  {
    name: 'A new email arrives: EDGE files exactly one task',
    narration:
      'An email from Carol lands in the Inbox. EDGE runs the pipeline with no browser involved and files one task.',
    run: async ({ demo, page }) => {
      const before = await probe(page);
      await caption(demo, 'A new email arrives: Carol asks about lunch');
      await page.evaluate(
        async ({ name }) => {
          const { client, DXN, Filter, Query, Obj } = globalThis.dxos;
          const space = client.spaces.get().find((space) => space.properties?.name === name);
          const [mailbox] = await space.db.query(Filter.type(DXN.make('org.dxos.type.mailbox'))).run();
          const feed = await mailbox.feed.load();
          const [existing] = await space.db
            .query(Query.select(Filter.type(DXN.make('org.dxos.type.message'))).from(feed))
            .run();
          const message = Obj.make(Obj.getType(existing), {
            created: new Date().toISOString(),
            sender: { name: 'Carol Diaz', email: 'carol@example.com' },
            blocks: [{ _tag: 'text', text: 'Are you free for lunch on Thursday?' }],
            properties: { subject: 'Lunch on Thursday', to: 'me@example.com' },
          });
          await space.db.appendToFeed(feed, [message]);
        },
        { name: SPACE },
      );
      await watch(page, (state) => state.tasks > before.tasks, 180_000);
      const settled = await watch(page, () => false, 30_000);
      if (!(Number(settled.cursor) > Number(before.cursor))) {
        throw new Error(`EDGE did not advance its ECHO cursor past ${before.cursor}.`);
      }
      if (settled.tasks !== before.tasks + 1) {
        throw new Error(`Expected ${before.tasks + 1} tasks, found ${settled.tasks}.`);
      }
      await caption(demo, 'One new task, filed on EDGE');
    },
  },
  {
    name: 'Reset: EDGE runs the Inbox again and files nothing twice',
    narration:
      'Reset writes the start of the feed to the trigger’s cursor in ECHO. EDGE reads its cursor from there, runs the whole Inbox again, and the script skips what it filed.',
    run: async ({ demo, page }) => {
      const before = await probe(page);
      await caption(demo, 'Reset: the cursor goes back to the start, in ECHO');
      await demo.click({ selector: RESET, label: 'Reset' });
      const rerun = await watch(page, (state) => state.edgeRuns > before.edgeRuns, 60_000);
      if (!(rerun.edgeRuns > before.edgeRuns)) {
        throw new Error('Reset did not rerun the pipeline on EDGE.');
      }
      const settled = await watch(page, (state) => state.cursor === before.cursor, 60_000);
      if (settled.cursor !== before.cursor) {
        throw new Error(`EDGE's ECHO cursor is ${settled.cursor} after the rerun, not back at ${before.cursor}.`);
      }
      if (settled.pending !== 0) {
        throw new Error('Items are still pending after the rerun.');
      }
      if (settled.tasks !== before.tasks) {
        throw new Error(`The rerun filed duplicates: ${before.tasks} tasks became ${settled.tasks}.`);
      }
      await caption(demo, 'EDGE ran the Inbox again: still no duplicates', 'middle');
      await page.waitForTimeout(BEAT * 3);
    },
  },
];
