//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Deferred from 'effect/Deferred';
import * as Duration from 'effect/Duration';
import * as Effect from 'effect/Effect';
import type * as Registry from 'effect/reactivity/AtomRegistry';

import type * as Operation from '@dxos/compute/Operation';
import * as Process from '@dxos/compute/Process';
import { log } from '@dxos/log';

/** An alarm due within this long continues the turn that scheduled it, so the call waits for it. */
const SETTLE_HORIZON_MS = 500;

/** Longest a call waits, so a process that keeps rescheduling itself within the horizon cannot hold it open. */
export const SETTLE_DEADLINE = Duration.seconds(10);

/**
 * Longest the supervisor's platform alarm waits for the turn it runs: a minute under Cloudflare's 15-minute alarm
 * wall-clock limit, as for EDGE's built-in processes.
 */
export const ALARM_SETTLE_DEADLINE = Duration.minutes(14);

/**
 * Tracks the alarm a hosted process asked for until its handler starts, so a call waits for the work it caused —
 * handlers running now and alarms due within {@link SETTLE_HORIZON_MS} — and no more. A later alarm belongs to the
 * supervisor's platform alarm. Mirrors EDGE's `AlarmTracker` for its built-in processes.
 */
export class Tracker {
  #dueAt: number | undefined;

  /** Epoch ms of the alarm whose handler has not started yet, if any. */
  get dueAt(): number | undefined {
    return this.#dueAt;
  }

  /** Adopts the due-time a revived process re-armed from its persisted record. */
  restore(dueAt: number | null): void {
    this.#dueAt = dueAt ?? undefined;
  }

  /** Records each alarm request; the runtime replaces a pending alarm, so the latest wins. */
  wrapContext<I, O>(ctx: Operation.DurableContext<I, O>): Operation.DurableContext<I, O> {
    return {
      ...ctx,
      setAlarm: (timeout?: number) =>
        Effect.sync(() => {
          this.#dueAt = Date.now() + (timeout ?? 0);
        }).pipe(Effect.andThen(ctx.setAlarm(timeout))),
    };
  }

  /** Clears the due-time once the alarm's handler starts, before it can schedule the next one. */
  wrapCallbacks<C extends { readonly onAlarm: () => Effect.Effect<void, never, any> }>(callbacks: C): C {
    return {
      ...callbacks,
      onAlarm: () =>
        Effect.sync(() => {
          this.#dueAt = undefined;
        }).pipe(Effect.andThen(callbacks.onAlarm())),
    };
  }

  /**
   * Waits until no handler runs and no alarm is due within the horizon, or the process has ended, for at most
   * `deadline`. A failed process settles. With `alarms: false` it waits for running handlers only.
   */
  settle(
    registry: Registry.AtomRegistry,
    handle: Process.Any,
    { alarms = true, deadline = SETTLE_DEADLINE }: { alarms?: boolean; deadline?: Duration.Duration } = {},
  ): Effect.Effect<boolean> {
    return Effect.gen({ self: this }, function* () {
      const deferred = yield* Deferred.make<void>();
      const check = (status: Process.Any['status']) => {
        switch (status.state) {
          case Process.State.SUCCEEDED:
          case Process.State.TERMINATED:
          case Process.State.TERMINATING:
          case Process.State.FAILED:
            return Effect.runSync(Deferred.succeed(deferred, undefined));
          case Process.State.IDLE:
          case Process.State.HYBERNATING: {
            const due = alarms && this.#dueAt !== undefined && this.#dueAt <= Date.now() + SETTLE_HORIZON_MS;
            return due ? undefined : Effect.runSync(Deferred.succeed(deferred, undefined));
          }
        }
      };
      const unsubscribe = registry.subscribe(handle.statusAtom, check, { immediate: true });
      yield* Effect.addFinalizer(() => Effect.sync(() => unsubscribe()));
      const settled = yield* Deferred.await(deferred).pipe(Effect.timeoutOption(deadline));
      if (settled._tag === 'None') {
        log('process still busy at the settle deadline; answering', { pid: handle.pid });
      }
      return settled._tag === 'Some';
    }).pipe(Effect.scoped);
  }
}
