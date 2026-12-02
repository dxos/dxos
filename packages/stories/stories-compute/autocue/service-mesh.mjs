//
// Copyright 2026 DXOS.org
//

/**
 * Translate through a mesh of two service hosts: a local one, and a remote one that models EDGE. The local
 * gateway resolver reaches its own services by reference and the remote ones over rpc; its detector runs
 * locally on the remote host's AI.
 *
 * @title Service mesh
 * @mdl packages/stories/stories-compute/STORIES.mdl test QA-3
 * @app storybook via `DX_STORIES=stories/stories-compute VITE_DX_DISABLE_ANIMATIONS=true moon run storybook-react:serve`
 *      on :9009, story `stories-stories-compute-servicemesh--default`
 */

const SUBTITLE = 'from stories-compute/STORIES.mdl QA-3';

const card = (page, panel, id) =>
  page.locator(`[data-testid="${panel}"] [data-testid="service-card"]`, { hasText: id });

const pickSelect = async (demo, trigger, label) => {
  await demo.click({ selector: `[data-testid="${trigger}"]`, label: trigger.replace('translate-', '') });
  await demo.click({ selector: `[data-scope="select"][data-part="item"]:has-text("${label}")`, label });
};

const translate = async (demo, page) => {
  await demo.click({ selector: '[data-testid="translate-submit"]', label: 'Translate' });
  await page.locator('[data-testid="translate-submit"]:not([disabled])').waitFor({ timeout: 15_000 });
};

export const steps = [
  {
    name: 'Read the mesh',
    run: async ({ demo, page }) => {
      await card(page, 'local-services', 'local/detector').waitFor({ timeout: 30_000 });
      await card(page, 'remote-services', 'edge/ai-translator').waitFor({ timeout: 30_000 });
      await demo.caption({
        value: 'Local services by reference, remote ones over rpc: the detector binds to the remote AI',
        subtitle: SUBTITLE,
      });
      await demo.hover({ selector: '[data-testid="local-services"] [data-service="detector"]', label: 'detector' });
      await demo.sleep({ ms: 2_500 });
      await demo.hover({
        selector: '[data-testid="remote-services"] [data-service="translator"]',
        label: 'translator',
      });
      await demo.sleep({ ms: 2_000 });
    },
  },
  {
    name: 'Translate a prebaked phrase locally',
    // Each translation appends to the space's history, so a replay checks for it rather than translating again.
    done: async ({ page }) =>
      (await page.locator('[data-testid="translate-history"]', { hasText: 'Bonjour' }).count()) > 0,
    run: async ({ demo, page }) => {
      await demo.caption({
        value: 'Translate "good morning" into French with the local phrasebook',
        subtitle: SUBTITLE,
      });
      await demo.click({
        selector: '[data-testid="translate-phrase"]:has-text("good morning")',
        label: 'good morning',
      });
      await pickSelect(demo, 'translate-language', 'French');
      await pickSelect(demo, 'translate-route', 'Local phrasebook');
      await translate(demo, page);
      await page.locator('[data-testid="translate-result"]', { hasText: 'Bonjour' }).waitFor();
      await page.locator('[data-testid="translate-history"]').waitFor();
      await demo.sleep({ ms: 2_500 });
    },
  },
  {
    name: 'Ask the phrasebook for a phrase it does not know',
    done: async ({ page }) =>
      (await page.locator('[data-testid="translate-error"]', { hasText: 'the library is open' }).count()) > 0,
    run: async ({ demo, page }) => {
      await demo.caption({ value: 'The phrasebook has no reply for new text', subtitle: SUBTITLE });
      await demo.fill({ selector: '[data-testid="translate-text"]', value: '' });
      await demo.type({ selector: '[data-testid="translate-text"]', value: 'the library is open', delay: 50 });
      // Chosen here too, since a replay that skips the first translation keeps the route an earlier run left.
      await pickSelect(demo, 'translate-route', 'Local phrasebook');
      await translate(demo, page);
      await page.locator('[data-testid="translate-error"]', { hasText: 'No prebaked reply' }).waitFor();
      await demo.sleep({ ms: 2_500 });
    },
  },
  {
    name: 'Send the same text to the remote translator',
    done: async ({ page }) =>
      (await page.locator('[data-testid="translate-history"]', { hasText: 'bibliothèque' }).count()) > 0,
    run: async ({ demo, page }) => {
      await demo.caption({ value: 'Route the same text to the remote AI translator, over rpc', subtitle: SUBTITLE });
      await pickSelect(demo, 'translate-route', 'Remote AI translator');
      await translate(demo, page);
      await page.locator('[data-testid="translate-result"]', { hasText: 'bibliothèque' }).waitFor();
      await demo.sleep({ ms: 3_000 });
    },
  },
  {
    name: 'Resolve the system services through the gateway',
    narration:
      'One resolver is the gateway to everything: system services, local ones by reference, and remote contracts over rpc, and a local service can run on a remote one.',
    run: async ({ demo, page }) => {
      await demo.caption({ value: 'ProcessManager and Database come from the same gateway', subtitle: SUBTITLE });
      await demo.click({ selector: '[data-testid="resolve-ProcessManager"]', label: 'ProcessManager' });
      await page.locator('[data-testid="resolved-ProcessManager"]', { hasText: 'running' }).waitFor();
      await demo.click({ selector: '[data-testid="resolve-Database"]', label: 'Database' });
      await page.locator('[data-testid="resolved-Database"]', { hasText: 'space' }).waitFor();
      await demo.sleep({ ms: 8_000 });
    },
  },
];
