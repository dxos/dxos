//
// Copyright 2026 DXOS.org
//

import { type Locator, type Page, expect } from '@playwright/test';

import * as GraphPath from '@dxos/app-toolkit/GraphPath';
import { type SpaceId } from '@dxos/keys';

import { defineScenario, invokeInPage } from '../perf/scenario.ts';

/** Restated from `@dxos/compute`, whose module graph does not load under Playwright. */
const CHAT_TYPENAME = 'org.dxos.type.assistant.chat';

/** Prompts in the long chat, each answered after `CALLS` tool calls: about the 7,500 blocks of the reporter's chat. */
const TURNS = 25;
const CALLS = 100;

/** Characters of each call's input and result, near the averages of a long coding chat. */
const INPUT_CHARS = 1_750;
const RESULT_CHARS = 4_000;

/** Other chats with history in the space, which a read over every feed also covers. */
const OTHER_CHATS = 3;

/** Objects bound to the long chat's context, as in the reporter's; each is loaded again whenever the context updates. */
const BOUND_OBJECTS = 17;

/** Long enough that an animation or a poll at rest shows against the noise. */
const REST_MS = 10 * 1_000;

/** Events per append, so that one write does not hold the worker for the whole seed. */
const BATCH = 250;

const PROMPT = 'Survey this space.';

/** The closing line of the scripted conversation (`src/util/scripted-model.ts`). */
const DONE = /ran 20 database queries/;

/** Asks the script for one long answer, streamed in small pieces for about 8 s. */
const REPORT_PROMPT = 'Write a long report.';
const REPORT_DONE = 'The report is complete.';

/** Sent one after the other while the first is at work, so each runs in a thread of its own. */
const THREAD_PROMPTS = ['Survey the notes.', 'Survey the tasks.', 'Survey the projects.'];

/** Lets a prompt sent while the agent works start a thread; the assistant keeps its settings under its plugin's key. */
const SETTINGS = { 'org.dxos.plugin.assistant': { parallelThreads: true } };

/** Up to twenty-one scripted model turns, slowed by the reads this scenario measures. */
const WORK_TIMEOUT = 5 * 60 * 1_000;

const chatPath = (spaceId: string, chatId: string): string =>
  GraphPath.getSpacePath(spaceId, GraphPath.GroupSegments.ai, CHAT_TYPENAME, chatId);

const createSpace = (page: Page, name: string): Promise<SpaceId> =>
  page.evaluate(async (name) => {
    // `SpaceId`'s own predicate cannot be imported into a page evaluation (`packages/common/keys/src/space-id.ts`).
    const isSpaceId = (value: unknown): value is SpaceId =>
      typeof value === 'string' && value.startsWith('B') && value.length === 33;
    const field = (value: unknown, key: string): unknown =>
      typeof value === 'object' && value !== null ? Reflect.get(value, key) : undefined;
    const output = await globalThis.composer?.invoke?.('org.dxos.operation.space.create', { name });
    const id = field(field(output, 'space'), 'id') ?? field(output, 'id');
    if (!isSpaceId(id)) {
      throw new Error(`space.create returned no space id for ${name}`);
    }
    return id;
  }, name);

type SeededChat = { id: string; feedUri: string };

/** Creates a chat, binds `bound` new objects to it, and appends `turns` answered prompts as the app's own events. */
const seedChat = (page: Page, spaceId: SpaceId, name: string, turns: number, bound = 0): Promise<SeededChat> =>
  page.evaluate(
    async ({ spaceId, name, turns, bound, calls, inputChars, resultChars, batch }) => {
      const invoke = globalThis.composer?.invoke;
      const { client, spaces, Feed, Obj, Type } = globalThis.dxos ?? {};
      const space = spaces?.().find((candidate) => candidate.id === spaceId);
      if (!invoke || !Feed || !Obj || !Type || !space) {
        throw new Error(`space ${spaceId} is not open in the page`);
      }
      const registered = (typename: string) => {
        const type = client?.graph?.registry.list().find((type) => Type.getTypename(type) === typename);
        if (!type) {
          throw new Error(`${typename} is not registered`);
        }
        return type;
      };
      const eventType = registered('org.dxos.type.trajectory.event');

      type Chat = { id: string; feed: { load: () => Promise<unknown> } };
      const isChat = (value: unknown): value is Chat => typeof value === 'object' && value !== null && 'feed' in value;
      const created = await invoke('org.dxos.operation.assistant.createChat', { name }, { spaceId });
      const chat = typeof created === 'object' && created !== null ? Reflect.get(created, 'object') : undefined;
      if (!isChat(chat)) {
        throw new Error(`createChat returned no chat for ${name} in ${spaceId}`);
      }
      await invoke('org.dxos.operation.space.addObject', { object: chat }, { spaceId });
      const feed = await chat.feed.load();

      // Code-like text of varying words, so that token counting and highlighting do not measure a cache.
      const words = ['const', 'value', '=', 'await', 'query', '(', 'space', ')', ';', 'return', '42', 'packages/echo'];
      const text = (seed: number, chars: number) => {
        let result = '';
        for (let index = 0; result.length < chars; index++) {
          result += `${words[(seed + index * 7) % words.length]}${(seed * 31 + index) % 97} `;
        }
        return result.slice(0, chars);
      };

      let clock = Date.now() - 24 * 60 * 60 * 1_000;
      const event = (role: string, payload: unknown) =>
        Obj.make(eventType, { sender: { role }, created: new Date((clock += 1_000)).toISOString(), payload });
      const message = (role: string, block: unknown) => event(role, { _tag: 'message', blocks: [block] });

      const objects = [];
      for (let index = 0; index < bound; index++) {
        const object = Obj.make(registered('org.dxos.type.text'), { content: text(index, 500) });
        await invoke('org.dxos.operation.space.addObject', { object }, { spaceId });
        objects.push(space.db.makeRef(`echo:///${object.id}`));
      }

      const events = objects.length > 0 ? [event('user', { _tag: 'contextBind', skills: [], objects })] : [];
      for (let turn = 1; turn <= turns; turn++) {
        const prompt = message('user', { _tag: 'text', text: `Prompt ${turn}: ${text(turn, 200)}` });
        events.push(prompt, event('assistant', { _tag: 'promptConsume', message: prompt.id }));
        for (let call = 1; call <= calls; call++) {
          const seed = turn * 1_000 + call;
          const tool = { toolCallId: `call-${turn}-${call}`, name: 'eval', providerExecuted: false };
          events.push(
            message('assistant', {
              _tag: 'toolCall',
              ...tool,
              input: JSON.stringify({ code: text(seed, inputChars) }),
            }),
            message('tool', {
              _tag: 'toolResult',
              ...tool,
              // As the agent stores one: the prompt of every later turn parses it.
              result: JSON.stringify({ output: text(seed + 50, resultChars) }),
            }),
            message('assistant', {
              _tag: 'stats',
              model: 'scripted',
              duration: 1_000,
              usage: { inputTokens: 100_000, outputTokens: 200 },
            }),
          );
        }
        events.push(
          message('assistant', { _tag: 'text', text: `${text(turn, 1_000)}\n\nAnswer ${turn} is complete.` }),
        );
      }
      for (let start = 0; start < events.length; start += batch) {
        await space.db.appendToFeed(feed, events.slice(start, start + batch));
      }
      await space.db.flush();
      return { id: chat.id, feedUri: String(Feed.getFeedUri(feed)) };
    },
    {
      spaceId,
      name,
      turns,
      bound,
      calls: CALLS,
      inputChars: INPUT_CHARS,
      resultChars: RESULT_CHARS,
      batch: BATCH,
    },
  );

const plank = (page: Page, path: string): Locator =>
  page.locator(`[data-testid="deck.plank"][data-attendable-id="${path}"]`);

const openChat = async (page: Page, path: string, turns: number, budget: number): Promise<void> => {
  await invokeInPage(page, 'org.dxos.operation.appToolkit.open', { subject: [path] });
  await plank(page, path).getByText(`Answer ${turns} is complete.`).waitFor({ timeout: budget });
};

/** Sends one prompt in the open chat. */
const send = async (page: Page, path: string, text: string, budget: number): Promise<void> => {
  const prompt = plank(page, path).getByTestId('assistant.prompt').locator('.cm-content');
  await prompt.click({ timeout: budget });
  await prompt.fill(text);
  // The editor applies the fill asynchronously; Enter before it lands submits an empty prompt.
  await expect(prompt).toHaveText(text);
  await prompt.press('Enter');
  await expect(prompt).not.toHaveText(text);
};

const waitForText = (page: Page, path: string, text: string | RegExp, budget: number): Promise<void> =>
  plank(page, path)
    .getByText(text)
    .first()
    .waitFor({ timeout: Math.max(budget, WORK_TIMEOUT) });

/**
 * Fails unless the turns that answer `prompts` were all at work at one moment. Read from the chat's own record, since
 * a list that shows only the rows in view can leave a running thread out.
 */
const expectAtWorkTogether = async (
  page: Page,
  { spaceId, feedUri, prompts, since }: { spaceId: SpaceId; feedUri: string; prompts: string[]; since: string },
): Promise<void> => {
  const turns = await page.evaluate(
    async ({ spaceId, feedUri, prompts, since }) => {
      const { client, spaces, Feed, Filter, Query, Type } = globalThis.dxos ?? {};
      const space = spaces?.().find((candidate) => candidate.id === spaceId);
      const eventType = client?.graph?.registry
        .list()
        .find((type) => Type?.getTypename(type) === 'org.dxos.type.trajectory.event');
      if (!Feed || !Filter || !Query || !space || !eventType) {
        throw new Error(`the events of ${feedUri} cannot be read in the page`);
      }
      const events = await space.db
        .query(
          // Every turn writes on a branch of its own.
          Query.select(Filter.type(eventType, { created: Filter.gt(since) })).from({
            _tag: 'feed',
            feedUri,
            branches: 'all',
          }),
        )
        .run();
      return prompts.map((prompt) => {
        const sent = events.find(({ payload }) => payload.blocks?.some(({ text }) => text === prompt));
        const taken = events.find(({ payload }) => payload._tag === 'promptConsume' && payload.message === sent?.id);
        const turn = taken && Feed.getBranch(taken);
        const ended = events.find((event) => event.payload._tag === 'turnEnd' && Feed.getBranch(event) === turn);
        return { prompt, turn, begun: taken?.created, ended: ended?.created };
      });
    },
    { spaceId, feedUri, prompts, since },
  );
  const record = JSON.stringify(turns);
  expect(new Set(turns.map(({ turn }) => turn)).size, `each prompt has a turn of its own: ${record}`).toBe(
    prompts.length,
  );
  const begun = turns.map((turn) => Date.parse(turn.begun ?? ''));
  // A turn without an end is still at work.
  const ended = turns.map((turn) => (turn.ended ? Date.parse(turn.ended) : Number.POSITIVE_INFINITY));
  expect(Math.max(...begun), `the last turn began before the first one ended: ${record}`).toBeLessThan(
    Math.min(...ended),
  );
};

let longChat: { path: string; spaceId: SpaceId; feedUri: string } | undefined;

// `pnpm perf run --scenario work-in-long-chat` runs it; `pnpm perf scenario check work-in-long-chat` proves it.
defineScenario({
  flow: 'work-in-long-chat',
  reproduces:
    'While the agent works in a long chat, the database worker spends its time reading whole feeds, and queries time out at 20-30 s (capture 2026-12-27).',
  scale: `turns=${TURNS},calls=${CALLS},others=${OTHER_CHATS},bound=${BOUND_OBJECTS}`,
  timeoutMs: 20 * 60 * 1_000,
  settings: SETTINGS,
  fixture: async ({ page, runId, budget }) => {
    const spaceId = await createSpace(page, `PERF: Work in long chat ${runId}`);
    await invokeInPage(page, 'org.dxos.operation.appToolkit.switchWorkspace', { subject: `root/${spaceId}` });
    await page.waitForURL(new RegExp(`/w/${spaceId}`), { timeout: budget });
    for (let index = 1; index <= OTHER_CHATS; index++) {
      await seedChat(page, spaceId, `Other chat ${index}`, 1);
    }
    const { id, feedUri } = await seedChat(page, spaceId, 'Long chat', TURNS, BOUND_OBJECTS);
    longChat = { path: chatPath(spaceId, id), spaceId, feedUri };
    await openChat(page, longChat.path, TURNS, budget);
    // The first read of a chat folds all of it; the report is of a chat already open.
    await page.waitForTimeout(10 * 1_000);
  },
  stages: async ({ page, stage, budget }) => {
    if (!longChat) {
      throw new Error('the fixture seeded no chat');
    }
    const { path, spaceId, feedUri } = longChat;
    await stage('rest', () => page.waitForTimeout(REST_MS));
    await stage('work', async () => {
      await send(page, path, PROMPT, budget);
      await waitForText(page, path, DONE, budget);
    });
    await stage('stream', async () => {
      await send(page, path, REPORT_PROMPT, budget);
      await waitForText(page, path, REPORT_DONE, budget);
    });
    await stage('threads', async () => {
      const since = new Date().toISOString();
      for (const prompt of THREAD_PROMPTS) {
        await send(page, path, prompt, budget);
      }
      // Prompts are taken in order, so the last answer means that every prompt has its turn. One turn that took them
      // all answers only the last, so waiting for the others first would report a missing text instead.
      await waitForText(page, path, `Finished: ${THREAD_PROMPTS.at(-1)}`, budget);
      await expectAtWorkTogether(page, { spaceId, feedUri, prompts: THREAD_PROMPTS, since });
      await Promise.all(THREAD_PROMPTS.map((prompt) => waitForText(page, path, `Finished: ${prompt}`, budget)));
    });
  },
});
