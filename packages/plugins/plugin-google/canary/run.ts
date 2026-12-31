//
// Copyright 2026 DXOS.org
//

import * as Duration from 'effect/Duration';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as Fiber from 'effect/Fiber';
import * as Layer from 'effect/Layer';
import * as Option from 'effect/Option';
import * as Result from 'effect/Result';
import * as Scope from 'effect/Scope';

import { log } from '@dxos/log';

/** What `runThenRelease` produced. */
export type Released<A, E> = {
  readonly result: Result.Result<A, E>;
  /** Set when the layer was still tearing down after the teardown wait; the teardown is left running. */
  readonly teardownHung?: string;
};

/**
 * Runs `work` on `layer` and returns its result once the layer is torn down or `teardownTimeout` has passed, whichever
 * comes first. A layer's release runs uninterruptibly, so no timeout around `Effect.provide` can bound it: a client
 * that never finishes closing would otherwise hold back the run's report until the test runner kills the run.
 */
export const runThenRelease = <A, E, ROut, LE>(
  work: Effect.Effect<A, E, ROut>,
  layer: Layer.Layer<ROut, LE>,
  teardownTimeout: Duration.Duration,
): Effect.Effect<Released<A, E | LE>> =>
  Effect.gen(function* () {
    const scope = yield* Scope.make();
    const result = yield* Layer.buildWithScope(layer, scope).pipe(
      Effect.flatMap((context) => Effect.provide(work, context)),
      Effect.result,
    );
    log.info('run finished; closing the client', { ok: Result.isSuccess(result) });
    const closing = yield* Effect.forkDetach(Scope.close(scope, Exit.void));
    const closed = yield* Fiber.await(closing).pipe(Effect.timeoutOption(teardownTimeout));
    log.info(Option.isSome(closed) ? 'client closed' : 'client still closing; reporting without it');
    return Option.isSome(closed)
      ? { result }
      : { result, teardownHung: `the client did not shut down within ${Duration.format(teardownTimeout)}` };
  });
