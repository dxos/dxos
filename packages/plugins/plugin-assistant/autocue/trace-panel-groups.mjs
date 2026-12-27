//
// Copyright 2026 DXOS.org
//

/**
 * The trace panel files each process under the object it works for: a mailbox holds its routines and their runs, and
 * a chat holds its working agent. One routine is run by hand and another by a new email.
 *
 * @title Trace panel: who is running what
 * @mdl packages/plugins/plugin-assistant/PLUGIN.mdl test QA-13
 * @app composer-app via `DX_PWA=false VITE_DX_DISABLE_ANIMATIONS=true moon run composer-app:serve -- --port 4190`
 *   (EDGE preview, which serves the assistant's model); load it once first, since a cold server times plugins out.
 * @template Follow-ups
 */

const SUBTITLE = 'plugin-assistant/PLUGIN.mdl · QA-13';
const SPACE = 'Follow-ups';
const MAILBOX = 'me@example.com';
const TEMPLATE = 'org.dxos.plugin-debug.template.follow-ups';
const PLUGINS = [
  'org.dxos.plugin.crm',
  'org.dxos.plugin.debug',
  'org.dxos.plugin.inbox',
  'org.dxos.plugin.kanban',
  'org.dxos.plugin.script',
  'org.dxos.plugin.tasks',
];
const ROUTINES = [
  { templateId: 'org.dxos.routine.inboxContacts', label: 'Contacts from mail' },
  { templateId: 'org.dxos.routine.draftReplies', label: 'Draft replies' },
];
const PROMPT = 'Write a one-page document called "Mail policy" on how fast we answer customer emails.';
const BEAT = 1_200;

const PANEL = '[role="tabpanel"]:has([data-testid="tracePanel.filter"])';
const TREE_ITEM = (label) => `[data-testid="deck.sidebar"] :text("${label}") >> visible=true`;

const caption = async (demo, value) => {
  await demo.caption({ value, subtitle: SUBTITLE });
  await demo.sleep({ ms: 1_800 });
};

/** Waits for a row of the process list whose text starts with `label`. */
const waitForRow = (page, label, timeout = 60_000) =>
  page.locator(`${PANEL} :text("${label}")`).first().waitFor({ state: 'visible', timeout });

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

const dismissIfVisible = async (page, selector) => {
  const locator = page.locator(selector).first();
  if (await locator.isVisible().catch(() => false)) {
    await locator.click();
  }
};

const closeCompanion = async (page) => {
  await dismissIfVisible(page, '[data-testid="plankHeading.closeCompanion"]');
  // The pointer is left on a button whose tooltip covers the plank's toolbar.
  await page.mouse.move(800, 700);
  await page.waitForTimeout(600);
};

const openRoutine = async (demo, page, label) => {
  const item = page.locator(TREE_ITEM(label)).first();
  if (!(await item.isVisible().catch(() => false))) {
    await demo.click({ selector: `${TREE_ITEM('Routines')} >> nth=0`, label: 'Routines' });
  }
  await demo.click({ selector: `${TREE_ITEM(label)} >> nth=0`, label });
  await page.locator('[data-testid="routine.toolbar.run"]').first().waitFor({ timeout: 30_000 });
  await closeCompanion(page);
};

/** Waits for the turn to end: its activity line unmounts when idle, and stays gone between tool calls. */
const waitForAgent = async (page) => {
  const deadline = Date.now() + 180_000;
  for (let idle = 0; idle < 8;) {
    if (Date.now() > deadline) {
      throw new Error('the agent did not finish its turn');
    }
    idle = (await page.locator('[data-testid="assistant.chat-activity"]').count()) > 0 ? 0 : idle + 1;
    await page.waitForTimeout(500);
  }
};

/** Appends an email to the mailbox's feed, as a sync would. */
const deliver = (page, email) =>
  page.evaluate(
    async ({ name, email }) => {
      const { client, DXN, Filter, Query, Obj } = globalThis.dxos;
      const space = client.spaces.get().find((space) => space.properties?.name === name);
      const [mailbox] = await space.db.query(Filter.type(DXN.make('org.dxos.type.mailbox'))).run();
      const feed = await mailbox.feed.load();
      const [existing] = await space.db
        .query(Query.select(Filter.type(DXN.make('org.dxos.type.message'))).from(feed))
        .run();
      await space.db.appendToFeed(feed, [
        Obj.make(Obj.getType(existing), {
          created: new Date().toISOString(),
          sender: { name: email.name, email: email.email },
          blocks: [{ _tag: 'text', text: email.text }],
          properties: { subject: email.subject, to: 'me@example.com' },
        }),
      ]);
    },
    { name: SPACE, email },
  );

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
    name: 'Prep (off camera): create the space from the Follow-ups template',
    setup: true,
    done: ({ page }) =>
      page.evaluate((name) => dxos.client.spaces.get().some((space) => space.properties?.name === name), SPACE),
    run: async ({ page }) => {
      await invokeWhenReady(page, 'org.dxos.operation.space.create', { name: SPACE, template: TEMPLATE });
      await dismissIfVisible(
        page,
        '[data-testid="org.dxos.plugin.observability.notice"] button:not(:has-text("Settings"))',
      );
      await page.locator('[data-testid="spacePlugin.space"]').last().click();
      await page.locator(TREE_ITEM('Mailboxes')).first().waitFor({ timeout: 60_000 });
      // The space's Help opens a moment after its Home does.
      await page
        .locator('[data-testid="plankHeading.closeCompanion"]')
        .first()
        .waitFor({ timeout: 8_000 })
        .catch(() => {});
      await closeCompanion(page);
    },
  },
  {
    name: 'Prep (off camera): create the two routines from their templates',
    setup: true,
    done: async ({ page }) =>
      page.evaluate(
        async ({ name, count }) => {
          const { client, DXN, Filter } = globalThis.dxos;
          const space = client.spaces.get().find((space) => space.properties?.name === name);
          return (await space.db.query(Filter.type(DXN.make('org.dxos.type.routine'))).run()).length >= count;
        },
        { name: SPACE, count: ROUTINES.length },
      ),
    run: async ({ page }) => {
      await page.evaluate(
        async ({ name, templateIds }) => {
          const { client, DXN, Filter, Ref } = globalThis.dxos;
          const space = client.spaces.get().find((space) => space.properties?.name === name);
          const [mailbox] = await space.db.query(Filter.type(DXN.make('org.dxos.type.mailbox'))).run();
          for (const templateId of templateIds) {
            await globalThis.composer.invoke('org.dxos.operation.routine.createAutomation', {
              db: space.db,
              templateId,
              subject: mailbox,
              input: { mailbox: Ref.make(mailbox) },
            });
          }
        },
        { name: SPACE, templateIds: ROUTINES.map(({ templateId }) => templateId) },
      );
      await page.locator(TREE_ITEM('Routines')).first().waitFor({ timeout: 30_000 });
    },
  },
  {
    name: 'Open the Trace tab of the space’s sidebar',
    run: async ({ demo, page }) => {
      await page.mouse.move(900, 500);
      await demo.cut();
      await caption(demo, 'A space from the Follow-ups template: open its trace panel');
      await demo.click({ selector: 'role=tab[name="Trace"] >> nth=0', label: 'Trace' });
      await page.getByTestId('tracePanel.filter').waitFor({ state: 'visible', timeout: 10_000 });
      await page.waitForTimeout(BEAT);
    },
  },
  {
    name: 'Open "Draft replies" and press Run',
    run: async ({ demo, page }) => {
      await caption(demo, 'Run a routine that drafts replies to the mail');
      await openRoutine(demo, page, 'Draft replies');
      await demo.click({ selector: '[data-testid="routine.toolbar.run"] >> nth=0', label: 'Run' });
      await waitForRow(page, MAILBOX);
      await waitForRow(page, 'Draft replies');
      await caption(demo, 'Mailbox, then routine, then its run');
      await page.waitForTimeout(BEAT * 3);
    },
  },
  {
    name: 'Enable "Contacts from mail", then let a new email arrive',
    run: async ({ demo, page }) => {
      await caption(demo, 'Enable a second routine; a new email will trigger it');
      await openRoutine(demo, page, 'Contacts from mail');
      // Left on when the step is replayed, since a click would turn it off.
      const enable = '[data-testid="routine.toolbar.deploy"] >> nth=0';
      if (!(await page.locator(enable).locator('input').isChecked())) {
        await demo.click({ selector: enable, label: 'Enable' });
      }
      await deliver(page, {
        name: 'Ada Okafor',
        email: 'ada@lumenlabs.example',
        subject: 'Invoice',
        text: 'Could you resend the November invoice?',
      });
      await waitForRow(page, 'Contacts from mail', 120_000);
      await caption(demo, 'Triggered by the email, under the same mailbox');
      await page.waitForTimeout(BEAT * 3);
    },
  },
  {
    name: 'Start a chat and ask it to write a document',
    run: async ({ demo, page }) => {
      await caption(demo, 'Now ask an agent for something');
      const prompt = '[data-testid="assistant.prompt"] .cm-content';
      if (
        !(await page
          .locator(prompt)
          .first()
          .isVisible()
          .catch(() => false))
      ) {
        await demo.click({ selector: `${TREE_ITEM('Home')} >> nth=0`, label: 'Home' });
      }
      await page.locator(prompt).first().waitFor({ timeout: 30_000 });
      await demo.click({ selector: `${prompt} >> nth=0`, label: 'Prompt' });
      await page.keyboard.type(PROMPT, { delay: 25 });
      await page.keyboard.press('Enter');
      await waitForRow(page, 'Agent', 60_000);
      await caption(demo, 'The chat holds its agent; each tool call lands in the trace');
      await page.waitForTimeout(BEAT * 3);
      await demo.speed({ factor: 6 });
      await waitForAgent(page);
      await demo.speed({ factor: 1 });
      await caption(demo, 'Routines under their mailbox, the agent under its chat');
      await page.waitForTimeout(BEAT * 6);
    },
  },
];
