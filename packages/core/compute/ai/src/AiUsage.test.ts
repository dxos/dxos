//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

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
});
