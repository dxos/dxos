//
// Copyright 2026 DXOS.org
//

/**
 * With code mode on, the assistant writes programs instead of calling a tool per action. It finds what the chat has no
 * skill for with `search`, which reads the skills, their resources, operations and types, then acts on what it found.
 *
 * @title Code mode
 * @mdl packages/plugins/plugin-assistant/PLUGIN.mdl test QA-8
 * @app composer-app via `DX_PWA=false VITE_DX_DISABLE_ANIMATIONS=true moon run composer-app:serve -- --port 4173`
 * @driver `--width 1280 --height 800`
 */

const SUBTITLE = 'plugin-assistant/PLUGIN.mdl · QA-8';
const CHAT = 'Code mode';
const DOCUMENT = 'Launch notes';
const PROMPT = '[data-testid="assistant.prompt"] .cm-content';
const SETTINGS_KEY = 'org.dxos.plugin.assistant';
const TURN_TIMEOUT = 240_000;
const REQUEST = `Find out how documents are made in this workspace, then make one called "${DOCUMENT}" with three bullet points for a product launch.`;

const row = (label) =>
  `[data-testid="deck.sidebar"] [role="treeitem"]:not([aria-expanded]):has([data-testid="treeItem.heading"]:text-is("${label}"))`;
const heading = (label) => `${row(label)} [data-testid="treeItem.heading"]`;
const working = (label) => `${row(label)} .dx-attention-glyph[data-mark="star"]:not([data-mark-hue])`;

const caption = async (demo, value, position) => {
  await demo.caption({ value, subtitle: SUBTITLE, position });
  await demo.sleep({ ms: 1_800 });
};

/** Expands a navtree branch if it is closed; the space lists documents under Collections and chats under Sessions. */
const expand = async (page, label) => {
  const branch = page
    .locator(`[data-testid="deck.sidebar"] [role="treeitem"]:has(> [data-part="branch-control"] :text-is("${label}"))`)
    .first();
  await branch.waitFor({ state: 'attached', timeout: 60_000 });
  for (let attempt = 0; attempt < 3 && (await branch.getAttribute('aria-expanded')) !== 'true'; attempt++) {
    await branch.locator('[data-part="branch-indicator"]').first().click();
    await page.waitForTimeout(1_000);
  }
};

/** The thread's text, the composer excluded. */
const threadText = (page) =>
  page.evaluate(() => {
    const composer = document.querySelector('[data-testid="assistant.prompt"]')?.innerText ?? '';
    return document.body.innerText.replace(composer, '');
  });

export const steps = [
  {
    name: 'Turn code mode on and open a new chat',
    setup: true,
    done: ({ page }) =>
      page
        .locator(row(CHAT))
        .count()
        .then((count) => count > 0 && page.url().includes('assistant.chat')),
    run: async ({ page }) => {
      // Settings are read when an agent starts, so code mode is on before the chat's agent exists.
      await page.evaluate((key) => {
        const saved = JSON.parse(localStorage.getItem(key) ?? '{}');
        localStorage.setItem(key, JSON.stringify({ ...saved, codeMode: true }));
      }, SETTINGS_KEY);
      await page.reload();
      await page.locator('[data-testid="deck.sidebar"]').first().waitFor({ state: 'visible', timeout: 120_000 });
      const url = await page.evaluate(async (chatName) => {
        const client = globalThis.__DXOS__.client;
        const space = client.spaces.default ?? client.spaces.get()[0];
        const options = { spaceId: space.id };
        const invoke = (key, input) => globalThis.composer.invoke(key, input, options);
        const { object: chat } = await invoke('org.dxos.operation.assistant.createChat', { name: chatName });
        await invoke('org.dxos.operation.space.addObject', { object: chat });
        await space.db.flush();
        return `${location.origin}/w/${space.id}/db/org.dxos.type.assistant.chat+${chat.id}`;
      }, CHAT);
      await page.goto(url);
      await page.locator(PROMPT).first().waitFor({ state: 'visible', timeout: 60_000 });
      for (const selector of [
        'li[role="status"]:has-text("Privacy Notice") button:has-text("Close")',
        'button[aria-label="Close companion"]',
      ]) {
        const control = page.locator(selector);
        if (await control.count()) {
          await control.first().click();
        }
      }
      await expand(page, 'Sessions');
      await page.locator(row(CHAT)).first().waitFor({ state: 'visible', timeout: 15_000 });
      await page.waitForTimeout(2_000);
    },
  },
  {
    name: 'Ask for something the chat has no skill for yet',
    narration: 'In code mode the assistant writes a program, and looks up what it does not know with search.',
    run: async ({ demo, page }) => {
      await page.mouse.move(700, 400);
      await demo.cut();
      await demo.title({ value: 'Code mode', subtitle: 'Skills, resources and search', hold: 3_600 });
      await caption(demo, 'Ask for something no enabled skill covers');
      await demo.type({ selector: `${PROMPT} >> nth=0`, value: REQUEST, delay: 30 });
      await demo.press({ key: 'Enter' });
      await page.locator(working(CHAT)).waitFor({ timeout: 60_000 });
      await caption(demo, 'Its first program searches the skills, their docs, operations and types');
      await demo.speed({ factor: 6 });
      await page.waitForFunction(() => document.body.innerText.includes('search('), null, { timeout: TURN_TIMEOUT });
      await demo.speed({ factor: 1 });
      await demo.sleep({ ms: 3_000 });
    },
  },
  {
    name: 'The agent acts on what it found',
    narration: 'With the operation it found, the next program creates the document.',
    run: async ({ demo, page }) => {
      await caption(demo, 'Then it calls the operation it found');
      await demo.speed({ factor: 6 });
      await page.locator(working(CHAT)).waitFor({ state: 'detached', timeout: TURN_TIMEOUT });
      await demo.speed({ factor: 1 });
      const text = await threadText(page);
      const searched = text.indexOf('search(');
      if (searched < 0) {
        throw new Error('no program called search');
      }
      await expand(page, 'Collections');
      await page.locator(row(DOCUMENT)).first().waitFor({ state: 'visible', timeout: 30_000 });
      await demo.sleep({ ms: 2_000 });
      await demo.click({ selector: heading(DOCUMENT), label: DOCUMENT });
      await page
        .locator('[data-testid="deck.plank"] .cm-content')
        .filter({ hasText: DOCUMENT })
        .first()
        .waitFor({ state: 'visible', timeout: 15_000 })
        .catch(() => undefined);
      await demo.sleep({ ms: 2_000 });
    },
  },
  {
    name: 'The document is there',
    narration:
      'The agent works on the same objects you do, in a local-first space that syncs to everyone who shares it.',
    run: async ({ demo, page }) => {
      await page.mouse.move(700, 400);
      await caption(demo, `"${DOCUMENT}" is in the space, made by the program the agent wrote`);
      await demo.sleep({ ms: 10_000 });
    },
  },
];
