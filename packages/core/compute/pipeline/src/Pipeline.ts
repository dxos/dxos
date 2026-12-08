//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Effect from 'effect/Effect';
import * as Function from 'effect/Function';
import * as Stream from 'effect/Stream';

import { log } from '@dxos/log';

import * as Stage from './Stage.ts';

/**
 * Terminal commit for a pipeline: applies a stage's output value. Keeps stages pure — they emit
 * typed `Out` descriptions and the sink performs the side effect (in-memory capture in tests, a
 * database write in production).
 */
export type Sink<Out, E = never, R = never> = (out: Out) => Effect.Effect<void, E, R>;

/** The id the sink reports under in the trace, after the pipeline's stages. */
export const SINK = 'sink';

export type RunOptions<Out, E = never, R = never> = {
  /** Terminal commit for the final stage output; a pipeline whose stages do their own writes leaves it out. */
  readonly sink?: Sink<Out, E, R>;
  /** What the sink writes to (a task list, a sheet), as the run reports it; {@link SINK} when not given. */
  readonly name?: string;
  /** Pipeline-level overflow policy. Defaults to `suspend` (back pressure, never drop). */
  readonly overflow?: Stage.Overflow;
  /** Pipeline-level bounded-buffer capacity. */
  readonly bufferSize?: number;
};

/**
 * Drain a composed stream to a sink: apply the pipeline-level overflow buffer and run to
 * completion. Cancellation is structural — interrupting the returned effect interrupts the stream
 * and all in-flight stage work; there are no daemon fibers to leak. Compose with `pipe`, chaining
 * `Stage` transforms ahead of it: `pipe(source, Stage.map(...), Stage.window(...), Pipeline.run({
 * sink }))`; with no `sink` the stream is only drained. Mirrors `Stream.runForEach`'s own shape: the sink's `E`/`R` (bound once, from `options`)
 * are kept independent of — and unioned with — the piped-in stream's own `E`/`R`, so the incoming
 * stream's generics aren't forced to unify with the sink's at the call site.
 */
export const run: {
  <Out = unknown, E2 = never, R2 = never>(
    options?: RunOptions<Out, E2, R2>,
  ): <E, R>(source: Stream.Stream<Out, E, R>) => Effect.Effect<void, E2 | E, R2 | R>;
  <Out, E, R, E2 = never, R2 = never>(
    source: Stream.Stream<Out, E, R>,
    options?: RunOptions<Out, E2, R2>,
  ): Effect.Effect<void, E2 | E, R2 | R>;
} = Function.dual(
  (args) => Stream.isStream(args[0]),
  (source: Stream.Stream<any, any, any>, options: RunOptions<any, any, any> = {}) =>
    Stage.traced(
      options.name ?? SINK,
      'sink',
      source.pipe(
        Stream.buffer({
          capacity: options.bufferSize ?? Stage.DEFAULT_BUFFER_SIZE,
          strategy: options.overflow ?? 'suspend',
        }),
      ),
      // Tapped rather than `runForEach`, so the sink is counted like a stage: what reached it and what it committed.
      (self) => self.pipe(Stream.tap(options.sink ?? (() => Effect.void))),
    ).pipe(Stream.runDrain),
);

/**
 * Abort a pipeline with an `AbortSignal`.
 *
 * Races the wrapped effect against the signal; losing the race resolves as a genuine fiber
 * interrupt, which skips every subsequent `yield*`/pipe step in the wrapped effect (an interrupt is
 * not a failure — `Effect.tapError` and friends never see it). `onCancel` runs via `Effect.onInterrupt`
 * so every caller gets cancellation cleanup (e.g. resetting a progress monitor stuck at its last
 * `running` snapshot) without each one having to remember to add its own `Effect.onInterrupt`.
 */
export const abortWith =
  (
    signal: AbortSignal,
    onCancel: Effect.Effect<void> = Effect.void,
  ): (<A, E, R>(effect: Effect.Effect<A, E, R>) => Effect.Effect<A, E, R>) =>
  (effect) =>
    effect.pipe(
      Effect.raceFirst(
        Effect.callback<never>((resume) => {
          if (signal.aborted) {
            resume(Effect.interrupt);
            return;
          }

          const onAbort = () => {
            resume(
              Effect.gen(function* () {
                log.info('aborting pipeline', {
                  span: yield* Effect.currentSpan.pipe(
                    Effect.map((span) => span.name),
                    Effect.catch((_) => Effect.succeed(undefined)),
                  ),
                });
                return yield* Effect.interrupt;
              }),
            );
          };

          signal.addEventListener('abort', onAbort, { once: true });
          return Effect.sync(() => signal.removeEventListener('abort', onAbort));
        }),
      ),
      Effect.onInterrupt(() => onCancel),
    );
