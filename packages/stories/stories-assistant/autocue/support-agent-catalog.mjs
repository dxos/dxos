//
// Copyright 2026 DXOS.org
//

/**
 * The support agent demo with the host's services on the right. The host provides a product catalog as a service, and
 * the sessions the support agent hands its questions to reach it through an operation: each looks its product up
 * before it writes a document or drafts a reply. The services column shows the catalog built on its first lookup and
 * counts the calls the sessions make.
 *
 * @title Support agents use a product catalog service
 * @mdl packages/core/compute/compute/AGENT-DELEGATION.mdl test QA-3
 * @app storybook via `DX_STORIES=stories/stories-assistant,stories/stories-support VITE_DX_DISABLE_ANIMATIONS=true
 *   moon run storybook-react:serve` on :9009, story `stories-stories-assistant-support-supportagentcatalog--default`
 *   in isolation mode
 */

const TASKS = '[data-testid="support.tasks"]';
const DRAFTS = '[data-testid="support.drafts"]';
const COLUMN = '[data-testid="chat-plane.column"]';
const SERVICES = '[data-testid="services-module"]';
const CATALOG = `${SERVICES} [data-testid="service-card"][data-service="productCatalog"]`;
const CALLS = '[data-testid="services-module.calls"]';
const REQUEST = 'Work the open support tasks.';

/** Rows of one of the support columns. */
const rowCount = (page, list) => page.locator(`[data-testid="${list}"] [data-testid="${list}.item"]`).count();

/** Waits until a support column holds `count` rows. */
const waitForRows = async (page, list, count, timeout = 60_000) => {
  const deadline = Date.now() + timeout;
  while ((await rowCount(page, list)) < count) {
    if (Date.now() > deadline) {
      throw new Error(`${list} has ${await rowCount(page, list)} rows, not ${count}.`);
    }
    await page.waitForTimeout(250);
  }
};

/** Waits for `text` anywhere in the first element `selector` matches. */
const waitForText = (page, selector, text, timeout = 60_000) =>
  page.locator(selector).getByText(text, { exact: false }).first().waitFor({ state: 'visible', timeout });

export const steps = [
  {
    name: 'Open the story',
    setup: true,
    run: async ({ page }) => {
      await page.locator('[data-testid="support.play"]').waitFor({ state: 'visible', timeout: 120_000 });
      await page.locator('[data-testid="chat.suggestion"]').first().waitFor({ state: 'visible', timeout: 120_000 });
      await page.locator(CATALOG).waitFor({ state: 'visible', timeout: 60_000 });
    },
  },
  {
    name: 'See the host’s services',
    narration:
      'On the right are the services this host provides. One of them is a product catalog, which no agent has used yet.',
    run: async ({ demo }) => {
      await demo.title({
        value: 'Support agents use a product catalog',
        subtitle: 'AGENT-DELEGATION.mdl QA-3',
        hold: 3_600,
      });
      await demo.caption({ value: 'The host’s services, the product catalog first', subtitle: 'not yet built' });
      await demo.hover({ selector: CATALOG, label: 'Product catalog' });
      await demo.sleep({ ms: 2_000 });
    },
  },
  {
    name: 'Start the generators',
    // Running shows "Pause"; finished leaves no message to send.
    done: async ({ page }) =>
      (await page.getByRole('button', { name: 'Pause the generators' }).count()) > 0 ||
      (await page.getByRole('button', { name: 'Send next message (0 left)' }).count()) > 0,
    narration:
      'Customers write to the support inbox. A question a document answers gets a cited draft; everything else becomes a task.',
    run: async ({ demo, page }) => {
      await demo.caption({ value: 'Customers write to the support inbox', subtitle: 'drafts and tasks' });
      await demo.click({ selector: '[data-testid="support.play"]', label: 'Start the generators' });
      await waitForRows(page, 'support.messages', 12, 60_000);
      await waitForRows(page, 'support.tasks', 6, 30_000);
      await waitForRows(page, 'support.drafts', 7, 30_000);
      await demo.hover({ selector: TASKS, label: 'Tasks' });
      await demo.sleep({ ms: 1_500 });
    },
  },
  {
    name: 'Ask the agent to work the tasks',
    // Sent once the request shows in the chat as well as on its suggestion chip.
    done: async ({ page }) =>
      (await page.getByText(REQUEST, { exact: true }).count()) >
      (await page.locator('[data-testid="chat.suggestion"]', { hasText: REQUEST }).count()),
    narration:
      'The support agent keeps the account requests for people, and hands each question it can research to a session of its own.',
    run: async ({ demo, page }) => {
      await demo.caption({ value: 'The agent hands two questions to sessions', subtitle: 'one session per question' });
      await demo.click({ selector: '[data-testid="chat.suggestion"]', label: 'Work the open support tasks' });
      await waitForText(page, COLUMN, 'Two sessions are answering', 90_000);
      await demo.sleep({ ms: 1_000 });
    },
  },
  {
    name: 'Watch the sessions use the catalog',
    narration:
      'Each session looks its product up in the catalog through an operation. The host builds the catalog on its first call, and counts every lookup.',
    run: async ({ demo, page }) => {
      await demo.caption({
        value: 'Each session looks its product up',
        subtitle: 'an operation, resolved by the host',
      });
      await waitForText(page, COLUMN, 'Looking Hyperdrive up in the product catalog', 90_000);
      await demo.click({ selector: `${COLUMN} >> text=Research Hyperdrive and Aurora`, label: 'Hyperdrive session' });
      await demo.sleep({ ms: 1_500 });
      await page.locator(`${CATALOG}[data-built="true"]`).waitFor({ state: 'visible', timeout: 30_000 });
      await demo.hover({ selector: CATALOG, label: 'Built on first lookup' });
      await waitForText(page, CALLS, 'lookup("Cron Triggers")', 90_000);
      await demo.hover({ selector: CALLS, label: 'Lookups' });
      await demo.sleep({ ms: 2_000 });
    },
  },
  {
    name: 'Check the drafts',
    narration:
      'Both drafts cite a document in the space, and both tasks are done. Agents use the services their host provides, alongside the people working the same tasks.',
    run: async ({ demo, page }) => {
      await demo.caption({ value: 'Two cited drafts, two tasks done', subtitle: 'ready for a person to send' });
      await waitForText(page, COLUMN, 'Drafted the reply to Dara Singh', 90_000);
      await waitForText(page, COLUMN, 'Drafted the reply to Eli Novak', 90_000);
      await waitForRows(page, 'support.drafts', 9, 30_000);
      await demo.hover({ selector: `${DRAFTS} >> text=/Cites Hyperdrive/`, label: 'Cites Hyperdrive' });
      await waitForText(page, TASKS, 'Done by', 30_000);
      await demo.sleep({ ms: 1_500 });
      await demo.hover({ selector: CATALOG, label: 'Product catalog' });
      await demo.sleep({ ms: 9_000 });
    },
  },
];
