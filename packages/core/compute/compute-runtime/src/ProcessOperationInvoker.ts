//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Cause from 'effect/Cause';
import * as Context from 'effect/Context';
import * as Duration from 'effect/Duration';
import * as Effect from 'effect/Effect';
import * as Fiber from 'effect/Fiber';
import * as Layer from 'effect/Layer';
import * as Option from 'effect/Option';
import * as PubSub from 'effect/PubSub';
import * as Ref from 'effect/Ref';
import * as Scheduler from 'effect/Scheduler';
import * as Schema from 'effect/Schema';
import * as Tracer from 'effect/Tracer';

import * as Operation from '@dxos/compute/Operation';
import * as Process from '@dxos/compute/Process';
import * as Trace from '@dxos/compute/Trace';
import { Context as DxosContext } from '@dxos/context';
import { Annotation, Database } from '@dxos/echo';
import * as EffectEx from '@dxos/effect/EffectEx';
import * as SpanAttributes from '@dxos/effect/SpanAttributes';
import { log } from '@dxos/log';
import { type OperationInvoker } from '@dxos/operation';
import { markWork } from '@dxos/util';

import { RemoteRuntimeUnreachableError } from './errors.ts';
import * as OperationProcess from './OperationProcess.ts';
import { promptScheduler } from './prompt-scheduler.ts';
import * as RemoteOperationInvoker from './RemoteOperationInvoker.ts';
import * as Verifier from './Verifier.ts';

export type ProcessOperationInvoker = Operation.OperationService & OperationInvoker.OperationInvokerInternal;

export class Service extends Context.Service<Service, ProcessOperationInvoker>()(
  '@dxos/functions/ProcessOperationInvoker',
) {}

/**
 * How long an awaited `on: 'edge'` invocation waits for EDGE to accept its process. A remote manager
 * may queue the spawn while EDGE is unreachable, and the caller awaiting the output would otherwise
 * wait for as long as the outage lasts.
 */
export const DEFAULT_REMOTE_ACCEPT_TIMEOUT = Duration.seconds(30);

/**
 * Creates an invoker that runs every operation as a process spawned through `manager`, which owns service
 * resolution, storage and lifecycle. `InvokeOptions.on === 'edge'` runs it on EDGE for `InvokeOptions.spaceId`:
 * one request through `remote` when given, or else a process spawned on the EDGE runtime.
 */
export const make = ({
  manager,
  origin,
  tracer,
  remote,
  remoteAcceptTimeout = DEFAULT_REMOTE_ACCEPT_TIMEOUT,
}: {
  /** Inside a process, the one whose spawns default their parent to that process. */
  manager: Process.Manager;
  /** Who the spawned processes attribute their database writes to (see `Database.Origin`). */
  origin?: Database.Origin;
  tracer?: Tracer.Tracer;
  /**
   * Runs an `on: 'edge'` invocation as one request to EDGE's operation host: an operation is a call, not a
   * process, so it gets no Durable Object of its own. Resolved per call, since the host may not have it ready.
   */
  remote?: Effect.Effect<RemoteOperationInvoker.Invoker>;
  /** See {@link DEFAULT_REMOTE_ACCEPT_TIMEOUT}; applies to an `on: 'edge'` invocation spawned without `remote`. */
  remoteAcceptTimeout?: Duration.Duration;
}): ProcessOperationInvoker => {
  // Beneath the caller's context: `invokePromise` starts a fresh, empty-context fiber that would otherwise
  // fall back to Effect's native tracer, whose spans never reach OpenTelemetry.
  const withFallbackTracer = <A, E>(effect: Effect.Effect<A, E>): Effect.Effect<A, E> =>
    tracer === undefined
      ? effect
      : effect.pipe(
          Effect.updateContext((context: Context.Context<never>) =>
            Context.merge(Context.make(Tracer.Tracer, tracer), context),
          ),
        );

  const pubsub = Effect.runSync(PubSub.unbounded<OperationInvoker.InvocationEvent>());
  const pendingCount = Effect.runSync(Ref.make(0));
  const pendingFibers = new Set<Fiber.Fiber<any>>();

  // Scheduled invocations are detached: they stay out of the caller's child set, so a parent that does not
  // await them is neither woken by nor kept alive by their exit.
  const spawn = <I, O>(
    op: Operation.Definition<I, O>,
    input: I,
    options: Operation.InvokeOptions | undefined,
    detached: boolean,
  ): Effect.Effect<Process.Process<I, O, never>> =>
    Effect.gen(function* () {
      if (options?.on === 'edge' && options.spaceId === undefined) {
        return yield* Effect.die(new Error(`Operation '${op.meta.key}' requested edge execution without a spaceId.`));
      }
      const parentThread = yield* Trace.CurrentThread;
      const toolCallId = options?.tracing?.toolCallId ?? (yield* Trace.CurrentToolCall);
      // A script operation is spawned as itself: the manager runs its code. Every other operation
      // spawns the process that runs its handler.
      // A script runs no wrapping handler, so the caller's guard admits it here instead.
      if (Operation.isScript(op)) {
        yield* OperationProcess.admitOperation(op, input);
      }
      const definition = Operation.isScript(op) ? op : OperationProcess.make(op);
      const conversation = options?.conversation;
      const handle = yield* Process.spawn(definition, input, {
        ...(detached ? { parentProcessId: undefined } : {}),
        // Spread only when set: an explicit `undefined` would override the origin a parent passes down.
        ...(origin !== undefined ? { origin } : {}),
        traceMeta: {
          ...options?.tracing,
          ...(parentThread !== undefined ? { parentThread } : {}),
          ...(toolCallId !== undefined ? { toolCallId } : {}),
        },
        // Notifications ride the process manager: forward `notify` onto the spawned process's params.
        notify: options?.notify,
        environment: {
          ...(options?.spaceId !== undefined ? { space: options.spaceId } : {}),
          ...(options?.conversation !== undefined ? { conversation: options.conversation } : {}),
        },
        // The conversation an invocation names is the session it works for (`Agent.currentSession` reads it).
        ...(conversation !== undefined
          ? {
              annotations: Annotation.buildDictionary((dictionary) => {
                Annotation.setDictionary(dictionary, Process.SessionAnnotation, conversation);
              }),
            }
          : {}),
        ...(options?.on === 'edge' && options.spaceId !== undefined
          ? { location: { kind: 'edge', space: options.spaceId } as const }
          : {}),
      }).pipe(Effect.provideService(Process.ManagerService, manager));
      markWork('process.input-submitted');
      return handle;
    }).pipe(
      Effect.withSpan('ProcessOperationInvoker.invoke', {
        attributes: { [SpanAttributes.OPERATION.key]: op.meta.key.toString() },
      }),
    );

  /**
   * {@link Process.awaitOutput} for a process spawned on EDGE, failing if EDGE has not accepted it
   * within `remoteAcceptTimeout`. The unaccepted spawn is terminated rather than left queued, so a
   * caller that gave up does not start the operation when EDGE comes back.
   */
  const awaitRemoteOutput = <O>(handle: Process.Process<any, O, any>, key: string): Effect.Effect<O> =>
    Effect.raceFirst(
      Process.awaitOutput(handle),
      Effect.sleep(remoteAcceptTimeout).pipe(
        Effect.andThen(() =>
          handle.status.state === Process.State.STARTING
            ? handle.terminate().pipe(
                // Best effort: the host is presumed unreachable, so reading back its state may die too.
                Effect.catchCause(() => Effect.void),
                Effect.andThen(
                  Effect.die(
                    new RemoteRuntimeUnreachableError({
                      message: `EDGE did not accept '${key}' within ${Duration.format(remoteAcceptTimeout)}.`,
                    }),
                  ),
                ),
              )
            : Effect.never,
        ),
      ),
    );

  /** Whether `options` send the call through `remote` rather than spawning it. */
  const goesRemote = (options: Operation.InvokeOptions | undefined): boolean =>
    options?.on === 'edge' && options.spaceId !== undefined && remote !== undefined;

  /**
   * The remote request carries only the space, so a call that needs its `conversation` or `notify` is refused
   * rather than run without them; `tracing` only groups traces and is not forwarded.
   */
  const refuseUnforwardable = (
    op: Operation.Definition.Any,
    options: Operation.InvokeOptions | undefined,
  ): Effect.Effect<void> =>
    goesRemote(options) && (options?.conversation !== undefined || options?.notify !== undefined)
      ? Effect.die(new Error(`Operation '${op.meta.key}' cannot run on EDGE with a conversation or notify option.`))
      : Effect.void;

  /**
   * The output of `op`, run on EDGE through `remote`: by its deployment id when it has one, else as the operation
   * EDGE hosts under its key. Input and output cross the wire in their encoded form.
   */
  const invokeRemote = <I, O>(
    op: Operation.Definition<I, O>,
    input: I,
    options: Operation.InvokeOptions & { spaceId: NonNullable<Operation.InvokeOptions['spaceId']> },
    invoker: Effect.Effect<RemoteOperationInvoker.Invoker>,
  ): Effect.Effect<O> =>
    Effect.gen(function* () {
      yield* refuseUnforwardable(op, options);
      yield* Verifier.refuseRestricted(`Operation "${op.meta.key}" on EDGE`);
      const encoded = yield* Schema.encodeEffect(op.input)(input).pipe(Effect.orDie);
      const target = op.meta.deployedId ?? String(op.meta.key);
      const output = yield* (yield* invoker).invoke(DxosContext.default(), target, encoded, {
        spaceId: options.spaceId,
      });
      return yield* Schema.decodeUnknownEffect(op.output)(output).pipe(Effect.orDie);
    }).pipe(
      Effect.withSpan('ProcessOperationInvoker.invokeRemote', {
        attributes: { [SpanAttributes.OPERATION.key]: op.meta.key.toString() },
      }),
    );

  /**
   * Runs `op` to its output: on EDGE through `remote` when asked for and available, else as a process.
   *
   * A script operation is not looked up in the handler set — it carries code, not a closure — so it
   * goes to the runtime that runs scripts: this one through {@link Process.Manager.runScript}, or
   * EDGE as the operation it hosts under the same key.
   */
  const run = <I, O>(
    op: Operation.Definition<I, O>,
    input: I,
    options: Operation.InvokeOptions | undefined,
    detached: boolean,
  ): Effect.Effect<O> =>
    Operation.isScript(op) && options?.on === 'edge'
      ? options.spaceId === undefined
        ? Effect.die(new Error(`Script operation '${op.meta.key}' requested edge execution without a spaceId.`))
        : runScriptRemote(op, input, { ...options, spaceId: options.spaceId })
      : goesRemote(options) && options?.spaceId !== undefined && remote !== undefined
        ? invokeRemote(op, input, { ...options, spaceId: options.spaceId }, remote)
        : spawn(op, input, options, detached).pipe(
            Effect.flatMap((handle) =>
              options?.on === 'edge' && !detached
                ? awaitRemoteOutput(handle, op.meta.key.toString())
                : Process.awaitOutput(handle),
            ),
          );

  /**
   * A script operation's run on EDGE: one request to the operation host, as any other remote
   * operation. Locally it needs nothing of its own — the manager's `spawn` takes the script
   * operation as it is, and the result comes back through {@link Process.awaitOutput} like any output.
   */
  const runScriptRemote = <I, O>(
    op: Operation.ScriptDefinition<I, O>,
    input: I,
    options: Operation.InvokeOptions & { spaceId: NonNullable<Operation.InvokeOptions['spaceId']> },
  ): Effect.Effect<O> =>
    remote === undefined
      ? Effect.die(new Error(`Script operation '${op.meta.key}' cannot run on EDGE: this stack has no operation host.`))
      : invokeRemote(op, input, options, remote);

  const invoke: Operation.OperationService['invoke'] = <I, O>(
    op: Operation.Definition<I, O>,
    ...args: any[]
  ): Effect.Effect<O> => {
    const input = args[0] as I;
    const options = args[1] as Operation.InvokeOptions | undefined;
    return Effect.gen(function* () {
      const output = yield* run(op, input, options, false);
      yield* PubSub.publish(pubsub, { operation: op, input, output, timestamp: Date.now() });
      return output;
    }).pipe(
      Effect.tapCause((cause) =>
        Effect.sync(() => {
          if (!Cause.hasInterruptsOnly(cause)) {
            log.error('operation invocation failed', { opKey: op.meta.key, cause: Cause.pretty(cause) });
          }
        }),
      ),
      withFallbackTracer,
    );
  };

  const schedule: Operation.OperationService['schedule'] = <I, O>(
    op: Operation.Definition<I, O>,
    ...args: any[]
  ): Effect.Effect<void> => {
    const input = args[0] as I;
    const options = args[1] as Operation.InvokeOptions | undefined;
    return Effect.gen(function* () {
      // Before detaching: the scheduled call's own failure is only logged, so the caller would never see this one.
      yield* refuseUnforwardable(op, options);
      yield* Ref.update(pendingCount, (count) => count + 1);
      // Through the output, not just the spawn: `awaitFollowups` waits for the operation to finish.
      const fiber = yield* run(op, input, options, true).pipe(
        Effect.ensuring(Ref.update(pendingCount, (count) => count - 1)),
        Effect.tapCause((cause) =>
          Effect.sync(() => {
            if (Cause.hasInterruptsOnly(cause)) {
              log.warn('scheduled operation interrupted', { opKey: op.meta.key });
            } else {
              log.error('scheduled operation failed', { opKey: op.meta.key, cause: Cause.pretty(cause) });
            }
          }),
        ),
        Effect.ignore,
        Effect.forkDetach,
      );
      pendingFibers.add(fiber);
      fiber.addObserver(() => {
        pendingFibers.delete(fiber);
      });
    }).pipe(withFallbackTracer);
  };

  const invokePromise: Operation.OperationService['invokePromise'] = async <I, O>(
    op: Operation.Definition<I, O>,
    ...args: any[]
  ): Promise<{ data?: O; error?: Error }> => {
    try {
      // Called from outside Effect, typically a UI handler: the operation should reach its effect without waiting on
      // the render that handler started. Processes it spawns keep the scheduler for their later alarms and events.
      const data = await EffectEx.runAndForwardErrors(
        invoke(op, ...args).pipe(Effect.provideService(Scheduler.Scheduler, promptScheduler)) as Effect.Effect<
          O,
          Error
        >,
      );
      return { data };
    } catch (error) {
      return { error: error instanceof Error ? error : new Error(String(error)) };
    }
  };

  return {
    invoke,
    schedule,
    invokePromise,
    invocations: pubsub,
    pendingFollowups: Ref.get(pendingCount),
    awaitFollowups: Effect.suspend(() => Fiber.awaitAll(globalThis.Array.from(pendingFibers)).pipe(Effect.asVoid)),
    // A process-backed invocation has no path that skips publishing its event.
    _invokeCore: (op, input, options) => invoke(op, input, options),
  };
};

/**
 * Provides `Operation.Service` (and {@link Service}, its full surface) by running every invocation as a
 * process spawned through {@link Process.ManagerService}.
 */
export const layer: Layer.Layer<Operation.Service | Service, never, Process.ManagerService> = Layer.effectContext(
  Effect.gen(function* () {
    const manager = yield* Process.ManagerService;
    // A host provides `Database.Origin` to label what its root invocations write, e.g. `user` for an app's UI.
    const origin = yield* Database.Origin;
    const tracer = yield* Effect.tracer;
    const remote = yield* Effect.serviceOption(RemoteOperationInvoker.Service);
    const invoker = make({
      manager,
      origin,
      tracer,
      remote: Option.getOrUndefined(Option.map(remote, (remoteInvoker) => Effect.succeed(remoteInvoker))),
    });
    return Context.make(Operation.Service, invoker).pipe(Context.add(Service, invoker));
  }),
);
