//
// Copyright 2026 DXOS.org
//

/**
 * Northwind's sales inbox and an empty Email counts sheet. The chat is asked for a script that counts each sender's
 * email into the sheet: the agent writes it into a Script and runs it, right here in Composer. Two more emails arrive
 * and Run once counts them. Then the chat is asked to run it on every new email: the agent adds a routine whose
 * trigger, on the mailbox's feed, fires the Script, and the next email updates the sheet with no one clicking anything.
 *
 * @title Scripts: count the inbox into a sheet
 * @mdl packages/plugins/plugin-script/PLUGIN.mdl test QA-3
 * @mdl packages/plugins/plugin-script/PLUGIN.mdl test QA-4
 * @app composer-app via `DX_PWA=false VITE_DX_DISABLE_ANIMATIONS=true moon run composer-app:serve -- --port 5180`,
 *   against an EDGE that serves the assistant's model
 * @template Northwind Sales
 * @driver `run` with `"countdown": false`, so the take opens on its title
 */

const SUBTITLE = 'plugin-script/PLUGIN.mdl · QA-3';
const SUBTITLE_AUTOMATE = 'plugin-script/PLUGIN.mdl · QA-4';
const TEMPLATE = 'org.dxos.plugin-debug.template.pipeline';
const SPACE = 'Northwind Sales';
const MAILBOX = 'Sales';
const SHEET = 'Email counts';
const SCRIPT = 'Count emails';
const PLUGINS = [
  'org.dxos.plugin.debug',
  'org.dxos.plugin.inbox',
  'org.dxos.plugin.routine',
  'org.dxos.plugin.script',
  'org.dxos.plugin.sheet',
];
const PROMPT = 'Write a script that counts the emails from each sender into the Email counts sheet, and run it.';
// Asked from the sheet's chat, which has the sheet in its context rather than the script, so it names the script.
const AUTOMATE_PROMPT = 'Run the email counting script on every new email in the Sales mailbox.';
const AGENT_TIMEOUT = 300_000;
const BEAT = 1_200;

/** Mail that arrives during the take, as a sync would deliver it. */
const DARA = {
  sender: { name: 'Dara Osei', email: 'dara.osei@meridianhealth.example' },
  subject: 'Re: Adding the research arm',
  text: 'Research would start with 60 seats in March. Could you send pricing for that?',
};
const JONAS = {
  sender: { name: 'Jonas Vail', email: 'jonas@tinderbox.example' },
  subject: 'Trial for the studio',
  text: 'Saw your demo at the meetup. Could we get a trial for our studio?',
};
const WES = {
  sender: { name: 'Wes Kowalski', email: 'wes@bellweather.example' },
  subject: 'Re: Depot rollout order',
  text: 'The northern depots are live. We start on the south next week.',
};

/** The sender's name for each address the checks read, since the agent may key a row by either. */
const NAMES = {
  'ruth@saltbox.example': 'Ruth Lindqvist',
  'mo@quarry.example': 'Mo Haddad',
  'g.ferreira@northgatecu.example': 'Gil Ferreira',
  'dara.osei@meridianhealth.example': 'Dara Osei',
  'wes@bellweather.example': 'Wes Kowalski',
  'jonas@tinderbox.example': 'Jonas Vail',
};

const FIRST_COUNTS = {
  'ruth@saltbox.example': 1,
  'mo@quarry.example': 1,
  'g.ferreira@northgatecu.example': 1,
  'dara.osei@meridianhealth.example': 1,
  'wes@bellweather.example': 1,
};

const SECOND_COUNTS = {
  'dara.osei@meridianhealth.example': 2,
  'jonas@tinderbox.example': 1,
  'wes@bellweather.example': 1,
};

const THIRD_COUNTS = {
  'dara.osei@meridianhealth.example': 2,
  'jonas@tinderbox.example': 1,
  'wes@bellweather.example': 2,
};

const PLANK = '[data-testid="deck.plank"]';
const COMPANION = '[data-testid="deck.companion"]';
const ASSISTANT_TAB = '[data-testid="deck.companion.tab.assistant-chat"]';
const PROMPT_INPUT = `${COMPANION} [data-testid="assistant.prompt"] .cm-content`;
const RUN_ONCE = `${PLANK} [data-testid="script.run"]`;
const OUTPUT = `${PLANK} [data-testid="script.run-output"]`;
const GRID = `${PLANK} .dx-grid`;
const BUSY = /Generating|Contacting|Calling tool|Thinking…/;
/** A navtree entry by its exact label. */
const TREE_ITEM = (label) => `[data-testid="deck.sidebar"] :text-is("${label}") >> visible=true`;

const caption = async (demo, value, subtitle = SUBTITLE) => {
  await demo.caption({ value, subtitle, position: 'middle' });
  await demo.sleep({ ms: 1_800 });
};

/** Whether each sender's row in the sheet, by address or name, holds the count; runs in the page. */
const sheetHolds = async ({ space, sheet, expected, names }) => {
  try {
    const { client, DXN, Filter } = globalThis.dxos;
    const found = client.spaces.get().find((candidate) => candidate.properties?.name === space);
    const sheets = await found.db.query(Filter.type(DXN.make('org.dxos.type.sheet'))).run();
    const target = sheets.find((candidate) => candidate.name === sheet);
    const rows = new Map();
    for (const [key, cell] of Object.entries(target?.cells ?? {})) {
      const row = key.split('@')[1];
      rows.set(row, [...(rows.get(row) ?? []), String(cell?.value ?? '').trim()]);
    }
    return Object.entries(expected).every(([email, count]) =>
      [...rows.values()].some(
        (row) => (row.includes(email) || row.includes(names[email])) && row.includes(String(count)),
      ),
    );
  } catch {
    return false;
  }
};

/** Whether the open sheet's grid shows each sender's count, by address or name; runs in the page. */
const gridShows = ({ grid, expected, names }) => {
  const rows = new Map();
  for (const cell of document.querySelectorAll(`${grid} [data-dx-grid-plane="grid"] [aria-rowindex]`)) {
    const row = cell.getAttribute('aria-rowindex');
    rows.set(row, [...(rows.get(row) ?? []), (cell.textContent ?? '').trim()]);
  }
  return Object.entries(expected).every(([email, count]) =>
    [...rows.values()].some(
      (row) => (row.includes(email) || row.includes(names[email])) && row.includes(String(count)),
    ),
  );
};

const hasCounts = (page, expected) => page.evaluate(sheetHolds, { space: SPACE, sheet: SHEET, expected, names: NAMES });

/** Polls from here: waitForFunction treats the pending promise of an async predicate as truthy. */
const waitForSheet = async (page, expected, timeout) => {
  const deadline = Date.now() + timeout;
  while (!(await hasCounts(page, expected))) {
    if (Date.now() > deadline) {
      throw new Error(`The Email counts sheet does not hold ${JSON.stringify(expected)}.`);
    }
    await page.waitForTimeout(1_000);
  }
};

const waitForGrid = (page, expected, timeout = 30_000) =>
  page.waitForFunction(gridShows, { grid: GRID, expected, names: NAMES }, { timeout, polling: 250 });

/** Whether the space holds a routine whose action is a Script. */
const hasScriptRoutine = (page) =>
  page.evaluate(async (space) => {
    try {
      const { client, DXN, Filter } = globalThis.dxos;
      const found = client.spaces.get().find((candidate) => candidate.properties?.name === space);
      const routines = await found.db.query(Filter.type(DXN.make('org.dxos.type.routine'))).run();
      for (const routine of routines) {
        const target = routine.spec?.kind === 'runnable' ? await routine.spec.runnable.load() : undefined;
        // The agent may rename the script as it writes it, so any Script target counts.
        if (target && target.source !== undefined && target.inputSchema === undefined) {
          return true;
        }
      }
      return false;
    } catch {
      return false;
    }
  }, SPACE);

/** Whether the mailbox holds a message with this subject. */
const delivered = (page, subject) =>
  page.evaluate(
    async ({ space, subject }) => {
      try {
        const { client, DXN, Filter, Query } = globalThis.dxos;
        const found = client.spaces.get().find((candidate) => candidate.properties?.name === space);
        const [mailbox] = await found.db.query(Filter.type(DXN.make('org.dxos.type.mailbox'))).run();
        const feed = await mailbox.feed.load();
        const messages = await found.db
          .query(Query.select(Filter.type(DXN.make('org.dxos.type.message'))).from(feed))
          .run();
        return messages.some((message) => message.properties?.subject === subject);
      } catch {
        return false;
      }
    },
    { space: SPACE, subject },
  );

/**
 * Delivers an email as a sync would: appended to the mailbox's feed, which the routine's trigger watches, and filed
 * under the Inbox tag, which the mailbox's Inbox folder lists.
 */
const deliver = async (page, email) => {
  if (await delivered(page, email.subject)) {
    return;
  }
  await page.evaluate(
    async ({ space, email }) => {
      const { client, DXN, Filter, Query, Obj } = globalThis.dxos;
      const found = client.spaces.get().find((candidate) => candidate.properties?.name === space);
      const [mailbox] = await found.db.query(Filter.type(DXN.make('org.dxos.type.mailbox'))).run();
      const feed = await mailbox.feed.load();
      const [existing] = await found.db
        .query(Query.select(Filter.type(DXN.make('org.dxos.type.message'))).from(feed))
        .run();
      const threadId = `thread-${email.subject
        .replace(/^re:\s*/i, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')}`;
      const message = Obj.make(Obj.getType(existing), {
        created: new Date().toISOString(),
        sender: { role: 'user', ...email.sender },
        blocks: [{ _tag: 'text', text: email.text }],
        threadId,
        properties: { subject: email.subject, threadId },
      });
      await found.db.appendToFeed(feed, [message]);
      const tags = await found.db.query(Filter.type(DXN.make('org.dxos.type.tag'))).run();
      const inbox = tags.find((tag) => tag.label === 'Inbox');
      const index = await mailbox.tags.load();
      const key = Object.keys(index.index).find((tagId) => tagId.endsWith(inbox.id));
      Obj.update(index, (index) => {
        index.index[key].push(message.id);
      });
    },
    { space: SPACE, email },
  );
};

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
  const visible = (name) =>
    page
      .locator(TREE_ITEM(name))
      .first()
      .isVisible()
      .catch(() => false);
  const path = [...ancestors, label];
  for (let index = 0; index < ancestors.length; index++) {
    // A click toggles a row, so click an ancestor only while what it holds is hidden.
    if (!(await visible(path[index + 1])) && (await visible(ancestors[index]))) {
      await demo.click({ selector: `${TREE_ITEM(ancestors[index])} >> nth=0`, label: ancestors[index] });
      await page.waitForTimeout(400);
    }
  }
  await demo.click({ selector: `${TREE_ITEM(label)} >> nth=0`, label });
};

/**
 * Opens an object from its type's list under Database: the list shows each object as a card. The card is matched by
 * the start of its name, since the agent may rename the script it writes.
 */
const openFromDatabase = async (demo, page, type, label) => {
  await openTreeItem(demo, page, ['Database'], type);
  const card = `${PLANK} h3:has-text("${label}")`;
  await page.locator(card).first().waitFor({ timeout: 30_000 });
  await page.waitForTimeout(600);
  await demo.click({ selector: `${card} >> nth=0`, label });
};

/** Opens the assistant beside the open plank, unless it already shows. */
const openAssistant = async (demo, page) => {
  if (
    !(await page
      .locator(ASSISTANT_TAB)
      .first()
      .isVisible()
      .catch(() => false))
  ) {
    await demo.click({ selector: `${PLANK} [data-testid="plankHeading.companion"]`, label: 'Companion' });
  }
  await demo.click({ selector: ASSISTANT_TAB, label: 'Assistant' });
  await page.locator(PROMPT_INPUT).first().waitFor({ timeout: 30_000 });
};

/** Sends a prompt to the assistant beside the open plank. */
const ask = async (demo, page, prompt) => {
  await demo.click({ selector: PROMPT_INPUT, label: 'Prompt' });
  await page.keyboard.type(prompt, { delay: 30 });
  await page.waitForTimeout(600);
  await page.keyboard.press('Enter');
};

/** Waits until no companion shows the agent at work. */
const waitForAgent = (page) =>
  page.waitForFunction(
    ({ companion, busy }) =>
      [...document.querySelectorAll(companion)].every((element) => !new RegExp(busy).test(element.textContent ?? '')),
    { companion: COMPANION, busy: BUSY.source },
    { timeout: AGENT_TIMEOUT, polling: 1_000 },
  );

const dismissIfVisible = async (page, selector) => {
  const locator = page.locator(selector).first();
  if (await locator.isVisible().catch(() => false)) {
    await locator.click();
  }
};

export const steps = [
  {
    name: 'Prep (off camera): enable the plugins',
    setup: true,
    done: ({ page }) =>
      page.evaluate((ids) => ids.every((id) => globalThis.composer?.manager.getEnabled().includes(id)), PLUGINS),
    run: async ({ demo, page }) => {
      if (page.url() === 'about:blank') {
        await demo.goto({});
      }
      await invokeWhenReady(page, 'org.dxos.operation.registry.enablePlugins', { ids: PLUGINS });
      await page.waitForFunction(
        (ids) => ids.every((id) => globalThis.composer.manager.getEnabled().includes(id)),
        PLUGINS,
        { timeout: 30_000 },
      );
    },
  },
  {
    name: 'Prep (off camera): create Northwind Sales with an empty Email counts sheet',
    setup: true,
    done: ({ page }) =>
      page.evaluate(
        async ({ space, sheet }) => {
          try {
            const { client, DXN, Filter } = globalThis.dxos;
            const found = client.spaces.get().find((candidate) => candidate.properties?.name === space);
            const sheets = await found.db.query(Filter.type(DXN.make('org.dxos.type.sheet'))).run();
            return sheets.some((candidate) => candidate.name === sheet);
          } catch {
            return false;
          }
        },
        { space: SPACE, sheet: SHEET },
      ),
    run: async ({ page }) => {
      const findSpace = () =>
        page.evaluate(
          (name) => globalThis.dxos.client.spaces.get().find((candidate) => candidate.properties?.name === name)?.id,
          SPACE,
        );
      if (!(await findSpace())) {
        await invokeWhenReady(page, 'org.dxos.operation.space.create', { name: SPACE, template: TEMPLATE });
      }
      await page.waitForFunction(
        (name) => globalThis.dxos.client.spaces.get().some((candidate) => candidate.properties?.name === name),
        SPACE,
        { timeout: 60_000 },
      );
      const id = await findSpace();
      // Sheet.create reads the space from its invocation, which `composer.invoke` does not pass.
      await page.evaluate(
        async ({ spaceId, sheet }) => {
          const { client, DXN, Filter } = globalThis.dxos;
          const space = client.spaces.get().find((candidate) => candidate.id === spaceId);
          const sheets = await space.db.query(Filter.type(DXN.make('org.dxos.type.sheet'))).run();
          if (sheets.some((candidate) => candidate.name === sheet)) {
            return;
          }
          const manager = globalThis.composer.manager;
          const sets = manager.capabilities.getAll({
            identifier: 'org.dxos.app-framework.capability.operationHandler',
          });
          const definition = sets
            .flatMap((set) => set.definitions())
            .find((candidate) => String(candidate.meta.key).replace(/^dxn:/, '') === 'org.dxos.operation.sheet.create');
          const invoker = manager.capabilities.get({
            identifier: 'org.dxos.app-framework.capability.operationInvoker',
          });
          const { error } = await invoker.invokePromise(definition, { name: sheet }, { spaceId });
          if (error) {
            throw new Error(String(error));
          }
        },
        { spaceId: id, sheet: SHEET },
      );
      await dismissIfVisible(
        page,
        '[data-testid="org.dxos.plugin.observability.notice"] button:not(:has-text("Settings"))',
      );
      await dismissIfVisible(page, 'li[role="status"]:has-text("Privacy Notice") button:has-text("Close")');
      // The navtree follows the workspace, not the plank, so switch it before opening the space's home.
      await page.evaluate(async (spaceId) => {
        await globalThis.composer.invoke('org.dxos.operation.appToolkit.switchWorkspace', {
          subject: `root/${spaceId}`,
        });
        await globalThis.composer.invoke('org.dxos.operation.appToolkit.open', { subject: [`root/${spaceId}/home`] });
      }, id);
      await page.locator(TREE_ITEM('Mailboxes')).first().waitFor({ timeout: 60_000 });
      await dismissIfVisible(page, '[data-testid="plankHeading.closeCompanion"]');
      await page.waitForTimeout(2_000);
    },
  },
  {
    name: 'Open the Sales inbox',
    narration: "Northwind's sales inbox: mail from the people behind each deal.",
    run: async ({ demo, page }) => {
      await page.mouse.move(900, 500);
      await demo.cut();
      await demo.title({ value: 'Scripts', subtitle: 'Count the inbox into a sheet', hold: 3_000 });
      await caption(demo, 'The sales inbox');
      await openTreeItem(demo, page, ['Mailboxes'], MAILBOX);
      await page.locator(`${PLANK} :text("${WES.sender.name}")`).first().waitFor({ timeout: 30_000 });
      await page.waitForTimeout(BEAT * 2);
    },
  },
  {
    name: 'Create the script',
    narration: 'Add a script to the space. It starts from a template: an operation with its handler.',
    done: async ({ page }) => (await page.locator(RUN_ONCE).count()) > 0,
    run: async ({ demo, page }) => {
      await caption(demo, 'Create a script');
      await demo.click({ selector: '[data-testid="spacePlugin.createObject"] >> nth=0', label: 'Add to space' });
      await demo.type({ selector: '[data-testid="create-object-form.schema-input"]', value: 'script', delay: 60 });
      await demo.click({ selector: '[data-testid="create-object-form.type.org.dxos.type.script"]', label: 'Script' });
      await demo.type({ selector: '[role="dialog"] input[placeholder="Name"]', value: SCRIPT, delay: 60 });
      await demo.click({ selector: '[role="dialog"] [data-testid="save-button"]', label: 'Create' });
      await page.locator(RUN_ONCE).first().waitFor({ timeout: 30_000 });
      await page.waitForTimeout(BEAT * 2);
    },
  },
  {
    name: 'Ask the chat for a script',
    narration:
      'Ask the chat beside the script to count the email from each sender into the Email counts sheet, and run it.',
    done: ({ page }) => hasCounts(page, FIRST_COUNTS),
    run: async ({ demo, page }) => {
      await caption(demo, 'Ask the chat for a script');
      await openAssistant(demo, page);
      await ask(demo, page, PROMPT);
      await page.locator(`${COMPANION} :text("Generating")`).first().waitFor({ timeout: 60_000 });
    },
  },
  {
    name: 'The agent writes the script and runs it',
    narration: 'The agent writes the script into the Script object and runs it once, here in the app.',
    run: async ({ demo, page }) => {
      await caption(demo, 'The agent writes the script and runs it');
      await demo.speed({ factor: 8 });
      await waitForSheet(page, FIRST_COUNTS, AGENT_TIMEOUT);
      await waitForAgent(page);
      await demo.speed({ factor: 1 });
      await page.waitForTimeout(BEAT * 2);
    },
  },
  {
    name: 'See the counts',
    narration: 'The Email counts sheet holds one row per sender.',
    run: async ({ demo, page }) => {
      await caption(demo, 'One row per sender');
      await openFromDatabase(demo, page, 'Sheets', SHEET);
      await page.locator(GRID).first().waitFor({ timeout: 30_000 });
      await waitForGrid(page, FIRST_COUNTS);
      await page.waitForTimeout(BEAT * 3);
    },
  },
  {
    name: 'Two more emails arrive',
    narration: 'Two more emails arrive: Dara follows up, and Jonas writes for the first time.',
    done: async ({ page }) => (await delivered(page, DARA.subject)) && delivered(page, JONAS.subject),
    run: async ({ demo, page }) => {
      await caption(demo, 'Two more emails arrive');
      await openTreeItem(demo, page, ['Mailboxes'], MAILBOX);
      await page.waitForTimeout(BEAT);
      await deliver(page, DARA);
      await page.locator(`${PLANK} :text("${DARA.subject}")`).first().waitFor({ timeout: 30_000 });
      await page.waitForTimeout(BEAT);
      await deliver(page, JONAS);
      await page.locator(`${PLANK} :text("${JONAS.subject}")`).first().waitFor({ timeout: 30_000 });
      await page.waitForTimeout(BEAT * 2);
    },
  },
  {
    name: 'Run it once',
    narration: 'Run once runs the script just in time, here in the app, against this space. Nothing is deployed.',
    done: ({ page }) => hasCounts(page, SECOND_COUNTS),
    run: async ({ demo, page }) => {
      await caption(demo, 'Run once counts them');
      await openFromDatabase(demo, page, 'Scripts', SCRIPT);
      await page.locator(RUN_ONCE).first().waitFor({ timeout: 30_000 });
      await page.waitForTimeout(BEAT);
      await demo.click({ selector: RUN_ONCE, label: 'Run once' });
      await page.locator(OUTPUT).first().waitFor({ timeout: 60_000 });
      await page.waitForFunction((selector) => !document.querySelector(selector)?.disabled, RUN_ONCE, {
        timeout: 60_000,
      });
      const output = await page.locator(OUTPUT).first().innerText();
      if (output.startsWith('Failed')) {
        throw new Error(`The script failed: ${output}`);
      }
      await waitForSheet(page, SECOND_COUNTS, 30_000);
      await page.waitForTimeout(BEAT * 2);
    },
  },
  {
    name: 'See the new counts',
    narration: 'Dara goes to two, and Jonas gets a row.',
    run: async ({ demo, page }) => {
      await caption(demo, 'Dara goes to two, and Jonas gets a row');
      await openFromDatabase(demo, page, 'Sheets', SHEET);
      await page.locator(GRID).first().waitFor({ timeout: 30_000 });
      await waitForGrid(page, SECOND_COUNTS);
      await page.waitForTimeout(BEAT * 3);
    },
  },
  {
    name: 'Ask the chat to run it on every new email',
    narration:
      'Now the chat beside the sheet asks for it to run by itself. The agent adds a routine whose trigger, on the mailbox feed, fires the script.',
    done: ({ page }) => hasScriptRoutine(page),
    run: async ({ demo, page }) => {
      await caption(demo, 'Ask for it to run on every new email', SUBTITLE_AUTOMATE);
      await openAssistant(demo, page);
      await ask(demo, page, AUTOMATE_PROMPT);
      await demo.speed({ factor: 8 });
      const deadline = Date.now() + AGENT_TIMEOUT;
      while (!(await hasScriptRoutine(page))) {
        if (Date.now() > deadline) {
          throw new Error('The agent did not add a routine for the script.');
        }
        await page.waitForTimeout(2_000);
      }
      await waitForAgent(page);
      await demo.speed({ factor: 1 });
      await caption(demo, 'A routine now runs the script on each new email', SUBTITLE_AUTOMATE);
      await page.waitForTimeout(BEAT * 2);
    },
  },
  {
    name: 'New mail updates the sheet by itself',
    narration: 'Wes writes back. The routine runs the script, and his count goes to two with no one clicking Run once.',
    done: ({ page }) => hasCounts(page, THIRD_COUNTS),
    run: async ({ demo, page }) => {
      await caption(demo, 'An email from Wes updates the sheet by itself', SUBTITLE_AUTOMATE);
      await deliver(page, WES);
      await waitForGrid(page, THIRD_COUNTS, 60_000);
      await page.waitForTimeout(BEAT * 2);
    },
  },
  {
    name: 'Close on the sheet',
    narration:
      'The script runs here, in the app, on the space’s own data, and an agent wrote it, ran it, and keeps it running as mail arrives.',
    run: async ({ page }) => {
      await page.waitForTimeout(BEAT * 8);
    },
  },
];
