//
// Copyright 2026 DXOS.org
//

import { type Page } from '@playwright/test';

import * as GraphPath from '@dxos/app-toolkit/GraphPath';
import { type SpaceId } from '@dxos/keys';

import { defineScenario, invokeInPage } from '../perf/scenario.ts';

/** Restated from `@dxos/compute`, whose module graph does not load under Playwright. */
const CHAT_TYPENAME = 'org.dxos.type.assistant.chat';

/**
 * Prompts in the long chat, each answered after `CALLS` tool calls: the reporter's chat has as many calls in all, most of
 * them in runs of a whole task, and it is the rows of the last few runs that opening draws.
 */
const TURNS = 16;
const CALLS = 100;

/** Characters of each call's input and result, the averages of the reporter's chat. */
const INPUT_CHARS = 1_750;
const RESULT_CHARS = 4_000;

/** Times the chat is opened, each from another chat. */
const OPENS = 4;

/** Events per append, so that one write does not hold the worker for the whole seed. */
const BATCH = 250;

const LAST_ANSWER = `Answer ${TURNS} is complete.`;
const SHORT_ANSWER = 'Answer 1 is complete.';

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

/** Creates a chat and appends `turns` answered prompts to its feed, as events of the app's own type. */
const seedChat = (page: Page, spaceId: SpaceId, name: string, turns: number): Promise<string> =>
  page.evaluate(
    async ({ spaceId, name, turns, calls, inputChars, resultChars, batch }) => {
      const invoke = globalThis.composer?.invoke;
      const { client, spaces, Obj, Type } = globalThis.dxos ?? {};
      const space = spaces?.().find((candidate) => candidate.id === spaceId);
      if (!invoke || !Obj || !Type || !space) {
        throw new Error(`space ${spaceId} is not open in the page`);
      }
      const eventType = client?.graph?.registry
        .list()
        .find((type) => Type.getTypename(type) === 'org.dxos.type.trajectory.event');
      if (!eventType) {
        throw new Error('the trajectory event type is not registered');
      }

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

      const events = [];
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
            message('tool', { _tag: 'toolResult', ...tool, result: text(seed + 50, resultChars) }),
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
      return chat.id;
    },
    {
      spaceId,
      name,
      turns,
      calls: CALLS,
      inputChars: INPUT_CHARS,
      resultChars: RESULT_CHARS,
      batch: BATCH,
    },
  );

/** The page answers the user again once this long passes with no frame later than `LATE_FRAME_MS`. */
const QUIET_MS = 300;
const LATE_FRAME_MS = 50;

/** Resolves once the page draws frames on time: a chat's rows appear before the work that freezes the page. */
const settled = (page: Page): Promise<void> =>
  page.evaluate(
    ({ quietMs, lateFrameMs }) =>
      new Promise<void>((resolve) => {
        let previous = performance.now();
        let since = previous;
        const frame = () => {
          const now = performance.now();
          if (now - previous > lateFrameMs) {
            since = now;
          }
          previous = now;
          if (now - since >= quietMs) {
            resolve();
          } else {
            requestAnimationFrame(frame);
          }
        };
        requestAnimationFrame(frame);
      }),
    { quietMs: QUIET_MS, lateFrameMs: LATE_FRAME_MS },
  );

/** Opens a chat and resolves once its closing line is on screen and the page answers the user again. */
const openChat = async (page: Page, path: string, answer: string, timeout: number): Promise<void> => {
  await invokeInPage(page, 'org.dxos.operation.appToolkit.open', { subject: [path] });
  await page.waitForFunction(
    // Not a promise: `waitForFunction` takes the promise itself for the answer, and it is always truthy.
    ({ path, answer }) => {
      const plank = [...document.querySelectorAll('[data-testid="deck.plank"]')].find(
        (element) => element.getAttribute('data-attendable-id') === path,
      );
      const holds = (element: Element) => !!element.textContent?.includes(answer);
      return [...(plank?.querySelectorAll('[role="listitem"]') ?? [])].filter(holds).some((row) => {
        let line = row;
        for (let inner: Element | undefined = row; inner; inner = [...inner.children].find(holds)) {
          line = inner;
        }
        const { top, bottom, height } = line.getBoundingClientRect();
        // The row is mounted before the thread scrolls to it, so every element that clips the line must show it whole.
        for (let clip = line.parentElement; clip; clip = clip.parentElement) {
          const view = clip.getBoundingClientRect();
          if (getComputedStyle(clip).overflowY !== 'visible' && (top < view.top - 1 || bottom > view.bottom + 1)) {
            return false;
          }
        }
        return height > 0 && top >= 0 && bottom <= innerHeight;
      });
    },
    { path, answer },
    { timeout, polling: 'raf' },
  );
  await settled(page);
};

let chats: { long: string; short: string } | undefined;

// `pnpm perf run --scenario open-long-chat` runs it; `pnpm perf scenario check open-long-chat` proves it.
defineScenario({
  flow: 'open-long-chat',
  reproduces: 'Opening a long coding chat freezes the page for 1.7-2.0 s (capture 2026-12-27).',
  scale: `turns=${TURNS},calls=${CALLS}`,
  timeoutMs: 15 * 60 * 1_000,
  fixture: async ({ page, runId, budget }) => {
    const spaceId = await createSpace(page, `PERF: Long chat ${runId}`);
    await invokeInPage(page, 'org.dxos.operation.appToolkit.switchWorkspace', { subject: `root/${spaceId}` });
    await page.waitForURL(new RegExp(`/w/${spaceId}`), { timeout: budget });
    chats = {
      long: chatPath(spaceId, await seedChat(page, spaceId, 'Long chat', TURNS)),
      short: chatPath(spaceId, await seedChat(page, spaceId, 'Short chat', 1)),
    };
    // Opened once first: the report is of a chat this device has folded before, not of its first read.
    await openChat(page, chats.long, LAST_ANSWER, budget);
    await openChat(page, chats.short, SHORT_ANSWER, budget);
    await page.waitForTimeout(10 * 1_000);
  },
  stages: async ({ page, stage, budget }) => {
    if (!chats) {
      throw new Error('the fixture seeded no chats');
    }
    const { long, short } = chats;
    for (let index = 1; index <= OPENS; index++) {
      const ran = await stage(`open-${index}`, () => openChat(page, long, LAST_ANSWER, budget));
      if (!ran) {
        return;
      }
      await page.waitForTimeout(1_500);
      await openChat(page, short, SHORT_ANSWER, budget);
      await page.waitForTimeout(1_500);
    }
  },
});
