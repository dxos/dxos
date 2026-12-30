//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as LanguageModel from 'effect/ai/LanguageModel';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Stream from 'effect/Stream';
import { test } from 'vitest';

import * as AiService from './AiService.ts';
import * as AiUsage from './AiUsage.ts';
import * as Model from './Model.ts';

const TOKENS = { inputTokens: 470_000, outputTokens: 0 };

describe('AiUsage', () => {
  test('tokens read from the cache are priced at the cache rate, and unreported ones at the full rate', ({
    expect,
  }) => {
    const pricing = AiUsage.pricingOf(Model.gemini4Carbon.id);
    if (!pricing) {
      throw new Error('Gemini 4 Carbon has no price.');
    }
    expect(AiUsage.cost(TOKENS, pricing)).toBeCloseTo(1.88, 6);
    expect(AiUsage.cost({ ...TOKENS, cacheReadTokens: 0 }, pricing)).toBeCloseTo(1.88, 6);
    // `inputTokens` leaves out what the cache served.
    expect(AiUsage.cost({ inputTokens: 0, outputTokens: 0, cacheReadTokens: 470_000 }, pricing)).toBeCloseTo(0.094, 6);
  });

  test('a cache count stays absent until some call reports one', ({ expect }) => {
    const unreported = AiUsage.addTokens(TOKENS, TOKENS);
    expect(unreported).toEqual({ inputTokens: 940_000, outputTokens: 0 });
    expect(AiUsage.addTokens(unreported, { ...TOKENS, cacheReadTokens: 0 }).cacheReadTokens).toBe(0);
    expect(AiUsage.addTokens({ ...TOKENS, cacheReadTokens: 5 }, TOKENS).cacheReadTokens).toBe(5);
  });

  it.effect.each([
    { said: 'nothing', cache: {}, recorded: {} },
    { said: 'zero', cache: { cacheRead: 0, cacheWrite: 0 }, recorded: { cacheReadTokens: 0, cacheWriteTokens: 0 } },
    {
      said: '80 of 100',
      cache: { cacheRead: 80, cacheWrite: 5 },
      recorded: { cacheReadTokens: 80, cacheWriteTokens: 5 },
    },
  ])('a call whose provider said $said about its cache is recorded as that', ({ cache, recorded }, { expect }) =>
    Effect.gen(function* () {
      const calls: AiUsage.Call[] = [];
      const model = Layer.effect(
        LanguageModel.LanguageModel,
        LanguageModel.make({
          generateText: () =>
            Effect.succeed([
              {
                type: 'finish',
                reason: 'stop',
                usage: { inputTokens: { total: 100, ...cache }, outputTokens: { total: 1 } },
              },
            ]),
          streamText: () => Stream.empty,
        }),
      );
      const service = AiUsage.instrument(AiService.make({ languageModel: () => model }), (call) => calls.push(call));
      yield* LanguageModel.generateText({ prompt: 'Hello.' }).pipe(
        Effect.provide(service.languageModel(Model.claudeSonnet5.id)),
      );
      expect(calls).toHaveLength(1);
      const { cacheReadTokens, cacheWriteTokens } = calls[0];
      expect({ cacheReadTokens, cacheWriteTokens }).toEqual({
        cacheReadTokens: undefined,
        cacheWriteTokens: undefined,
        ...recorded,
      });
    }),
  );
});
