//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Cause from 'effect/Cause';
import * as Context from 'effect/Context';
import * as Deferred from 'effect/Deferred';
import * as Duration from 'effect/Duration';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as Fiber from 'effect/Fiber';
import * as Option from 'effect/Option';
import * as Predicate from 'effect/Predicate';
import * as Queue from 'effect/Queue';
import * as Atom from 'effect/reactivity/Atom';
import type * as Registry from 'effect/reactivity/AtomRegistry';
import * as RpcClient from 'effect/rpc/RpcClient';
import * as Schema from 'effect/Schema';
import * as Scope from 'effect/Scope';
import * as Semaphore from 'effect/Semaphore';
import * as Stream from 'effect/Stream';

import * as Operation from '@dxos/compute/Operation';
import * as Process from '@dxos/compute/Process';
import type * as StorageService from '@dxos/compute/StorageService';
import type * as Trace from '@dxos/compute/Trace';
import * as Performance from '@dxos/effect/Performance';
import * as SpanAttributes from '@dxos/effect/SpanAttributes';
import { isCancellation } from '@dxos/errors';
import { log } from '@dxos/log';

import { makeProcessSnapshot } from './process-snapshot.ts';
import type { PersistedEvent, PersistedEventInput } from './process-store.ts';
import { EphemeralTraceBuffer } from './trace-buffer.ts';

/**
 * Output queue uses Option to signal completion: Some(value) for data, None for end-of-stream.
 */
export type OutputItem<O> = Option.Option<O>;

/**
 * Durable persistence hooks supplied by the manager. All are no-ops for
 * ephemeral (non-durable) managers.
 */
interface Persistence {
  /** Persist the absolute alarm due-time (epoch ms), or null to clear it. */
  setAlarm(dueAt: number | null): Effect.Effect<void>;
  /** Persist the latest computed lifecycle state. */
  setState(state: Process.State): Effect.Effect<void>;
  /** Remove a settled event from the durable mailbox. */
  removeEvent(seq: number): Effect.Effect<void>;
  /** Append an event to the durable mailbox; resolves with its assigned seq. */
  appendEvent(event: PersistedEventInput): Effect.Effect<number>;
  /** Delete the durable record entirely (terminal state / explicit terminate). */
  deleteRecord(): Effect.Effect<void>;
}

const NOOP_PERSISTENCE: Persistence = {
  setAlarm: () => Effect.void,
  setState: () => Effect.void,
  removeEvent: () => Effect.void,
  appendEvent: () => Effect.succeed(0),
  deleteRecord: () => Effect.void,
};

const toPersistedChildEvent = (event: Operation.ChildEvent<unknown>) =>
  event._tag === 'output'
    ? { pid: event.pid, exited: false, data: event.data }
    : {
        pid: event.pid,
        exited: true,
        success: Exit.isSuccess(event.result),
        error: Exit.isFailure(event.result) ? Cause.pretty(event.result.cause) : undefined,
      };

/**
 * Serialize a failed process's cause into a {@link Process.Process}'s `error`. `message` falls back to the
 * pretty-printed cause; `context` is carried through so structured detail (e.g. a notify override) on a
 * `BaseError` survives. Every operation handler is wrapped in `Effect.orDie` before running as a
 * process, so a typed error thrown in a nested invoke arrives as a defect, not a `Fail` — check both
 * channels for the failing value.
 */
const failingValue = (cause: Cause.Cause<unknown>): unknown =>
  Cause.findErrorOption(cause).pipe(
    Option.orElse(() => Option.fromNullishOr(cause.reasons.find(Cause.isDieReason)?.defect)),
    Option.getOrNull,
  );

/**
 * Report a crashed process, from the single point every FAILED transition passes through.
 *
 * A user dismissing an interactive prompt (a passkey ceremony, an aborted signal) fails the process
 * but is not a defect, so it reports at `info` — at `error` it swamps the production error stream
 * and hides real regressions (DX-1281). Likewise a script that ran and failed (`Operation.ScriptFailure`):
 * the failure is the script's answer, which its caller reads.
 *
 * The failing value is passed as `error` rather than only as pretty-printed text because the log
 * pipeline walks its `cause` chain, while `Cause.pretty` flattens to the outermost reason — the same
 * loss that makes a failed agent turn surface to the user as "An unexpected error occurred."
 */
const logFailure = (pid: Process.ID, key: string, cause: Cause.Cause<unknown>): void => {
  const error = failingValue(cause);
  const entry = { pid, key, error, cause: Cause.pretty(cause) };
  if (isCancellation(error)) {
    log.info('lifecycle: cancelled', entry);
  } else if (Operation.ScriptFailure.is(error)) {
    log.info('lifecycle: script failed', entry);
  } else {
    log.error('lifecycle: failed', entry);
  }
};

const serializeFailure = (cause: Cause.Cause<unknown>): NonNullable<Process.Process['error']> => {
  const message = Cause.pretty(cause);
  const value = failingValue(cause);
  if (!Predicate.isObject(value)) {
    return { message };
  }
  return {
    name: typeof value.name === 'string' ? value.name : undefined,
    message: typeof value.message === 'string' ? value.message : message,
    stack: typeof value.stack === 'string' ? value.stack : undefined,
    context: Predicate.isObject(value.context) ? value.context : undefined,
  };
};

const fromPersistedChildEvent = (event: {
  pid: Process.ID;
  exited: boolean;
  success?: boolean;
  error?: string;
  data?: unknown;
}): Operation.ChildEvent<unknown> => {
  if (!event.exited) {
    return { _tag: 'output', pid: event.pid, data: event.data };
  }
  return {
    _tag: 'exited',
    pid: event.pid,
    result: event.success ? Exit.void : Exit.die(event.error ?? 'unknown'),
  };
};

/**
 * Concrete implementation of {@link Handle}.
 *
 * Owns the process scope, output queue, status atom, alarm timer, and
 * ephemeral trace buffer/subscribers for a single spawned process. The
 * manager drives lifecycle by invoking `runOnSpawn()` after construction,
 * `submitInput()`/`requestSubmitOutput()` during operation, and `terminate()`
 * on shutdown. Process.Status transitions are computed here from handler accounting
 * (`#activeHandlers`, `#succeedRequested`, `#failError`, alarm/children).
 */
export class Impl<I, O, R> implements Process.Process<I, O, any> {
  readonly statusAtom: Atom.Atom<Process.Status> = Atom.readable(() => this.#currentStatus);
  readonly parentPid: Process.ID | null;
  readonly environment: Process.Environment;

  /** In-memory client for the process's declared RPC control surface. */
  readonly rpc: RpcClient.RpcClient<any>;

  #currentStatus: Process.Status;
  #activeHandlers = 0;
  #finished = false;
  #succeedRequested = false;
  #failError: Error | null = null;
  readonly key: string;
  readonly params: Process.Params;
  #wallTimeMs = 0;
  #inputCount = 0;
  #outputCount = 0;
  // Fiber running the pending alarm `Effect.sleep`. Driven by the ambient `Clock`, so alarms honor
  // a `TestClock` under tests and use real time in production. `null` when no alarm is pending or
  // once the sleep has elapsed and the handler is running.
  #alarmFiber: Fiber.Fiber<void> | null = null;
  // True from the moment a fired alarm clears #alarmFiber until its handler starts running. A 0ms
  // alarm fires on the next microtask, which can precede the completion of the handler that
  // scheduled it; without this flag #handlerCompleted would see no pending alarm and settle to IDLE,
  // letting runUntilSettled resolve during the persistence→dispatch hand-off before the turn runs.
  #alarmDispatching = false;
  #services: Context.Context<R | Operation.BaseServices>;
  readonly #dispatchContext: Context.Context<never>;
  #alarmSemaphore = Effect.runSync(Semaphore.make(1));
  readonly #handler: Operation.DurableHandler<I, O, R, any>;
  readonly #scope: Scope.Closeable;
  readonly #registry: Registry.AtomRegistry;
  readonly #outputQueue: Queue.Queue<OutputItem<O>>;
  // Kept so a subscriber that arrives after the exit (an attach to a finished child) still reads the
  // result, which the queue's first consumer has already taken.
  readonly #outputs: O[] = [];
  readonly #storage: StorageService.Service;
  readonly #traceSink: Trace.Sink;
  readonly #ephemeralBuffer = new EphemeralTraceBuffer();
  readonly #ephemeralSubscribers: Queue.Queue<Option.Option<Trace.Message>>[] = [];
  readonly #onFinished: ((state: Process.State, cause?: Cause.Cause<never>) => Effect.Effect<void>) | undefined;
  readonly #onStatusChanged: (() => void) | undefined;
  readonly #hasRunningChildren: () => boolean;
  readonly #onTerminate?: () => Effect.Effect<void>;
  readonly #cancellation?: AbortController;
  constructor(
    readonly pid: Process.ID,
    parentPid: Process.ID | null,
    handler: Operation.DurableHandler<I, O, R, any>,
    scope: Scope.Closeable,
    services: Context.Context<R | Operation.BaseServices>,
    dispatchContext: Context.Context<never>,
    registry: Registry.AtomRegistry,
    outputQueue: Queue.Queue<OutputItem<O>>,
    storage: StorageService.Service,
    key: string,
    params: Process.Params,
    environment: Process.Environment,
    traceSink: Trace.Sink,
    rpc: RpcClient.RpcClient<any>,
    onFinished?: (state: Process.State, cause?: Cause.Cause<never>) => Effect.Effect<void>,
    onStatusChanged?: () => void,
    hasRunningChildren?: () => boolean,
    onTerminate?: () => Effect.Effect<void>,
    persistence?: Persistence,
    restoring?: boolean,
    encodeInput?: (input: I) => Effect.Effect<unknown>,
    initialState?: Process.State,
    cancellation?: AbortController,
  ) {
    this.parentPid = parentPid;
    this.key = key;
    this.params = params;
    this.environment = environment;
    this.#handler = handler;
    this.#scope = scope;
    // Handlers find their process through `Process.current`, which reads this reference.
    this.#services = Context.add(services, Process.CurrentProcess, Option.some(this));
    this.#dispatchContext = dispatchContext;
    this.#registry = registry;
    this.#outputQueue = outputQueue;
    this.#traceSink = traceSink;
    this.#storage = storage;
    this.rpc = rpc;
    this.#onFinished = onFinished;
    this.#onStatusChanged = onStatusChanged;
    this.#hasRunningChildren = hasRunningChildren ?? (() => false);
    this.#onTerminate = onTerminate;
    this.#persistence = persistence ?? NOOP_PERSISTENCE;
    this.#restoring = restoring ?? false;
    this.#encodeInput = encodeInput ?? ((input) => Effect.succeed(input));
    this.#cancellation = cancellation;

    this.#currentStatus = {
      state: initialState ?? Process.State.RUNNING,
      exit: Option.none(),
      startedAt: new Date(),
      completedAt: Option.none(),
    };
    log('lifecycle: created', { parentPid, key, params });
  }
  snapshotStatus(): Process.Status {
    return this.#currentStatus;
  }
  /** The process as of now: its current data, live members delegating to this handle. */
  /** A snapshot for the process tree; `authorities` are the manager's, since the handle does not hold them. */
  snapshotProcessInfo(authorities: readonly Process.Authority[] = []): Process.Process<I, O, any> {
    return makeProcessSnapshot<I, O, any>(
      {
        pid: this.pid,
        parentPid: this.parentPid,
        key: this.key,
        params: this.params,
        environment: this.environment,
        state: this.state,
        error: this.error,
        startedAt: this.startedAt,
        completedAt: this.completedAt,
        metrics: this.metrics,
        ...(authorities.length > 0 ? { authorities } : {}),
      },
      () => this,
    );
  }
  get state(): Process.State {
    return this.#currentStatus.state;
  }
  get error(): Process.Data['error'] {
    return Option.getOrNull(
      Option.flatMap(this.#currentStatus.exit, (exit) =>
        Exit.match(exit, {
          onFailure: (cause) => Option.some(serializeFailure(cause)),
          onSuccess: () => Option.none(),
        }),
      ),
    );
  }
  get startedAt(): number {
    return this.#currentStatus.startedAt.getTime();
  }
  get completedAt(): Option.Option<number> {
    return Option.map(this.#currentStatus.completedAt, (date) => date.getTime());
  }
  get metrics(): Process.Data['metrics'] {
    return { wallTime: this.#wallTimeMs, inputCount: this.#inputCount, outputCount: this.#outputCount };
  }
  /** Run process onSpawn. Called by ProcessManager.Impl after spawn. */
  runOnSpawn(seq?: number): Effect.Effect<void> {
    if (this.#restoring) {
      log('lifecycle: onspawn skipped (restoring)');
      return Effect.void;
    }
    log('lifecycle: onspawn');
    return this.#runHandler('spawn', () => this.#handler.onSpawn(), seq).pipe(Effect.flatMap(Fiber.join));
  }
  submitInput(input: I): Effect.Effect<void> {
    if (this.#finished) {
      // Warned rather than silently dropped: a caller that reached a finished handle holds a stale
      // reference, and swallowing the input strands it waiting for a turn that will never run.
      log.warn('lifecycle: input dropped (already finished)', { pid: this.pid, state: this.#currentStatus.state });
      return Effect.void;
    }
    this.#inputCount++;
    log('lifecycle: input', { n: this.#inputCount });
    return Effect.gen({ self: this }, function* () {
      const encoded = yield* this.#encodeInput(input);
      const seq = yield* this.#persistence.appendEvent({ _tag: 'input', value: encoded });
      yield* this.#runHandler('input', () => this.#handler.onInput(input), seq).pipe(Effect.asVoid);
    });
  }
  subscribeOutputs(): Stream.Stream<O> {
    return Stream.suspend(() =>
      Process.isExited(this.snapshotStatus().state)
        ? Stream.fromIterable([...this.#outputs])
        : Stream.fromQueue(this.#outputQueue).pipe(Stream.takeWhile(Option.isSome), Stream.map(Option.getOrThrow)),
    );
  }
  pushEphemeral(event: Trace.Message): void {
    this.#ephemeralBuffer.push(event);
    for (const queue of this.#ephemeralSubscribers) {
      Queue.offerUnsafe(queue, Option.some(event));
    }
  }
  subscribeEphemeral({ replay = true }: Process.SubscribeEphemeralOptions = {}): Stream.Stream<Trace.Message> {
    return Stream.unwrap(
      Effect.gen({ self: this }, function* () {
        const snapshot = replay ? [...this.#ephemeralBuffer.buffer] : [];
        const queue = yield* Queue.unbounded<Option.Option<Trace.Message>>();
        this.#ephemeralSubscribers.push(queue);
        // A process outlives its readers, and would go on filling the queue of one that left.
        yield* Effect.addFinalizer(() =>
          Effect.sync(() => {
            const index = this.#ephemeralSubscribers.indexOf(queue);
            if (index !== -1) {
              this.#ephemeralSubscribers.splice(index, 1);
            }
          }),
        );
        return Stream.concat(
          Stream.fromIterable(snapshot),
          Stream.fromQueue(queue).pipe(Stream.takeWhile(Option.isSome), Stream.map(Option.getOrThrow)),
        );
      }),
    );
  }
  terminate(): Effect.Effect<void> {
    return Effect.gen({ self: this }, function* () {
      if (this.#finished) {
        log('lifecycle: terminate skipped (already finished)');
        return;
      }
      log('lifecycle: terminating');
      this.#finished = true;
      this.#setStatus(Process.State.TERMINATING);
      // Before the scope-close interrupt, so non-Effect work holding the run's Cancellation signal
      // (e.g. an in-flight fetch) unhooks with the fiber. Suspend deliberately does not fire it.
      this.#cancellation?.abort();
      // Published before the teardown is awaited: `#cleanup` closes the process scope, which cannot
      // complete while a handler fiber sits in an uninterruptible section, and a handle left in
      // TERMINATING reads as live to every terminal-state check — the next session adopts the dead
      // process, its input is dropped by the `#finished` guard, and the turn never settles.
      this.#setStatus(Process.State.TERMINATED, Exit.void);
      if (this.#onTerminate !== undefined) {
        yield* this.#onTerminate();
      }
      yield* this.#cleanup();
    }).pipe(Effect.withSpan('Process.terminate', { attributes: this.#spanAttributes() }));
  }
  hydrate(definition: Operation.Durable<I, O, any, any>): Effect.Effect<Process.Process<I, O, any>> {
    if (definition.key !== this.key) {
      return Effect.die(
        new Error(`Process definition key mismatch for ${this.pid}: expected "${this.key}", got "${definition.key}"`),
      );
    }
    return Effect.succeed(this);
  }
  /**
   * Stop in-memory scheduling (alarm timer, scope) without terminating the process
   * or clearing its storage. The persisted record (state, alarmDueAt, events) is left
   * intact so the process can be hydrated by a future manager. Used on app shutdown.
   */
  suspend(): Effect.Effect<void> {
    return Effect.gen({ self: this }, function* () {
      if (this.#finished) {
        return;
      }
      log('lifecycle: suspend');
      // Prevent spurious state transitions if handler fibers are interrupted.
      this.#finished = true;
      const state =
        this.#alarmFiber !== null || this.#hasRunningChildren() ? Process.State.HYBERNATING : Process.State.IDLE;
      yield* this.#persistence.setState(state);
      this.#setStatus(state);
      // Clears in-memory timer only; does NOT touch persisted alarmDueAt.
      yield* this.#clearAlarm();
      Queue.offerUnsafe(this.#outputQueue, Option.none());
      for (const queue of this.#ephemeralSubscribers) {
        Queue.offerUnsafe(queue, Option.none());
      }
      this.#ephemeralSubscribers.length = 0;
      // A handler that wakes its caller (a deferred, a queue) resumes that fiber inline, so
      // `suspend` can be running nested inside the very handler fiber the close must interrupt.
      // Interrupting a fiber from inside its own run loop while another fiber joins it never
      // settles, so step out first.
      yield* Effect.yieldNow;
      yield* Scope.close(this.#scope, Exit.void);
    });
  }
  /**
   * Re-arm the in-memory alarm timer for a persisted due-time (used by hydrate).
   * Does NOT persist the alarm — it is already in the persisted record.
   */
  rearmAlarm(dueAt: number): Effect.Effect<void> {
    return Effect.gen({ self: this }, function* () {
      if (this.#finished) {
        return;
      }
      yield* this.#clearAlarm();
      const delay = Math.max(0, dueAt - Date.now());
      this.#alarmDueAt = dueAt;
      log('lifecycle: alarm rearmed', { dueAt, delayMs: delay });
      this.#alarmFiber = yield* this.#forkAlarm(delay);
    });
  }
  /**
   * Re-deliver a persisted event that never settled before shutdown.
   * Called by the manager during hydrate (forked on the process scope, in seq order).
   */
  redeliver(event: PersistedEvent, definition: Operation.Durable<I, O, any, any>): Effect.Effect<void> {
    switch (event._tag) {
      case 'spawn':
        return this.#runHandler('spawn', () => this.#handler.onSpawn(), event.seq).pipe(Effect.flatMap(Fiber.join));
      case 'input':
        return Effect.gen({ self: this }, function* () {
          // The runtime assumes handlers are idempotent: an input whose handler was interrupted
          // is always re-delivered. Operations that are not idempotent guard against unsafe
          // retries themselves (see `OperationProcess.make`).
          // event.value is persisted JSON; cast required at deserialization boundary since
          // Operation.Durable<I,O,R> does not expose the input Schema (runtime object does).
          const defWithSchema = definition as unknown as { input: Schema.Codec<I, unknown, never> };
          const input = yield* Schema.decodeEffect(defWithSchema.input)(event.value).pipe(Effect.orDie);
          yield* Fiber.join(yield* this.#runHandler('input', () => this.#handler.onInput(input), event.seq));
        });
      case 'alarm':
        return this.#dispatchAlarm(event.seq);
      case 'childEvent':
        return this.#runHandler(
          'childEvent',
          () => this.#handler.onChildEvent(fromPersistedChildEvent(event.event)),
          event.seq,
        ).pipe(Effect.asVoid);
    }
  }
  runToCompletion(): Effect.Effect<void> {
    return Effect.gen({ self: this }, function* () {
      const deferred = yield* Deferred.make<void>();
      const unsubscribe = this.#registry.subscribe(
        this.statusAtom,
        (state) => {
          switch (state.state) {
            case Process.State.SUCCEEDED:
            case Process.State.TERMINATED:
            case Process.State.IDLE:
              return Effect.runSync(Deferred.succeed(deferred, undefined));
            case Process.State.FAILED: {
              const error = state.exit.pipe(
                Option.flatMap(Exit.getCause),
                Option.map(Cause.pretty),
                Option.getOrElse(() => 'Process failed with unknown error'),
              );
              return Effect.runSync(Deferred.die(deferred, error));
            }
          }
        },
        { immediate: true },
      );
      yield* Effect.addFinalizer(() => Effect.sync(() => unsubscribe()));
      yield* Deferred.await(deferred);
    }).pipe(Effect.scoped);
  }

  runUntilSettled({ waitForFutureAlarms = true }: Process.RunUntilSettledOptions = {}): Effect.Effect<void> {
    return Effect.gen({ self: this }, function* () {
      const deferred = yield* Deferred.make<void>();
      const unsubscribe = this.#registry.subscribe(
        this.statusAtom,
        (state) => {
          switch (state.state) {
            case Process.State.SUCCEEDED:
            case Process.State.TERMINATED:
            // A cancelled turn settles here: the handle is dead, so waiting for a further transition
            // would hang the caller for the lifetime of the page.
            case Process.State.TERMINATING:
              return Effect.runSync(Deferred.succeed(deferred, undefined));
            case Process.State.IDLE:
              // A fired alarm clears #alarmFiber before its handler runs; do not treat the transient
              // IDLE during that hand-off as settled, or we resolve before the turn has started.
              return this.#alarmDispatching ? Effect.void : Effect.runSync(Deferred.succeed(deferred, undefined));
            // The foreground turn is done once no handler is active and no further turn work is
            // queued (no pending alarm, none mid-dispatch); remaining hybernation is only background
            // children, which we intentionally do not wait for.
            case Process.State.HYBERNATING:
              return !this.#alarmDispatching &&
                (this.#alarmFiber === null ||
                  (!waitForFutureAlarms && this.#alarmDueAt !== null && this.#alarmDueAt > Date.now()))
                ? Effect.runSync(Deferred.succeed(deferred, undefined))
                : Effect.void;
            case Process.State.FAILED: {
              const error = state.exit.pipe(
                Option.flatMap(Exit.getCause),
                Option.map(Cause.pretty),
                Option.getOrElse(() => 'Process failed with unknown error'),
              );
              return Effect.runSync(Deferred.die(deferred, error));
            }
          }
        },
        { immediate: true },
      );
      yield* Effect.addFinalizer(() => Effect.sync(() => unsubscribe()));
      yield* Deferred.await(deferred);
    }).pipe(Effect.scoped);
  }
  runAndExit(options: { readonly inputs: readonly I[] }): Stream.Stream<O> {
    const { inputs } = options;
    return Stream.unwrap(
      Effect.gen({ self: this }, function* () {
        // Make sure we dont miss any outputs.
        const outputs = this.subscribeOutputs().pipe(Stream.interruptWhen(this.#runAndExitInterruptEffect()));
        yield* Effect.forEach(inputs, (input) => this.submitInput(input));
        yield* this.#assertRunAndExitProcessActive();
        return outputs;
      }),
    );
  }
  #assertRunAndExitProcessActive(): Effect.Effect<void> {
    const { state, exit } = this.#currentStatus;
    if (state === Process.State.TERMINATED) {
      return Effect.die(new Error('Process was terminated'));
    }
    if (state === Process.State.FAILED) {
      const message = exit.pipe(
        Option.flatMap(Exit.getCause),
        Option.map(Cause.pretty),
        Option.getOrElse(() => 'Process failed with unknown error'),
      );
      return Effect.die(message);
    }
    return Effect.void;
  }
  /**
   * Ends the output stream once the process reaches IDLE or SUCCEEDED; cuts it on FAILED or
   * TERMINATED.
   *
   * A successful finish ends the stream by offering the queue's end sentinel rather than
   * interrupting: the sentinel queues behind outputs already emitted, whereas an interrupt cuts
   * them off — a process that finishes before its consumer starts draining would yield nothing. A
   * failure still interrupts, since its outputs are not wanted.
   */
  #runAndExitInterruptEffect(): Effect.Effect<void, never, never> {
    return Effect.gen({ self: this }, function* () {
      const deferred = yield* Deferred.make<void>();
      const unsubscribe = this.#registry.subscribe(
        this.statusAtom,
        (state) => {
          switch (state.state) {
            case Process.State.IDLE:
            case Process.State.SUCCEEDED:
              Queue.offerUnsafe(this.#outputQueue, Option.none());
              return Effect.void;
            case Process.State.FAILED: {
              const error = state.exit.pipe(
                Option.flatMap(Exit.getCause),
                Option.getOrElse(() => Cause.die('Process failed with unknown error')),
              );
              return Effect.runSync(Deferred.failCause(deferred, error));
            }
            case Process.State.TERMINATED:
              return Effect.runSync(Deferred.die(deferred, 'Process was terminated'));
            default:
              return Effect.void;
          }
        },
        { immediate: true },
      );
      yield* Effect.addFinalizer(() => Effect.sync(() => unsubscribe()));
      yield* Deferred.await(deferred);
    }).pipe(Effect.scoped);
  }
  /**
   * Absolute due-time (epoch ms) of the process's pending alarm, or `null` when none is scheduled.
   *
   * Exposed for hosts that mirror the process's alarm onto their own scheduler — a Durable Object
   * whose isolate is reclaimed between turns cannot rely on the in-memory timer, so it needs the
   * due-time to re-arm a platform alarm.
   */
  get alarmDueAt(): number | null {
    return this.#alarmDueAt;
  }

  get status(): Process.Status {
    return this.#currentStatus;
  }
  requestSucceed(): void {
    this.#succeedRequested = true;
  }
  requestFail(error: Error): void {
    this.#failError = error;
  }
  // TODO(dmaretskyi): Update to make it prefer the earliest alarm.
  #alarmDueAt: number | null = null;
  readonly #persistence: Persistence;
  readonly #restoring: boolean;
  readonly #encodeInput: (input: I) => Effect.Effect<unknown>;

  requestAlarm(timeout?: number): Effect.Effect<void> {
    return Effect.gen({ self: this }, function* () {
      if (this.#finished) {
        return;
      }
      // The alarm is work the process owes, so it supersedes an earlier `succeed`: a handler that finished beside this
      // one decided before it, and completing on that decision would drop the alarm with the input behind it.
      this.#succeedRequested = false;
      yield* this.#clearAlarm();
      const delay = timeout ?? 0;
      const dueAt = Date.now() + delay;
      this.#alarmDueAt = dueAt;
      log('lifecycle: alarm scheduled', { delayMs: delay, dueAt });
      this.#alarmFiber = yield* this.#forkAlarm(delay);
    });
  }

  /**
   * With the process's context, not the caller's: an alarm is a scheduled entry point, and the agent
   * schedules each turn from inside the last, so the caller's span would parent every turn forever.
   */
  #forkAlarm(delay: number): Effect.Effect<Fiber.Fiber<void>> {
    return Effect.forkIn(
      this.#makeAlarmSleepEffect(delay).pipe(
        Effect.updateContext((_: Context.Context<never>) => this.#dispatchContext),
      ),
      this.#scope,
      { startImmediately: true },
    );
  }

  #makeAlarmSleepEffect(delay: number): Effect.Effect<void> {
    return Effect.gen({ self: this }, function* () {
      // 0ms delays must not block on the TestClock — use yieldNow() so they complete in the
      // current event loop without requiring a TestClock.adjust call from the test.
      if (delay > 0) {
        yield* Effect.sleep(Duration.millis(delay));
      } else {
        yield* Effect.yieldNow;
      }
      // The alarm has fired and is committed to dispatching its handler. Mark the process busy
      // before clearing #alarmFiber so it is not reported settled across the persistence writes and
      // handler hand-off below (#dispatchAlarm clears the flag once the handler is RUNNING).
      this.#alarmDispatching = true;
      this.#alarmFiber = null;
      this.#alarmDueAt = null;
      yield* this.#persistence.setAlarm(null);
      if (!this.#finished) {
        yield* this.#persistence.appendEvent({ _tag: 'alarm' }).pipe(Effect.flatMap((seq) => this.#dispatchAlarm(seq)));
      } else {
        this.#alarmDispatching = false;
      }
    });
  }

  #dispatchAlarm(seq: number): Effect.Effect<void> {
    return this.#runHandler('alarm', () => this.#handler.onAlarm(), seq).pipe(
      // The handler has set its status (RUNNING) by the time #runHandler yields the fiber; the
      // dispatch hand-off window is over, so the pending-alarm flag can be released.
      Effect.tap(() =>
        Effect.sync(() => {
          this.#alarmDispatching = false;
        }),
      ),
      Effect.flatMap(Fiber.join),
      this.#alarmSemaphore.withPermits(1),
    );
  }

  requestSubmitOutput(output: O): void {
    log('lifecycle: submit output', { pid: this.pid });
    this.#outputCount++;
    this.#outputs.push(output);
    this.#onStatusChanged?.();
    Queue.offerUnsafe(this.#outputQueue, Option.some(output));
  }

  requestChildEvent(event: Operation.ChildEvent<unknown>): Effect.Effect<void> {
    return Effect.gen({ self: this }, function* () {
      log('lifecycle: child event', { tag: event._tag, childPid: event.pid });
      // Guard against late child-exit notifications that arrive after the parent has already
      // reached a terminal state. Without this, onFinished fires after the parent succeeds
      // (the child's async cleanup outlasts the parent's handler), requestChildEvent clobbers
      // the parent status to RUNNING via #runHandler, and #handlerCompleted exits early
      // (finished=true) without resetting it — leaving the process permanently RUNNING.
      if (this.#finished) {
        log('lifecycle: child event ignored (already finished)', { tag: event._tag, childPid: event.pid });
        return;
      }
      // Started inline rather than on the next scheduler tick: a suspend that lands in between
      // skips the handler and drops the persisted event, losing the child's result.
      yield* Effect.forkIn(
        this.#persistence.appendEvent({ _tag: 'childEvent', event: toPersistedChildEvent(event) }).pipe(
          Effect.flatMap((seq) => this.#runHandler('childEvent', () => this.#handler.onChildEvent(event), seq)),
          Effect.updateContext((_: Context.Context<never>) => this.#dispatchContext),
        ),
        this.#scope,
        { startImmediately: true },
      );
    });
  }

  #runHandler(
    name: string,
    fn: () => Effect.Effect<void, never, R | Operation.BaseServices>,
    eventSeq?: number,
  ): Effect.Effect<Fiber.Fiber<void>> {
    return Effect.uninterruptibleMask((restore) =>
      Effect.gen({ self: this }, function* () {
        // Secondary guard: the primary guard in requestChildEvent is synchronous, but the
        // appendEvent(IDB) call before #runHandler yields to the scheduler, during which
        // the process may have set #finished=true. Bail cleanly rather than clobbering state.
        if (this.#finished) {
          log('lifecycle: handler skipped (already finished)', { name, pid: this.pid });
          if (eventSeq !== undefined) {
            yield* this.#persistence.removeEvent(eventSeq).pipe(Effect.ignore);
          }
          return yield* Effect.forkDetach(Effect.void);
        }
        this.#activeHandlers++;
        this.#setStatus(Process.State.RUNNING);
        log('begin handler', { pid: this.pid, state: this.#currentStatus.state, activeHandlers: this.#activeHandlers });
        const t0 = performance.now();
        const recordWall = () => {
          this.#wallTimeMs += performance.now() - t0;
        };
        return yield* restore(fn()).pipe(
          Effect.provide(this.#services),
          Effect.withSpan(`Process.${name}`, { attributes: this.#spanAttributes() }),
          SpanAttributes.annotateSpace(this.environment.space),
          Effect.tap(() => Effect.sync(recordWall)),
          Performance.addTrackEntry({
            name,
            detail: {
              pid: this.pid,
              key: this.key,
              params: this.params,
            },
            devtools: {
              dataType: 'track-entry',
              track: 'Process',
              trackGroup: 'Compute',
              color: 'primary',
            },
          }),
          Effect.tap(() => (eventSeq !== undefined ? this.#persistence.removeEvent(eventSeq) : Effect.void)),
          Effect.tap(() => this.#handlerCompleted()),
          // Persist alarm due-time and state after each handler settles. These are awaited (not
          // fire-and-forget) so the durable record is consistent before spawn() returns. The
          // calls are no-ops when the record has already been deleted (terminal state).
          Effect.tap(() => this.#persistence.setAlarm(this.#alarmDueAt)),
          Effect.tap(() => this.#persistence.setState(this.#currentStatus.state)),
          Effect.catchCause((cause) =>
            Effect.gen({ self: this }, function* () {
              recordWall();
              // Do NOT remove the event on a pure interruption — the scope was closed for
              // suspend/restart, so the event must stay in the mailbox for re-delivery.
              if (eventSeq !== undefined && !Cause.hasInterruptsOnly(cause)) {
                yield* this.#persistence.removeEvent(eventSeq);
              }
              yield* this.#handleError(cause);
            }),
          ),
          Effect.forkIn(this.#scope),
        );
      }),
    );
  }

  #spanAttributes(): Record<string, string> {
    return {
      [SpanAttributes.PROCESS.id]: this.pid,
      [SpanAttributes.PROCESS.key]: this.key,
      ...(this.parentPid ? { [SpanAttributes.PROCESS.parentId]: this.parentPid } : {}),
    };
  }

  #handlerCompleted(): Effect.Effect<void> {
    return Effect.gen({ self: this }, function* () {
      this.#activeHandlers--;
      log('handler completed', { pid: this.pid, activeHandlers: this.#activeHandlers, finished: this.#finished });

      if (this.#finished) {
        return;
      }

      // The terminal status is recorded BEFORE cleanup closes the outputs: closing them resumes
      // whoever is collecting, and a collector that reads the status first would take a finished
      // process for a suspended one.
      if (this.#failError !== null && this.#activeHandlers === 0) {
        this.#finished = true;
        const error = this.#failError;
        logFailure(this.pid, this.key, Cause.die(error));
        this.#setStatus(Process.State.FAILED, Exit.die(error));
        yield* this.#cleanup();
        yield* this.#onFinished?.(Process.State.FAILED, Cause.die(error)) ?? Effect.void;
      } else if (this.#succeedRequested && this.#activeHandlers === 0) {
        this.#finished = true;
        this.#setStatus(Process.State.SUCCEEDED, Exit.void);
        yield* this.#cleanup();
        yield* this.#onFinished?.(Process.State.SUCCEEDED) ?? Effect.void;
      } else if (this.#activeHandlers === 0) {
        const hybernating = this.#alarmFiber !== null || this.#alarmDispatching || this.#hasRunningChildren();
        this.#setStatus(hybernating ? Process.State.HYBERNATING : Process.State.IDLE);
      }
    });
  }

  #handleError(cause: Cause.Cause<never>): Effect.Effect<void> {
    this.#activeHandlers--;
    if (this.#finished) {
      log('lifecycle: failure ignored (already finished)');
      return Effect.void;
    }
    return this.#failImmediately(cause);
  }

  /** Transitions the process to FAILED without touching activeHandlers. Used by redeliver. */
  #failImmediately(cause: Cause.Cause<never>): Effect.Effect<void> {
    if (this.#finished) {
      return Effect.void;
    }
    logFailure(this.pid, this.key, cause);
    this.#finished = true;
    return Effect.gen({ self: this }, function* () {
      this.#setStatus(Process.State.FAILED, Exit.failCause(cause));
      yield* this.#cleanup();
      yield* this.#onFinished?.(Process.State.FAILED, cause) ?? Effect.void;
    });
  }

  #cleanup(): Effect.Effect<void> {
    return Effect.gen({ self: this }, function* () {
      log('lifecycle: cleanup');
      yield* this.#clearAlarm();
      // Terminal: no further turn can run, so the due-time must not be mirrored onto a host
      // scheduler. `#clearAlarm` deliberately keeps it — `suspend` needs it to survive so `hydrate`
      // can re-arm — which is why this is cleared here rather than there.
      this.#alarmDueAt = null;
      Queue.offerUnsafe(this.#outputQueue, Option.none());
      for (const queue of this.#ephemeralSubscribers) {
        Queue.offerUnsafe(queue, Option.none());
      }
      this.#ephemeralSubscribers.length = 0;
      yield* this.#storage.clear();
      yield* Scope.close(this.#scope, Exit.void);
      yield* this.#persistence.deleteRecord();
    });
  }

  #clearAlarm(): Effect.Effect<void> {
    return Effect.gen({ self: this }, function* () {
      if (this.#alarmFiber !== null) {
        const fiber = this.#alarmFiber;
        this.#alarmFiber = null;
        // Only interrupts while the alarm is still sleeping; once the sleep elapses `#alarmFiber` is
        // cleared, so a running `onAlarm` handler is never interrupted here.
        yield* Fiber.interrupt(fiber);
      }
    });
  }

  #setStatus(state: Process.State, exit?: Exit.Exit<void>) {
    if (state !== this.#currentStatus.state) {
      log('lifecycle: state', { state, previous: this.#currentStatus.state });
    }
    this.#currentStatus = {
      state,
      exit: exit ? Option.some(exit) : Option.none(),
      startedAt: this.#currentStatus.startedAt,
      completedAt: Process.isExited(state) ? Option.some(new Date()) : Option.none(),
    };
    log('state updated', { pid: this.pid, state });
    this.#registry.refresh(this.statusAtom);
    this.#onStatusChanged?.();
    // State is persisted after handlers settle (in #runHandler success pipeline).
  }
}
