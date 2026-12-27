//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as LanguageModel from 'effect/ai/LanguageModel';
import * as Tool from 'effect/ai/Tool';
import * as Toolkit from 'effect/ai/Toolkit';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Schema from 'effect/Schema';
import * as Stream from 'effect/Stream';
import { expect } from 'vitest';

import { AgentService } from '@dxos/agent-runtime';
import { AssistantTestLayer } from '@dxos/agent-runtime/testing';
import { AiModelResolver, AiParser, AiPreprocessor, AiService, AiUsage, Model } from '@dxos/ai';
import { EdgeResolver } from '@dxos/ai/protocol';
import { ChatCompletionsAdapter, GeminiResolver } from '@dxos/ai/resolvers';
import { AiRequest } from '@dxos/assistant';
import { EdgeAiHttpClient, EdgeHttpClient, createEphemeralEdgeIdentity } from '@dxos/edge-client';
import { TestHelpers } from '@dxos/effect/testing';
import { DXN } from '@dxos/keys';
import { log } from '@dxos/log';
import { type ContentBlock, Message } from '@dxos/types';

import { makeCodeModeTurnProducer } from './producer.ts';

//
// Proves against Google itself that prompt caching works for the model Composer's coding agent uses.
//
//   DX_RUN_MANUAL_TESTS=1 moon run agent-code-mode:test -- src/prompt-cache.manual.test.ts
//
// Off by default: the model resolver's test spends about $0.33 of the platform's money (22 requests), the two agent tests
// an estimated $0.10 each, and each run creates one throwaway identity on EDGE preview, from a key made in the test
// process and never stored. `-- -t 'model resolver'` runs the first alone. DX_EDGE_URL points it at another EDGE; the app's
// path passes only against one that reports Gemini's cached tokens (dxos/edge, ai-service SPEC.mdl D-15).
//

const EDGE_URL = process.env.DX_EDGE_URL ?? 'https://preview.dxos.network';

const MODEL = Model.gemini4Carbon.id;

/**
 * The least share of input the later requests of a conversation read from the cache, taken together. Google recomputes
 * the last 2,050 tokens of every request, so with the 5-17k prompts here a working cache serves 62-83%. A broken prefix
 * serves at most the system prompt, or nothing. Requests are judged together because caching is best effort: Google may
 * drop one entry, and one miss in the five or more requests still leaves the share above this.
 */
const MIN_CACHED_SHARE = 0.45;

/** One signed EDGE client for the whole file, so that a run creates one identity. */
let edgeClient: Promise<EdgeHttpClient> | undefined;
const getEdgeClient = () =>
  (edgeClient ??= createEphemeralEdgeIdentity().then((identity) => {
    const client = new EdgeHttpClient(EDGE_URL);
    client.setIdentity(identity);
    return client;
  }));

const edgeHttpClient = (service: 'protocol' | 'vertex') =>
  Layer.unwrap(
    Effect.promise(getEdgeClient).pipe(Effect.map((client) => EdgeAiHttpClient.layer(() => client, { service }))),
  );

/** Gemini over EDGE's raw Vertex route, which answers with Google's own usage, whatever EDGE's mapping makes of it. */
const googleUsage = AiModelResolver.buildAiService.pipe(
  Layer.provide(GeminiResolver.make()),
  Layer.provide(
    ChatCompletionsAdapter.clientLayer({
      baseUrl: 'http://edge.internal',
      apiFormat: 'openai',
      provider: 'vertex',
      streamUsage: true,
    }),
  ),
  Layer.provide(edgeHttpClient('vertex')),
);

/** The service Composer uses: EDGE's AI protocol. */
const appService = AiModelResolver.buildAiService.pipe(
  Layer.provide(EdgeResolver.make()),
  Layer.provide(edgeHttpClient('protocol')),
);

/** `service` with every call's usage kept in `calls`. */
const recorded = (service: Layer.Layer<AiService.AiService>, calls: AiUsage.Call[]) =>
  Layer.effect(
    AiService.AiService,
    Effect.map(AiService.AiService, (upstream) => AiUsage.instrument(upstream, (call) => calls.push(call))),
  ).pipe(Layer.provide(service));

/** Text no other run has sent, so that a hit can only come from this conversation. */
const filler = (words: number): string =>
  Array.from({ length: words }, () => Math.random().toString(36).slice(2, 6)).join(' ');

const inputOf = ({ inputTokens, cacheReadTokens = 0 }: AiUsage.Call): number => inputTokens + cacheReadTokens;

/** Prints each request and the total, and answers the share of the input that was read from the cache. */
const reportShare = (name: string, calls: readonly AiUsage.Call[]): number => {
  const pricing = AiUsage.pricingOf(MODEL);
  for (const [index, call] of calls.entries()) {
    log.info(name, {
      request: index + 1,
      input: inputOf(call),
      cached: call.cacheReadTokens ?? 'not reported',
      usd: pricing && AiUsage.cost(call, pricing).toFixed(4),
    });
  }
  const share =
    calls.reduce((sum, call) => sum + (call.cacheReadTokens ?? 0), 0) /
    calls.reduce((sum, call) => sum + inputOf(call), 0);
  const usd = pricing && calls.reduce((sum, call) => sum + AiUsage.cost(call, pricing), 0).toFixed(4);
  log.info(`${name}: total`, { cachedShare: share.toFixed(3), usd });
  return share;
};

/** A turn is one call and one answer; a model that does more is stopped before it spends more. */
const MAX_STEPS = 3;

const message = (role: 'user' | 'assistant' | 'tool', blocks: ContentBlock.Any[]): Message.Message =>
  Message.make({ sender: { role }, blocks });

const ReadToolkit = Toolkit.make(
  Tool.make('read', {
    description: 'Reads a file.',
    parameters: Schema.Struct({ path: Schema.String }),
    success: Schema.String,
  }),
);

describe('prompt caching, live', { tags: ['manual'] }, () => {
  it.live(
    'the model resolver: a tool loop is served mostly from the cache, more so with old turns compacted in batches',
    Effect.fnUntraced(function* (_) {
      const calls: AiUsage.Call[] = [];
      const system = `For each request call read exactly once, then answer with the single word ok. Reference: ${filler(1_600)}`;

      /** Runs one turn on `history` and answers with the history after it, as the app stores and resends it. */
      const runTurn = Effect.fnUntraced(function* (
        history: readonly Message.Message[],
        index: number,
        turnWindow: AiPreprocessor.TurnWindow,
      ) {
        const messages = [...history, message('user', [{ _tag: 'text', text: `Read src/${index}.ts.` }])];
        for (let step = 1; step <= MAX_STEPS; step++) {
          const prompt = yield* AiPreprocessor.preprocessPrompt(messages, { system, turnWindow });
          const blocks = yield* LanguageModel.streamText({
            prompt,
            toolkit: ReadToolkit,
            disableToolCallResolution: true,
          }).pipe(AiParser.parseResponse(), Stream.runCollect);
          messages.push(message('assistant', Array.from(blocks)));
          const toolCalls = blocks.filter((block) => block._tag === 'toolCall');
          if (toolCalls.length === 0) {
            return messages;
          }
          messages.push(
            message(
              'tool',
              toolCalls.map(({ toolCallId, name }) => ({
                _tag: 'toolResult' as const,
                toolCallId,
                name,
                result: JSON.stringify(filler(450)),
                providerExecuted: false,
              })),
            ),
          );
        }
        return yield* Effect.die(new Error(`Turn ${index} did not end in ${MAX_STEPS} steps.`));
      });

      /** Runs turns `from` to `to` and answers with the history after them and the calls they made. */
      const runTurns = Effect.fnUntraced(function* (
        history: readonly Message.Message[],
        from: number,
        to: number,
        turnWindow: AiPreprocessor.TurnWindow,
      ) {
        const start = calls.length;
        for (let index = from; index <= to; index++) {
          history = yield* runTurn(history, index, turnWindow);
        }
        return { history, calls: calls.slice(start) };
      });

      yield* Effect.gen(function* () {
        const { full } = AiRequest.TURN_WINDOW;
        // Both windows send the same requests until a turn leaves them, so those are paid for once.
        const opening = yield* runTurns([], 1, full, AiRequest.TURN_WINDOW);
        const batched = yield* runTurns(opening.history, full + 1, full + 3, AiRequest.TURN_WINDOW);
        const sliding = yield* runTurns(opening.history, full + 1, full + 3, { full, batch: 1 });

        expect(reportShare('opening turns', opening.calls.slice(1))).toBeGreaterThan(MIN_CACHED_SHARE);
        expect(reportShare('later turns, compacted in batches', batched.calls)).toBeGreaterThan(MIN_CACHED_SHARE);
        // For comparison only: how much one turn out of the window at every prompt costs.
        reportShare('later turns, compacted one at a time', sliding.calls);
      }).pipe(
        Effect.provide(
          Layer.merge(
            AiService.languageModel(DXN.getName(MODEL), { thinking: false }).pipe(
              Layer.provide(recorded(googleUsage, calls)),
            ),
            ReadToolkit.toLayer({ read: () => Effect.succeed('') }),
          ),
        ),
      );
    }),
    { timeout: 900_000 },
  );

  describe.each([
    { name: "Google's own usage", service: googleUsage },
    { name: "the app's path", service: appService },
  ])('a code-mode agent, by $name', ({ name, service }) => {
    const calls: AiUsage.Call[] = [];
    it.live(
      'is served mostly from the cache, within a turn and across turns',
      Effect.fnUntraced(
        function* (_) {
          const session = yield* AgentService.createSession();
          yield* session.submitPrompt(
            "Run exactly two programs, one after the other. First: print('x'.repeat(100)). Second: print(1 + 1). " +
              'Then answer with the single word ok.',
          );
          yield* session.waitForCompletion();
          yield* session.submitPrompt('Run one program: print(2 + 2). Then answer with the single word ok.');
          yield* session.waitForCompletion();

          expect(calls.length).toBeGreaterThanOrEqual(5);
          expect(
            // The first request has nothing to read from.
            reportShare(name, calls.slice(1)),
          ).toBeGreaterThan(MIN_CACHED_SHARE);
        },
        Effect.provide(
          AssistantTestLayer({
            model: MODEL,
            agent: { makeTurnProducer: makeCodeModeTurnProducer() },
            aiService: recorded(service, calls),
          }),
        ),
        TestHelpers.provideTestContext,
      ),
      { timeout: 600_000 },
    );
  });
});
