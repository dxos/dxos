//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Option from 'effect/Option';

import * as Operation from '@dxos/compute/Operation';
import * as Service from '@dxos/compute/Service';
import { type Database } from '@dxos/echo';
import { invariant } from '@dxos/invariant';
import { log } from '@dxos/log';
import { type EdgeFunctionEnv, ErrorCodec } from '@dxos/protocols';

import * as HostContext from './HostContext.ts';
import { handOffWorkingSet } from './working-set.ts';

/** Other deployed operations, invoked through the host's `FunctionsService`; unavailable when the host has none. */
export const operation = Service.provide(Operation.Service, {
  lifecycle: 'application',
  make: () =>
    Layer.unwrap(
      Effect.gen(function* () {
        const router = yield* Effect.serviceOption(HostContext.FunctionsRouter);
        const database = yield* Effect.serviceOption(HostContext.SpaceDatabase);
        return Option.match(router, {
          onNone: () => unavailableOperationServiceLayer,
          onSome: (functionsService) =>
            makeOperationServiceLayer(functionsService, Option.getOrUndefined(database)?.db),
        });
      }),
    ),
});

/**
 * Backs `Operation.Service` with the EDGE-provided `FunctionsService` so that operation
 * handlers can invoke other deployed operations remotely. The `deployedId` on the operation
 * definition is used as the routing key.
 *
 * @internal Exported for testing.
 */
export const makeOperationServiceLayer = (
  functionsService: EdgeFunctionEnv.FunctionsService,
  /** The invoking operation's database, whose working set the callee starts from (`handOffWorkingSet`). */
  database?: Database.Database,
): Layer.Layer<Operation.Service> => {
  const invokeRemote = async (
    op: Operation.Definition.Any,
    input: unknown,
    options?: Operation.InvokeOptions,
    signal?: AbortSignal,
  ): Promise<{ data?: unknown; error?: Error }> => {
    invariant(op.meta.deployedId, `Operation '${op.meta.key}' has no deployedId; cannot invoke remotely.`);
    const deployedId = op.meta.deployedId;
    const result = await handOffWorkingSet(database, undefined, () => {
      // An interrupted caller's promise runs on, so a call cancelled while the working set saved must not dispatch.
      signal?.throwIfAborted();
      return functionsService.invoke(deployedId, input, {
        spaceId: options?.spaceId,
        // Forward the conversation DXN so the remote runtime can rebuild conversation-scoped
        // services (e.g. `HarnessService`) needed by operations like `GetContext`.
        conversation: options?.conversation,
      });
    });
    if (result._kind === 'success') {
      return { data: result.data };
    }
    return { error: ErrorCodec.decode(result.error) };
  };

  return Layer.succeed(Operation.Service, {
    invoke: ((op: Operation.Definition.Any, input: unknown, options?: Operation.InvokeOptions) =>
      Effect.tryPromise((signal) => invokeRemote(op, input, options, signal)).pipe(
        Effect.orDie,
        Effect.flatMap((outcome) =>
          outcome.error ? Effect.die(outcome.error) : Effect.succeed(outcome.data as never),
        ),
      )) as Operation.OperationService['invoke'],
    schedule: ((op: Operation.Definition.Any, input: unknown, _options?: Operation.InvokeOptions) =>
      Effect.sync(() => {
        // Dropped rather than asserted: `schedule` is typed `Effect<void, never>`, so failing an
        // unroutable followup would take its caller down with it — a handler that imported a
        // definition directly (no `deployedId`, e.g. `observability.sendEvent` scheduled by
        // `space.addObject`) must not fail the operation that emitted it.
        if (!op.meta.deployedId) {
          log.warn('scheduled operation dropped: no deployedId, cannot schedule remotely', {
            key: String(op.meta.key),
          });
          return;
        }
        // Fire and forget — schedule is intentionally non-awaiting.
        void functionsService.invoke(op.meta.deployedId, input).catch(() => {
          // Swallow errors — schedule is observability-only.
        });
      })) as Operation.OperationService['schedule'],
    invokePromise: ((op: Operation.Definition.Any, input: unknown, options?: Operation.InvokeOptions) =>
      invokeRemote(op, input, options).catch((error: unknown) => ({
        error: error instanceof Error ? error : new Error(String(error)),
      }))) as Operation.OperationService['invokePromise'],
  } satisfies Operation.OperationService);
};

const unavailableOperationServiceLayer = Layer.succeed(Operation.Service, {
  invoke: () => Effect.die('Operation.Service is not available: missing functionsService in EDGE context.'),
  // Warn rather than die, for the same reason the routable variant drops unroutable followups.
  schedule: (op: Operation.Definition.Any) =>
    Effect.sync(() => {
      log.warn('scheduled operation dropped: missing functionsService in EDGE context', {
        key: String(op.meta.key),
      });
    }),
  invokePromise: async () => ({
    error: new Error('Operation.Service is not available: missing functionsService in EDGE context.'),
  }),
} as Operation.OperationService);
