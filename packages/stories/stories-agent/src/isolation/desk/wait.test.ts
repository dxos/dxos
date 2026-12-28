//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Fiber from 'effect/Fiber';
import * as TestClock from 'effect/testing/TestClock';
import { describe, test } from 'vitest';

import * as EffectEx from '@dxos/effect/EffectEx';

import { until } from './wait.ts';

describe('until', () => {
  test('returns the first value read', async ({ expect }) => {
    let reads = 0;
    const read = Effect.sync(() => (++reads === 3 ? 'here' : undefined));
    expect(await EffectEx.runPromise(until('missing', read))).toBe('here');
  });

  test('fails when a read never returns', async ({ expect }) => {
    const failure = Effect.gen(function* () {
      const fiber = yield* Effect.forkChild(Effect.flip(until('missing', Effect.never)));
      yield* TestClock.adjust(30_000);
      return yield* Fiber.join(fiber);
    }).pipe(Effect.provide(TestClock.layer()));
    expect((await EffectEx.runPromise(failure)).message).toBe('missing');
  });
});
