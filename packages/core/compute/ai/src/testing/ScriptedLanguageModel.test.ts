//
// Copyright 2026 DXOS.org
//

import { describe, it, test } from '@effect/vitest';
import * as LanguageModel from 'effect/ai/LanguageModel';
import * as Effect from 'effect/Effect';
import * as Fiber from 'effect/Fiber';
import * as Layer from 'effect/Layer';
import * as Stream from 'effect/Stream';
import * as TestClock from 'effect/testing/TestClock';

import { getWorkMarks, resetWorkMarks } from '@dxos/util';

import * as AiModelResolver from '../AiModelResolver.ts';
import * as AiService from '../AiService.ts';
import * as AiTelemetry from '../AiTelemetry.ts';
import { AiModelNotAvailableError } from '../errors.ts';
import * as ScriptedLanguageModel from './ScriptedLanguageModel.ts';

const { text, reasoning, toolCall, providerToolCall, promptIncludes, layer, modelId, resolver, __testing } =
  ScriptedLanguageModel;

describe('ScriptedLanguageModel', () => {
  describe('encoders', () => {
    test('encodes a text turn as streamed deltas ending in stop', ({ expect }) => {
      const parts = __testing.encodeStreamTurn([text('Hello')], 0, 'stop');
      expect(parts.map((part) => part.type)).toEqual([
        'response-metadata',
        'text-start',
        'text-delta',
        'text-end',
        'finish',
      ]);
      expect(parts.find((part) => part.type === 'text-delta')).toMatchObject({ delta: 'Hello' });
      expect(parts.find((part) => part.type === 'finish')).toMatchObject({ reason: 'stop' });
    });

    test('encodes reasoning as provider-native reasoning parts', ({ expect }) => {
      const streamed = __testing.encodeStreamTurn([reasoning('Thinking'), text('Done')], 0, 'stop');
      expect(streamed.map((part) => part.type)).toEqual([
        'response-metadata',
        'reasoning-start',
        'reasoning-delta',
        'reasoning-end',
        'text-start',
        'text-delta',
        'text-end',
        'finish',
      ]);
      expect(__testing.encodeTurn([reasoning('Thinking')], 0, 'stop')).toContainEqual({
        type: 'reasoning',
        text: 'Thinking',
      });
    });

    test('encodes a provider-executed tool call with its result, which does not finish the turn on tool-calls', ({
      expect,
    }) => {
      const results = [{ type: 'web_search_result', title: 'DXOS', url: 'https://dxos.example/' }];
      const scripted = [providerToolCall('Search', { query: 'dxos' }, results), text('Found it.')];
      const parts = __testing.encodeStreamTurn(scripted, 2, __testing.finishReasonFor(scripted));
      expect(parts.map((part) => part.type)).toEqual([
        'response-metadata',
        'tool-params-start',
        'tool-params-delta',
        'tool-params-end',
        'tool-call',
        'tool-result',
        'text-start',
        'text-delta',
        'text-end',
        'finish',
      ]);
      expect(parts.find((part) => part.type === 'tool-params-start')).toMatchObject({
        name: 'Search',
        id: 'srvtoolu_2_0',
        providerExecuted: true,
      });
      expect(parts.find((part) => part.type === 'tool-result')).toEqual({
        type: 'tool-result',
        id: 'srvtoolu_2_0',
        name: 'Search',
        isFailure: false,
        result: results,
        providerExecuted: true,
      });
      expect(parts.find((part) => part.type === 'finish')).toMatchObject({ reason: 'stop' });
      expect(
        __testing
          .encodeTurn(scripted, 2, 'stop')
          .filter((part) => part.type === 'tool-call' || part.type === 'tool-result')
          .map((part) => [part.type, part.providerExecuted]),
      ).toEqual([
        ['tool-call', true],
        ['tool-result', true],
      ]);
    });

    test('encodes a tool call turn with JSON-serialized input and deterministic id', ({ expect }) => {
      const parts = __testing.encodeStreamTurn([toolCall('Calculator', { input: '2 + 2' })], 1, 'tool-calls');
      expect(parts.map((part) => part.type)).toEqual([
        'response-metadata',
        'tool-params-start',
        'tool-params-delta',
        'tool-params-end',
        'finish',
      ]);
      expect(parts.find((part) => part.type === 'tool-params-start')).toMatchObject({
        name: 'Calculator',
        id: 'toolu_1_0',
      });
      expect(parts.find((part) => part.type === 'tool-params-delta')).toMatchObject({
        delta: JSON.stringify({ input: '2 + 2' }),
      });
    });

    // The default nesting models Anthropic's wire shape, which is why no scripted test could
    // reproduce the OpenAI-dialect crash until this option existed.
    test('defers every tool-params-end to the end of the turn when asked', ({ expect }) => {
      const parts = __testing.encodeStreamTurn(
        [toolCall('alpha', { x: 1 }), toolCall('beta', { y: 2 })],
        0,
        'tool-calls',
        { deferToolEnds: true },
      );
      expect(parts.map((part) => [part.type, (part as { id?: string }).id])).toEqual([
        ['response-metadata', 'msg_0'],
        ['tool-params-start', 'toolu_0_0'],
        ['tool-params-delta', 'toolu_0_0'],
        ['tool-params-start', 'toolu_0_1'],
        ['tool-params-delta', 'toolu_0_1'],
        ['tool-params-end', 'toolu_0_0'],
        ['tool-params-end', 'toolu_0_1'],
        ['finish', undefined],
      ]);
    });

    test('encodes an aggregated (non-streamed) tool call', ({ expect }) => {
      const parts = __testing.encodeTurn([toolCall('Calculator', { input: '2 + 2' }, 'call-1')], 0, 'tool-calls');
      expect(parts.map((part) => part.type)).toEqual(['response-metadata', 'tool-call', 'finish']);
      expect(parts.find((part) => part.type === 'tool-call')).toMatchObject({
        id: 'call-1',
        name: 'Calculator',
        params: { input: '2 + 2' },
      });
    });

    test('infers the finish reason from the parts', ({ expect }) => {
      expect(__testing.finishReasonFor([text('hi')])).toEqual('stop');
      expect(__testing.finishReasonFor([toolCall('t', {})])).toEqual('tool-calls');
    });
  });

  it.effect(
    'replays turns sequentially and fails once exhausted',
    Effect.fnUntraced(
      function* ({ expect }) {
        const first = yield* LanguageModel.generateText({ prompt: 'ignored' });
        expect(first.text).toEqual('one');

        const second = yield* LanguageModel.generateText({ prompt: 'ignored' });
        expect(second.text).toEqual('two');

        const exit = yield* LanguageModel.generateText({ prompt: 'ignored' }).pipe(Effect.exit);
        expect(exit._tag).toEqual('Failure');
      },
      Effect.provide(layer([{ parts: [text('one')] }, { parts: [text('two')] }])),
    ),
  );

  it.effect(
    'computes each turn from the request with a generator script',
    Effect.fnUntraced(
      function* ({ expect }) {
        expect((yield* LanguageModel.generateText({ prompt: 'alpha' })).text).toEqual('0:alpha');
        expect((yield* LanguageModel.generateText({ prompt: 'beta' })).text).toEqual('1:beta');
      },
      Effect.provide(layer((request, index) => ({ parts: [text(`${index}:${request.text}`)] }))),
    ),
  );

  it.effect(
    'brackets every call with request and response marks',
    Effect.fnUntraced(
      function* ({ expect }) {
        resetWorkMarks();
        yield* LanguageModel.generateText({ prompt: 'first' });
        const stream = LanguageModel.streamText({ prompt: 'second' });
        // A stream marks when it runs, not when it is built.
        expect(getWorkMarks()).toHaveLength(2);
        yield* Stream.runDrain(stream);
        expect(getWorkMarks().map(({ name }) => name)).toEqual([
          AiTelemetry.REQUEST_MARKS.request,
          AiTelemetry.REQUEST_MARKS.response,
          AiTelemetry.REQUEST_MARKS.request,
          AiTelemetry.REQUEST_MARKS.response,
        ]);
      },
      Effect.provide(layer([{ parts: [text('one')] }, { parts: [text('two')] }])),
    ),
  );

  it.effect(
    'marks no response for a call that fails',
    Effect.fnUntraced(
      function* ({ expect }) {
        resetWorkMarks();
        const failed = yield* LanguageModel.generateText({ prompt: 'one' }).pipe(Effect.exit);
        const streamed = yield* Stream.runDrain(LanguageModel.streamText({ prompt: 'two' })).pipe(Effect.exit);
        expect([failed._tag, streamed._tag]).toEqual(['Failure', 'Failure']);
        expect(getWorkMarks().map(({ name }) => name)).toEqual([
          AiTelemetry.REQUEST_MARKS.request,
          AiTelemetry.REQUEST_MARKS.request,
        ]);
      },
      // An empty script fails every call as exhausted.
      Effect.provide(layer([])),
    ),
  );

  it.effect(
    'a paced text arrives in pieces, one each interval',
    Effect.fnUntraced(
      function* ({ expect }) {
        const received: string[] = [];
        const run = yield* LanguageModel.streamText({ prompt: 'write' }).pipe(
          Stream.runForEach((part) =>
            Effect.sync(() => {
              if (part.type === 'text-delta') {
                received.push(part.delta);
              }
            }),
          ),
          Effect.forkChild({ startImmediately: true }),
        );
        yield* TestClock.adjust('1 second');
        expect(received).toEqual(['abc']);
        yield* TestClock.adjust('2 seconds');
        yield* Fiber.join(run);
        expect(received).toEqual(['abc', 'def', 'g']);
      },
      Effect.provide(layer([{ parts: [text('abcdefg')], pace: { chars: 3, every: '1 second' } }])),
    ),
  );

  describe('routed scripts', () => {
    const routedLayer = () =>
      layer([
        {
          name: 'supervisor',
          match: promptIncludes('You are the supervisor'),
          turns: [{ parts: [text('sup-1')] }, { parts: [text('sup-2')] }],
        },
        {
          name: 'sub-agent',
          match: promptIncludes('Complete the following task'),
          turns: [{ parts: [text('sub-1')] }],
        },
      ]);

    it.effect(
      'dispatches each call to the first matching route with an independent cursor',
      Effect.fnUntraced(function* ({ expect }) {
        const supervisor = { prompt: [{ role: 'system' as const, content: 'You are the supervisor.' }] };
        const subAgent = { prompt: 'Complete the following task: compute.' };

        expect((yield* LanguageModel.generateText(supervisor)).text).toEqual('sup-1');
        expect((yield* LanguageModel.generateText(subAgent)).text).toEqual('sub-1');
        // The sub-agent call did not advance the supervisor cursor.
        expect((yield* LanguageModel.generateText(supervisor)).text).toEqual('sup-2');
      }, Effect.provide(routedLayer())),
    );

    it.effect(
      'fails loudly on an unmatched request and on per-route exhaustion',
      Effect.fnUntraced(function* ({ expect }) {
        const unmatched = yield* LanguageModel.generateText({ prompt: 'no route matches this' }).pipe(Effect.flip);
        expect(unmatched.message).toContain('No scripted route matched');

        const subAgent = { prompt: 'Complete the following task: compute.' };
        expect((yield* LanguageModel.generateText(subAgent)).text).toEqual('sub-1');
        const exhausted = yield* LanguageModel.generateText(subAgent).pipe(Effect.flip);
        expect(exhausted.message).toContain('route sub-agent');
      }, Effect.provide(routedLayer())),
    );

    it.effect(
      'matches against user message text, not only the system prompt',
      Effect.fnUntraced(function* ({ expect }) {
        const response = yield* LanguageModel.generateText({
          prompt: [
            { role: 'system' as const, content: 'Generic system prompt.' },
            { role: 'user' as const, content: [{ type: 'text' as const, text: 'Complete the following task.' }] },
          ],
        });
        expect(response.text).toEqual('sub-1');
      }, Effect.provide(routedLayer())),
    );
  });

  describe('resolver', () => {
    const service = AiModelResolver.buildAiService.pipe(
      Layer.provide(resolver({ hello: [{ parts: [text('Hello from a script.')] }] })),
    );

    it.effect(
      'serves a script as a model of its own and leaves every other model to the resolvers below',
      Effect.fnUntraced(function* ({ expect }) {
        const ai = yield* AiService.AiService;
        const reply = yield* LanguageModel.generateText({ prompt: 'Hi' }).pipe(
          Effect.provide(ai.languageModel(modelId('hello'))),
        );
        expect(reply.text).toEqual('Hello from a script.');

        const other = yield* LanguageModel.generateText({ prompt: 'Hi' }).pipe(
          Effect.provide(ai.languageModel(modelId('unknown'))),
          Effect.flip,
        );
        expect(other).toBeInstanceOf(AiModelNotAvailableError);
      }, Effect.provide(service)),
    );
  });
});
