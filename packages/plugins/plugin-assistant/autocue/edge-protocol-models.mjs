//
// Copyright 2026 DXOS.org
//

/**
 * One chat asks Claude, then Gemini, and both answer through EDGE's provider-neutral AI protocol: every model
 * request leaves the browser for `/ai/v1/generate`, none for the per-provider routes the SDK resolvers used.
 *
 * @title Claude and Gemini through the AI protocol
 * @mdl packages/plugins/plugin-assistant/PLUGIN.mdl test QA-10
 * @app composer-app bundled dev build, served by `vite preview` on :4173, talking to EDGE preview
 *
 * Built and served from `packages/apps/composer-app`:
 *
 *   export DX_EDGE_BASE_URL=https://preview.dxos.network/ DX_ENVIRONMENT=dev DX_PWA=false VITE_DX_DISABLE_ANIMATIONS=true
 *   moon run composer-app:bundle
 *   pnpm exec vite preview --configLoader native --port 4173 --strictPort
 *
 * Record on a fresh profile: the take creates its own chat in the default space.
 */

const SUBTITLE = 'plugin-assistant/PLUGIN.mdl · QA-10';
const PROMPT = '[data-testid="assistant.prompt"] .cm-content';
const IDLE_PROMPT = '[data-testid="assistant.prompt"][data-active="false"]';
const AGENT_PICKER = '[data-testid="assistant.agent-picker"]';
const ANSWER_TIMEOUT = 120_000;

/** The protocol route, and the per-provider routes the switch retired. */
const PROTOCOL_ROUTE = /\/ai\/v1\/generate$/;
const PROVIDER_ROUTE = /\/ai\/generate\/(anthropic|deepseek|vertex)\//;

/** Every AI request the page sent, by path; held by the driver process, since each `run` re-imports this file. */
const sent = (globalThis.__edgeProtocolModelsSent ??= []);
const listening = (globalThis.__edgeProtocolModelsListening ??= new WeakSet());

/** Records the page's AI requests; called by every step that asks, since a replay can skip the setup step. */
const listen = (page) => {
  if (listening.has(page)) {
    return;
  }
  listening.add(page);
  page.context().on('request', (request) => {
    const { pathname } = new URL(request.url());
    if (pathname.startsWith('/ai/')) {
      sent.push(pathname);
    }
  });
};

const caption = async (demo, value) => {
  await demo.caption({ value, subtitle: SUBTITLE });
  await demo.sleep({ ms: 1_800 });
};

/** Picks `label` in the agent picker; the chat keeps running on this device. */
const pickModel = async (demo, page, label) => {
  await demo.click({ selector: AGENT_PICKER, label: 'Agent' });
  await demo.click({ selector: `[role="menuitemradio"]:has-text("${label}")`, label });
  await page.locator(AGENT_PICKER).getByText(label).waitFor({ state: 'visible', timeout: 10_000 });
  await page.locator(`${AGENT_PICKER}[data-location="local"]`).waitFor({ state: 'visible', timeout: 5_000 });
};

/** Sends `question` and waits until the model has answered and the chat is idle again. */
const ask = async (demo, page, question, answerPattern) => {
  listen(page);
  const before = sent.length;
  await demo.type({ selector: PROMPT, value: question, delay: 35 });
  await demo.press({ key: 'Enter' });
  await page.waitForFunction(
    ({ question, source }) => {
      const body = document.body.innerText;
      const after = body.slice(body.lastIndexOf(question) + question.length);
      return new RegExp(source, 'i').test(after);
    },
    { question, source: answerPattern.source },
    { timeout: ANSWER_TIMEOUT },
  );
  await page.locator(IDLE_PROMPT).waitFor({ timeout: ANSWER_TIMEOUT });
  const turn = sent.slice(before);
  if (!turn.some((path) => PROTOCOL_ROUTE.test(path))) {
    throw new Error(`no request went to /ai/v1/generate: ${JSON.stringify(turn)}`);
  }
  const retired = turn.filter((path) => PROVIDER_ROUTE.test(path));
  if (retired.length > 0) {
    throw new Error(`requests went to the per-provider routes: ${JSON.stringify(retired)}`);
  }
  if ((await page.locator(IDLE_PROMPT).getAttribute('data-error')) === 'true') {
    throw new Error('the turn ended in an error');
  }
};

export const steps = [
  {
    name: 'Open a new chat on this device',
    setup: true,
    done: ({ page }) =>
      page
        .locator(PROMPT)
        .count()
        .then((count) => count > 0 && page.url().includes('assistant.chat')),
    run: async ({ page }) => {
      listen(page);
      const url = await page.evaluate(async () => {
        const client = globalThis.__DXOS__.client;
        const space = client.spaces.default ?? client.spaces.get()[0];
        const options = { spaceId: space.id };
        const invoke = (key, input) => globalThis.composer.invoke(key, input, options);
        const { object: chat } = await invoke('org.dxos.operation.assistant.createChat', { name: 'Two models' });
        await invoke('org.dxos.operation.space.addObject', { object: chat });
        await space.db.flush();
        return `${location.origin}/w/${space.id}/db/org.dxos.type.assistant.chat+${chat.id}`;
      });
      await page.goto(url);
      await page.locator(PROMPT).waitFor({ state: 'visible', timeout: 60_000 });
      for (const selector of [
        'li[role="status"]:has-text("Privacy Notice") button:has-text("Close")',
        'button[aria-label="Close companion"]',
      ]) {
        const control = page.locator(selector);
        if (await control.count()) {
          await control.first().click();
        }
      }
      if ((await page.locator(`${AGENT_PICKER}[data-location="local"]`).count()) === 0) {
        await page.locator(AGENT_PICKER).click();
        await page.locator('[data-testid="assistant.environment.local"]').click();
        await page.keyboard.press('Escape');
      }
      await page.waitForTimeout(2_000);
    },
  },
  {
    name: 'Ask Claude',
    narration: 'Claude answers through EDGE’s one AI protocol route.',
    run: async ({ demo, page }) => {
      await page.mouse.move(900, 500);
      await demo.cut();
      await demo.title({
        value: 'Claude and Gemini through the AI protocol',
        subtitle: 'One EDGE route for every model',
        hold: 3_600,
      });
      await caption(demo, 'Pick Claude Sonnet 5 and ask a question');
      await pickModel(demo, page, 'Claude Sonnet 5');
      await ask(demo, page, 'In one sentence, what is a local-first app?', /local|device|offline/);
      await caption(demo, 'Claude answered; the browser sent the request to /ai/v1/generate');
    },
  },
  {
    name: 'Ask Gemini',
    narration: 'Gemini answers through the same route; nothing goes to the per-provider routes.',
    run: async ({ demo, page }) => {
      await caption(demo, 'Pick Gemini 3.5 Flash and ask another');
      await pickModel(demo, page, 'Gemini 3.5 Flash');
      await ask(demo, page, 'In one sentence, what is a CRDT?', /replicat|conflict|data type/);
      await caption(demo, 'Gemini answered through the same /ai/v1/generate route');
      await demo.sleep({ ms: 2_500 });
    },
  },
];
