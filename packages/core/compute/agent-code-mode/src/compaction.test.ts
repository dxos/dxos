//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as Deferred from 'effect/Deferred';
import * as Effect from 'effect/Effect';
import * as Fiber from 'effect/Fiber';
import * as Schema from 'effect/Schema';
import * as Stream from 'effect/Stream';
import { beforeEach, expect } from 'vitest';

import { AgentService } from '@dxos/agent-runtime';
import { AssistantTestLayer } from '@dxos/agent-runtime/testing';
import { type Model } from '@dxos/ai';
import { ScriptedLanguageModel } from '@dxos/ai/testing';
import { Alarm, TrajectoryStore } from '@dxos/assistant';
import * as Operation from '@dxos/compute/Operation';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';
import * as Reducer from '@dxos/compute/Reducer';
import * as Skill from '@dxos/compute/Skill';
import * as Trace from '@dxos/compute/Trace';
import type * as Trajectory from '@dxos/compute/Trajectory';
import { type Database, type Feed } from '@dxos/echo';
import * as EffectEx from '@dxos/effect/EffectEx';
import { TestHelpers } from '@dxos/effect/testing';
import { DXN } from '@dxos/keys';
import { type ContentBlock, Message } from '@dxos/types';

import { EVAL_TOOL_NAME } from './eval-tool.ts';
import { makeCodeModeTurnProducer } from './producer.ts';

const { text, toolCall, scriptedAiService } = ScriptedLanguageModel;
type Request = ScriptedLanguageModel.ScriptedRequest;
type Turn = ScriptedLanguageModel.ScriptedTurn;

/** Room for the system prompt and tools of either mode, small enough to fill with a few messages. */
const WINDOW = 60_000;

/** About `tokens` tokens of plain words that name `label`. */
const words = (label: string, tokens: number) => `${label} ${'word '.repeat(tokens)}`;

/** Tokens of a prompt that, with 30,000 of history, passes the threshold while one request can summarize the history. */
const PROMPT = 15_000;

/** Returns as much text as asked, so a turn fills the window with what its tools return. */
const Fill = Operation.make({
  meta: { key: DXN.make('com.example.operation.fill'), name: 'Fill', description: 'Returns text.' },
  input: Schema.Struct({ label: Schema.String, tokens: Schema.Number }),
  output: Schema.String,
});

const handlers = OperationHandlerSet.make(
  Fill.pipe(Operation.withHandler(({ label, tokens }) => Effect.succeed(words(label, tokens)))),
);

const FillSkill = Skill.make({
  key: 'org.dxos.skill.fill',
  name: 'Fill',
  tools: Skill.toolDefinitions({ operations: [Fill] }),
});

const MODES = [
  {
    name: 'standard mode',
    agent: {},
    fill: (label: string, tokens: number) => toolCall(Skill.toolName(Fill), { label, tokens }),
  },
  {
    name: 'code mode',
    agent: { makeTurnProducer: makeCodeModeTurnProducer({ maxOutput: 1_000_000 }) },
    fill: (label: string, tokens: number) =>
      toolCall(EVAL_TOOL_NAME, {
        title: `Print ${label}`,
        code: `yield* print('${label} ' + 'word '.repeat(${tokens}));`,
      }),
  },
];

/** Every request the scripted model got, summaries apart from the agent's own. */
let requests: Request[] = [];
let summaryRequests: Request[] = [];

const isSummaryRequest = (request: Request) => request.system.includes('You summarize the earlier part');

const script =
  (
    answer: (request: Request, index: number) => Turn,
    summarize: (index: number) => Turn = (index) => ({ parts: [text(`SUMMARY-${index}`)] }),
  ) =>
  (request: Request): Turn =>
    isSummaryRequest(request)
      ? summarize(summaryRequests.push(request) - 1)
      : answer(request, requests.push(request) - 1);

const layer = (
  agent: AgentService.Options,
  answer: Parameters<typeof script>[0],
  {
    summarize,
    limits = { contextWindow: WINDOW, maxTokens: 4_000 },
    model,
  }: { summarize?: Parameters<typeof script>[1]; limits?: Model.Limits; model?: DXN.DXN } = {},
) =>
  AssistantTestLayer({
    types: [Alarm.Alarm],
    operationHandlers: [handlers],
    skills: [FillSkill],
    agent,
    ...(model ? { model } : {}),
    aiService: scriptedAiService(script(answer, summarize), limits),
  });

/** A finished exchange already in the conversation: a prompt and a reply of about `tokens` tokens. */
const exchange = (label: string, tokens: number) => [
  Message.make({ sender: { role: 'user' }, blocks: [{ _tag: 'text', text: `ask ${label}` }] }),
  Message.make({ sender: { role: 'assistant' }, blocks: [{ _tag: 'text', text: words(label, tokens) }] }),
];

const seed = (feed: Feed.Feed, ...exchanges: [label: string, tokens: number][]) =>
  TrajectoryStore.appendMessages(
    feed,
    exchanges.flatMap(([label, tokens]) => exchange(label, tokens)),
  );

const compactions = (feed: Feed.Feed): Effect.Effect<Trajectory.Compact[], never, Database.Service> =>
  Effect.map(TrajectoryStore.read(feed), (events) =>
    events.flatMap(({ payload }) => (payload._tag === 'compact' ? [payload] : [])),
  );

/** Everything a request holds, tool results included. */
const contentOf = (request: Request) => JSON.stringify(request.prompt.content);

/** Every call in a request has its result right after it, and every result its call. */
const expectPaired = (request: Request) => {
  const calls = new Set<string>();
  for (const message of request.prompt.content) {
    if (message.role === 'system' || message.role === 'user') {
      expect([...calls]).toEqual([]);
      continue;
    }
    for (const part of message.content) {
      if (part.type === 'tool-call') {
        calls.add(part.id);
      } else if (part.type === 'tool-result') {
        expect(calls.delete(part.id)).toBe(true);
        expect(JSON.stringify(part.result)).not.toContain('Tool result is missing');
      }
    }
  }
  expect([...calls]).toEqual([]);
};

/** Whether `after` begins with the whole of `before`, message options such as the cache marker aside. */
const continues = (before: Request, after: Request): boolean =>
  before.prompt.content.every(
    (message, at) => JSON.stringify(message.content) === JSON.stringify(after.prompt.content[at]?.content),
  );

/** The number of the latest `ask-N.` prompt a request holds. */
const lastTurn = (request: Request): number =>
  Math.max(...Array.from(contentOf(request).matchAll(/ask-(\d+)\./g), ([, turn]) => Number(turn)));

/** Answers each `ask-N.` prompt with one tool call, then a reply. */
const toolThenAnswer = (request: Request, call: (turn: number) => ReturnType<typeof toolCall>): Turn =>
  request.prompt.content.at(-1)?.role === 'tool' ? done : { parts: [call(lastTurn(request))] };

/** Runs `body` with the reader's stream of `session` open, and returns the phases it showed. */
const watchPhases = Effect.fnUntraced(function* (
  session: AgentService.SessionHandle,
  onPhase: (phases: readonly string[]) => Effect.Effect<unknown> = () => Effect.void,
) {
  const phases: string[] = [];
  const fiber = yield* session.subscribeEphemeral().pipe(
    Stream.runForEach(({ events }) =>
      Effect.forEach(events, (event) => {
        if (!Trace.isOfType(Trace.RequestPhase, event)) {
          return Effect.void;
        }
        phases.push(event.data.phase);
        return onPhase(phases);
      }),
    ),
    Effect.forkChild,
  );
  return { phases, stop: Fiber.interrupt(fiber) };
});

/** Steps of the light thread, enough to fill the window with its own work. */
const LIGHT_STEPS = 10;

const done: Turn = { parts: [text('Done.')] };

describe.each(MODES)('compaction in $name', ({ agent, fill }) => {
  beforeEach(() => {
    requests = [];
    summaryRequests = [];
  });

  it.effect(
    'a conversation under 80% of the window is sent whole',
    Effect.fnUntraced(
      function* (_) {
        const session = yield* AgentService.createSession();
        yield* seed(session.feed, ['ALPHA', 10_000], ['BETA', 10_000]);
        yield* session.submitPrompt('Go on.');
        yield* session.waitForCompletion();

        expect(summaryRequests).toHaveLength(0);
        expect(requests[0].text).toContain('ALPHA');
        expect(yield* compactions(session.feed)).toEqual([]);
      },
      Effect.provide(layer(agent, () => done)),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );

  it.effect(
    'over 80%, the older history becomes a summary the next turns start with, and the reader keeps every message',
    Effect.fnUntraced(
      function* (_) {
        const session = yield* AgentService.createSession();
        const { phases, stop } = yield* watchPhases(session);
        yield* seed(session.feed, ['ALPHA', 30_000], ['GAMMA', 2_000]);
        yield* session.submitPrompt(words('What is next?', PROMPT));
        yield* session.waitForCompletion();
        yield* stop;
        expect(phases.filter((phase) => phase === 'summarizing')).toHaveLength(1);
        expect(phases.indexOf('summarizing')).toBeLessThan(phases.indexOf('contacting-provider'));

        expect(summaryRequests).toHaveLength(1);
        expect(summaryRequests[0].text).toContain('ALPHA');
        expect(requests).toHaveLength(1);
        expect(requests[0].text).toContain('SUMMARY-0');
        expect(requests[0].text).not.toContain('ALPHA');
        // The newest messages and the prompt stay as they were.
        expect(requests[0].text).toContain('GAMMA');
        expect(requests[0].text).toContain('What is next?');

        yield* session.submitPrompt('And then?');
        yield* session.waitForCompletion();
        expect(summaryRequests).toHaveLength(1);
        // The second request begins with all the first one held, so the provider's prompt cache still covers it.
        expect(requests[1].text.startsWith(requests[0].text)).toBe(true);

        const { state } = yield* TrajectoryStore.load(session.feed, Reducer.thread);
        const shown = state.items.flatMap((item) => item.blocks);
        expect(shown.filter((block) => block._tag === 'text' && block.text.startsWith('ALPHA'))).toHaveLength(1);
        expect(shown.filter((block) => block._tag === 'summary')).toEqual([
          expect.objectContaining({ content: 'SUMMARY-0' }),
        ]);
      },
      Effect.provide(layer(agent, () => done)),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );

  it.effect(
    'under 80%, every turn is sent whole however many there are, and each request begins with the one before it',
    Effect.fnUntraced(
      function* (_) {
        const session = yield* AgentService.createSession({ skills: [FillSkill] });
        for (let turn = 0; turn < 8; turn++) {
          yield* session.submitPrompt(`ask-${turn}.`);
          yield* session.waitForCompletion();
        }
        expect(summaryRequests).toHaveLength(0);
        expect(requests).toHaveLength(16);
        const last = contentOf(requests[15]);
        for (let turn = 0; turn < 8; turn++) {
          expect(last).toContain(`STEP-${turn} word`);
        }
        requests.slice(1).forEach((request, index) => expect(continues(requests[index], request)).toBe(true));
      },
      Effect.provide(layer(agent, (request) => toolThenAnswer(request, (turn) => fill(`STEP-${turn}`, 500)))),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );

  it.effect(
    'over 80%, everything before the last five turns becomes a summary, and those five stay whole',
    Effect.fnUntraced(
      function* (_) {
        const session = yield* AgentService.createSession({ skills: [FillSkill] });
        for (let turn = 0; turn < 10 && summaryRequests.length === 0; turn++) {
          yield* session.submitPrompt(`ask-${turn}.`);
          yield* session.waitForCompletion();
        }
        expect(summaryRequests).toHaveLength(1);
        const first = requests.findIndex(({ text }) => text.includes('SUMMARY-0'));
        expect(first).toBeGreaterThan(0);
        const content = contentOf(requests[first]);
        expectPaired(requests[first]);
        const current = lastTurn(requests[first]);
        const kept = Array.from({ length: 5 }, (_, index) => current - index).toSorted();
        expect(kept[0]).toBeGreaterThan(0);
        for (let turn = 0; turn < kept[0]; turn++) {
          expect(content).not.toContain(`ask-${turn}.`);
          expect(content).not.toContain(`STEP-${turn} word`);
          expect(summaryRequests[0].text).toContain(`ask-${turn}.`);
          expect(summaryRequests[0].text).toContain(`STEP-${turn} word`);
        }
        for (const turn of kept) {
          expect(content).toContain(`ask-${turn}.`);
          expect(summaryRequests[0].text).not.toContain(`ask-${turn}.`);
        }
        // Every kept turn that has run its tool still has the call and the whole result.
        const ran = kept.filter((turn) => contentOf(requests[first - 1]).includes(`STEP-${turn} word`));
        expect(ran.length).toBeGreaterThanOrEqual(3);
        for (const turn of ran) {
          expect(content).toContain(words(`STEP-${turn}`, 6_000).trimEnd());
        }
      },
      Effect.provide(layer(agent, (request) => toolThenAnswer(request, (turn) => fill(`STEP-${turn}`, 6_000)))),
      TestHelpers.provideTestContext,
    ),
    { timeout: 60_000 },
  );

  it.effect(
    'when the last five turns alone pass 80%, the older of them are summarized too',
    Effect.fnUntraced(
      function* (_) {
        const session = yield* AgentService.createSession({ skills: [FillSkill] });
        yield* seed(session.feed, ['ALPHA', 4_000]);
        for (let turn = 0; turn < 6; turn++) {
          yield* session.submitPrompt(`ask-${turn}.`);
          yield* session.waitForCompletion();
        }
        expect(summaryRequests.length).toBeGreaterThan(0);
        requests.forEach(expectPaired);
        const last = contentOf(requests[requests.length - 1]);
        expect(last).toContain('SUMMARY-');
        expect(last).not.toContain('ALPHA');
        // Four turns back, so one of the last five.
        expect(last).not.toContain('STEP-1 word');
        expect(last).toContain('ask-5.');
        expect(last).toContain(words('STEP-5', 14_000).trimEnd());
        // No request is over the threshold: 48,000 tokens, at one or more to a word.
        for (const { text } of requests) {
          expect(text.split(' ').length).toBeLessThan(WINDOW * 0.8);
        }
      },
      Effect.provide(layer(agent, (request) => toolThenAnswer(request, (turn) => fill(`STEP-${turn}`, 14_000)))),
      TestHelpers.provideTestContext,
    ),
    { timeout: 60_000 },
  );

  it.effect(
    'a turn that fills the window is compacted between its steps, with every call beside its result',
    Effect.fnUntraced(
      function* (_) {
        const session = yield* AgentService.createSession({ skills: [FillSkill] });
        yield* session.submitPrompt('Do the PLUM job.');
        yield* session.waitForCompletion();

        expect(summaryRequests.length).toBeGreaterThan(0);
        // Not once per step: a summary frees enough for several.
        expect(summaryRequests.length).toBeLessThan(4);
        expect(requests).toHaveLength(13);
        requests.forEach(expectPaired);
        for (const request of requests) {
          expect(request.text).toContain('Do the PLUM job.');
        }
        // The step just made is there whole for the call that follows it.
        requests.slice(1).forEach((request, index) => expect(contentOf(request)).toContain(`STEP-${index} word`));
        // Between two summaries each request begins with the one before it.
        const grown = requests.slice(1).filter((request, index) => continues(requests[index], request));
        expect(grown).toHaveLength(12 - (yield* compactions(session.feed)).length);

        // The turn joined main with its summary, so the next turn starts from it.
        yield* session.submitPrompt('Continue.');
        yield* session.waitForCompletion();
        expect(contentOf(requests[13])).toContain('SUMMARY-');
        expect(contentOf(requests[13])).not.toContain('STEP-0 word');
        expectPaired(requests[13]);
      },
      Effect.provide(
        layer(agent, (_request, index) => (index < 12 ? { parts: [fill(`STEP-${index}`, 6_000)] } : done)),
      ),
      TestHelpers.provideTestContext,
    ),
    { timeout: 60_000 },
  );

  it.effect(
    'the count the provider reports decides, not our estimate',
    Effect.fnUntraced(
      function* (_) {
        const session = yield* AgentService.createSession({ skills: [FillSkill] });
        yield* seed(session.feed, ['ALPHA', 9_000]);
        yield* session.submitPrompt('Go on.');
        yield* session.waitForCompletion();

        // 46,000 reported and a result of about 3,000 pass 48,000, though the messages alone are far below.
        expect(summaryRequests).toHaveLength(1);
        expect(requests[0].text).toContain('ALPHA');
        expect(contentOf(requests[1])).not.toContain('ALPHA');
        expectPaired(requests[1]);
      },
      Effect.provide(
        layer(agent, (_request, index) =>
          index === 0 ? { parts: [fill('STEP', 3_000)], inputTokens: 46_000 } : { ...done, inputTokens: 5_000 },
        ),
      ),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );

  it.effect(
    'a history already several windows long is summarized in requests that each fit the window',
    Effect.fnUntraced(
      function* (_) {
        const session = yield* AgentService.createSession();
        yield* seed(session.feed, ['ALPHA', 50_000], ['BETA', 50_000], ['GAMMA', 50_000]);
        yield* session.submitPrompt('Go on.');
        yield* session.waitForCompletion();

        expect(summaryRequests.length).toBeGreaterThan(2);
        for (const { text } of summaryRequests) {
          expect(text.split(' ').length).toBeLessThan(WINDOW - 4_000);
        }
        // Each part is read with the summary of those before it.
        expect(summaryRequests[1].text).toContain('SUMMARY-0');
        for (const label of ['ALPHA', 'BETA', 'GAMMA']) {
          expect(summaryRequests.some(({ text }) => text.includes(label))).toBe(true);
        }
        expect(requests).toHaveLength(1);
        expect(requests[0].text.length).toBeLessThan(20_000 * 5);
        expect(yield* compactions(session.feed)).toHaveLength(1);
      },
      Effect.provide(layer(agent, () => done)),
      TestHelpers.provideTestContext,
    ),
    { timeout: 60_000 },
  );

  it.effect(
    'a model whose window is not known is taken to have 100,000 tokens',
    Effect.fnUntraced(
      function* (_) {
        const session = yield* AgentService.createSession();
        yield* seed(session.feed, ['ALPHA', 40_000], ['BETA', 20_000]);
        yield* session.submitPrompt('Go on.');
        yield* session.waitForCompletion();
        expect(summaryRequests).toHaveLength(0);

        yield* seed(session.feed, ['GAMMA', 20_000]);
        yield* session.submitPrompt('Go on.');
        yield* session.waitForCompletion();
        expect(summaryRequests.length).toBeGreaterThan(0);
      },
      Effect.provide(layer(agent, () => done, { limits: {} })),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );

  it.effect(
    'a summary that fails leaves the conversation whole and the turn answers',
    Effect.fnUntraced(
      function* (_) {
        const session = yield* AgentService.createSession({ skills: [FillSkill] });
        yield* seed(session.feed, ['ALPHA', 30_000], ['BETA', 2_000]);
        yield* session.submitPrompt(words('Go on.', PROMPT));
        yield* session.waitForCompletion();

        // One attempt: the second call of the turn adds too little to try again.
        expect(summaryRequests).toHaveLength(1);
        expect(requests).toHaveLength(2);
        expect(requests[1].text).toContain('ALPHA');
        expect(yield* compactions(session.feed)).toEqual([]);

        yield* session.submitPrompt('Try again.');
        yield* session.waitForCompletion();
        expect(requests[2].text).toContain(`SUMMARY-${summaryRequests.length - 1}`);
        expect(requests[2].text).not.toContain('ALPHA');
        expect(yield* compactions(session.feed)).toHaveLength(1);
      },
      Effect.provide(
        layer(agent, (_request, index) => (index === 0 ? { parts: [fill('STEP', 100)] } : done), {
          // A model that answers with nothing is as much a failure as one that cannot be reached.
          summarize: (index) => (index === 0 ? { parts: [] } : { parts: [text(`SUMMARY-${index}`)] }),
        }),
      ),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );

  let summaryHeld: Deferred.Deferred<void>;
  it.effect(
    'a turn stopped while its summary is written records none, and the next prompt is answered',
    Effect.fnUntraced(
      function* (_) {
        summaryHeld = yield* Deferred.make<void>();
        const started = yield* Deferred.make<void>();
        const session = yield* AgentService.createSession();
        const { stop } = yield* watchPhases(session, (phases) =>
          phases.includes('summarizing') ? Deferred.succeed(started, undefined) : Effect.void,
        );
        yield* seed(session.feed, ['ALPHA', 30_000], ['BETA', 2_000]);
        yield* session.submitPrompt(words('Go on.', PROMPT));
        yield* Deferred.await(started);
        yield* session.terminate();
        yield* stop;
        expect(yield* compactions(session.feed)).toEqual([]);

        yield* Deferred.succeed(summaryHeld, undefined);
        const resumed = yield* AgentService.bindSession(session.chat);
        yield* resumed.submitPrompt('Try again.');
        yield* resumed.waitForCompletion();
        expect(requests.at(-1)?.text).toContain('Try again.');
        expect(requests.at(-1)?.text).toContain('SUMMARY-');
        const history = yield* TrajectoryStore.history(session.feed);
        expect(history.map((message) => Message.extractText(message))).toContain('Done.');
      },
      Effect.provide(
        layer(agent, () => done, {
          summarize: (index) => ({
            parts: [text(`SUMMARY-${index}`)],
            ...(index === 0 ? { gate: () => EffectEx.runPromise(Deferred.await(summaryHeld)) } : {}),
          }),
        }),
      ),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );

  it.effect(
    'a request that no summary can bring under the threshold is still sent, once per step',
    Effect.fnUntraced(
      function* (_) {
        const session = yield* AgentService.createSession({ skills: [FillSkill] });
        yield* session.submitPrompt(words('PROMPT', 50_000));
        yield* session.waitForCompletion();

        expect(summaryRequests).toHaveLength(0);
        expect(requests).toHaveLength(2);
        requests.forEach(expectPaired);
      },
      Effect.provide(layer(agent, (_request, index) => (index === 0 ? { parts: [fill('STEP', 100)] } : done))),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );

  /** Holds the first summary until the light thread has asked for one too. */
  let bothSummarizing: Deferred.Deferred<void>;
  it.effect(
    'a light thread that runs while main is summarized takes the same summary, and keeps its own work',
    Effect.fnUntraced(
      function* (_) {
        bothSummarizing = yield* Deferred.make<void>();
        const started = yield* Deferred.make<void>();
        const session = yield* AgentService.createSession({ skills: [FillSkill] });
        const { stop } = yield* watchPhases(session, (phases) => {
          const count = phases.filter((phase) => phase === 'summarizing').length;
          return count === 0 ? Effect.void : Deferred.succeed(count === 1 ? started : bothSummarizing, undefined);
        });
        yield* seed(session.feed, ['ALPHA', 30_000], ['BETA', 2_000]);
        yield* session.submitPrompt(words('First PEAR question.', PROMPT));
        yield* Deferred.await(started);
        yield* session.submitPrompt(words('Second QUINCE question.', PROMPT));
        yield* session.waitForCompletion();
        yield* stop;

        // One summary of the history they share, then those of the light thread's own steps.
        expect(summaryRequests.filter(({ text }) => text.includes('ALPHA'))).toHaveLength(1);
        expect(summaryRequests.length).toBeGreaterThan(1);
        for (const request of requests) {
          expect(request.text).toContain('SUMMARY-0');
          expect(request.text).not.toContain('ALPHA');
          expectPaired(request);
        }

        // Both joined main: what each was asked and said, and the summary in place of the light thread's steps.
        const history = yield* TrajectoryStore.history(session.feed);
        const texts = history.map((message) => Message.extractText(message));
        for (const expected of ['PEAR question', 'QUINCE question', 'Pear answer', 'Quince answer', 'SUMMARY-0']) {
          expect(texts.filter((text) => text.includes(expected))).toHaveLength(1);
        }
        expect(texts.filter((text) => /SUMMARY-[1-9]/.test(text)).length).toBeGreaterThan(0);
        expect(JSON.stringify(history)).not.toContain('STEP-0 word');
        const { state } = yield* TrajectoryStore.load(session.feed, Reducer.thread);
        const results = state.items
          .flatMap((item) => item.blocks)
          .filter((block): block is ContentBlock.ToolResult => block._tag === 'toolResult');
        expect(results).toHaveLength(LIGHT_STEPS);
      },
      Effect.provide(
        layer(
          { ...agent, threading: () => ({ limit: 3 }) },
          (request) => {
            if (!request.text.includes('QUINCE')) {
              return { parts: [text('Pear answer.')] };
            }
            const step = requests.filter(({ text }) => text.includes('QUINCE')).length - 1;
            return { parts: [step < LIGHT_STEPS ? fill(`STEP-${step}`, 6_000) : text('Quince answer.')] };
          },
          {
            summarize: (index) => ({
              parts: [text(`SUMMARY-${index}`)],
              ...(index === 0 ? { gate: () => EffectEx.runPromise(Deferred.await(bothSummarizing)) } : {}),
            }),
          },
        ),
      ),
      TestHelpers.provideTestContext,
    ),
    { timeout: 60_000 },
  );
});
