//
// Copyright 2026 DXOS.org
//

/**
 * Support mail arrives and the chat is asked for a script that counts each sender's email into a sheet. The agent writes
 * it the way the Script skill teaches: it counts the mailbox with a pipeline and writes the sheet through its
 * operations. Run once later counts the mail that arrived since. Then the chat asks for it to run on every new email:
 * the agent adds a routine, and new mail updates the sheet by itself.
 *
 * @title Support: the agent writes a script over the inbox
 * @mdl packages/plugins/plugin-script/PLUGIN.mdl test QA-7
 * @app storybook via `DX_STORIES=stories/stories-assistant,stories/stories-support VITE_DX_DISABLE_ANIMATIONS=true moon run storybook-react:serve`
 *   on :9009, story `stories-stories-assistant-chat-sendertally--default` in isolation mode
 * @driver `run` with `"countdown": false`: the countdown cues a person recording by hand, and the take opens on its
 *   title instead
 */

const SUBTITLE = 'plugin-script/PLUGIN.mdl · QA-7';
const STEP = '[data-testid="support.step"]';
const RUN_ONCE = '[data-testid="script.run"]';
const MESSAGES = '[data-testid="support.messages.item"]';
const ROUTINES = '[data-testid="support.routines.item"]';
const COMPOSER = '[data-testid="assistant.prompt"] .cm-content';
const PROMPT = 'Write a script that counts the emails from each sender into the Email counts sheet, and run it.';
const AUTOMATE = 'Run it on every new email.';
const GRID = '.dx-grid';
const BEAT = 1_200;

const caption = async (demo, value, position = 'middle') => {
  await demo.caption({ value, subtitle: SUBTITLE, position });
  await demo.sleep({ ms: 1_800 });
};

/** The senders' names, since the prompt does not say whether a row is keyed by a sender's address or name. */
const NAMES = {
  'ada@lumenlabs.example': 'Ada Okafor',
  'ben@lumenlabs.example': 'Ben Ruiz',
  'chen@northwind.example': 'Chen Wei',
  'dara@quantahealth.example': 'Dara Singh',
  'eli.novak@gmail.com': 'Eli Novak',
};

/** Whether each sender's row in the Email counts sheet, by address or name, holds the count; runs in the page. */
const countsShown = ({ grid, expected, names }) => {
  const cells = [...document.querySelectorAll(`${grid} [data-dx-grid-plane="grid"] [aria-rowindex]`)];
  const rows = new Map();
  for (const cell of cells) {
    const row = cell.getAttribute('aria-rowindex');
    rows.set(row, [...(rows.get(row) ?? []), (cell.textContent ?? '').trim()]);
  }
  return Object.entries(expected).every(([email, count]) =>
    [...rows.values()].some(
      (row) => (row.includes(email) || row.includes(names[email])) && row.includes(String(count)),
    ),
  );
};

const waitForCounts = (page, expected, timeout = 30_000) =>
  page.waitForFunction(countsShown, { grid: GRID, expected, names: NAMES }, { timeout, polling: 250 });

const hasCounts = (page, expected) => page.evaluate(countsShown, { grid: GRID, expected, names: NAMES });

/** Whether a line of the chat thread, not the composer, holds `text`; runs in the page. */
const inThread = (text) =>
  [...document.querySelectorAll('.cm-line')].some(
    (line) => !line.closest('[data-testid="assistant.prompt"]') && line.textContent?.includes(text),
  );

/**
 * Installs `window.demoFindScript` in the page: it finds the script editor, the one whose whole document is a module
 * that defines an operation (read from CodeMirror's view, since it draws only the lines in view), marks it, and
 * returns its content element and document. The chat thread's tool calls hold the same source as escaped JSON, so
 * the document must start with an import.
 */
const installFindScript = (page) =>
  page.evaluate(() => {
    const docOf = (content) => {
      let tile = content?.cmTile;
      for (let i = 0; i < 6 && tile && !tile.view; i++) {
        tile = tile.parent;
      }
      return tile?.view?.state.doc.toString() ?? '';
    };
    window.demoFindScript = () => {
      const content =
        document.querySelector('.cm-content[data-demo-script]') ??
        [...document.querySelectorAll('.cm-content')].find((content) => {
          const doc = docOf(content);
          return /^\s*import\b/.test(doc) && doc.includes('Operation.make');
        });
      content?.setAttribute('data-demo-script', '');
      return { content, doc: docOf(content) };
    };
  });

/** The agent's script, read from the editor's document, since CodeMirror draws only the lines in view. */
const scriptSource = async (page) => {
  await installFindScript(page);
  return page.evaluate(() => window.demoFindScript().doc);
};

/** The name the script binds to the sheet operation it writes cells with, in the statement that resolves it. */
const sheetWriteName = (source) =>
  [...source.matchAll(/(?:const|let)\s+(\w+)\s*=[^;]*?org\.dxos\.operation\.sheet\.set[^;]*;/g)][0]?.[1];

/** The name the script imports `Pipeline` from @dxos/pipeline as. */
const pipelineName = (source) =>
  source.match(/import\s*\{[^}]*\bPipeline(?:\s+as\s+(\w+))?[^}]*\}\s*from\s*['"]@dxos\/pipeline['"]/)?.[1] ??
  'Pipeline';

/**
 * The first line of the script, outside the imports, on which a match of `pattern` starts. The match may run over
 * several lines, which the editor draws one by one.
 */
const lineStarting = (source, pattern) => {
  for (const match of source.matchAll(new RegExp(pattern.source, `${pattern.flags.replace('g', '')}g`))) {
    const start = source.lastIndexOf('\n', match.index) + 1;
    const end = source.indexOf('\n', match.index);
    const line = source.slice(start, end < 0 ? undefined : end).trim();
    if (!line.startsWith('import')) {
      return line;
    }
  }
};

/**
 * Scrolls the script editor to the first line, outside the imports, that matches `pattern`. The agent writes the
 * script, so a missing line fails the step: a take must not caption code the script does not have.
 */
const showLine = async (page, pattern) => {
  await installFindScript(page);
  const found = await page.evaluate(async (source) => {
    const pattern = new RegExp(source);
    // Marked when first found, so later steps reach the same editor.
    const { content } = window.demoFindScript();
    const scroller = content?.closest('.cm-scroller');
    if (!content || !scroller) {
      return false;
    }
    // CodeMirror renders only the lines in view, so scroll through until the line is drawn.
    for (let top = 0; top <= scroller.scrollHeight; top += scroller.clientHeight / 2) {
      scroller.scrollTop = top;
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const line = [...content.querySelectorAll('.cm-line')].find(
        (line) => !line.textContent?.startsWith('import') && pattern.test(line.textContent ?? ''),
      );
      if (line) {
        line.scrollIntoView({ block: 'center', inline: 'nearest' });
        scroller.scrollLeft = 0;
        return true;
      }
    }
    return false;
  }, pattern.source);
  if (!found) {
    throw new Error(`The script has no line matching ${pattern}`);
  }
};

const FIRST_COUNTS = {
  'ada@lumenlabs.example': 1,
  'chen@northwind.example': 2,
  'ben@lumenlabs.example': 2,
  'dara@quantahealth.example': 1,
};

const SECOND_COUNTS = {
  'ada@lumenlabs.example': 2,
  'chen@northwind.example': 2,
  'ben@lumenlabs.example': 2,
  'dara@quantahealth.example': 2,
};

/** Messages 9 and 10 of the generator's corpus, from Eli and Dara. */
const THIRD_COUNTS = {
  'ada@lumenlabs.example': 2,
  'chen@northwind.example': 2,
  'ben@lumenlabs.example': 2,
  'dara@quantahealth.example': 3,
  'eli.novak@gmail.com': 1,
};

/**
 * Clicks "Send next message" until the inbox holds `total` messages, waiting for each to land, so a step that
 * restarts partway sends only the rest.
 */
const sendMessages = async (demo, page, total, beat = BEAT) => {
  for (let before = await page.locator(MESSAGES).count(); before < total; before++) {
    await demo.click({ selector: STEP, label: 'Send next message' });
    await page.waitForFunction(
      ({ selector, before }) => document.querySelectorAll(selector).length > before,
      { selector: MESSAGES, before },
      { timeout: 15_000 },
    );
    await page.waitForTimeout(beat);
  }
};

export const steps = [
  {
    name: 'Open the story',
    setup: true,
    run: async ({ page }) => {
      await page.locator(STEP).first().waitFor({ state: 'visible', timeout: 180_000 });
      await page.locator('[data-testid="assistant.prompt"]').first().waitFor({ state: 'visible', timeout: 60_000 });
    },
  },
  {
    name: 'Mail arrives',
    done: async ({ page }) => (await page.locator(MESSAGES).count()) >= 6,
    narration: 'Support mail arrives in the inbox: six messages from four senders.',
    run: async ({ demo, page }) => {
      await demo.title({ value: 'Support', subtitle: 'The agent writes a script over the inbox', hold: 3_000 });
      await caption(demo, 'Support mail arrives');
      await sendMessages(demo, page, 6, BEAT / 3);
    },
  },
  {
    name: 'Ask the chat for a script',
    done: async ({ page }) => page.evaluate(inThread, PROMPT),
    narration: 'The chat asks for a script that counts the email from each sender into the sheet, and runs it.',
    run: async ({ demo, page }) => {
      await caption(demo, 'Ask the chat for a script');
      await demo.click({ selector: COMPOSER, label: 'Prompt' });
      await demo.type({ selector: COMPOSER, value: PROMPT, delay: 30 });
      await demo.press({ key: 'Enter', hud: false });
      // Sent once a line of the thread, not the composer, holds it.
      await page.waitForFunction(inThread, PROMPT, { timeout: 30_000, polling: 250 });
      await page.waitForTimeout(BEAT);
    },
  },
  {
    name: 'The agent writes the script and runs it',
    narration:
      'The agent writes the script into the Script object and runs it once. The sheet fills with one row per sender.',
    run: async ({ demo, page }) => {
      await caption(demo, 'The agent writes the script and runs it');
      await demo.speed({ factor: 8 });
      await waitForCounts(page, FIRST_COUNTS, 300_000);
      // Let the agent finish its reply before the clock runs at normal speed again.
      await page.waitForTimeout(15_000);
      await demo.speed({ factor: 1 });
      await caption(demo, 'One row per sender');
      await page.waitForTimeout(BEAT * 2);
    },
  },
  {
    name: 'Count in a pipeline',
    narration: 'It counts the mailbox in a pipeline and writes the sheet through its operations.',
    run: async ({ demo, page }) => {
      const source = await scriptSource(page);
      await showLine(page, new RegExp(`\\b${pipelineName(source)}\\.run\\(`));
      await caption(demo, 'It counts the mail in a pipeline');
      await page.waitForTimeout(BEAT * 3);
      const sheetWrite = sheetWriteName(source);
      if (!sheetWrite) {
        throw new Error('The script defines no sheet write operation');
      }
      const write = lineStarting(source, new RegExp(`Operation\\.invoke\\(\\s*${sheetWrite}\\b`));
      if (!write) {
        throw new Error(`The script never invokes ${sheetWrite}`);
      }
      await showLine(page, new RegExp(write.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
      await caption(demo, 'and writes the sheet through its operations');
      await page.waitForTimeout(BEAT * 2);
    },
  },
  {
    name: 'Send more messages',
    done: async ({ page }) => (await page.locator(MESSAGES).count()) >= 8,
    narration: 'Two more messages arrive. Nothing runs the script yet, so the sheet stays as it was.',
    run: async ({ demo, page }) => {
      await caption(demo, 'Two more messages arrive');
      await sendMessages(demo, page, 8);
    },
  },
  {
    name: 'Run it once',
    done: async ({ page }) => hasCounts(page, SECOND_COUNTS),
    narration: 'Run once counts the mailbox again: Ada and Dara go to two, the others stay as they were.',
    run: async ({ demo, page }) => {
      await caption(demo, 'Run once counts the new mail too');
      await demo.click({ selector: RUN_ONCE, label: 'Run once' });
      await waitForCounts(page, SECOND_COUNTS, 60_000);
      await page.waitForTimeout(BEAT * 2);
    },
  },
  {
    name: 'Ask the chat to run it on every new email',
    done: async ({ page }) => (await page.locator(ROUTINES).count()) > 0,
    narration:
      'Now the chat asks for it to run by itself. The agent adds a routine whose trigger, a subscription to the mailbox feed, fires the script.',
    run: async ({ demo, page }) => {
      await caption(demo, 'Ask for it to run on every new email');
      await demo.click({ selector: COMPOSER, label: 'Prompt' });
      await demo.type({ selector: COMPOSER, value: AUTOMATE, delay: 45 });
      await demo.press({ key: 'Enter', hud: false });
      await demo.speed({ factor: 8 });
      await page.locator(ROUTINES).first().waitFor({ state: 'visible', timeout: 180_000 });
      // Let the agent finish its reply before the clock runs at normal speed again.
      await page.waitForTimeout(10_000);
      await demo.speed({ factor: 1 });
      await caption(demo, 'A routine now runs the script on each message');
      await page.waitForTimeout(BEAT * 2);
    },
  },
  {
    name: 'New mail updates the sheet by itself',
    done: async ({ page }) => (await page.locator(MESSAGES).count()) >= 10 && hasCounts(page, THIRD_COUNTS),
    narration:
      'Each new message fires the routine. Eli gets a row and Dara goes to three, with no one clicking Run once.',
    run: async ({ demo, page }) => {
      await caption(demo, 'New mail updates the sheet by itself');
      await sendMessages(demo, page, 10);
      await waitForCounts(page, THIRD_COUNTS, 60_000);
      await page.waitForTimeout(BEAT * 2);
    },
  },
  {
    name: 'Close on the sheet',
    narration:
      'The script is an operation that runs here, in the page, on local data, and a routine runs it whenever mail arrives.',
    run: async ({ page }) => {
      await page.waitForTimeout(BEAT * 8);
    },
  },
];
