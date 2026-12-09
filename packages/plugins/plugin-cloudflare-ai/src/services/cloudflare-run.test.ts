//
// Copyright 2026 DXOS.org
//

import { describe, expect, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import * as Fiber from 'effect/Fiber';
import * as Redacted from 'effect/Redacted';
import * as TestClock from 'effect/testing/TestClock';

import { CloudflareThrottledError, type Transport, runVideoModel } from './cloudflare-run.ts';

/** The answer Cloudflare gives a throttled request: nothing ran, so nothing was charged. */
const THROTTLED = {
  success: false,
  errors: [{ code: 971, message: 'Please wait and consider throttling your request speed' }],
};

const CLIP = { result: { state: 'Completed', result: { video: 'https://example.com/clip.mp4' } } };

/** Answers each run with the next of `answers`, the last one repeated; an `Error` is a lost answer. */
const stub = (answers: readonly unknown[]) => {
  let runs = 0;
  const transport: Transport = async () => {
    const answer = answers[Math.min(runs, answers.length - 1)];
    runs++;
    if (answer instanceof Error) {
      throw answer;
    }
    return new Response(JSON.stringify(answer), { status: answer === THROTTLED ? 429 : 200 });
  };
  return { transport, runs: () => runs };
};

const run = (transport: Transport) =>
  runVideoModel({
    accountId: 'acc-1',
    token: Redacted.make('cf-token'),
    model: 'pruna/p-video',
    input: { prompt: 'a paper boat', duration: 3 },
    transport,
  });

/** Runs `effect` with the clock moved past every backoff. */
const pastBackoff = <A, E>(effect: Effect.Effect<A, E>) =>
  Effect.gen(function* () {
    const fiber = yield* Effect.forkChild(effect);
    yield* TestClock.adjust('1 minute');
    return yield* Fiber.join(fiber);
  });

describe('runVideoModel', () => {
  it.effect('retries a run Cloudflare throttled, with backoff, until it runs', () =>
    Effect.gen(function* () {
      const { transport, runs } = stub([THROTTLED, THROTTLED, CLIP]);
      expect(yield* pastBackoff(run(transport))).toEqual('https://example.com/clip.mp4');
      expect(runs()).toEqual(3);
    }),
  );

  it.effect('gives up on a run that stays throttled after three retries', () =>
    Effect.gen(function* () {
      const { transport, runs } = stub([THROTTLED]);
      const error = yield* pastBackoff(run(transport)).pipe(Effect.flip);
      expect(error).toBeInstanceOf(CloudflareThrottledError);
      expect(runs()).toEqual(4);
    }),
  );

  it.effect('never retries a run whose answer was lost, since it may have run and been charged', () =>
    Effect.gen(function* () {
      const { transport, runs } = stub([new Error('connection reset'), CLIP]);
      const error = yield* pastBackoff(run(transport)).pipe(Effect.flip);
      expect(error).not.toBeInstanceOf(CloudflareThrottledError);
      expect(runs()).toEqual(1);
    }),
  );

  it.effect('never retries a refusal other than a throttle', () =>
    Effect.gen(function* () {
      const { transport, runs } = stub([
        { success: false, errors: [{ code: 2021, message: 'Insufficient unified billing credits.' }] },
        CLIP,
      ]);
      const error = yield* pastBackoff(run(transport)).pipe(Effect.flip);
      expect(error.message).toContain('Insufficient unified billing credits.');
      expect(runs()).toEqual(1);
    }),
  );
});
