//
// Copyright 2026 DXOS.org
//

import { describe, expect, it } from '@effect/vitest';
import * as LanguageModel from 'effect/ai/LanguageModel';
import type * as Response from 'effect/ai/Response';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Stream from 'effect/Stream';

import { Obj } from '@dxos/echo';
import { TestHelpers } from '@dxos/effect/testing';
import { EntityId } from '@dxos/keys';
import { Message } from '@dxos/types';

import * as AiSummarizer from './AiSummarizer.ts';
import { SummarizationError } from './errors.ts';
import * as Model from './Model.ts';
import { ScriptedLanguageModel } from './testing/index.ts';

EntityId.dangerouslyDisableRandomness();

const SUMMARY = 'The user ordered a laptop stand; the order shipped on the 3rd.';

// Scripting the model keeps the assertion on what `summarize` does with the response — the memoized
// version could only check that a summary block existed.
const TestLanguageModel = ScriptedLanguageModel.layer([{ parts: [ScriptedLanguageModel.text(SUMMARY)] }]);

describe('AiSummarizer', () => {
  it.effect(
    'wraps the model response in an assistant summary message',
    Effect.fnUntraced(
      function* (_) {
        const summary = yield* AiSummarizer.summarize([
          message('user', 'Where is my order for the laptop stand?'),
          message('assistant', 'It shipped on the 3rd.'),
        ]);

        expect(summary.sender.role).toBe('assistant');
        expect(summary.blocks).toHaveLength(1);
        expect(summary.blocks[0]).toMatchObject({ _tag: 'summary', content: SUMMARY });
      },
      Effect.provide(TestLanguageModel),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'reads a conversation longer than the window in parts, each with the summary of those before it',
    Effect.fnUntraced(function* (_) {
      const requests: string[] = [];
      const summary = yield* AiSummarizer.summarize([
        message('user', `FIRST ${'word '.repeat(20_000)}LAST`),
        message('assistant', 'It shipped on the 3rd.'),
      ]).pipe(
        Effect.provideService(Model.CurrentLimits, { contextWindow: 20_000, maxTokens: 2_000 }),
        Effect.provide(
          ScriptedLanguageModel.layer((request) => ({
            parts: [ScriptedLanguageModel.text(`Part ${requests.push(request.text) - 1}.`)],
          })),
        ),
      );

      expect(requests.length).toBeGreaterThan(1);
      for (const request of requests) {
        expect(request.split(' ').length).toBeLessThan(16_000);
      }
      // Nothing is left out where a message is cut to fit; a cut may fall inside a word.
      expect(requests.join(' ').match(/\bword\b/g)?.length).toBeGreaterThan(20_000 - requests.length);
      expect(requests.join(' ')).toContain('LAST');
      expect(requests[1]).toContain('Part 0.');
      expect(requests.at(-1)).toContain('It shipped on the 3rd.');
      expect(summary.blocks[0]).toMatchObject({ content: `Part ${requests.length - 1}.` });
    }, TestHelpers.provideTestContext),
  );

  it.effect(
    'messages with nothing to summarize are a failure, and no model is asked',
    Effect.fnUntraced(
      function* (_) {
        const thought = Message.make({
          sender: { role: 'assistant' },
          blocks: [{ _tag: 'reasoning', reasoningText: 'Hm.' }],
        });
        const error = yield* AiSummarizer.summarize([thought]).pipe(Effect.flip);
        expect(error).toBeInstanceOf(SummarizationError);
      },
      Effect.provide(ScriptedLanguageModel.layer([])),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'a model that writes nothing is a failure, not an empty summary',
    Effect.fnUntraced(
      function* (_) {
        const error = yield* AiSummarizer.summarize([message('user', 'Hello.')]).pipe(Effect.flip);
        expect(error).toBeInstanceOf(SummarizationError);
      },
      Effect.provide(ScriptedLanguageModel.layer([{ parts: [], finishReason: 'length' }])),
      TestHelpers.provideTestContext,
    ),
  );

  const PARTIAL = [
    { type: 'text-start', id: '0' },
    { type: 'text-delta', id: '0', delta: 'Goal: offline dra' },
  ] as const;
  const finish = (reason: Response.FinishReason) =>
    ({ type: 'finish', reason, usage: { inputTokens: { total: 1 }, outputTokens: { total: 1 } } }) as const;

  it.effect.each<{ name: string; end: readonly Response.StreamPartEncoded[] }>([
    { name: 'stops at the output limit', end: [finish('length')] },
    { name: 'is stopped by a content filter', end: [finish('content-filter')] },
    { name: 'ends in an error', end: [finish('error')] },
    { name: 'reports an error in the stream', end: [{ type: 'error', error: 'overloaded' }, finish('stop')] },
    { name: 'has its stream cut off', end: [] },
  ])('a summary whose model $name is a failure, not a shorter summary', ({ end }) =>
    Effect.gen(function* () {
      const error = yield* AiSummarizer.summarize([message('user', 'Hello.')]).pipe(Effect.flip);
      expect(error).toBeInstanceOf(SummarizationError);
    }).pipe(
      Effect.provide(
        Layer.effect(
          LanguageModel.LanguageModel,
          LanguageModel.make({
            generateText: () => Effect.succeed([]),
            streamText: () => Stream.fromIterable([...PARTIAL, ...end]),
          }),
        ),
      ),
    ),
  );
});

const message = (role: 'user' | 'assistant', text: string) =>
  Obj.make(Message.Message, {
    created: new Date(0).toISOString(),
    sender: { role },
    blocks: [{ _tag: 'text', text }],
  });
