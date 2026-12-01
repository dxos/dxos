//
// Copyright 2026 DXOS.org
//

/**
 * Ask the assistant for a script that fills in a contacts table from the inbox, then run it once, right here in
 * Composer — no deploy.
 *
 * @title Scripts: ask, then run once
 * @mdl packages/plugins/plugin-script/PLUGIN.mdl test QA-3
 * @app composer-app via `DX_PWA=false VITE_DX_DISABLE_ANIMATIONS=true moon run composer-app:serve -- --port 5180`
 *   (EDGE preview, which serves the assistant's model).
 * @template Email counts
 */

const SUBTITLE = 'plugin-script/PLUGIN.mdl · QA-3';
const TEMPLATE = 'org.dxos.plugin-debug.template.email-counts';
const PLUGINS = ['org.dxos.plugin.debug', 'org.dxos.plugin.script', 'org.dxos.plugin.inbox', 'org.dxos.plugin.table'];
const SCRIPT = 'Count emails';
const PROMPT =
  'Write this script to go through my email and set the emails count of each person in the Contacts table to the number of messages they sent me.';
const AGENT_TIMEOUT = 300_000;
/** What the table must show once the script has run. */
const COUNTS = { 'Alice Park': 3, 'Bob Okafor': 2, 'Carol Diaz': 1 };
const BEAT = 1_200;

const PLANK = '[data-testid="deck.plank"]';
const COMPANION = '[data-testid="deck.companion"]';
const PROMPT_INPUT = `${COMPANION} [data-testid="assistant.prompt"] .cm-content`;
const EDITOR = `${PLANK} .cm-content`;
const OUTPUT = `${PLANK} [data-testid="script.run-output"]`;
const GRID = `${PLANK} .dx-grid`;
/** A navtree entry by its exact label. */
const TREE_ITEM = (label) => `[data-testid="deck.sidebar"] :text-is("${label}") >> visible=true`;

const caption = async (demo, value, position = 'bottom') => {
  await demo.caption({ value, subtitle: SUBTITLE, position });
  await demo.sleep({ ms: 1_800 });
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
  for (const ancestor of ancestors) {
    if (
      await page
        .locator(TREE_ITEM(label))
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
  await demo.click({ selector: `${TREE_ITEM(label)} >> nth=0`, label });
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
      await demo.title({ value: 'Scripts', subtitle: 'Ask for one, then run it once', hold: 3_600 });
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
    narration:
      'Ask for what the script should do. The agent looks at the inbox and the table, writes the module, and runs it once to check it.',
    done: async ({ page }) =>
      page.evaluate(
        (selector) => document.querySelector(selector)?.textContent?.includes('Run once') ?? false,
        COMPANION,
      ),
    run: async ({ demo, page }) => {
      await caption(demo, 'Ask the agent to write it');
      await demo.click({ selector: PROMPT_INPUT, label: 'Prompt' });
      await page.keyboard.type(PROMPT, { delay: 25 });
      await page.waitForTimeout(600);
      await page.keyboard.press('Enter');
      await page.locator(`${COMPANION} :text("Generating")`).first().waitFor({ timeout: 30_000 });
      await demo.speed({ factor: 8 });
      // Done when no companion is still generating and the agent's closing reply points at Run once.
      await page.waitForFunction(
        ({ companion, editor }) => {
          const companions = [...document.querySelectorAll(companion)].map((element) => element.textContent ?? '');
          return (
            companions.every((text) => !text.includes('Generating')) &&
            companions.some((text) => text.includes('Run once')) &&
            (document.querySelector(editor)?.textContent ?? '').includes('export default')
          );
        },
        { companion: COMPANION, editor: EDITOR },
        { timeout: AGENT_TIMEOUT, polling: 1_000 },
      );
      await demo.speed({ factor: 1 });
      await caption(demo, 'The agent wrote the script and checked it');
      await page.waitForTimeout(BEAT * 3);
    },
  },
  {
    name: 'Run it once',
    narration: 'Run once runs the script just in time, here in the app, against this space. Nothing is deployed.',
    run: async ({ demo, page }) => {
      // Up top: the output it is about appears under the editor.
      await caption(demo, 'Run once: it runs here, against this space', 'top');
      await demo.click({ selector: `${PLANK} [data-testid="script.run"]`, label: 'Run once' });
      await page.locator(OUTPUT).first().waitFor({ timeout: 60_000 });
      await page.waitForFunction(
        (selector) => !document.querySelector(selector)?.disabled,
        `${PLANK} [data-testid="script.run"]`,
        { timeout: 60_000 },
      );
      const output = await page.locator(OUTPUT).first().innerText();
      if (output.startsWith('Failed')) {
        throw new Error(`The script failed: ${output}`);
      }
      await page.waitForTimeout(BEAT * 3);
    },
  },
  {
    name: 'See the counts',
    narration: 'The Contacts table now holds each person’s email count.',
    run: async ({ demo, page }) => {
      await caption(demo, 'The Contacts table is filled in', 'middle');
      // The People collection opens as a plank of cards; the table is its one card.
      await openTreeItem(demo, page, ['Collections'], 'People');
      await demo.click({ selector: `${PLANK} :text-is("Contacts") >> nth=0`, label: 'Contacts' });
      await page.locator(GRID).first().waitFor({ timeout: 30_000 });
      // Each contact's own row holds its count, as CONTENT.md has it: Alice 3, Bob 2, Carol 1.
      await page.waitForFunction(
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
        { grid: GRID, expected: COUNTS },
        { timeout: 30_000 },
      );
      await page.waitForTimeout(BEAT * 3);
    },
  },
  {
    name: 'Close on the filled table',
    narration: 'The agent writes code against the same objects you work with, and it runs in your space.',
    run: async ({ page }) => {
      await page.waitForTimeout(BEAT * 8);
    },
  },
];
