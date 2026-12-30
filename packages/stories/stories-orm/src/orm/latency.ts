//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import { type SourceAdapter } from '@dxos/echo-orm';

/** How far a delay strays from the latency, as a share of it. */
const JITTER = 0.25;

/** Steps of this size spread evenly over the unit interval, so the jitter varies yet each run repeats it. */
const STEP = (Math.sqrt(5) - 1) / 2;

/**
 * Delays every request to a source by about `latency` milliseconds, as a network between it and the endpoint would.
 * With no latency the adapter is returned as it is.
 */
export const withLatency = (adapter: SourceAdapter.SourceAdapter, latency: number): SourceAdapter.SourceAdapter => {
  if (latency <= 0) {
    return adapter;
  }

  let requests = 0;
  const delay = <A, E>(request: Effect.Effect<A, E>): Effect.Effect<A, E> =>
    Effect.suspend(() => {
      // The first request takes the latency itself.
      const offset = ((0.5 + STEP * requests++) % 1) * 2 - 1;
      return Effect.andThen(Effect.sleep(Math.round(latency * (1 + JITTER * offset))), request);
    });

  return {
    introspect: () => adapter.introspect(),
    query: (request) => delay(adapter.query(request)),
    mutate: (mount, mutations) => delay(adapter.mutate(mount, mutations)),
    limits: () => adapter.limits(),
    ...(adapter.joinless !== undefined && { joinless: adapter.joinless }),
  };
};

/** Each of `adapters` behind the same latency. */
export const withLatencies = (
  adapters: Readonly<Record<string, SourceAdapter.SourceAdapter>>,
  latency: number,
): Record<string, SourceAdapter.SourceAdapter> =>
  Object.fromEntries(Object.entries(adapters).map(([source, adapter]) => [source, withLatency(adapter, latency)]));
