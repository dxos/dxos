//
// Copyright 2026 DXOS.org
//

/**
 * Ask the assistant for a pipeline, in Composer. The agent creates a routine backed by a script, writes the script and
 * tests it against the Inbox: the Contacts table fills. The pipeline's own page shows its state, what each stage did and
 * its runs. Deploy switches it on, and a new email runs it with no one clicking anything.
 *
 * @title Pipelines in Composer: ask, inspect, deploy
 * @mdl packages/plugins/plugin-script/PLUGIN.mdl test QA-9
 * @app composer-app via `DX_PWA=false VITE_DX_DISABLE_ANIMATIONS=true moon run composer-app:serve -- --port 5180`
 *   (EDGE preview, which serves the assistant's model).
 * @template Email counts
 */

const SUBTITLE = 'plugin-script/PLUGIN.mdl · QA-9';
const TEMPLATE = 'org.dxos.plugin-debug.template.email-counts';
const PLUGINS = ['org.dxos.plugin.debug', 'org.dxos.plugin.script', 'org.dxos.plugin.inbox', 'org.dxos.plugin.table'];
const PROMPT =
  'Build a pipeline over my Inbox that sets the emails count of each person in the Contacts table to the number of messages they sent me.';
const AGENT_TIMEOUT = 420_000;
/** What the table must show once the pipeline has been tested. */
const COUNTS = { 'Alice Park': 3, 'Bob Okafor': 2, 'Carol Diaz': 1 };
/** What it must show once the new email has run the pipeline. */
const COUNTS_AFTER = { 'Alice Park': 3, 'Bob Okafor': 2, 'Carol Diaz': 2 };
/** The email the demo delivers while the pipeline is live. */
const NEW_EMAIL = {
  sender: { name: 'Carol Diaz', email: 'carol@example.com' },
  subject: 'Lunch on Thursday?',
  text: 'Are you free for lunch on Thursday? The usual place.',
};
const BEAT = 1_200;

const PIPELINE = '[data-testid="routine.pipeline"]';
const RUNS = '[data-testid="routine.pipeline.run"]';
const STAGES = '[data-testid="routine.pipeline.stage"]';
const DEPLOY = '[data-testid="routine.toolbar.deploy"]';
const PLANK = '[data-testid="deck.plank"]';
const COMPANION = '[data-testid="deck.companion"]';
const PROMPT_INPUT = `${COMPANION} [data-testid="assistant.prompt"] .cm-content`;
const GRID = `${PLANK} .dx-grid`;
/** A navtree entry by its exact label. */
const TREE_ITEM = (label) => `[data-testid="deck.sidebar"] :text-is("${label}") >> visible=true`;

const caption = async (demo, value, position = 'bottom', subtitle = SUBTITLE) => {
  await demo.caption({ value, subtitle, position });
  await demo.sleep({ ms: 1_800 });
};

/** Waits until each named contact's own row in the open table holds its count. */
const waitForCounts = (page, expected, timeout = 30_000) =>
  page.waitForFunction(
    ({ grid, expected }) => {
      const cells = [...document.querySelectorAll(`${grid} [data-dx-grid-plane="grid"] [aria-rowindex]`)];
      const rows = new Map();
      for (const cell of cells) {
        const row = cell.getAttribute('aria-rowindex');
        rows.set(row, [...(rows.get(row) ?? []), (cell.textContent ?? '').trim()]);
      }
      return Object.entries(expected).every(([name, count]) =>
        [...rows.values()].some((row) => row.includes(name) && row.includes(String(count))),
      );
    },
    { grid: GRID, expected },
    { timeout, polling: 500 },
  );

/** The name of the space's pipeline, a routine whose action is a Script, if the agent has made one. */
const pipelineName = (page) =>
  page.evaluate(async () => {
    try {
      const { client, DXN, Filter } = globalThis.dxos;
      const spaces = client.spaces.get().filter((space) => space.properties?.name === 'Email counts');
      for (const space of spaces) {
        const routines = await space.db.query(Filter.type(DXN.make('org.dxos.type.routine'))).run();
        for (const routine of routines) {
          const target = routine.spec?.kind === 'runnable' ? await routine.spec.runnable.load() : undefined;
          if (target && target.source !== undefined && target.inputSchema === undefined) {
            return routine.name ?? null;
          }
        }
      }
      return null;
    } catch {
      return null;
    }
  });

/** Invokes an operation once the app has booted far enough to serve it, retrying while it registers. */
const invokeWhenReady = async (page, key, input) => {
  await page.waitForFunction(() => globalThis.composer?.invoke, undefined, { timeout: 120_000 });
  await page.locator('[data-testid="spacePlugin.addSpace"]').first().waitFor({ timeout: 120_000 });
  for (let attempt = 0; ; attempt++) {
    try {
      return await page.evaluate(({ key, input }) => globalThis.composer.invoke(key, input), { key, input });
    } catch (error) {
      if (attempt > 90) {
        throw error;
      }
      await page.waitForTimeout(1_000);
    }
  }
};

/** Clicks a navtree item, expanding each ancestor first while the item is not yet visible. */
const openTreeItem = async (demo, page, ancestors, label) => {
  const item = TREE_ITEM(label);
  for (const ancestor of ancestors) {
    if (
      await page
        .locator(item)
        .first()
        .isVisible()
        .catch(() => false)
    ) {
      break;
    }
    if (
      await page
        .locator(TREE_ITEM(ancestor))
        .first()
        .isVisible()
        .catch(() => false)
    ) {
      await demo.click({ selector: `${TREE_ITEM(ancestor)} >> nth=0`, label: ancestor });
      await page.waitForTimeout(400);
    }
  }
  await demo.click({ selector: `${item} >> nth=0`, label });
};

const dismissIfVisible = async (page, selector) => {
  const locator = page.locator(selector).first();
  if (await locator.isVisible().catch(() => false)) {
    await locator.click();
  }
};

/** Opens the Contacts table: the People collection opens as a plank of cards, and the table is its one card. */
const openContacts = async (demo, page) => {
  await openTreeItem(demo, page, ['Collections'], 'People');
  await demo.click({ selector: `${PLANK} :text-is("Contacts") >> nth=0`, label: 'Contacts' });
  await page.locator(GRID).first().waitFor({ timeout: 30_000 });
};

export const steps = [
  {
    name: 'Prep (off camera): enable the plugins',
    setup: true,
    done: ({ page }) =>
      page.evaluate((ids) => ids.every((id) => globalThis.composer?.manager.getEnabled().includes(id)), PLUGINS),
    run: async ({ page }) => {
      await invokeWhenReady(page, 'org.dxos.operation.registry.enablePlugins', { ids: PLUGINS });
      await page.waitForFunction(
        (ids) => ids.every((id) => globalThis.composer.manager.getEnabled().includes(id)),
        PLUGINS,
        { timeout: 30_000 },
      );
    },
  },
  {
    name: 'Prep (off camera): create the space with the inbox and the Contacts table',
    setup: true,
    // The Email counts space is current and holds its fixture: a mailbox, and the Contacts table in People.
    done: ({ page }) =>
      page.evaluate(async () => {
        try {
          const { client, DXN, Filter } = globalThis.dxos;
          const { manager } = globalThis.composer;
          const [layout] = manager.capabilities.getAll({ identifier: 'org.dxos.app-framework.capability.layout' });
          // The workspace is the space's qualified graph path (`root/<spaceId>`).
          const segments = manager.registry.get(layout).workspace?.split('/') ?? [];
          const space = client.spaces.get().find((space) => segments.includes(space.id));
          if (space?.properties?.name !== 'Email counts') {
            return false;
          }
          const [collections, mailboxes] = await Promise.all([
            space.db.query(Filter.type(DXN.make('org.dxos.type.collection'))).run(),
            space.db.query(Filter.type(DXN.make('org.dxos.type.mailbox'))).run(),
          ]);
          const people = collections.find((collection) => collection.name === 'People');
          const items = people ? await Promise.all(people.objects.map((ref) => ref.load())) : [];
          return mailboxes.length > 0 && items.some((item) => item?.name === 'Contacts');
        } catch {
          return false;
        }
      }),
    run: async ({ page }) => {
      await invokeWhenReady(page, 'org.dxos.operation.space.create', { name: 'Email counts', template: TEMPLATE });
      await dismissIfVisible(
        page,
        '[data-testid="org.dxos.plugin.observability.notice"] button:not(:has-text("Settings"))',
      );
      await dismissIfVisible(page, 'li[role="status"]:has-text("Privacy Notice") button:has-text("Close")');
      await page.locator('[data-testid="spacePlugin.space"]').last().click();
      await page.locator(TREE_ITEM('Mailboxes')).first().waitFor({ timeout: 60_000 });
      await dismissIfVisible(page, '[data-testid="plankHeading.closeCompanion"]');
      await page.waitForTimeout(2_000);
    },
  },
  {
    name: 'Open the Contacts table',
    narration: 'The space holds an Inbox with six messages, and a Contacts table whose email counts are all zero.',
    done: async ({ page }) => (await page.locator(GRID).count()) > 0,
    run: async ({ demo, page }) => {
      await page.mouse.move(900, 500);
      await demo.cut();
      await demo.title({ value: 'Pipelines', subtitle: 'Ask, inspect, deploy', hold: 3_600 });
      await caption(demo, 'A Contacts table with no email counts yet');
      await openContacts(demo, page);
      await page.waitForTimeout(BEAT * 2);
    },
  },
  {
    name: 'Ask the assistant for a pipeline',
    narration: 'Open the assistant beside the table and ask for a pipeline over the Inbox.',
    done: async ({ page }) => (await pipelineName(page)) !== null,
    run: async ({ demo, page }) => {
      await caption(demo, 'Ask the assistant for a pipeline');
      const tab = '[data-testid="deck.companion.tab.assistant-chat"]';
      if (
        !(await page
          .locator(tab)
          .first()
          .isVisible()
          .catch(() => false))
      ) {
        await demo.click({ selector: `${PLANK} [data-testid="plankHeading.companion"]`, label: 'Companion' });
      }
      await demo.click({ selector: tab, label: 'Assistant' });
      await page.locator(PROMPT_INPUT).first().waitFor({ timeout: 30_000 });
      await demo.click({ selector: PROMPT_INPUT, label: 'Prompt' });
      await page.keyboard.type(PROMPT, { delay: 25 });
      await page.waitForTimeout(600);
      await page.keyboard.press('Enter');
      await page.waitForTimeout(BEAT);
    },
  },
  {
    name: 'The agent builds the pipeline and tests it',
    narration:
      'The agent creates the pipeline, writes its script and tests it against the mail already in the Inbox. The table fills in.',
    run: async ({ demo, page }) => {
      await caption(demo, 'The agent builds it and tests it on the Inbox');
      await demo.speed({ factor: 8 });
      await waitForCounts(page, COUNTS, AGENT_TIMEOUT);
      // The companion's busy line reads "Contacting…", "Thinking…", "Calling tool…" and "Generating" in turn.
      await page.waitForFunction(
        (companion) =>
          [...document.querySelectorAll(companion)].every(
            (element) => !/Generating|Contacting|Calling tool|Thinking…/.test(element.textContent ?? ''),
          ),
        COMPANION,
        { timeout: AGENT_TIMEOUT, polling: 1_000 },
      );
      await demo.speed({ factor: 1 });
      await caption(demo, 'Tested: the table holds each person’s count');
      await page.waitForTimeout(BEAT * 3);
    },
  },
  {
    name: 'Open the pipeline',
    narration:
      'The pipeline is a routine. Its page shows that it is built and tested, what each stage of the test took in and passed on, what the script printed, and the run.',
    done: async ({ page }) => (await page.locator(PIPELINE).count()) > 0,
    run: async ({ demo, page }) => {
      await caption(demo, 'Open the pipeline', 'bottom');
      const name = await pipelineName(page);
      if (!name) {
        throw new Error('The agent made no pipeline.');
      }
      await dismissIfVisible(page, '[data-testid="plankHeading.closeCompanion"]');
      await openTreeItem(demo, page, ['Routines'], name);
      await page.locator(`${PIPELINE}[data-state="tested"]`).first().waitFor({ timeout: 30_000 });
      if ((await page.locator(STAGES).count()) === 0) {
        throw new Error('The pipeline shows no stages: the script ran no @dxos/pipeline stage.');
      }
      await caption(demo, 'Its state, its stages and its runs', 'bottom');
      await page.waitForTimeout(BEAT * 4);
    },
  },
  {
    name: 'Deploy the pipeline',
    narration: 'Deploy switches it on: from now on it runs on every new email.',
    done: async ({ page }) => (await page.locator(`${PIPELINE}[data-state="live"]`).count()) > 0,
    run: async ({ demo, page }) => {
      await caption(demo, 'Deploy it', 'bottom');
      await demo.click({ selector: DEPLOY, label: 'Deploy' });
      await page.locator(`${PIPELINE}[data-state="live"]`).first().waitFor({ timeout: 30_000 });
      await page.waitForTimeout(BEAT * 3);
    },
  },
  {
    name: 'A new email arrives',
    narration: 'An email from Carol lands in the Inbox, and the pipeline lists a new run.',
    // Delivered once: a replay that appended it again would make Carol's count 3.
    done: ({ page }) =>
      page.evaluate(async (subject) => {
        try {
          const { client, DXN, Filter, Query } = globalThis.dxos;
          const space = client.spaces.get().find((space) => space.properties?.name === 'Email counts');
          const [mailbox] = await space.db.query(Filter.type(DXN.make('org.dxos.type.mailbox'))).run();
          const feed = await mailbox.feed.load();
          const messages = await space.db
            .query(Query.select(Filter.type(DXN.make('org.dxos.type.message'))).from(feed))
            .run();
          return messages.some((message) => message.properties?.subject === subject);
        } catch {
          return false;
        }
      }, NEW_EMAIL.subject),
    run: async ({ demo, page }) => {
      await caption(demo, 'A new email arrives from Carol', 'bottom');
      const before = await page.locator(RUNS).count();
      // Delivered as a sync would: appended to the mailbox's feed, which is what the pipeline's trigger watches.
      await page.evaluate(async (email) => {
        const { client, DXN, Filter, Query, Obj } = globalThis.dxos;
        const space = client.spaces.get().find((space) => space.properties?.name === 'Email counts');
        const [mailbox] = await space.db.query(Filter.type(DXN.make('org.dxos.type.mailbox'))).run();
        const feed = await mailbox.feed.load();
        const [existing] = await space.db
          .query(Query.select(Filter.type(DXN.make('org.dxos.type.message'))).from(feed))
          .run();
        const message = Obj.make(Obj.getType(existing), {
          created: new Date().toISOString(),
          sender: email.sender,
          blocks: [{ _tag: 'text', text: email.text }],
          properties: { subject: email.subject, to: 'me@example.com' },
        });
        await space.db.appendToFeed(feed, [message]);
      }, NEW_EMAIL);
      await page.waitForFunction(
        ({ selector, before }) => document.querySelectorAll(selector).length > before,
        { selector: RUNS, before },
        { timeout: 60_000 },
      );
      await page.waitForTimeout(BEAT * 2);
    },
  },
  {
    name: 'The table follows',
    narration: 'The run counted the Inbox again, and Carol’s count went up.',
    run: async ({ demo, page }) => {
      await caption(demo, 'The pipeline ran: Carol now has 2', 'middle');
      await openContacts(demo, page);
      await waitForCounts(page, COUNTS_AFTER, 60_000);
      await page.waitForTimeout(BEAT * 4);
    },
  },
];
