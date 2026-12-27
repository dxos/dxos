//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Context from 'effect/Context';
import * as Effect from 'effect/Effect';
import * as Scope from 'effect/Scope';
import * as Tracer from 'effect/Tracer';

import { EdgeServices } from '@dxos/compute-runtime';
import * as Cancellation from '@dxos/compute/Cancellation';
import * as Operation from '@dxos/compute/Operation';
import * as Process from '@dxos/compute/Process';
import * as ServiceBroker from '@dxos/compute/ServiceBroker';
import * as Trace from '@dxos/compute/Trace';
import { Obj, Registry } from '@dxos/echo';
import { messageOf } from '@dxos/errors';
import { log } from '@dxos/log';
import type { PluginProtocol, TraceProtocol } from '@dxos/protocols';

//
// The per-call context operation-service gives a handler, rebuilt from the `InvocationScope` (EDGE-PLUGINS F-5.6).
//

/** Bound on draining the trace sink at the end of an invocation: a wedged sink must not hold the handler. */
const SINK_DRAIN_TIMEOUT = 10_000;

type Handler = Operation.WithHandler<Operation.Definition.Any>;

/**
 * What a handler gets without declaring: `Operation.Service`, which `Operation.withHandler` admits for every handler,
 * and the services `@dxos/compute` reads optionally (`Cancellation.signal`, a skill's registry lookup).
 */
const AMBIENT = [Operation.Service, Cancellation.Service, Registry.Service];

/**
 * What a nested call in `target` carries from the invocation: the space-bound services only within the invocation's
 * own space, since EDGE bound them to it.
 */
export const contextFor = (
  context: PluginProtocol.InvocationContext | undefined,
  spaceId: string | undefined,
  target: string | undefined,
): PluginProtocol.InvocationContext => {
  if (context === undefined) {
    return {};
  }
  const { accessTokenService, workingSet, agent, ...unbound } = context;
  return target === spaceId ? context : unbound;
};

/**
 * Runs a handler as any host runs an operation: in a fresh context of only the services it declares, resolved from the
 * invocation's stack and released when it returns. It keeps the caller's span, so its trace stays under the caller's.
 */
export const runFresh = (
  handler: Handler,
  input: unknown,
  broker: ServiceBroker.ServiceBroker,
): Effect.Effect<unknown, unknown> =>
  Effect.scoped(
    Effect.flatMap(EdgeServices.resolveContext([...AMBIENT, ...handler.services]), (declared) =>
      handler.handler(input).pipe(Effect.updateContext((outer: Context.Context<never>) => fresh(outer, declared))),
    ),
  ).pipe(Effect.provideService(ServiceBroker.ServiceBroker, broker));

/** What a run keeps of its caller's context: the scope the run's services are released with, and the caller's span. */
const CARRIED = [Scope.Scope.key, Tracer.ParentSpan.key];

/** `declared`, with the {@link CARRIED} entries of `outer`. */
const fresh = (outer: Context.Context<never>, declared: Context.Context<never>): Context.Context<unknown> => {
  const entries = new Map(declared.mapUnsafe);
  for (const key of CARRIED) {
    if (outer.mapUnsafe.has(key)) {
      entries.set(key, outer.mapUnsafe.get(key));
    }
  }
  return Context.makeUnsafe<unknown>(entries);
};

/**
 * Forwards an invocation's trace messages to the caller's sink, and tracks the RPC calls so they are drained before the
 * invocation returns: a call still pending pins the RPC session, and with it the invocation (DX-1138).
 */
export class TraceForwarder {
  readonly #sink: PluginProtocol.TraceSink | undefined;
  readonly #meta: Trace.Meta;
  readonly #pending = new Set<Promise<unknown>>();

  constructor(sink: PluginProtocol.TraceSink | undefined, meta: Trace.Meta) {
    this.#sink = sink;
    this.#meta = meta;
  }

  /** The `traceService` of the handler's function context. */
  readonly service: TraceProtocol.TraceService = {
    write: (events) => {
      const timestamp = Date.now();
      for (const event of events) {
        this.#write({
          meta: this.#meta,
          isEphemeral: event.isEphemeral,
          events: [{ type: event.key, timestamp, data: event.data }],
        });
      }
    },
  };

  start(info: { key: string; name?: string }): void {
    this.#write({
      meta: this.#meta,
      isEphemeral: Trace.OperationStart.isEphemeral,
      events: [{ type: Trace.OperationStart.key, timestamp: Date.now(), data: info }],
    });
  }

  end(info: { key: string; name?: string }, error: unknown): void {
    this.#write({
      meta: this.#meta,
      isEphemeral: Trace.OperationEnd.isEphemeral,
      events: [
        {
          type: Trace.OperationEnd.key,
          timestamp: Date.now(),
          data: {
            ...info,
            outcome: error === undefined ? 'success' : 'failure',
            error: error === undefined ? undefined : (messageOf(error) ?? String(error)),
            errorCode: Process.RunAgainError.is(error) ? Process.RUN_AGAIN_ERROR_CODE : undefined,
          },
        },
      ],
    });
  }

  /** Awaits every pending write, bounded. */
  async drain(): Promise<void> {
    if (this.#pending.size === 0) {
      return;
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<void>((resolve) => {
      timer = setTimeout(resolve, SINK_DRAIN_TIMEOUT);
    });
    try {
      await Promise.race([Promise.allSettled([...this.#pending]), timeout]);
    } finally {
      clearTimeout(timer);
    }
  }

  #write(data: Trace.MessageData): void {
    if (this.#sink === undefined) {
      return;
    }
    // A trace that cannot be delivered must not change the operation's outcome.
    try {
      const pending = Promise.resolve(this.#sink.write(Obj.toJSON(Obj.make(Trace.Message, data)))).catch((error) =>
        log.warn('could not forward a trace message', { error }),
      );
      this.#pending.add(pending);
      void pending.finally(() => this.#pending.delete(pending));
    } catch (error) {
      log.warn('could not forward a trace message', { error });
    }
  }
}

/**
 * The handler's cancellation signal, aborted when the caller's `waitForCancel` resolves while the invocation runs.
 * `dispose` releases the caller's stub, whose pending call otherwise pins the invocation (DX-1138).
 */
export const listenForCancel = (
  cancellation: PluginProtocol.CancellationSignal | undefined,
): { readonly signal: AbortSignal; readonly dispose: () => void } => {
  const controller = new AbortController();
  if (cancellation !== undefined) {
    // The caller also settles the call when the invocation ends, after which aborting is harmless.
    void cancellation.waitForCancel().then(
      () => controller.abort(),
      () => {},
    );
  }
  return {
    signal: controller.signal,
    dispose: () => {
      for (const target of [cancellation?.waitForCancel, cancellation]) {
        disposeStub(target);
      }
    },
  };
};

/** Disposes a Workers RPC stub; a plain value (in-process tests) or a stub already disposed is ignored. */
const disposeStub = (target: unknown): void => {
  if ((typeof target === 'object' || typeof target === 'function') && target !== null && Symbol.dispose in target) {
    const dispose = Reflect.get(target, Symbol.dispose);
    if (typeof dispose === 'function') {
      try {
        Reflect.apply(dispose, target, []);
      } catch {
        // Already disposed.
      }
    }
  }
};
