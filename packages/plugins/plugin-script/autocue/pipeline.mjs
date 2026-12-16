//
// Copyright 2026 DXOS.org
//

/**
 * Ask for a routine from the Inbox, in Composer. The Inbox's assistant builds a pipeline, a routine backed by a script,
 * and tests it against the mail: the Follow-ups list gets a task for each email that asks a question. The routine's
 * Overview tab ends its settings with a Pipeline section: its state, how many items it has processed, its runs and its
 * outputs. Details switches to the Pipeline tab, the last run as a chain of cards flowing down, source to sink, with
 * what each stage took in and gave out. The Script tab holds the script the agent wrote. Enable switches it on, a new
 * email runs it with no one clicking anything, and Reset runs it over the Inbox from the beginning. Then the demo asks
 * for one stage at a time and shows what each makes: contacts for the people the user writes to, a summary of each
 * conversation with them, a reply draft for each question they wait on, a research document for each of their
 * companies, and each company on the Sales funnel.
 *
 * @title Routines in Composer: ask, inspect, enable, add stages
 * @mdl packages/plugins/plugin-script/PLUGIN.mdl test QA-9
 * @app composer-app via `DX_PWA=false VITE_DX_DISABLE_ANIMATIONS=true moon run composer-app:serve -- --port 5180`
 *   (EDGE preview, which serves the assistant's model).
 * @template Follow-ups
 */

const SUBTITLE = 'plugin-script/PLUGIN.mdl · QA-9';
const SPACE = 'Follow-ups';
/** The mailbox, named after its account's address as a synced mailbox is. */
const MAILBOX = 'me@example.com';
const TEMPLATE = 'org.dxos.plugin-debug.template.follow-ups';
const PLUGINS = [
  'org.dxos.plugin.crm',
  'org.dxos.plugin.debug',
  'org.dxos.plugin.inbox',
  'org.dxos.plugin.kanban',
  'org.dxos.plugin.script',
  'org.dxos.plugin.tasks',
];
const PROMPT = 'Make a routine that files a task in my Follow-ups list for each email here that asks a question.';
const AGENT_TIMEOUT = 420_000;
/** The tasks the nine seeded emails ask for. */
const TASKS = 3;
/** The email the demo delivers while the pipeline is live, which asks one more. */
const NEW_EMAIL = {
  sender: { name: 'Carol Diaz', email: 'carol@quantahealth.example' },
  subject: 'Lunch on Thursday',
  threadId: 'thread-lunch',
  text: 'Are you free for lunch on Thursday?',
};
const BEAT = 1_200;

/**
 * The senders the user corresponds with, one organization each. The newsletter and the cold pitch get neither.
 */
const CORRESPONDENTS = 3;
/**
 * The conversations a contact writes in by the time the stages are added: Alice's launch checklist and slides, Bob's
 * invoice, and Carol's coffee and lunch. The intro to Carol is the user's own message, so it has no summary.
 */
const CONTACT_THREADS = 5;
/**
 * The conversations that end in a contact's question: Alice's slides, and Carol's coffee and lunch. Bob's invoice ends
 * in "Paid, thanks!", so it needs no reply.
 */
const OPEN_QUESTIONS = 3;

/**
 * The stages the demo asks the agent to add to the routine, one at a time after the first test. Each says what the
 * space holds once the agent has added the stage and tested the routine again.
 */
const ADDED_STAGES = [
  {
    name: 'contacts',
    prompt: "Add a stage that saves the people I work with as contacts, with an organization for each one's company.",
    caption: 'Contacts for the people you write to; no newsletter, no cold pitch',
    holds: async (page) =>
      (await countOf(page, 'org.dxos.type.person')) === CORRESPONDENTS &&
      (await countOf(page, 'org.dxos.type.organization')) === CORRESPONDENTS,
    describe: async (page) =>
      `The space holds ${await countOf(page, 'org.dxos.type.person')} people and ${await countOf(page, 'org.dxos.type.organization')} organizations, not ${CORRESPONDENTS} of each.`,
    show: async ({ demo, page }) => {
      await openPeople(demo, page);
      await caption(demo, 'Alice, Bob and Carol, each with their company');
      await page.waitForTimeout(BEAT * 3);
    },
  },
  {
    name: 'summaries',
    prompt:
      'Add a stage that summarizes each of my email conversations with contacts, and skips every email from someone who is not a contact.',
    caption: 'A summary of each conversation with a contact',
    holds: async (page) => (await summaryCount(page)) === CONTACT_THREADS,
    describe: async (page) =>
      `The mailbox holds ${await summaryCount(page)} summaries, not one for each of the ${CONTACT_THREADS} conversations with contacts.`,
    // Alice's launch checklist is a thread of two, which opens on one summary of both.
    show: async ({ demo, page }) => {
      await openTreeItem(demo, page, ['Mailboxes'], MAILBOX);
      await demo.click({ selector: `${INBOX_CARD}:has-text("Launch checklist")`, label: 'Launch checklist' });
      await page.locator(SUMMARY).first().waitFor({ timeout: 30_000 });
      await caption(demo, 'A thread with a contact opens on its summary');
      await page.waitForTimeout(BEAT * 4);
    },
  },
  {
    name: 'drafts',
    prompt: 'Add a stage that drafts a reply to each email from a contact that asks me something.',
    caption: 'A reply draft for each question a contact is waiting on',
    holds: async (page) => {
      const { drafts, answered } = await draftCount(page);
      return drafts === OPEN_QUESTIONS && answered === OPEN_QUESTIONS;
    },
    // A reply is follow-up work, so its stage comes right after the filter that keeps the emails that ask something.
    order: (stages) => {
      const draft = stages.findIndex((id) => /draft|repl/i.test(id));
      const asks = stages.findIndex((id) => /question|ask/i.test(id));
      return asks >= 0 && draft === asks + 1;
    },
    describe: async (page) => {
      const { drafts, answered } = await draftCount(page);
      return `The space holds ${drafts} reply drafts answering ${answered} messages, not one for each of the ${OPEN_QUESTIONS} open questions.`;
    },
    // Carol's lunch email arrived while the routine was live; its thread now ends in a draft that answers it.
    show: async ({ demo, page }) => {
      await openTreeItem(demo, page, ['Mailboxes'], MAILBOX);
      // Carol's line, not the card: the card's newest row is now the draft, which would open on its own.
      await demo.click({
        selector: `${INBOX_CARD}:has-text("Lunch on Thursday") >> text=${NEW_EMAIL.text}`,
        label: 'Lunch on Thursday',
      });
      await page.locator(DRAFT).first().waitFor({ timeout: 30_000 });
      await caption(demo, "Carol's question, with a reply drafted and waiting to send");
      await page.waitForTimeout(BEAT * 4);
    },
  },
  {
    name: 'research',
    prompt:
      'Add a stage that keeps a research document, written from our mail, for the company of each contact who writes to me.',
    caption: "A research document for each contact's company, written from their mail",
    holds: async (page) =>
      (await countOf(page, PROFILE_OF)) === CORRESPONDENTS && (await researchedCount(page)) === CORRESPONDENTS,
    describe: async (page) =>
      `The space holds ${await countOf(page, PROFILE_OF)} research documents, ${await researchedCount(page)} written from the mail, not one for each of the ${CORRESPONDENTS} organizations.`,
    // It needs the organization the contacts stage saves, so it runs after that stage.
    order: (stages) => {
      const research = stages.findIndex((id) => /research|profile/i.test(id));
      const contacts = stages.findIndex((id) => /contact|correspondent/i.test(id));
      return contacts >= 0 && research > contacts;
    },
    // The document is one of the organization's related objects, and opens under it.
    show: async ({ demo, page }) => {
      await openTreeItem(demo, page, [], 'Organizations');
      await demo.click({ selector: `${PLANK} :text-is("Lumenlabs") >> nth=0`, label: 'Lumenlabs' });
      const research = `${PLANK} [role="button"]:has(:text("Overview")) >> nth=0`;
      await page.locator(research).waitFor({ timeout: 30_000 });
      await caption(demo, 'Lumenlabs lists its research document among its related objects');
      await page.waitForTimeout(BEAT * 2);
      await demo.click({ selector: research, label: 'Research document' });
      await page.locator(`${PLANK} .cm-content:has-text("Open items")`).first().waitFor({ timeout: 30_000 });
      await caption(demo, 'Its research document, written from their mail');
      await page.waitForTimeout(BEAT * 4);
    },
  },
  {
    name: 'funnel',
    prompt:
      'Add a stage that keeps the company of each contact who writes to me on my Sales funnel, in the stage their mail suggests.',
    caption: "Each contact's company on the Sales funnel",
    holds: async (page) => {
      const { members, placements, organizations } = await funnelCount(page);
      return [members, placements, organizations].every((count) => count === CORRESPONDENTS);
    },
    describe: async (page) => {
      const { members, placements, organizations } = await funnelCount(page);
      return `The Sales funnel holds ${members} members and ${placements} placements, ${organizations} of the space's organizations both, not each of the ${CORRESPONDENTS} contacts' companies once.`;
    },
    // It needs the organization the contacts stage saves, so it runs after that stage.
    order: (stages) => {
      const funnel = stages.findIndex((id) => /funnel|sales|kanban/i.test(id));
      const contacts = stages.findIndex((id) => /contact|correspondent/i.test(id));
      return contacts >= 0 && funnel > contacts;
    },
    // Fullscreen, so all five columns fit on screen.
    show: async ({ demo, page }) => {
      await openTreeItem(demo, page, ['Collections'], 'Sales');
      await demo.click({ selector: `${PLANK} :text-is("${FUNNEL}") >> nth=0`, label: FUNNEL });
      await page.locator(`${PLANK} :text-is("Lumenlabs")`).first().waitFor({ timeout: 30_000 });
      await demo.click({ selector: `${PLANK} button[aria-label="Fullscreen"] >> nth=0`, label: 'Fullscreen' });
      await caption(demo, 'Each company in the stage its mail suggests');
      await page.waitForTimeout(BEAT * 4);
    },
  },
];

/** The board the funnel stage keeps organizations on, seeded empty with its stages as columns. */
const FUNNEL = 'Sales funnel';

/** The relation that links a research document to the organization it is about. */
const PROFILE_OF = 'org.dxos.relation.plugin-crm.profileOf';

const PIPELINE = '[data-testid="routine.pipeline"]';
/** The Pipeline tab's panel, which carries the same counts as the Overview's section. */
const PANEL = '[data-testid="routine.pipeline.panel"]';
const DETAILS = '[data-testid="routine.pipeline.details"]';
const STAGES = '[data-testid="routine.pipeline.stages"]';
const PIPELINE_TAB = '[data-testid="routine.tab.pipeline"]';
const SCRIPT_TAB = '[data-testid="routine.tab.script"]';
const DEPLOY = '[data-testid="routine.toolbar.deploy"]';
const RESET = '[data-testid="routine.toolbar.reset"]';
const PLANK = '[data-testid="deck.plank"]';
/** A summary where a conversation shows one: above the thread, and in place of a collapsed message. */
const DRAFT = '[data-testid="edit-email-form"]';
const SUMMARY = ':is([data-testid="conversation.summary"], [data-testid="message.summary"])';
const INBOX_CARD = `${PLANK} :is([data-testid="inbox.conversation.row"], [data-testid="inbox.message.row"])`;
/** One per task in an open task list. */
const TASK_ROW = `${PLANK} [data-testid="taskList.item.status"]`;
const COMPANION = '[data-testid="deck.companion"]';
const PROMPT_INPUT = `${COMPANION} [data-testid="assistant.prompt"] .cm-content`;
/** A navtree entry by its exact label. */
const TREE_ITEM = (label) => `[data-testid="deck.sidebar"] :text-is("${label}") >> visible=true`;

const caption = async (demo, value, position = 'bottom', subtitle = SUBTITLE) => {
  await demo.caption({ value, subtitle, position });
  await demo.sleep({ ms: 1_800 });
};

/** How many tasks the Follow-ups list holds, read from the space and not the page. */
const taskCount = (page) =>
  page.evaluate(async (name) => {
    try {
      const { client, DXN, Filter } = globalThis.dxos;
      const space = client.spaces.get().find((space) => space.properties?.name === name);
      const lists = await space.db.query(Filter.type(DXN.make('org.dxos.type.taskSet'))).run();
      return lists.find((list) => list.name === name)?.tasks.length ?? 0;
    } catch {
      return 0;
    }
  }, SPACE);

/** Waits until the Follow-ups list holds exactly `count` tasks, and still does a moment later. */
const waitForTasks = async (page, count, timeout = 60_000) => {
  const deadline = Date.now() + timeout;
  for (let held = 0; held < 3;) {
    if (Date.now() > deadline) {
      throw new Error(`The Follow-ups list holds ${await taskCount(page)} tasks, not ${count}.`);
    }
    held = (await taskCount(page)) === count ? held + 1 : 0;
    await page.waitForTimeout(500);
  }
};

/** How many objects of a type the space holds, read from the space and not the page. */
const countOf = (page, typename) =>
  page.evaluate(
    async ({ name, typename }) => {
      try {
        const { client, DXN, Filter } = globalThis.dxos;
        const space = client.spaces.get().find((space) => space.properties?.name === name);
        return (await space.db.query(Filter.type(DXN.make(typename))).run()).length;
      } catch {
        return 0;
      }
    },
    { name: SPACE, typename },
  );

/** How many research documents hold the sections the model writes from the mail. */
const researchedCount = (page) =>
  page.evaluate(async (name) => {
    try {
      const { client, DXN, Filter } = globalThis.dxos;
      const space = client.spaces.get().find((space) => space.properties?.name === name);
      const texts = await space.db.query(Filter.type(DXN.make('org.dxos.type.text'))).run();
      return texts.filter((text) => /^## Relationship$/m.test(text.content) && /^## Open items$/m.test(text.content))
        .length;
    } catch {
      return 0;
    }
  }, SPACE);

/** How many messages the mailbox holds a summary for: annotations in its `annotations` feed. */
const summaryCount = (page) =>
  page.evaluate(
    async ({ name }) => {
      try {
        const { client, DXN, Filter, Query } = globalThis.dxos;
        const space = client.spaces.get().find((space) => space.properties?.name === name);
        const [mailbox] = await space.db.query(Filter.type(DXN.make('org.dxos.type.mailbox'))).run();
        const feed = await mailbox.annotations?.load();
        if (!feed) {
          return 0;
        }
        const annotations = await space.db
          .query(Query.select(Filter.type(DXN.make('org.dxos.type.message'))).from(feed))
          .run();
        const summarized = annotations
          .filter((annotation) => annotation.blocks?.some((block) => block.disposition === 'summary'))
          .map((annotation) => annotation.parentMessage);
        return new Set(summarized).size;
      } catch {
        return 0;
      }
    },
    { name: SPACE },
  );

/** The reply drafts and how many messages they answer: drafts live in the space, each naming the message it answers. */
const draftCount = (page) =>
  page.evaluate(
    async ({ name }) => {
      try {
        const { client, DXN, Filter } = globalThis.dxos;
        const space = client.spaces.get().find((space) => space.properties?.name === name);
        const messages = await space.db.query(Filter.type(DXN.make('org.dxos.type.message'))).run();
        // A forward draft names its message too; only a reply counts.
        const drafts = messages.filter(
          (message) => message.parentMessage && !/^fwd?:/i.test(message.properties?.subject ?? ''),
        );
        return { drafts: drafts.length, answered: new Set(drafts.map((draft) => draft.parentMessage)).size };
      } catch {
        return { drafts: 0, answered: 0 };
      }
    },
    { name: SPACE },
  );

/** The Sales funnel's members, its placements, and how many of the space's organizations are both: each should be, once. */
const funnelCount = (page) =>
  page.evaluate(
    async ({ name, board }) => {
      try {
        const { client, DXN, Filter } = globalThis.dxos;
        const space = client.spaces.get().find((space) => space.properties?.name === name);
        const kanbans = await space.db.query(Filter.type(DXN.make('org.dxos.type.kanban'))).run();
        const funnel = kanbans.find((kanban) => kanban.name === board);
        const ids = (funnel?.arrangement.order ?? []).flatMap(
          (column) => funnel.arrangement.columns[column]?.ids ?? [],
        );
        // The board shows the members in `spec.items`; a placement without one makes no card.
        const members = (funnel?.spec.items ?? []).map((item) => item.uri.split('/').at(-1));
        const placed = new Set(ids);
        // The contacts stage saved exactly the expected organizations, so the space's are the ones to find.
        const organizations = await space.db.query(Filter.type(DXN.make('org.dxos.type.organization'))).run();
        return {
          members: members.length,
          placements: ids.length,
          organizations: organizations.filter(({ id }) => members.includes(id) && placed.has(id)).length,
        };
      } catch {
        return { members: 0, placements: 0, organizations: 0 };
      }
    },
    { name: SPACE, board: FUNNEL },
  );

/** The chain the Pipeline tab last showed, so a stage step can tell which card is new. */
let shownStages = [];

/** Centres a stage's card in the Pipeline tab: the chain runs down past the bottom of the plank. */
const showStage = async (page, index) => {
  await page
    .locator(`${STAGES} [data-node-id="stage:${index}"]`)
    .first()
    .evaluate((card) => card.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' }));
  await page.waitForTimeout(BEAT);
};

/** The stages of the pipeline's last run, as the Pipeline tab's panel lists them: `id in out`, where an id may hold spaces. */
const stageIds = (page) =>
  page.evaluate(
    (selector) =>
      (document.querySelector(selector)?.getAttribute('data-stages') ?? '')
        .split(',')
        .filter(Boolean)
        .map((stage) => stage.split(' ').slice(0, -2).join(' ')),
    PANEL,
  );

/** Waits until the companion's busy line has gone: it reads "Contacting…", "Thinking…", "Calling tool…" and "Generating" in turn. */
const waitForAgentIdle = (page) =>
  page.waitForFunction(
    (companion) =>
      [...document.querySelectorAll(companion)].every(
        (element) => !/Generating|Contacting|Calling tool|Thinking…/.test(element.textContent ?? ''),
      ),
    COMPANION,
    { timeout: AGENT_TIMEOUT, polling: 1_000 },
  );

/** Waits until `holds` answers true, and still does a moment later. */
const waitUntil = async (page, holds, describe, timeout) => {
  const deadline = Date.now() + timeout;
  for (let held = 0; held < 3;) {
    if (Date.now() > deadline) {
      throw new Error(await describe());
    }
    held = (await holds()) ? held + 1 : 0;
    await page.waitForTimeout(1_000);
  }
};

/** A number the Pipeline tab's panel carries as an attribute: `runs`, `pending` or `outputs`. */
const panelCount = (page, name) =>
  page.evaluate(
    ({ selector, name }) => Number(document.querySelector(selector)?.getAttribute(`data-${name}`) ?? Number.NaN),
    { selector: PANEL, name },
  );

const waitForPanel = (page, name, test, timeout = 60_000) =>
  page.waitForFunction(
    ({ selector, name, test }) => {
      const value = Number(document.querySelector(selector)?.getAttribute(`data-${name}`) ?? Number.NaN);
      return test.above !== undefined ? value > test.above : value === test.equals;
    },
    { selector: PANEL, name, test },
    { timeout, polling: 250 },
  );

/** The name of the space's pipeline, a routine whose action is a Script, if the agent has made one. */
const pipelineName = (page) =>
  page.evaluate(async (name) => {
    try {
      const { client, DXN, Filter } = globalThis.dxos;
      const spaces = client.spaces.get().filter((space) => space.properties?.name === name);
      for (const space of spaces) {
        const routines = await space.db.query(Filter.type(DXN.make('org.dxos.type.routine'))).run();
        for (const routine of routines) {
          const target = routine.spec?.kind === 'runnable' ? await routine.spec.runnable.load() : undefined;
          if (target && target.source !== undefined && target.inputSchema === undefined) {
            return routine.name ?? null;
          }
        }
      }
      return null;
    } catch {
      return null;
    }
  }, SPACE);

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

/** Opens CRM's People: a card per contact, with their company and their recent mail. */
const openPeople = async (demo, page) => {
  await openTreeItem(demo, page, [], 'People');
  await page.locator(`${PLANK} :text("Alice Park")`).first().waitFor({ timeout: 30_000 });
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

const dismissIfVisible = async (page, selector) => {
  const locator = page.locator(selector).first();
  if (await locator.isVisible().catch(() => false)) {
    await locator.click();
  }
};

/** Opens the Follow-ups list: the Work collection opens as a plank of cards, and the list is its one card. */
/** Opens the Follow-ups list and waits until it shows `count` tasks, so the take shows the list and not the collection. */
const openFollowUps = async (demo, page, count) => {
  await openTreeItem(demo, page, ['Collections'], 'Work');
  await demo.click({ selector: `${PLANK} :text-is("${SPACE}") >> nth=0`, label: SPACE });
  await page
    .locator(TASK_ROW)
    .nth(count - 1)
    .waitFor({ timeout: 30_000 });
  await page.waitForTimeout(BEAT);
};

/** Opens the Inbox's companion chat and sends `prompt`, typed as the user would. */
const askAssistant = async (demo, page, prompt) => {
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
  await demo.click({ selector: PROMPT_INPUT, label: 'Prompt' });
  await page.keyboard.type(prompt, { delay: 25 });
  await page.waitForTimeout(600);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(BEAT);
};

const openPipeline = async (demo, page) => {
  const name = await pipelineName(page);
  if (!name) {
    throw new Error('The agent made no pipeline.');
  }
  await openTreeItem(demo, page, ['Routines'], name);
  await page.locator(PIPELINE).first().waitFor({ timeout: 30_000 });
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
    name: 'Prep (off camera): create the space with the inbox and the Follow-ups list',
    setup: true,
    // The Follow-ups space is current and holds its fixture: a mailbox and the task list.
    done: ({ page }) =>
      page.evaluate(async (name) => {
        try {
          const { client, DXN, Filter } = globalThis.dxos;
          const { manager } = globalThis.composer;
          const [layout] = manager.capabilities.getAll({ identifier: 'org.dxos.app-framework.capability.layout' });
          // The workspace is the space's qualified graph path (`root/<spaceId>`).
          const segments = manager.registry.get(layout).workspace?.split('/') ?? [];
          const space = client.spaces.get().find((space) => segments.includes(space.id));
          if (space?.properties?.name !== name) {
            return false;
          }
          const [lists, mailboxes] = await Promise.all([
            space.db.query(Filter.type(DXN.make('org.dxos.type.taskSet'))).run(),
            space.db.query(Filter.type(DXN.make('org.dxos.type.mailbox'))).run(),
          ]);
          return mailboxes.length > 0 && lists.some((list) => list.name === name);
        } catch {
          return false;
        }
      }, SPACE),
    run: async ({ page }) => {
      await invokeWhenReady(page, 'org.dxos.operation.space.create', { name: SPACE, template: TEMPLATE });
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
    name: 'Open the Inbox',
    narration: 'The space holds a mailbox of nine emails, three of which ask a question, and an empty Follow-ups list.',
    run: async ({ demo, page }) => {
      await page.mouse.move(900, 500);
      await demo.cut();
      await demo.title({ value: 'Routines', subtitle: 'Ask, inspect, enable', hold: 3_600 });
      await caption(demo, 'A mailbox of nine emails; three ask a question');
      await openTreeItem(demo, page, ['Mailboxes'], MAILBOX);
      await page.locator(INBOX_CARD).first().waitFor({ timeout: 30_000 });
      await page.waitForTimeout(BEAT * 2);
    },
  },
  {
    name: 'Ask the assistant for a routine',
    narration: "Open the Inbox's assistant and ask, in plain words, for a routine that files the questions as tasks.",
    done: async ({ page }) => (await pipelineName(page)) !== null,
    run: async ({ demo, page }) => {
      await caption(demo, 'Ask the Inbox’s assistant for a routine');
      await askAssistant(demo, page, PROMPT);
    },
  },
  {
    name: 'The agent builds the routine and tests it',
    narration:
      'The agent builds the routine as a pipeline, writes its script and tests it against the mail already in the Inbox.',
    run: async ({ demo, page }) => {
      await caption(demo, 'The agent builds it and tests it on the Inbox');
      await demo.speed({ factor: 8 });
      await waitForTasks(page, TASKS, AGENT_TIMEOUT);
      await waitForAgentIdle(page);
      await demo.speed({ factor: 1 });
      await caption(demo, 'Built and tested; Enable is left to you');
      await page.waitForTimeout(BEAT * 3);
    },
  },
  {
    name: 'Open the Follow-ups list',
    narration: 'The test filed a task in the Follow-ups list for each email that asks a question.',
    run: async ({ demo, page }) => {
      await caption(demo, 'Three tasks, one for each question');
      await openFollowUps(demo, page, TASKS);
      await waitForTasks(page, TASKS);
      await page.waitForTimeout(BEAT * 2);
    },
  },
  {
    name: 'Open the routine',
    narration:
      'The routine is a pipeline. Its settings end with a Pipeline section: its state, how many items it has processed, its runs and its outputs.',
    done: async ({ page }) => (await page.locator(PIPELINE).count()) > 0,
    run: async ({ demo, page }) => {
      await caption(demo, 'Open the routine');
      await openPipeline(demo, page);
      await page.locator(`${PIPELINE}[data-state="tested"]`).first().waitFor({ timeout: 30_000 });
      if (!(await page.locator(PIPELINE).first().getAttribute('data-stages'))) {
        throw new Error('The pipeline shows no stages: the script ran no @dxos/pipeline stage.');
      }
      await caption(demo, '0/9 processed: a test does not move the pipeline along');
      await page.waitForTimeout(BEAT * 3);
    },
  },
  {
    name: 'Open its stages',
    narration:
      'Details switches to the Pipeline tab: the last run as a chain of cards from source to sink, what each stage took in on the left and gave out on the right.',
    done: async ({ page }) => (await page.locator(STAGES).count()) > 0,
    run: async ({ demo, page }) => {
      await demo.click({ selector: DETAILS, label: 'Details' });
      await page.locator(STAGES).first().waitFor({ timeout: 30_000 });
      shownStages = await stageIds(page);
      await caption(demo, 'Each stage: what went in, what came out');
      await page.waitForTimeout(BEAT * 3);
    },
  },
  {
    name: 'Open its script',
    narration: 'The Script tab holds the script the agent wrote, in the script editor, without leaving the routine.',
    run: async ({ demo, page }) => {
      await demo.click({ selector: SCRIPT_TAB, label: 'Script' });
      await page.locator(`${PLANK} .cm-content`).first().waitFor({ timeout: 30_000 });
      await caption(demo, 'The script the agent wrote');
      await page.waitForTimeout(BEAT * 3);
    },
  },
  {
    name: 'Enable the routine',
    narration:
      'Back on the Pipeline tab, the Enable switch at the end of the toolbar turns it on. It works through the items that waited, and from now on runs on every new email.',
    done: async ({ page }) => (await page.locator(`${PANEL}[data-state="live"]`).count()) > 0,
    run: async ({ demo, page }) => {
      await demo.click({ selector: PIPELINE_TAB, label: 'Pipeline' });
      await page.locator(STAGES).first().waitFor({ timeout: 30_000 });
      await caption(demo, 'Switch on Enable');
      await demo.click({ selector: DEPLOY, label: 'Enable' });
      await page.locator(`${PANEL}[data-state="live"]`).first().waitFor({ timeout: 30_000 });
      await waitForPanel(page, 'pending', { equals: 0 });
      await caption(demo, 'Live: 9/9 processed');
      await page.waitForTimeout(BEAT * 2);
    },
  },
  {
    name: 'A new email arrives',
    narration: 'An email from Carol lands in the Inbox, and the pipeline runs with no one clicking anything.',
    // Delivered once: a replay that appended it again would file the same question twice.
    done: ({ page }) =>
      page.evaluate(
        async ({ name, subject }) => {
          try {
            const { client, DXN, Filter, Query } = globalThis.dxos;
            const space = client.spaces.get().find((space) => space.properties?.name === name);
            const [mailbox] = await space.db.query(Filter.type(DXN.make('org.dxos.type.mailbox'))).run();
            const feed = await mailbox.feed.load();
            const messages = await space.db
              .query(Query.select(Filter.type(DXN.make('org.dxos.type.message'))).from(feed))
              .run();
            return messages.some((message) => message.properties?.subject === subject);
          } catch {
            return false;
          }
        },
        { name: SPACE, subject: NEW_EMAIL.subject },
      ),
    run: async ({ demo, page }) => {
      await caption(demo, 'A new email arrives: Carol asks about lunch');
      const before = await panelCount(page, 'runs');
      // Delivered as a sync would: appended to the mailbox's feed, which is what the pipeline's trigger watches.
      await page.evaluate(
        async ({ name, email }) => {
          const { client, DXN, Filter, Query, Obj } = globalThis.dxos;
          const space = client.spaces.get().find((space) => space.properties?.name === name);
          const [mailbox] = await space.db.query(Filter.type(DXN.make('org.dxos.type.mailbox'))).run();
          const feed = await mailbox.feed.load();
          const [existing] = await space.db
            .query(Query.select(Filter.type(DXN.make('org.dxos.type.message'))).from(feed))
            .run();
          const message = Obj.make(Obj.getType(existing), {
            created: new Date().toISOString(),
            sender: email.sender,
            threadId: email.threadId,
            blocks: [{ _tag: 'text', text: email.text }],
            properties: { subject: email.subject, to: 'me@example.com' },
          });
          await space.db.appendToFeed(feed, [message]);
          // A sync tags received mail `inbox` in the mailbox's tag index; the Inbox view lists only what carries it.
          const [inbox] = (await space.db.query(Filter.type(DXN.make('org.dxos.type.tag'))).run()).filter(
            (tag) => tag.label === 'Inbox',
          );
          const tags = await mailbox.tags.load();
          const key = Object.keys(tags.index).find((key) => key.endsWith(inbox.id)) ?? Obj.getURI(inbox).toString();
          Obj.update(tags, (tags) => {
            if (Object.keys(tags.index).includes(key)) {
              tags.index[key].push(message.id);
            } else {
              tags.index[key] = [message.id];
            }
          });
        },
        { name: SPACE, email: NEW_EMAIL },
      );
      await waitForPanel(page, 'runs', { above: before });
      await waitForTasks(page, TASKS + 1);
      await page.waitForTimeout(BEAT * 2);
    },
  },
  {
    name: 'Reset the routine to the beginning',
    narration:
      'Reset sends the routine back to the first item, so it runs over the whole Inbox again. Its script skips what it already filed, so the list does not grow.',
    run: async ({ demo, page }) => {
      await caption(demo, 'Reset it: it runs over the Inbox from the beginning');
      const before = await panelCount(page, 'runs');
      await demo.click({ selector: RESET, label: 'Reset' });
      await waitForPanel(page, 'runs', { above: before });
      await waitForPanel(page, 'pending', { equals: 0 });
      await page.waitForTimeout(BEAT * 3);
    },
  },
  {
    name: 'The list follows',
    narration: 'The Follow-ups list holds four tasks: three from the test, and one for Carol’s new question.',
    run: async ({ demo, page }) => {
      await caption(demo, 'Four follow-ups: the routine filed Carol’s question', 'middle');
      await openFollowUps(demo, page, TASKS + 1);
      await waitForTasks(page, TASKS + 1);
      await page.waitForTimeout(BEAT * 4);
    },
  },
  ...ADDED_STAGES.flatMap((stage) => [
    {
      name: `Ask for a ${stage.name} stage`,
      narration: `Back in the mailbox's chat, ask for one more stage: ${stage.prompt}`,
      done: ({ page }) => stage.holds(page),
      run: async ({ demo, page }) => {
        await caption(demo, `Ask for one more stage: ${stage.name}`);
        await openTreeItem(demo, page, ['Mailboxes'], MAILBOX);
        await page.locator(INBOX_CARD).first().waitFor({ timeout: 30_000 });
        await askAssistant(demo, page, stage.prompt);
      },
    },
    {
      name: `The agent adds the ${stage.name} stage`,
      narration: `The agent rewrites the script with the new stage and tests it again. ${stage.caption}.`,
      run: async ({ demo, page }) => {
        await caption(demo, 'The agent adds the stage and tests the routine again');
        await demo.speed({ factor: 8 });
        await waitUntil(
          page,
          () => stage.holds(page),
          () => stage.describe(page),
          AGENT_TIMEOUT,
        );
        await waitForAgentIdle(page);
        await demo.speed({ factor: 1 });
        // The routine reopens on the tab it was left on, so go to its Pipeline tab rather than its Overview.
        await openTreeItem(demo, page, ['Routines'], await pipelineName(page));
        await demo.click({ selector: PIPELINE_TAB, label: 'Pipeline' });
        await page.locator(STAGES).first().waitFor({ timeout: 30_000 });
        const stages = await stageIds(page);
        if (stage.order && !stage.order(stages)) {
          throw new Error(`The ${stage.name} stage is out of place in the chain: ${stages.join(' → ')}.`);
        }
        const added = shownStages.length > 0 ? stages.findIndex((id) => !shownStages.includes(id)) : -1;
        shownStages = stages;
        if (added >= 0) {
          await showStage(page, added);
        }
        await caption(demo, stage.caption);
        // Re-reading the follow-ups is part of every stage: the list still holds its four tasks.
        await waitForTasks(page, TASKS + 1);
        await page.waitForTimeout(BEAT * 3);
        await stage.show({ demo, page });
      },
    },
  ]),
];
