//
// Copyright 2026 DXOS.org
//

import * as Clock from 'effect/Clock';
import * as Effect from 'effect/Effect';
import * as Fiber from 'effect/Fiber';
import * as TestClock from 'effect/testing/TestClock';
import { describe, expect, test } from 'vitest';

import { Filter, Query } from '@dxos/echo';
import { SourceAdapter } from '@dxos/echo-orm';
import { crmMount } from '@dxos/echo-orm/testing';
import * as EffectEx from '@dxos/effect/EffectEx';
import { Organization } from '@dxos/types';

import { withLatency } from './latency.ts';

const request: SourceAdapter.SourceQuery = {
  mount: crmMount,
  query: Query.select(Filter.type(Organization.Organization)).ast,
  limit: 1,
  resolveId: () => undefined,
};

const answer: SourceAdapter.SourceAnswer = {
  mapping: crmMount.types[0],
  rows: [],
  objects: [],
  positions: [],
  order: [],
  state: { mount: 'crm', state: 'ok', truncated: false, scan: false, sourceOrder: false, sqlMs: 0 },
};

const makeAdapter = (query: SourceAdapter.SourceAdapter['query']): SourceAdapter.SourceAdapter => ({
  introspect: () => Effect.succeed({ tables: [] }),
  query,
  mutate: () => Effect.succeed([{ state: 'ok' }]),
  limits: () => ({ maxParams: 1, maxStatementBytes: 1, maxRowBytes: 1 }),
});

const answering = makeAdapter(() => Effect.succeed(answer));

/** The virtual time an effect takes, run against a clock that moves only when nothing else can. */
const timed = <A, E>(effect: Effect.Effect<A, E>) =>
  Effect.gen(function* () {
    const start = yield* Clock.currentTimeMillis;
    const fiber = yield* Effect.forkChild(
      Effect.andThen(effect, Clock.currentTimeMillis.pipe(Effect.map((now) => now - start))),
    );
    yield* TestClock.adjust(10_000);
    return yield* Fiber.join(fiber);
  });

const run = <A, E>(effect: Effect.Effect<A, E>) => EffectEx.runPromise(effect.pipe(Effect.provide(TestClock.layer())));

describe('withLatency', () => {
  test('delays each query and mutation by the latency, give or take a quarter', () =>
    run(
      Effect.gen(function* () {
        const adapter = withLatency(answering, 1_000);
        const delays = yield* Effect.forEach(Array.from({ length: 20 }), () => timed(adapter.query(request)));
        expect(delays[0]).toBe(1_000);
        expect(Math.min(...delays)).toBeGreaterThanOrEqual(750);
        expect(Math.max(...delays)).toBeLessThanOrEqual(1_250);
        expect(new Set(delays).size).toBeGreaterThan(10);
        expect(yield* timed(adapter.mutate(crmMount, []))).toBeGreaterThanOrEqual(750);
      }),
    ));

  test('repeats the same delays in each run', () =>
    run(
      Effect.gen(function* () {
        const [first, second] = [withLatency(answering, 1_000), withLatency(answering, 1_000)];
        for (let count = 0; count < 5; count++) {
          expect(yield* timed(first.query(request))).toBe(yield* timed(second.query(request)));
        }
      }),
    ));

  test('sources asked at once wait at the same time', () =>
    run(
      Effect.gen(function* () {
        const adapters = [withLatency(answering, 1_000), withLatency(answering, 1_000)];
        const delay = yield* timed(
          Effect.forEach(adapters, (adapter) => adapter.query(request), { concurrency: 'unbounded' }),
        );
        expect(delay).toBe(1_000);
      }),
    ));

  test('is the adapter itself when there is no latency', () => {
    expect(withLatency(answering, 0)).toBe(answering);
  });

  test('passes errors through, after the delay', () =>
    run(
      Effect.gen(function* () {
        const error = new SourceAdapter.SourceError({ mount: 'crm', message: 'gone' });
        const adapter = withLatency(
          makeAdapter(() => Effect.fail(error)),
          1_000,
        );
        const fiber = yield* Effect.forkChild(Effect.flip(adapter.query(request)));
        yield* TestClock.adjust(999);
        expect(fiber.pollUnsafe()).toBeUndefined();
        yield* TestClock.adjust(1);
        expect(yield* Fiber.join(fiber)).toBe(error);
      }),
    ));
});
