//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Schema from 'effect/Schema';
import { beforeEach, expect } from 'vitest';

import { AgentService } from '@dxos/agent-runtime';
import { AssistantTestLayer } from '@dxos/agent-runtime/testing';
import { AiService, AiUsage, Model } from '@dxos/ai';
import { TrajectoryStore } from '@dxos/assistant';
import * as Operation from '@dxos/compute/Operation';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';
import * as Skill from '@dxos/compute/Skill';
import { TestHelpers } from '@dxos/effect/testing';
import { DXN } from '@dxos/keys';
import { log } from '@dxos/log';

import { makeCodeModeTurnProducer } from './producer.ts';
import { inputOf, live } from './testing/live-model.ts';
import { CONVERSATION, missingFacts, summaryText } from './testing/planted-facts.ts';

//
// Proves against a real provider that its prompt cache serves a long chat, and works again after a compaction. See
// `testing/live-model.ts` for how to run it and what it needs. A run makes about 70 requests.
//

/** Enough turns that some stand before the last five, which must not be rewritten. */
const TURNS = 8;

/** Words of the first prompt's notes: a provider caches no prompt under a few thousand tokens. */
const OPENING_WORDS = 1_500;

/** A window the planted conversation and a few turns fill, which holds the five turns a compaction leaves whole. */
const SMALL_WINDOW: Model.Limits = { contextWindow: 40_000, maxTokens: 4_000 };

/** More turns than it takes to fill {@link SMALL_WINDOW}, whatever a provider counts per word. */
const MAX_TURNS = 25;

/** Text no other run has sent, so that a hit can only come from this conversation. */
const filler = (words: number): string =>
  Array.from({ length: words }, () => Math.random().toString(36).slice(2, 6)).join(' ');

/** Every read the agent made: which file, and the text it got. */
let reads: { path: string; text: string }[] = [];
let calls: AiUsage.Call[] = [];
let resultWords = 0;

const ReadFile = Operation.make({
  meta: {
    key: DXN.make('com.example.operation.readFile'),
    name: 'Read file',
    description: 'Returns the text of a file.',
  },
  input: Schema.Struct({ path: Schema.String }),
  output: Schema.String,
});

const ReadSkill = Skill.make({
  key: 'com.example.skill.readFile',
  name: 'Reading files',
  tools: Skill.toolDefinitions({ operations: [ReadFile] }),
});

const handlers = OperationHandlerSet.make(
  ReadFile.pipe(
    Operation.withHandler(({ path }) =>
      Effect.sync(() => {
        const text = filler(resultWords);
        reads.push({ path, text });
        return text;
      }),
    ),
  ),
);

const MODES = [
  {
    name: 'standard mode',
    agent: {},
    ask: (path: string) => `Read ${path} once with the read file tool. Then answer with the single word ok.`,
  },
  {
    name: 'code mode',
    agent: { makeTurnProducer: makeCodeModeTurnProducer() },
    ask: (path: string) =>
      `Run one program that reads ${path} once with the read file operation and prints all the text it returns. ` +
      'Then answer with the single word ok.',
  },
];

/** `service` with every call's usage kept in `calls`, and its models given `limits`. */
const recorded = (service: Layer.Layer<AiService.AiService>, limits?: Model.Limits) =>
  Layer.effect(
    AiService.AiService,
    Effect.map(AiService.AiService, (upstream) => {
      const instrumented = AiUsage.instrument(upstream, (call) => calls.push(call));
      return limits === undefined
        ? instrumented
        : {
            ...instrumented,
            languageModel: (...args: Parameters<AiService.Service['languageModel']>) =>
              Layer.merge(instrumented.languageModel(...args), Layer.succeed(Model.CurrentLimits, limits)),
          };
    }),
  ).pipe(Layer.provide(service));

const layer = (
  agent: AgentService.Options,
  service: Layer.Layer<AiService.AiService>,
  limits?: Model.Limits,
): ReturnType<typeof AssistantTestLayer> =>
  AssistantTestLayer({
    model: live.model,
    agent,
    operationHandlers: handlers,
    skills: [ReadSkill],
    aiService: recorded(service, limits),
  });

/** Prints each request, as the provider counted it, and what the run cost. */
const report = (name: string): void => {
  const pricing = AiUsage.pricingOf(live.model.toString());
  // The catalog does not price every model's cache; these are Anthropic's rates.
  const rates = pricing && {
    ...pricing,
    cacheRead: pricing.cacheRead ?? pricing.input * 0.1,
    cacheWrite: pricing.cacheWrite ?? pricing.input * 1.25,
  };
  const usd = (call: AiUsage.Call) => (rates ? AiUsage.cost(call, rates) : Number.NaN);
  const rows = calls.map((call, index) =>
    [
      index + 1,
      inputOf(call),
      call.inputTokens,
      call.cacheReadTokens ?? 'not reported',
      call.cacheWriteTokens ?? 'not reported',
      call.outputTokens,
      usd(call).toFixed(4),
    ].join(' | '),
  );
  log.info(
    [
      `${name}, ${live.model}`,
      'request | input | uncached | cache read | cache write | output | usd',
      ...rows,
      `total usd ${calls.reduce((sum, call) => sum + usd(call), 0).toFixed(4)}`,
    ].join('\n'),
  );
};

describe.each(live.services)('prompt caching by $name, live', { tags: ['manual'] }, ({ service }) => {
  describe.each(MODES)('$name', ({ name, agent, ask }) => {
    beforeEach(() => {
      reads = [];
      calls = [];
    });

    /** One turn, which has to read its own file: an answer without the call would leave no result to cache. */
    const runTurn = Effect.fnUntraced(function* (session: AgentService.SessionHandle, turn: number, notes = '') {
      const path = `src/${turn}.ts`;
      yield* session.submitPrompt(`${notes}${ask(path)}`);
      yield* session.waitForCompletion();
      expect(reads.map((read) => read.path)).toContain(path);
    });

    it.live(
      'each request reads the one before it from the cache, also once old turns stand before the last five',
      Effect.fnUntraced(
        function* (_) {
          resultWords = 450;
          const session = yield* AgentService.createSession({ skills: [ReadSkill] });
          for (let turn = 1; turn <= TURNS; turn++) {
            yield* runTurn(session, turn, turn === 1 ? `Notes, to be ignored: ${filler(OPENING_WORDS)}\n\n` : '');
          }
          report(`${name}: ${TURNS} turns`);

          // Every result is in the conversation the model was sent, not only returned to the agent's code.
          const history = JSON.stringify(yield* TrajectoryStore.history(session.feed));
          expect(reads.filter(({ text }) => !history.includes(text))).toEqual([]);
          expect(calls.length).toBeGreaterThanOrEqual(TURNS * 2);
          expect(live.cacheFaults(calls)).toEqual([]);
        },
        Effect.provide(layer(agent, service)),
        TestHelpers.provideTestContext,
      ),
      { timeout: 900_000 },
    );

    it.live(
      'a compaction keeps the facts, shortens the next request, and costs the cache once',
      Effect.fnUntraced(
        function* (_) {
          resultWords = 1_000;
          const session = yield* AgentService.createSession({ skills: [ReadSkill] });
          yield* TrajectoryStore.appendMessages(session.feed, CONVERSATION);
          const summaries = Effect.map(TrajectoryStore.read(session.feed), (events) =>
            events.flatMap(({ payload }) => (payload._tag === 'compact' ? [payload.summary] : [])),
          );
          // The calls of the turns before the one that compacts.
          let before: readonly AiUsage.Call[] = [];
          for (let turn = 1; turn <= MAX_TURNS && (yield* summaries).length === 0; turn++) {
            before = [...calls];
            yield* runTurn(session, turn);
          }
          // That turn ended with a request of the agent, which the turns after it go on from.
          const last = calls.length - 1;
          yield* runTurn(session, MAX_TURNS + 1);
          yield* runTurn(session, MAX_TURNS + 2);
          const after = calls.slice(last);
          report(`${name}: compaction`);

          const written = yield* summaries;
          expect(written).toHaveLength(1);
          const summary = summaryText(written[0]);
          log.info('summary', { summary });
          expect(missingFacts(summary)).toEqual([]);

          expect(before.length).toBeGreaterThan(0);
          expect(after.length).toBeGreaterThanOrEqual(5);
          expect(inputOf(after[0])).toBeLessThan(inputOf(before[before.length - 1]));
          expect(live.cacheFaults(before)).toEqual([]);
          expect(live.cacheFaults(after)).toEqual([]);
        },
        Effect.provide(layer(agent, service, SMALL_WINDOW)),
        TestHelpers.provideTestContext,
      ),
      { timeout: 900_000 },
    );
  });
});
