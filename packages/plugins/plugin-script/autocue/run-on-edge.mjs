//
// Copyright 2026 DXOS.org
//

/**
 * Ask the assistant for a script that fills in a contacts table from the inbox, then deploy it to EDGE and run it
 * there. Then add a routine whose trigger runs on EDGE: each new email fires the deployed function, and the table
 * updates while the app runs nothing.
 *
 * @title Scripts on EDGE: deploy, run, then on every email
 * @mdl packages/plugins/plugin-script/PLUGIN.mdl test QA-3
 * @mdl packages/plugins/plugin-script/PLUGIN.mdl test QA-6
 * @mdl packages/plugins/plugin-script/PLUGIN.mdl test QA-7
 * @app composer-app via `DX_PWA=false VITE_DX_DISABLE_ANIMATIONS=true moon run composer-app:serve -- --port 5180`
 *   against EDGE preview (`https://preview.dxos.network/`, the `dx-local.yml` default), which serves the assistant's
 *   model and deploys and runs the script.
 * @template Email counts
 */

const SUBTITLE = 'plugin-script/PLUGIN.mdl · QA-3';
const SUBTITLE_EDGE = 'plugin-script/PLUGIN.mdl · QA-6';
const SUBTITLE_AUTOMATE = 'plugin-script/PLUGIN.mdl · QA-7';
const TEMPLATE = 'org.dxos.plugin-debug.template.email-counts';
const PLUGINS = [
  'org.dxos.plugin.debug',
  'org.dxos.plugin.script',
  'org.dxos.plugin.inbox',
  'org.dxos.plugin.table',
  'org.dxos.plugin.routine',
];
const SCRIPT = 'Count emails';
// Asks for the source only: an agent that checked its work with a local run would fill the table before EDGE does.
const PROMPT =
  'Write this script to go through my email and set the emails count of each person in the Contacts table to the number of messages they sent me. Only write it, do not run it: I will deploy it and run it myself.';
const ROUTINE = 'Count emails on EDGE';
const AGENT_TIMEOUT = 300_000;
// EDGE round trip: the email syncs up, the scheduler drains the feed, a cold function runs, and its writes sync back.
const EDGE_TIMEOUT = 180_000;
/** What the table must show once the script has run. */
const COUNTS = { 'Alice Park': 3, 'Bob Okafor': 2, 'Carol Diaz': 1 };
/** What it must show once the new email has fired the routine. */
const COUNTS_AFTER = { 'Alice Park': 3, 'Bob Okafor': 2, 'Carol Diaz': 2 };
/** The email the demo delivers while the routine watches the Inbox. */
const NEW_EMAIL = {
  sender: { name: 'Carol Diaz', email: 'carol@example.com' },
  subject: 'Lunch on Thursday?',
  text: 'Are you free for lunch on Thursday? The usual place.',
};
const BEAT = 1_200;

const PLANK = '[data-testid="deck.plank"]';
const COMPANION = '[data-testid="deck.companion"]';
const PROMPT_INPUT = `${COMPANION} [data-testid="assistant.prompt"] .cm-content`;
const EDITOR = `${PLANK} .cm-content`;
const DEPLOY = `${PLANK} button:has-text("Deploy"), ${PLANK} [aria-label="Deploy"]`;
const TEST_TAB = '[data-testid="deck.companion.tab.execute"]';
// The companion keeps other panels' inputs mounted, hidden, so the bare `input` matches one of those first.
const TEST_INPUT = `${COMPANION} input[placeholder="Function request"]`;
const TEST_RESPONSE = `${COMPANION} [data-testid="test-panel.response"]`;
const TEST_ERROR = `${COMPANION} .text-error-text`;
const GRID = `${PLANK} .dx-grid`;
/** A navtree entry by its exact label. */
const TREE_ITEM = (label) => `[data-testid="deck.sidebar"] :text-is("${label}") >> visible=true`;
/** The companion's busy line reads each of these in turn while the agent works. */
const BUSY = /Generating|Contacting|Calling tool|Thinking…/;

const caption = async (demo, value, position = 'bottom', subtitle = SUBTITLE) => {
  await demo.caption({ value, subtitle, position });
  await demo.sleep({ ms: 1_800 });
};

/** Polls `check` until it answers true, failing with `message` after `timeout` ms. */
const waitUntil = async (page, check, { timeout, message, interval = 1_000 }) => {
  const deadline = Date.now() + timeout;
  while (!(await check())) {
    if (Date.now() > deadline) {
      throw new Error(message);
    }
    await page.waitForTimeout(interval);
  }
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

/** Whether the space holds a function that Deploy stored for a Script: it carries the EDGE function id. */
const isDeployed = (page) =>
  page.evaluate(async () => {
    try {
      const { client, DXN, Filter, getMeta } = globalThis.dxos;
      const space = client.spaces.get().find((space) => space.properties?.name === 'Email counts');
      const functions = await space.db.query(Filter.type(DXN.make('org.dxos.type.function'))).run();
      return functions.some((fn) => fn.source !== undefined && (getMeta(fn).keys?.length ?? 0) > 0);
    } catch {
      return false;
    }
  });

/** Whether the space holds a routine whose trigger runs on EDGE. */
const hasEdgeRoutine = (page) =>
  page.evaluate(async () => {
    try {
      const { client, DXN, Filter } = globalThis.dxos;
      const space = client.spaces.get().find((space) => space.properties?.name === 'Email counts');
      const routines = await space.db.query(Filter.type(DXN.make('org.dxos.type.routine'))).run();
      for (const routine of routines) {
        const triggers = await Promise.all((routine.triggers ?? []).map((ref) => ref.load()));
        if (triggers.some((trigger) => trigger?.remote === true && trigger.spec?.kind === 'feed')) {
          return true;
        }
      }
      return false;
    } catch {
      return false;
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

const openContacts = async (demo, page) => {
  // The People collection opens as a plank of cards; the table is its one card.
  await openTreeItem(demo, page, ['Collections'], 'People');
  await demo.click({ selector: `${PLANK} :text-is("Contacts") >> nth=0`, label: 'Contacts' });
  await page.locator(GRID).first().waitFor({ timeout: 30_000 });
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
    name: 'Create the script',
    narration: 'Add a script to the space. It starts from a template: an operation with its handler.',
    done: async ({ page }) =>
      (await page.locator(`${PLANK}:has-text("${SCRIPT}") [data-testid="script.run"]`).count()) > 0,
    run: async ({ demo, page }) => {
      await page.mouse.move(900, 500);
      await demo.cut();
      await demo.title({ value: 'Scripts on EDGE', subtitle: 'Ask for one, deploy it, run it there', hold: 3_600 });
      await caption(demo, 'Create a script');
      await demo.click({ selector: '[data-testid="spacePlugin.createObject"] >> nth=0', label: 'Add to space' });
      await demo.type({ selector: '[data-testid="create-object-form.schema-input"]', value: 'script', delay: 60 });
      await demo.click({ selector: '[data-testid="create-object-form.type.org.dxos.type.script"]', label: 'Script' });
      await demo.type({ selector: '[role="dialog"] input[placeholder="Name"]', value: SCRIPT, delay: 60 });
      await demo.click({ selector: '[role="dialog"] [data-testid="save-button"]', label: 'Create' });
      await page.locator(`${PLANK} [data-testid="script.run"]`).first().waitFor({ timeout: 30_000 });
      await page.waitForTimeout(BEAT * 2);
    },
  },
  {
    name: 'Open the assistant',
    narration: 'Open the assistant beside it. The script is in its context.',
    run: async ({ demo, page }) => {
      await caption(demo, 'Open the assistant beside the script');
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
      await page.waitForTimeout(BEAT);
    },
  },
  {
    name: 'Ask for the script',
    narration: 'Ask for what the script should do. The agent looks at the inbox and the table and writes the module.',
    done: ({ page }) =>
      page.evaluate(
        (editor) => /export default[\s\S]*emails/.test(document.querySelector(editor)?.textContent ?? ''),
        EDITOR,
      ),
    run: async ({ demo, page }) => {
      await caption(demo, 'Ask the agent to write it');
      await demo.click({ selector: PROMPT_INPUT, label: 'Prompt' });
      await page.keyboard.type(PROMPT, { delay: 25 });
      await page.waitForTimeout(600);
      await page.keyboard.press('Enter');
      await page.locator(`${COMPANION} :text("Generating")`).first().waitFor({ timeout: 30_000 });
      await demo.speed({ factor: 8 });
      // Done once the editor holds the agent's module and the companion has been idle for three polls running: the
      // busy line goes quiet for a moment between tool calls.
      let idle = 0;
      await waitUntil(
        page,
        async () => {
          const settled = await page.evaluate(
            ({ companion, editor, busy }) =>
              [...document.querySelectorAll(companion)].every(
                (element) => !new RegExp(busy).test(element.textContent ?? ''),
              ) && /export default[\s\S]*emails/.test(document.querySelector(editor)?.textContent ?? ''),
            { companion: COMPANION, editor: EDITOR, busy: BUSY.source },
          );
          idle = settled ? idle + 1 : 0;
          return idle >= 3;
        },
        { timeout: AGENT_TIMEOUT, message: 'The agent did not write the script.' },
      );
      await demo.speed({ factor: 1 });
      await caption(demo, 'The agent wrote the script');
      await page.waitForTimeout(BEAT * 3);
    },
  },
  {
    name: 'Deploy it',
    narration: 'Deploy bundles the script against the packages EDGE runs and uploads it as a function of this space.',
    done: ({ page }) => isDeployed(page),
    run: async ({ demo, page }) => {
      await caption(demo, 'Deploy it to EDGE', 'top', SUBTITLE_EDGE);
      await demo.click({ selector: DEPLOY, label: 'Deploy' });
      await waitUntil(page, () => isDeployed(page), {
        timeout: 120_000,
        message: 'Deploy did not store a function for the script.',
      });
      await page.waitForTimeout(BEAT * 2);
    },
  },
  {
    name: 'Run it on EDGE',
    narration: 'The Test tab invokes the deployed function on EDGE, against this space. Its reply comes back here.',
    run: async ({ demo, page }) => {
      await caption(demo, 'Run it on EDGE from the Test tab', 'top', SUBTITLE_EDGE);
      await demo.click({ selector: TEST_TAB, label: 'Test' });
      await demo.type({ selector: TEST_INPUT, value: '{}', delay: 120 });
      await demo.press({ key: 'Enter' });
      await page.locator(`${TEST_RESPONSE}, ${TEST_ERROR}`).first().waitFor({ timeout: EDGE_TIMEOUT });
      if ((await page.locator(TEST_ERROR).count()) > 0) {
        throw new Error(`The function failed on EDGE: ${await page.locator(TEST_ERROR).first().innerText()}`);
      }
      await caption(demo, 'EDGE ran it and replied', 'top', SUBTITLE_EDGE);
      await page.waitForTimeout(BEAT * 3);
    },
  },
  {
    name: 'See the counts',
    narration: 'The function wrote the Contacts table on EDGE, and the change synced back.',
    run: async ({ demo, page }) => {
      await caption(demo, 'EDGE filled in the Contacts table', 'middle', SUBTITLE_EDGE);
      await openContacts(demo, page);
      // Each contact's own row holds its count, as CONTENT.md has it: Alice 3, Bob 2, Carol 1.
      await waitForCounts(page, COUNTS, 60_000);
      await page.waitForTimeout(BEAT * 3);
    },
  },
  {
    name: 'Add the routine',
    narration:
      'Now make it run by itself, on EDGE. A routine: its trigger watches the Inbox feed, runs remotely, and fires the deployed function.',
    done: ({ page }) => hasEdgeRoutine(page),
    run: async ({ demo, page }) => {
      await demo.title({ value: 'Part 2', subtitle: 'Run it on EDGE on every new email', hold: 3_000 });
      await caption(demo, 'A routine: on each new email, EDGE runs the function', 'bottom', SUBTITLE_AUTOMATE);
      // Built in code: the Routine form's picker does not list the deployed function (see QA-7's note). A retry of
      // this step must not add a second routine, which would run the function twice per email.
      if (!(await hasEdgeRoutine(page))) {
        await page.evaluate(async (name) => {
          const { client, DXN, Filter, Obj, Ref, getMeta } = globalThis.dxos;
          const space = client.spaces.get().find((space) => space.properties?.name === 'Email counts');
          const [mailbox] = await space.db.query(Filter.type(DXN.make('org.dxos.type.mailbox'))).run();
          const feed = await mailbox.feed.load();
          const functions = await space.db.query(Filter.type(DXN.make('org.dxos.type.function'))).run();
          const fn = functions.find((fn) => fn.source !== undefined && (getMeta(fn).keys?.length ?? 0) > 0);
          const type = (typename, version) => client.graph.registry.getByURI(DXN.make(typename, version).toString());
          const trigger = Obj.make(type('org.dxos.type.trigger', '0.1.0'), {
            runnable: Ref.make(fn),
            // One invocation for whatever the feed holds when the trigger first drains, rather than one per message.
            spec: { kind: 'feed', feed: Ref.make(feed), batchSize: 50 },
            enabled: true,
            remote: true,
          });
          const routine = Obj.make(type('org.dxos.type.routine', '0.2.0'), {
            name,
            spec: { kind: 'runnable', runnable: Ref.make(fn) },
            triggers: [Ref.make(trigger)],
          });
          // Filed the way a routine created in the app is.
          await globalThis.composer.invoke(
            'org.dxos.operation.space.addObject',
            { object: routine },
            { spaceId: space.id },
          );
        }, ROUTINE);
      }
      // `addObject` files the routine under Routines but does not open it.
      await openTreeItem(demo, page, ['Routines'], ROUTINE);
      await page.locator(`${PLANK}:has-text("${ROUTINE}")`).first().waitFor({ timeout: 30_000 });
      await page.waitForTimeout(BEAT * 3);
    },
  },
  {
    name: 'A new email arrives',
    narration: 'An email from Carol lands in the Inbox. Nobody runs anything.',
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
      await caption(demo, 'A new email arrives from Carol', 'middle', SUBTITLE_AUTOMATE);
      // Delivered as a sync would: appended to the mailbox's feed, which is what the routine's trigger watches.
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
      await page.waitForTimeout(BEAT);
    },
  },
  {
    name: 'See the count change',
    narration: 'EDGE ran the deployed function for the new email, and Carol’s count went up.',
    run: async ({ demo, page }) => {
      await caption(demo, 'EDGE ran the script: Carol now has 2', 'middle', SUBTITLE_AUTOMATE);
      await openContacts(demo, page);
      await demo.speed({ factor: 8 });
      await waitForCounts(page, COUNTS_AFTER, EDGE_TIMEOUT);
      await demo.speed({ factor: 1 });
      await page.waitForTimeout(BEAT * 3);
    },
  },
  {
    name: 'Close on the updated table',
    narration: 'Deployed once, the script runs on EDGE for each new email: the trigger fires there, not in the app.',
    run: async ({ page }) => {
      await page.waitForTimeout(BEAT * 8);
    },
  },
];
