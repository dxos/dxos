//
// Copyright 2026 DXOS.org
//

/**
 * With code mode on, the assistant writes programs instead of calling a tool per action. It finds what the chat has no
 * skill for with `search`, which reads the skills, their resources, operations and types, then acts on what it found.
 *
 * @title Code mode
 * @mdl packages/plugins/plugin-assistant/PLUGIN.mdl test QA-9
 * @app composer-app via `DX_PWA=false VITE_DX_DISABLE_ANIMATIONS=true moon run composer-app:serve -- --port 4173`
 * @driver `--width 1280 --height 800`
 */

const SUBTITLE = 'plugin-assistant/PLUGIN.mdl · QA-9';
const CHAT = 'Code mode';
const DOCUMENT = 'Launch notes';
const PROMPT = '[data-testid="assistant.prompt"] .cm-content';
const SETTINGS_KEY = 'org.dxos.plugin.assistant';
/** Where the flow keeps the ids of what its takes made, so the next take removes only those. */
const MADE_KEY = 'autocue.plugin-assistant.code-mode.made';
const TURN_TIMEOUT = 240_000;
const REQUEST = `Find how documents are made here, then make "${DOCUMENT}" with three bullets on launching the new prompt.`;

const row = (label) =>
  `[data-testid="deck.sidebar"] [role="treeitem"]:not([aria-expanded]):has([data-testid="treeItem.heading"]:text-is("${label}"))`;
const heading = (label) => `${row(label)} [data-testid="treeItem.heading"]`;
const working = (label) => `${row(label)} .dx-attention-glyph[data-mark="star"]:not([data-mark-hue])`;

// The prompt and the thread's newest lines sit at the bottom of the plank, so captions go at the top.
const caption = async (demo, value) => {
  await demo.caption({ value, subtitle: SUBTITLE, position: 'top' });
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

/** A turn's programs, each folded into one line. */
const PROGRAMS = '[data-testid="assistant.tool-run"]';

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
      await page.reload({ waitUntil: 'domcontentloaded', timeout: 180_000 });
      await page.locator('[data-testid="deck.sidebar"]').first().waitFor({ state: 'visible', timeout: 120_000 });
      const url = await page.evaluate(
        async ({ chatName, madeKey }) => {
          const client = globalThis.__DXOS__.client;
          const space = client.spaces.default ?? client.spaces.get()[0];
          // A take starts clean: what an earlier take made under these names would share their rows. Only what the flow
          // recorded making is removed, so an object of the user's that shares a name stays.
          const { Filter } = globalThis.__DXOS__;
          const made = new Set(JSON.parse(localStorage.getItem(madeKey) ?? '[]'));
          const earlier = await space.db.query(Filter.everything()).run();
          earlier.filter((object) => made.has(object.id)).forEach((object) => space.db.remove(object));
          const options = { spaceId: space.id };
          const invoke = (key, input) => globalThis.composer.invoke(key, input, options);
          const { object: chat } = await invoke('org.dxos.operation.assistant.createChat', { name: chatName });
          await invoke('org.dxos.operation.space.addObject', { object: chat });
          await space.db.flush();
          localStorage.setItem(madeKey, JSON.stringify([chat.id]));
          return `${location.origin}/w/${space.id}/db/org.dxos.type.assistant.chat+${chat.id}`;
        },
        { chatName: CHAT, madeKey: MADE_KEY },
      );
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 180_000 });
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
      // A take restarted from this step finds what the last one typed.
      await page.locator(PROMPT).first().click();
      await page.keyboard.press('ControlOrMeta+A');
      await page.keyboard.press('Backspace');
      await demo.type({ selector: `${PROMPT} >> nth=0`, value: REQUEST, delay: 25 });
      await demo.press({ key: 'Enter' });
      await page.locator(working(CHAT)).waitFor({ timeout: 60_000 });
      await caption(demo, 'Its first program calls search');
      await demo.speed({ factor: 6 });
      await page.locator(PROGRAMS).first().waitFor({ state: 'visible', timeout: TURN_TIMEOUT });
      await demo.speed({ factor: 1 });
      await demo.sleep({ ms: 2_000 });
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
      // A turn's programs fold into one group, and each program into one line; open the first to show its search.
      await demo.click({ selector: `${PROGRAMS} >> nth=0`, label: 'Programs' });
      const program = '[data-testid="assistant.tool-call"] >> nth=0';
      await page.locator(program).waitFor({ state: 'visible', timeout: 10_000 });
      await demo.click({ selector: program, label: 'First program' });
      const controls = await page.locator(program).getAttribute('aria-controls');
      const body = page.locator(`[id="${controls}"]`);
      await body.waitFor({ state: 'visible', timeout: 10_000 });
      if (!(await body.innerText()).includes('search(')) {
        throw new Error('the first program did not call search');
      }
      await body.scrollIntoViewIfNeeded();
      await caption(demo, 'Search returned the operation to call');
      await demo.sleep({ ms: 4_000 });
      await expand(page, 'Collections');
      await page.locator(row(DOCUMENT)).first().waitFor({ state: 'visible', timeout: 30_000 });
      await demo.sleep({ ms: 2_000 });
      await demo.click({ selector: heading(DOCUMENT), label: DOCUMENT });
      // The document the agent made holds three bullets, and the next take removes it.
      const bullets = await page.evaluate(
        async ({ documentName, madeKey }) => {
          const { Filter } = globalThis.__DXOS__;
          const client = globalThis.__DXOS__.client;
          const space = client.spaces.default ?? client.spaces.get()[0];
          const objects = await space.db.query(Filter.everything()).run();
          const document = objects.find((object) => object.name === documentName);
          if (document === undefined) {
            return 0;
          }
          localStorage.setItem(
            madeKey,
            JSON.stringify([...JSON.parse(localStorage.getItem(madeKey) ?? '[]'), document.id]),
          );
          const text = (await document.content.load()).content;
          return text.split('\n').filter((line) => /^\s*([-*+]|\d+\.)\s/.test(line)).length;
        },
        { documentName: DOCUMENT, madeKey: MADE_KEY },
      );
      if (bullets < 3) {
        throw new Error(`"${DOCUMENT}" has ${bullets} bullets, not three`);
      }
      await demo.sleep({ ms: 2_000 });
    },
  },
  {
    name: 'The document is there',
    narration:
      'The agent works on the same objects you do, in a local-first space that syncs to everyone who shares it.',
    run: async ({ demo, page }) => {
      await page.mouse.move(700, 400);
      await caption(demo, `"${DOCUMENT}", made by its program`);
      await demo.sleep({ ms: 10_000 });
    },
  },
];
