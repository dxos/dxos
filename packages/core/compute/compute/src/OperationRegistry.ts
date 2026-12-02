//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Context from 'effect/Context';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Option from 'effect/Option';

import { Database, Filter, Query } from '@dxos/echo';
import * as EffectEx from '@dxos/effect/EffectEx';

import { NoHandlerError } from './errors.ts';
import * as Operation from './Operation.ts';
import * as OperationHandlerSet from './OperationHandlerSet.ts';

export interface OperationRegistry {
  /**
   * Resolve an operation by key.
   */
  resolve(key: string): Effect.Effect<Option.Option<Operation.Definition.Any>>;
}

export class Service extends Context.Service<Service, OperationRegistry>()('@dxos/operation/OperationRegistry') {}

/**
 * Resolve an operation by key.
 */
export const resolve: (key: string) => Effect.Effect<Option.Option<Operation.Definition.Any>, never, Service> = (
  ...args: Parameters<Context.Service.Shape<typeof Service>['resolve']>
) => Service.use((service) => service.resolve(...args));

export const layer: Layer.Layer<Service, never, Database.Service | OperationHandlerSet.OperationHandlerProvider> =
  Layer.effect(
    Service,
    Effect.gen(function* () {
      const database = yield* Database.Service;
      const handlerSet = yield* OperationHandlerSet.OperationHandlerProvider;
      return {
        resolve: (key: string) =>
          Database.query(Query.select(Filter.and(Filter.type(Operation.PersistentOperation), Filter.key(key))))
            .first.pipe(
              Effect.flatMap((result) => Effect.fromOption(result)),
              Effect.map(Operation.deserialize),
              Effect.catchTag('NoSuchElementError', () => OperationHandlerSet.getHandlerByKey(handlerSet, key)),
              Effect.option,
            )
            .pipe(Effect.provideService(Database.Service, database)),
      };
    }),
  );

/** A call on an operation by its key alone: what a script or a sandbox sends the host. */
export type InvokeRequest = {
  readonly key: string;
  readonly input?: unknown;
  readonly options?: Operation.InvokeOptions;
};

/**
 * The host's end of operation calls made by key. Each call runs the operation the key names, as the registry finds
 * it, so that operation's own input schema, services and permissions apply rather than whatever the caller held.
 */
export interface Host {
  invoke(request: InvokeRequest): Effect.Effect<unknown, NoHandlerError>;
  schedule(request: InvokeRequest): Effect.Effect<void, NoHandlerError>;
}

/** A {@link Host} that finds each operation in `registry` and runs it with `invoker`. */
export const host = (registry: OperationRegistry, invoker: Operation.OperationService): Host => {
  const find = (key: string) =>
    registry
      .resolve(key)
      .pipe(
        Effect.flatMap(Option.match({ onNone: () => Effect.fail(new NoHandlerError(key)), onSome: Effect.succeed })),
      );
  return {
    invoke: ({ key, input, options }) =>
      Effect.flatMap(find(key), (definition) => invoker.invoke(definition, input, options)),
    schedule: ({ key, input, options }) =>
      Effect.flatMap(find(key), (definition) => invoker.schedule(definition, input, options)),
  };
};

/**
 * The `Operation.Service` a script or sandbox calls: it sends each call to `host` as its key and input, so the code
 * that makes the call needs neither the operation's handler nor its definition.
 */
export const forward = (host: Host): Operation.OperationService => {
  const request = (op: Operation.Definition.Any, input: unknown, options?: Operation.InvokeOptions): InvokeRequest => ({
    key: op.meta.key,
    input,
    ...(options === undefined ? {} : { options }),
  });
  const invoke = (op: Operation.Definition.Any, input?: unknown, options?: Operation.InvokeOptions) =>
    host.invoke(request(op, input, options));
  return {
    invoke: invoke as Operation.OperationService['invoke'],
    schedule: ((op: Operation.Definition.Any, input?: unknown, options?: Operation.InvokeOptions) =>
      host.schedule(request(op, input, options)).pipe(Effect.orDie)) as Operation.OperationService['schedule'],
    invokePromise: ((op: Operation.Definition.Any, input?: unknown, options?: Operation.InvokeOptions) =>
      EffectEx.runPromise(invoke(op, input, options)).then(
        (data) => ({ data }),
        (error: unknown) => ({ error: error instanceof Error ? error : new Error(String(error)) }),
      )) as Operation.OperationService['invokePromise'],
  };
};
