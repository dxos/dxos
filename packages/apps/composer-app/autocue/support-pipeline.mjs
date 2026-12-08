//
// Copyright 2026 DXOS.org
//

/**
 * QA-10 in Composer: from the Inbox's assistant the user grows a pipeline from the support stages a stage at a time.
 * The first pipeline only matches each sender to a person and an organization; more mail arrives and the user asks for
 * the facts stage; then for triage, which files a task in Follow-ups for each request and question. The pipeline keeps
 * its own position in the Inbox's feed, so each test reads only the mail since the last, and the routine's Pipeline
 * tab shows a card per message with the stages it went through.
 *
 * @title Grow a support pipeline in Composer
 * @mdl packages/plugins/plugin-script/PLUGIN.mdl test QA-11
 * @app composer-app via `DX_PWA=false VITE_DX_DISABLE_ANIMATIONS=true moon run composer-app:serve -- --port 5180`
 *   (EDGE preview, which serves the assistant's model).
 * @template Follow-ups
 */

const SUBTITLE = 'plugin-script/PLUGIN.mdl · QA-11';
const SPACE = 'Follow-ups';
const TEMPLATE = 'org.dxos.plugin-debug.template.follow-ups';
const PLUGINS = [
  'org.dxos.plugin.debug',
  'org.dxos.plugin.script',
  'org.dxos.plugin.inbox',
  'org.dxos.plugin.tasks',
  'org.dxos.plugin.pipelineSupport',
];
const FIRST =
  'Build a pipeline over this Inbox from the support stages. For now it should only match each sender to a person and an organization.';
const FACTS = "Add the facts stage, so it reads each email's statements, questions and requests.";
const TRIAGE = 'Now add triage: file a task in my Follow-ups list for each request and question.';
const AGENT_TIMEOUT = 420_000;
const BEAT = 1_200;
/** The template has six emails; two more arrive before each change. */
const EMAILS = [
  [
    { name: 'Priya Shah', email: 'priya@lumen.example', subject: 'Seats', text: 'Can you add two seats to our plan?' },
    {
      name: 'Tom Berg',
      email: 'tom@northwind.example',
      subject: 'Export',
      text: 'Does the export include attachments?',
    },
  ],
  [
    { name: 'Ada Okafor', email: 'ada@lumen.example', subject: 'Invoice', text: 'Please resend the November invoice.' },
    { name: 'Lea Moreau', email: 'lea@quanta.example', subject: 'SSO', text: 'Do you support SAML single sign-on?' },
  ],
];

const PIPELINE = '[data-testid="routine.pipeline"]';
const ITEMS_TAB = '[data-testid="routine.tab.items"]';
const ITEM = '[data-testid="routine.pipeline.item"]';
const PLANK = '[data-testid="deck.plank"]';
const INBOX_CARD = `${PLANK} :is([data-testid="inbox.conversation.row"], [data-testid="inbox.message.row"])`;
const COMPANION = '[data-testid="deck.companion"]';
const ACTIVITY = '[data-testid="assistant.chat-activity"]';
const PROMPT_INPUT = `${COMPANION} [data-testid="assistant.prompt"] .cm-content`;
const TREE_ITEM = (label) => `[data-testid="deck.sidebar"] :text-is("${label}") >> visible=true`;

const caption = async (demo, value, position = 'bottom') => {
  await demo.caption({ value, subtitle: SUBTITLE, position });
  await demo.sleep({ ms: 1_800 });
};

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

/** The name of the space's pipeline, a routine whose action is a Script, if the agent has made one. */
const pipelineName = (page) =>
  page.evaluate(async (name) => {
    try {
      const { client, DXN, Filter } = globalThis.dxos;
      for (const space of client.spaces.get().filter((space) => space.properties?.name === name)) {
        for (const routine of await space.db.query(Filter.type(DXN.make('org.dxos.type.routine'))).run()) {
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
  }, SPACE);

/** How many tasks the Follow-ups list holds, read from the space. */
const taskCount = (page) =>
  page.evaluate(async (name) => {
    try {
      const { client, DXN, Filter } = globalThis.dxos;
      const space = client.spaces.get().find((space) => space.properties?.name === name);
      const lists = await space.db.query(Filter.type(DXN.make('org.dxos.type.taskSet'))).run();
      return lists.find((list) => list.name === name)?.tasks.length ?? 0;
    } catch {
      return 0;
    }
  }, SPACE);

/** Waits for the agent to finish its turn: its activity line unmounts when idle, and stays gone between tool calls. */
const waitForAgent = async (page) => {
  await page.evaluate(() => void (globalThis.__agentIdle = { since: undefined }));
  await page.waitForFunction(
    (activity) => {
      const state = (globalThis.__agentIdle ??= { since: undefined });
      if (document.querySelector(activity)) {
        state.since = undefined;
        return false;
      }
      state.since ??= Date.now();
      return Date.now() - state.since > 4_000;
    },
    ACTIVITY,
    { timeout: AGENT_TIMEOUT, polling: 500 },
  );
};

/** Opens the Inbox's assistant, then types and sends a prompt. */
const ask = async (demo, page, prompt) => {
  await openTreeItem(demo, page, ['Mailboxes'], 'Inbox');
  await page.locator(INBOX_CARD).first().waitFor({ timeout: 30_000 });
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
  await page.keyboard.type(prompt, { delay: 25 });
  await page.waitForTimeout(600);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(BEAT);
};

/** Appends emails to the Inbox's feed, as a sync would. */
const deliver = (page, emails) =>
  page.evaluate(
    async ({ name, emails }) => {
      const { client, DXN, Filter, Query, Obj } = globalThis.dxos;
      const space = client.spaces.get().find((space) => space.properties?.name === name);
      const [mailbox] = await space.db.query(Filter.type(DXN.make('org.dxos.type.mailbox'))).run();
      const feed = await mailbox.feed.load();
      const [existing] = await space.db
        .query(Query.select(Filter.type(DXN.make('org.dxos.type.message'))).from(feed))
        .run();
      const messages = emails.map((email) =>
        Obj.make(Obj.getType(existing), {
          created: new Date().toISOString(),
          sender: { name: email.name, email: email.email },
          blocks: [{ _tag: 'text', text: email.text }],
          properties: { subject: email.subject, to: 'me@example.com' },
        }),
      );
      await space.db.appendToFeed(feed, messages);
    },
    { name: SPACE, emails },
  );

/** Opens the routine's Items tab and waits until `count` cards show every one of `stages` succeeded. */
const showCards = async (demo, page, stages, count) => {
  const name = await pipelineName(page);
  if (!name) {
    throw new Error('The agent made no pipeline.');
  }
  await dismissIfVisible(page, '[data-testid="plankHeading.closeCompanion"]');
  await openTreeItem(demo, page, ['Routines'], name);
  await page.locator(ITEMS_TAB).first().waitFor({ timeout: 30_000 });
  await demo.click({ selector: ITEMS_TAB, label: 'Items' });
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

/** Runs at 8x while the agent works. */
const whileAgentWorks = async (demo, page) => {
  await demo.speed({ factor: 8 });
  await page.waitForTimeout(5_000);
  await waitForAgent(page);
  await demo.speed({ factor: 1 });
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
    name: 'Prep (off camera): create the space with the Inbox and the Follow-ups list',
    setup: true,
    run: async ({ page }) => {
      await invokeWhenReady(page, 'org.dxos.operation.space.create', { name: SPACE, template: TEMPLATE });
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
    name: 'Ask for a pipeline that matches the senders',
    run: async ({ demo, page }) => {
      await page.mouse.move(900, 500);
      await demo.cut();
      await demo.title({ value: 'Support pipeline', subtitle: 'Grown a stage at a time, in Composer', hold: 3_000 });
      await caption(demo, 'Ask the Inbox’s assistant for a first, simple pipeline');
      await ask(demo, page, FIRST);
      await whileAgentWorks(demo, page);
      await caption(demo, 'Each email, through ingest and entities');
      await showCards(demo, page, ['ingest', 'entities'], 6);
      await page.waitForTimeout(BEAT * 3);
    },
  },
  {
    name: 'Add the facts stage',
    run: async ({ demo, page }) => {
      await caption(demo, 'Two more emails arrive; ask for the facts stage');
      await deliver(page, EMAILS[0]);
      await ask(demo, page, FACTS);
      await whileAgentWorks(demo, page);
      await caption(demo, 'Only the new mail runs, now through facts');
      await showCards(demo, page, ['ingest', 'entities', 'facts'], 2);
      await page.waitForTimeout(BEAT * 3);
    },
  },
  {
    name: 'Add triage',
    run: async ({ demo, page }) => {
      await caption(demo, 'Two more; ask for triage into Follow-ups');
      await deliver(page, EMAILS[1]);
      await ask(demo, page, TRIAGE);
      await whileAgentWorks(demo, page);
      await caption(demo, 'Four stages: people, facts and tasks');
      await showCards(demo, page, ['ingest', 'entities', 'facts', 'triage'], 2);
      if ((await taskCount(page)) < 2) {
        throw new Error('Triage filed no tasks in Follow-ups.');
      }
      await page.waitForTimeout(BEAT * 6);
    },
  },
];
