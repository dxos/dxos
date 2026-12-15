//
// Copyright 2026 DXOS.org
//

/**
 * Northwind's sales inbox and an empty Email counts sheet. One ask in the chat beside the mailbox: a routine that
 * counts each sender's email into the sheet. The agent builds it as a pipeline, a routine whose script runs the
 * mailbox's feed through named stages, and tests it on the mail already there, which fills the sheet. The routine's
 * Overview tab ends with its Pipeline section, and Details switches to the Pipeline tab: the stages, source to sink, with
 * what each took in and gave out. The Script tab holds the script the agent wrote. Enable switches it on, and with the
 * sheet open, new mail updates it with no one clicking anything.
 *
 * @title Pipelines: count the inbox into a sheet
 * @mdl packages/plugins/plugin-script/PLUGIN.mdl test QA-4
 * @app composer-app via `DX_PWA=false VITE_DX_DISABLE_ANIMATIONS=true moon run composer-app:serve -- --port 5180`,
 *   against an EDGE that serves the assistant's model
 * @template Northwind Sales
 * @driver `run` with `"countdown": false`, so the take opens on its title
 */

const SUBTITLE = 'plugin-script/PLUGIN.mdl · QA-4';
const TEMPLATE = 'org.dxos.plugin-debug.template.pipeline';
const SPACE = 'Northwind Sales';
const MAILBOX = 'Sales';
const SHEET = 'Email counts';
const PLUGINS = [
  'org.dxos.plugin.debug',
  'org.dxos.plugin.inbox',
  'org.dxos.plugin.routine',
  'org.dxos.plugin.script',
  'org.dxos.plugin.sheet',
];
// Asks for a routine without naming a pipeline, and leaves enabling it to the user, as QA-9 does.
const PROMPT = 'Make a routine that counts the emails from each sender into the Email counts sheet.';
const AGENT_TIMEOUT = 300_000;
/** The messages in the mailbox's feed before the demo delivers more. */
const INBOX_SIZE = 8;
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

const PIPELINE = '[data-testid="routine.pipeline"]';
/** The Pipeline tab's panel, which carries the same counts as the Overview's section. */
const PANEL = '[data-testid="routine.pipeline.panel"]';
/** Whichever of the two the routine's open tab shows. */
const COUNTS = `${PIPELINE}, ${PANEL}`;
const PIPELINE_TAB = '[data-testid="routine.tab.pipeline"]';
const SCRIPT_TAB = '[data-testid="routine.tab.script"]';
const DETAILS = '[data-testid="routine.pipeline.details"]';
const STAGES = '[data-testid="routine.pipeline.stages"]';
const ENABLE = '[data-testid="routine.toolbar.deploy"]';
const PLANK = '[data-testid="deck.plank"]';
const COMPANION = '[data-testid="deck.companion"]';
const ASSISTANT_TAB = '[data-testid="deck.companion.tab.assistant-chat"]';
const PROMPT_INPUT = `${COMPANION} [data-testid="assistant.prompt"] .cm-content`;
const GRID = `${PLANK} .dx-grid`;
const BUSY = /Generating|Contacting|Calling tool|Thinking…/;
/** A navtree entry by its exact label. */
const TREE_ITEM = (label) => `[data-testid="deck.sidebar"] :text-is("${label}") >> visible=true`;

/** Over the routine, a caption sits at the bottom so it does not cover the stages; `hold` keeps a still view in the cut. */
const caption = async (demo, value, { position = 'middle', hold } = {}) => {
  await demo.caption({ value, subtitle: SUBTITLE, position, hold });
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
    // Exactly one row per sender, so a script that appends a tally rather than replacing it fails.
    return Object.entries(expected).every(([email, count]) => {
      const matching = [...rows.values()].filter((row) => row.includes(email) || row.includes(names[email]));
      return matching.length === 1 && matching[0].includes(String(count));
    });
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
  // Exactly one row per sender, so a script that appends a tally rather than replacing it fails.
  return Object.entries(expected).every(([email, count]) => {
    const matching = [...rows.values()].filter((row) => row.includes(email) || row.includes(names[email]));
    return matching.length === 1 && matching[0].includes(String(count));
  });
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

/** The name of the space's pipeline, a routine whose `pipeline` field is set, if the agent has made one. */
const pipelineName = (page) =>
  page.evaluate(async (space) => {
    try {
      const { client, DXN, Filter } = globalThis.dxos;
      const found = client.spaces.get().find((candidate) => candidate.properties?.name === space);
      const routines = await found.db.query(Filter.type(DXN.make('org.dxos.type.routine'))).run();
      return routines.find((routine) => routine.pipeline === true)?.name ?? null;
    } catch {
      return null;
    }
  }, SPACE);

/** Waits until a count the Pipeline section or tab carries as an attribute, `runs` or `pending`, passes `test`. */
const waitForPipeline = (page, name, test, timeout = 60_000) =>
  page.waitForFunction(
    ({ selector, name, test }) => {
      const value = Number(document.querySelector(selector)?.getAttribute(`data-${name}`) ?? Number.NaN);
      return test.above !== undefined ? value > test.above : value === test.equals;
    },
    { selector: COUNTS, name, test },
    { timeout, polling: 250 },
  );

/**
 * Delivers an email as a sync would: appended to the mailbox's feed, which the routine's trigger watches, and filed
 * under the Inbox tag, which the mailbox's Inbox folder lists.
 */
const deliver = async (page, email) => {
  await page.evaluate(
    async ({ space, email }) => {
      const { client, DXN, Filter, Query, Obj } = globalThis.dxos;
      const found = client.spaces.get().find((candidate) => candidate.properties?.name === space);
      const [mailbox] = await found.db.query(Filter.type(DXN.make('org.dxos.type.mailbox'))).run();
      const feed = await mailbox.feed.load();
      const messages = await found.db
        .query(Query.select(Filter.type(DXN.make('org.dxos.type.message'))).from(feed))
        .run();
      const tags = await found.db.query(Filter.type(DXN.make('org.dxos.type.tag'))).run();
      const inbox = tags.find((tag) => tag.label === 'Inbox');
      const index = await mailbox.tags.load();
      const key = Object.keys(index.index).find((tagId) => tagId.endsWith(inbox.id));
      // A run that stopped after appending the message but before tagging it leaves it to be filed here.
      const appended = messages.find((message) => message.properties?.subject === email.subject);
      if (appended) {
        if (!index.index[key].includes(appended.id)) {
          Obj.update(index, (index) => {
            index.index[key].push(appended.id);
          });
        }
        return;
      }
      const threadId = `thread-${email.subject
        .replace(/^re:\s*/i, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')}`;
      const message = Obj.make(Obj.getType(messages[0]), {
        created: new Date().toISOString(),
        sender: { role: 'user', ...email.sender },
        blocks: [{ _tag: 'text', text: email.text }],
        threadId,
        properties: { subject: email.subject, threadId },
      });
      await found.db.appendToFeed(feed, [message]);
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
  // A click toggles a row, so click an ancestor only while it is collapsed.
  const collapsed = (name) =>
    page.evaluate(
      (name) =>
        [...document.querySelectorAll('[data-testid="deck.sidebar"] *')]
          .find((element) => element.childElementCount === 0 && element.textContent === name)
          ?.closest('[aria-expanded]')
          ?.getAttribute('aria-expanded') === 'false',
      name,
    );
  for (const ancestor of ancestors) {
    if ((await visible(ancestor)) && (await collapsed(ancestor))) {
      await demo.click({ selector: `${TREE_ITEM(ancestor)} >> nth=0`, label: ancestor });
      await page.waitForTimeout(400);
    }
  }
  // The agent may give the routine the sheet's name, so the row picked is the first one after the nearest ancestor.
  const index = await page.locator(TREE_ITEM(label)).evaluateAll((rows, ancestor) => {
    const after = [...document.querySelectorAll('[data-testid="deck.sidebar"] *')].find(
      (element) => element.childElementCount === 0 && element.textContent === ancestor,
    );
    const found = after
      ? rows.findIndex((row) => after.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING)
      : 0;
    return Math.max(found, 0);
  }, ancestors.at(-1));
  await demo.click({ selector: `${TREE_ITEM(label)} >> nth=${index}`, label });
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

/** In the page: true once no companion shows the agent at work. */
const agentIdle = ({ companion, busy }) =>
  [...document.querySelectorAll(companion)].every((element) => !new RegExp(busy).test(element.textContent ?? ''));
const AGENT_IDLE_ARGS = { companion: COMPANION, busy: BUSY.source };

/**
 * In the page: true once the mailbox's row in the sidebar carries no assistant star. The star is animated while the
 * agent works and amber once it has finished and its reply is unread.
 */
const mailboxRead = ({ sidebar, label }) => {
  const glyphSelector = '[data-scope="attention-glyph"][data-part="root"]';
  const text = [...document.querySelectorAll(`${sidebar} *`)].find(
    (element) => element.children.length === 0 && element.textContent?.trim() === label,
  );
  // The row is the nearest element around the label that holds a glyph.
  let row = text?.parentElement;
  while (row && !row.querySelector(glyphSelector)) {
    row = row.parentElement;
  }
  const glyph = row?.querySelector(glyphSelector);
  return Boolean(glyph) && glyph.getAttribute('data-mark') !== 'star';
};
const MAILBOX_READ_ARGS = { sidebar: '[data-testid="deck.sidebar"]', label: MAILBOX };

const waitForAgent = (page) =>
  page.waitForFunction(agentIdle, AGENT_IDLE_ARGS, { timeout: AGENT_TIMEOUT, polling: 1_000 });

/** The open chat marks the agent's reply read, so the demo stays on it until the mailbox's star clears. */
const waitForRead = (page) => page.waitForFunction(mailboxRead, MAILBOX_READ_ARGS, { timeout: 60_000, polling: 500 });

/**
 * Scrolls the open script to its first stage and centres it. The editor renders only the lines in view, so it scrolls
 * down until that line exists.
 */
const scrollToStages = async (page) => {
  const line = page.locator(`${PLANK} .cm-line`, { hasText: 'Stage.' }).first();
  for (let step = 0; step < 20 && (await line.count()) === 0; step++) {
    await page
      .locator(`${PLANK} .cm-scroller`)
      .first()
      .evaluate((scroller) => scroller.scrollBy({ top: scroller.clientHeight / 2, behavior: 'smooth' }));
    await page.waitForTimeout(400);
  }
  await line.evaluate((element) => element.scrollIntoView({ block: 'center', behavior: 'smooth' }));
};

/** Opens the Email counts sheet from Collections and waits for its grid. */
const openSheet = async (demo, page) => {
  await openTreeItem(demo, page, ['Collections'], SHEET);
  const shown = await page
    .locator(GRID)
    .first()
    .waitFor({ timeout: 5_000 })
    .then(
      () => true,
      () => false,
    );
  if (!shown) {
    // When the sheet is already in the plank's trail (the agent opened it, then the routine), the tree click leaves
    // the later object showing; the sheet's crumb goes back to it.
    await demo.click({ selector: `${PLANK} [data-scope="breadcrumb"] button:text-is("${SHEET}")`, label: SHEET });
    await page.locator(GRID).first().waitFor({ timeout: 30_000 });
  }
};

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
    done: async ({ page }) =>
      (await page
        .locator(`[data-testid="deck.sidebar"] :text-is("${SPACE}")`)
        .first()
        .isVisible()
        .catch(() => false)) &&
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
      await demo.title({ value: 'Pipelines', subtitle: 'Count the inbox into a sheet', hold: 3_000 });
      await caption(demo, 'The sales inbox');
      await openTreeItem(demo, page, ['Mailboxes'], MAILBOX);
      await page.locator(`${PLANK} :text("Wes Kowalski")`).first().waitFor({ timeout: 30_000 });
      await page.waitForTimeout(BEAT * 2);
    },
  },
  {
    name: "Ask the mailbox's chat",
    narration:
      "Ask the chat beside the mailbox for a routine that counts each sender's email into the Email counts sheet.",
    done: async ({ page }) => (await pipelineName(page)) !== null,
    run: async ({ demo, page }) => {
      await caption(demo, "Ask the mailbox's chat for a routine");
      await openAssistant(demo, page);
      await ask(demo, page, PROMPT);
      await page.locator(`${COMPANION} :text("Generating")`).first().waitFor({ timeout: 60_000 });
    },
  },
  {
    name: 'The agent builds a pipeline and tests it',
    narration:
      "The agent builds the routine as a pipeline: a script that runs the mailbox's feed through named stages. It tests it on the mail already in the inbox, and leaves enabling it to you.",
    // Later steps change the counts, so a replay takes either set as the build having finished. The build is done
    // only once the agent is idle and its reply read, so a replay mid-reply still keeps the chat open.
    done: async ({ page }) =>
      (await pipelineName(page)) !== null &&
      ((await hasCounts(page, FIRST_COUNTS)) || (await hasCounts(page, SECOND_COUNTS))) &&
      (await page.evaluate(agentIdle, AGENT_IDLE_ARGS)) &&
      (await page.evaluate(mailboxRead, MAILBOX_READ_ARGS)),
    run: async ({ demo, page }) => {
      await caption(demo, 'The agent builds a pipeline and tests it on the inbox');
      await demo.speed({ factor: 8 });
      const deadline = Date.now() + AGENT_TIMEOUT;
      while ((await pipelineName(page)) === null) {
        if (Date.now() > deadline) {
          throw new Error('The agent made no pipeline.');
        }
        await page.waitForTimeout(1_000);
      }
      await waitForSheet(page, FIRST_COUNTS, AGENT_TIMEOUT);
      await waitForAgent(page);
      await waitForRead(page);
      await demo.speed({ factor: 1 });
      await caption(demo, 'Built and tested; Enable is left to you');
      await page.waitForTimeout(BEAT * 2);
    },
  },
  {
    name: 'See the counts',
    narration: 'The test filled the Email counts sheet: one row per sender.',
    run: async ({ demo, page }) => {
      await caption(demo, 'The test filled the sheet: one row per sender');
      await dismissIfVisible(page, '[data-testid="plankHeading.closeCompanion"]');
      await openSheet(demo, page);
      await waitForGrid(page, FIRST_COUNTS);
      await page.waitForTimeout(BEAT * 3);
    },
  },
  {
    name: 'Open the routine',
    narration:
      'The routine is a pipeline. Its settings end with a Pipeline section: its source and sink, its state, how much it has processed, its runs and its outputs.',
    done: async ({ page }) => (await page.locator(PIPELINE).count()) > 0,
    run: async ({ demo, page }) => {
      const name = await pipelineName(page);
      await caption(demo, 'Open the routine');
      await openTreeItem(demo, page, ['Routines'], name);
      await page.locator(PIPELINE).first().waitFor({ timeout: 30_000 });
      await page.locator(`${PIPELINE}[data-state="tested"]`).first().waitFor({ timeout: 30_000 });
      if (!(await page.locator(PIPELINE).first().getAttribute('data-stages'))) {
        throw new Error('The pipeline shows no stages: the script ran no @dxos/pipeline stage.');
      }
      await page.locator(PIPELINE).first().scrollIntoViewIfNeeded();
      await caption(demo, 'Tested, and not yet enabled: a test does not move it along', {
        position: 'bottom',
        hold: 3_500,
      });
      await page.waitForTimeout(BEAT * 2);
    },
  },
  {
    name: 'Open its stages',
    narration:
      'Details switches to the Pipeline tab: the last run as a chain of cards from the mailbox to the sheet, what each stage took in on the left and gave out on the right.',
    done: async ({ page }) => (await page.locator(STAGES).count()) > 0,
    run: async ({ demo, page }) => {
      await demo.click({ selector: DETAILS, label: 'Details' });
      await page.locator(STAGES).first().waitFor({ timeout: 30_000 });
      await caption(demo, 'The pipeline: each stage, what went in and what came out', {
        position: 'bottom',
        hold: 5_000,
      });
      await page.waitForTimeout(BEAT * 4);
    },
  },
  {
    name: 'Open its script',
    narration: 'The Script tab holds the script the agent wrote, in the script editor, without leaving the routine.',
    run: async ({ demo, page }) => {
      await demo.click({ selector: SCRIPT_TAB, label: 'Script' });
      await page.locator(`${PLANK} .cm-content`).first().waitFor({ timeout: 30_000 });
      // The bottom caption would cover the stages, which sit past the editor's middle.
      await scrollToStages(page);
      await caption(demo, 'The script the agent wrote: its stages', { position: 'bottom', hold: 4_000 });
      await page.waitForTimeout(BEAT * 3);
    },
  },
  {
    name: 'Enable the routine',
    narration:
      'Back on the Pipeline tab, the Enable switch at the end of the toolbar turns it on. It works through the mail that waited, and from now on runs on each new email.',
    done: async ({ page }) => (await page.locator(`${PANEL}[data-state="live"]`).count()) > 0,
    run: async ({ demo, page }) => {
      await demo.click({ selector: PIPELINE_TAB, label: 'Pipeline' });
      await page.locator(STAGES).first().waitFor({ timeout: 30_000 });
      await caption(demo, 'Switch on Enable', { position: 'bottom' });
      await demo.click({ selector: ENABLE, label: 'Enable' });
      await page.locator(`${PANEL}[data-state="live"]`).first().waitFor({ timeout: 30_000 });
      // The card counts only positioned messages, so it reads 0/0 until the feed's eight are positioned.
      await waitForPipeline(page, 'total', { equals: INBOX_SIZE });
      await waitForPipeline(page, 'pending', { equals: 0 });
      await caption(demo, 'On: every email in the inbox processed', { position: 'bottom', hold: 3_000 });
      await page.waitForTimeout(BEAT * 2);
    },
  },
  {
    name: 'Open the sheet',
    narration: 'With the pipeline live, the sheet is open to watch the next mail arrive.',
    run: async ({ demo, page }) => {
      await caption(demo, 'Watch the sheet');
      await openSheet(demo, page);
      await waitForGrid(page, FIRST_COUNTS);
      await page.waitForTimeout(BEAT * 2);
    },
  },
  {
    name: 'New mail updates the sheet',
    narration:
      'Dara follows up and Jonas writes for the first time. The pipeline runs on each with no one clicking anything, and the sheet shows Dara at 2 and a new row for Jonas.',
    run: async ({ demo, page }) => {
      await caption(demo, 'New mail arrives: Dara follows up, Jonas writes');
      await deliver(page, DARA);
      await page.waitForTimeout(BEAT);
      await deliver(page, JONAS);
      await waitForGrid(page, SECOND_COUNTS, 120_000);
      await caption(demo, 'The pipeline ran: Dara 2, and a row for Jonas', { hold: 4_000 });
      await page.waitForTimeout(BEAT * 4);
    },
  },
];
