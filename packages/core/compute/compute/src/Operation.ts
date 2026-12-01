//
// Copyright 2025 DXOS.org
//

// @import-as-namespace

import * as Cause from 'effect/Cause';
import * as Context from 'effect/Context';
import * as Effect from 'effect/Effect';
import type * as Exit from 'effect/Exit';
import * as Function from 'effect/Function';
import * as Layer from 'effect/Layer';
import * as Option from 'effect/Option';
import * as Pipeable from 'effect/Pipeable';
import * as Rpc from 'effect/rpc/Rpc';
import * as RpcGroup from 'effect/rpc/RpcGroup';
import * as Schema from 'effect/Schema';
import * as Schema$ from 'effect/Schema';
import * as Scope from 'effect/Scope';
import * as Struct from 'effect/Struct';
import type * as Types from 'effect/Types';

import { Annotation, DXN, Entity, JsonSchema, type Key, Obj, Ref, Type } from '@dxos/echo';
import { getProxyTarget, isProxy } from '@dxos/echo/internal';
import { BaseError } from '@dxos/errors';
import { assertArgument, invariant } from '@dxos/invariant';
import { EntityId, type URI } from '@dxos/keys';
import { log } from '@dxos/log';
import { Requirement } from '@dxos/permission';

import { type NoHandlerError, RunAgainError } from './errors.ts';
import type { Operation } from './index.ts';
import type * as Process from './Process.ts';
import type * as StorageService from './StorageService.ts';
import type * as Trace from './Trace.ts';

/**
 * Schema type that accepts any Encoded form but requires no Context.
 * This allows ECHO object schemas where Type !== Encoded due to [KindId] symbol.
 */
type Schema<T> = Schema$.Codec<T, any, never, never>;

export const DefinitionTypeId = '~@dxos/operation/OperationDefinition' as const;
export type DefinitionTypeId = typeof DefinitionTypeId;

/**
 * What every operation value has: its schemas, its metadata and the services its code requires.
 *
 * A {@link Definition} (the ECHO entity) and a {@link WithHandler} (a definition with code bound to
 * it in this process) are both one, so invocation, handler sets and tool names take a signature.
 */
export interface Signature<I, O, S = any> extends Pipeable.Pipeable, Definition.Variance<I, O, S> {
  /**
   * Input schema for the operation.
   */
  readonly input: Schema<I>;
  /**
   * Output schema for the operation.
   */
  readonly output: Schema<O>;

  readonly meta: {
    readonly key: DXN.DXN;
    readonly name?: string;
    readonly version?: string;
    readonly description?: string;
    /**
     * Phosphor icon identifier in `ph--<name>--<variant>` format (e.g. `ph--file-text--regular`).
     */
    readonly icon?: string;
    /**
     * Deployment ID for remote invocation.
     * Assigned by the EDGE function service when deployed.
     */
    readonly deployedId?: string;

    /**
     * Dictionary of annotations for the operation.
     */
    // TODO(dmaretskyi): Make required, but this complicates `make` to fill in defaults.
    readonly annotations?: Annotation.Dictionary;

    /**
     * When true, this operation is not serialized into the hypergraph registry.
     * Use for UI-only operations that should not be discoverable by the AI agent.
     */
    readonly skipRegistry?: boolean;
  };

  /**
   * Execution mode for the operation.
   * - 'sync': Operation completes synchronously (fast, UI-blocking acceptable).
   * - 'async': Operation may take time (should not block UI).
   */
  readonly executionMode: 'sync' | 'async';

  /**
   * ECHO types the operation uses.
   * Ensures types are available when the operation is executed remotely.
   */
  readonly types: readonly Type.AnyEntity[];

  /**
   * Effect services required by this operation.
   * These services will be automatically provided to the handler at invocation time.
   */
  readonly services: readonly Context.Key<S, unknown>[];
}

export declare namespace Signature {
  export type Any = Signature<any, any, any>;
}

/**
 * The definition of an operation: an ECHO entity of kind `operation`.
 *
 * Declared in code with {@link make} it lives in the registry and is addressed by its key DXN; added
 * to a database it is addressed by id. Both are the same type, and both are what a query for
 * {@link Definition} returns. Code is not part of it: a handler is bound with {@link withHandler},
 * which makes a {@link WithHandler}, a plain value that is never stored.
 */
export interface Definition<I, O, S = any>
  extends Signature<I, O, S>, Omit<Schema$.Schema.Type<typeof Stored>, 'executionMode'>, Type.KindInstance {}

/**
 * Namespace for OperationDefinition helper types.
 */
export declare namespace Definition {
  export interface Variance<I, O, S> {
    [DefinitionTypeId]: {
      readonly _Input: Types.Contravariant<I>;
      readonly _Output: Types.Covariant<O>;
      readonly _Services: Types.Covariant<S>;
    };
  }

  /**
   * Any operation definition, regardless of input/output types.
   */
  export type Any = Definition<any, any, any>;

  /**
   * Extract the input type from an operation definition.
   */
  export type Input<T extends Signature.Any> = T extends Variance<infer I, infer _O, infer _S> ? I : never;

  /**
   * Extract the output type from an operation definition.
   */
  export type Output<T extends Signature.Any> = T extends Variance<infer _I, infer O, infer _S> ? O : never;

  /**
   * Extract the service identifier types from an operation's services array.
   * Returns `never` if the operation has no services declared.
   */
  export type Services<T extends Signature.Any> = T extends Variance<infer _I, infer _O, infer S> ? S : never;

  export type HandlerType<T extends Signature.Any> =
    T extends Variance<infer I, infer O, infer S> ? Handler<I, O, any, S> : never;
}

/**
 * Runtime handler for an Operation.
 */
export type Handler<I, O, E = Error, R = never> = (input: I) => Effect.Effect<O, E, R>;

/**
 * A definition with the code that runs it, bound in this process by {@link withHandler}.
 *
 * A plain value, not an entity: code cannot be stored or replicated. It carries the definition's
 * signature, so it is invoked and put in a handler set like a definition; `definition` is the entity
 * to store, query or reference.
 */
export type WithHandler<T extends Signature.Any> = Signature<
  Definition.Input<T>,
  Definition.Output<T>,
  Definition.Services<T>
> & {
  readonly definition: Definition<Definition.Input<T>, Definition.Output<T>, Definition.Services<T>>;
  readonly handler: Definition.HandlerType<T>;
};

export const LazyHandlerTypeId = '~@dxos/operation/LazyHandler' as const;
export type LazyHandlerTypeId = typeof LazyHandlerTypeId;

/**
 * A definition paired with the module that implements it. The pairing is TYPED — the loaded
 * module's default must be `WithHandler<Def>` for the same `Def` — so a definition can no longer be
 * wired to another operation's handler and fail only at dispatch.
 */
export interface LazyHandler<Def extends Signature.Any = Signature.Any> {
  readonly [LazyHandlerTypeId]: LazyHandlerTypeId;
  readonly definition: Def;
  readonly load: () => Promise<{ default: WithHandler<Def> }>;
}

/** Whether a value is a {@link LazyHandler}. */
export const isLazyHandler = (value: unknown): value is LazyHandler =>
  typeof value === 'object' && value !== null && LazyHandlerTypeId in value;

/**
 * Pairs a definition with a lazily-imported handler module, keeping the handler body out of the
 * static graph while checking that it implements THIS definition.
 *
 * @example
 * ```ts
 * GetBlueskyTargets.pipe(Operation.lazyHandler(() => import('./get-bluesky-targets')))
 * ```
 */
export const lazyHandler: {
  <Def extends Signature<any, any>>(load: () => Promise<{ default: WithHandler<Def> }>): (op: Def) => LazyHandler<Def>;
  <Def extends Signature<any, any>>(op: Def, load: () => Promise<{ default: WithHandler<Def> }>): LazyHandler<Def>;
} = (<Def extends Signature<any, any>>(
  opOrLoad: Def | (() => Promise<{ default: WithHandler<Def> }>),
  load?: () => Promise<{ default: WithHandler<Def> }>,
) => {
  const make = (op: Def, loader: () => Promise<{ default: WithHandler<Def> }>): LazyHandler<Def> => ({
    [LazyHandlerTypeId]: LazyHandlerTypeId,
    definition: op,
    load: loader,
  });
  return load === undefined
    ? (op: Def) => make(op, opOrLoad as () => Promise<{ default: WithHandler<Def> }>)
    : make(opOrLoad as Def, load);
}) as any;

/**
 * Checks if a value carries an operation signature: a {@link Definition} or a {@link WithHandler}.
 */
export const isOperationDefinition = (value: unknown): value is Signature.Any => {
  return typeof value === 'object' && value !== null && DefinitionTypeId in value;
};

/**
 * Checks if a value is an operation with a handler.
 */
export const isOperationWithHandler = (value: unknown): value is WithHandler<Signature.Any> => {
  return isOperationDefinition(value) && 'handler' in value;
};

/**
 * Props for creating an Operation definition.
 * Derived from OperationDefinition with executionMode made optional (defaults to 'async').
 */
export type Props<I, O> = Omit<Signature<I, O>, DefinitionTypeId | 'pipe' | 'executionMode' | 'types' | 'services'> & {
  readonly executionMode?: 'sync' | 'async';
  readonly types?: Signature<I, O>['types'];
  readonly services?: Signature<I, O>['services'];
};

/**
 * Declares an operation. The result is a {@link Definition} entity: add it to a registry to make it
 * discoverable and referable by key, or to a database to store it.
 * Applies default executionMode of 'async' if not specified.
 * The returned type preserves the literal types of props (including services).
 */
export const make = <const P extends Types.NoExcessProperties<Props<any, any>, P>>(
  props: P,
): Definition<
  Schema$.Schema.Type<P['input']>,
  Schema$.Schema.Type<P['output']>,
  Context.Service.Identifier<NonNullable<P['services']>[number]>
> => {
  // Boundary cast: `build` returns the erased `Definition.Any`; the props carry the precise types.
  return build(props, { id: 'static' }) as any;
};

/**
 * Attaches a handler to an Operation definition.
 * The handler may use any services declared in the operation, plus Operation.Service (always available).
 * Dual API: can be called directly or used in a pipe.
 *
 * @example
 * ```ts
 * const MyOp = Operation.make({
 *   input: Schema.Void,
 *   output: Schema.Void,
 *   meta: { key: 'my-op' },
 *   services: [DatabaseService],
 * });
 *
 * // Direct call - handler can use DatabaseService
 * const op = Operation.withHandler(MyOp, (input) =>
 *   Effect.gen(function* () {
 *     const db = yield* DatabaseService;
 *     return {};
 *   }),
 * );
 *
 * // Piped call
 * const op = MyOp.pipe(Operation.withHandler((input) => Effect.succeed({})));
 * ```
 */
export const withHandler: {
  <Def extends Signature<any, any>, E = never>(
    handler: Handler<Definition.Input<Def>, Definition.Output<Def>, E, Definition.Services<Def> | Service>,
  ): (op: Def) => WithHandler<Def>;
  <Def extends Signature<any, any>, E = never>(
    op: Def,
    handler: Handler<Definition.Input<Def>, Definition.Output<Def>, E, Definition.Services<Def> | Service>,
  ): WithHandler<Def>;
} = <Def extends Signature<any, any>, E = never>(
  opOrHandler: Def | Handler<Definition.Input<Def>, Definition.Output<Def>, E, Definition.Services<Def> | Service>,
  handler?: Handler<Definition.Input<Def>, Definition.Output<Def>, E, Definition.Services<Def> | Service>,
): any =>
  handler === undefined
    ? (op: Def) => bindHandler(op, opOrHandler as Definition.HandlerType<Def>)
    : bindHandler(opOrHandler as Def, handler as Definition.HandlerType<Def>);

const bindHandler = <Def extends Signature.Any>(op: Def, handler: Definition.HandlerType<Def>): WithHandler<Def> => {
  const definition = isWithHandler(op) ? op.definition : op;
  invariant(isDefinition(definition), 'withHandler expects an operation made with Operation.make');
  return {
    [DefinitionTypeId]: op[DefinitionTypeId],
    input: op.input,
    output: op.output,
    meta: op.meta,
    executionMode: op.executionMode,
    types: op.types,
    services: op.services,
    pipe() {
      // eslint-disable-next-line prefer-rest-params
      return Pipeable.pipeArguments(this, arguments);
    },
    definition,
    handler,
  };
};

/**
 * The definition entity of an operation value: the value itself, or the definition a handler-bound
 * value holds. What a registry, a database or a ref takes.
 */
export const definitionOf = (op: Signature.Any): Definition.Any => {
  if (isDefinition(op)) {
    return op;
  }
  invariant(isWithHandler(op), 'Not an operation definition or a definition with a handler');
  return op.definition;
};

/**
 * A new definition with the same members as `op` and an id of its own, for storing in a space. A
 * declaration is shared by every space, so it is copied rather than added to one.
 */
export const copy = (op: Signature.Any): Definition.Any => {
  const definition = definitionOf(op);
  return build(
    {
      input: definition.input,
      output: definition.output,
      meta: definition.meta,
      executionMode: definition.executionMode,
      types: definition.types,
      services: definition.services,
      body: definition.body,
    },
    { id: 'random' },
  );
};

/** Whether `value` is a definition with code bound to it by {@link withHandler}. */
export const isWithHandler = (value: unknown): value is WithHandler<Signature.Any> =>
  isOperationDefinition(value) && !isDefinition(value) && 'definition' in value && 'handler' in value;

/**
 * Helper to make the handler type opaque.
 * Workaround for TypeScript's inability to infer the handler type from the operation definition:
 * ```
 * error TS2742: The inferred type of 'default' cannot be named without a reference.
 * ```
 *
 * Most of the time the exact handler type is not needed.
 *
 * @example
 * ```ts
 * const MyOp = Operation.make({
 *   input: Schema.Void,
 *   output: Schema.Void,
 *   meta: { key: 'my-op' },
 *   services: [DatabaseService],
 * });
 *
 * export default MyOp.pipe(
 *   Operation.withHandler(
 *     Effect.fn(function* (input) {
 *       return { result: 'ok' };
 *     }),
 *   ),
 *   Operation.opaqueHandler,
 * );
 * ```
 */
export const opaqueHandler = <T extends Operation.Signature.Any>(
  handler: Operation.WithHandler<T>,
): Operation.WithHandler<Operation.Signature.Any> => handler;

//
// Durable operations.
//

/**
 * Handler of a durable operation: the callbacks of one running process instance.
 *
 * Process lifecycle: Initial -> Running <-> Suspended -> Terminated.
 *
 * - onSpawn -> called once when the process is spawned.
 * - onInput -> called for every input submitted to the process.
 * - onAlarm -> called for processes scheduling alarms.
 * - onChildEvent -> called when child process produces output or exits.
 */
export interface DurableHandler<_Input, _Output, _Requirements, _Rpcs extends Rpc.Any> {
  /**
   * Called when the process is spawned.
   * Not called for processes that are resumed from a previously suspended state.
   *
   * @returns A signal indicating to the runtime whether the process is finished, or should be resumed later.
   * @throws Throwing in the handler will terminate the process with an error.
   *
   * Note: This function should aim to complete in under 5 seconds to avoid exceeding limits in serverless environments.
   */
  onSpawn(): Effect.Effect<void, never, _Requirements | BaseServices>;

  /**
   * Called when there's input available to process.
   *
   * The function can be called in parallel.
   *
   * @returns A signal indicating to the runtime whether the process is finished, or should be resumed later.
   * @throws Throwing in the handler will terminate the process with an error.
   *
   * Note: This function should aim to complete in under 5 seconds to avoid exceeding limits in serverless environments.
   */
  onInput(input: _Input): Effect.Effect<void, never, _Requirements | BaseServices>;

  /**
   * Called when the process's alarm is triggered.
   *
   * @throws Throwing in the handler will terminate the process with an error.
   */
  onAlarm(): Effect.Effect<void, never, _Requirements | BaseServices>;

  /**
   * Called when the process's child process produces output or exits.
   *
   * This allows the parent process to hibernate while a long-running child process is running.
   */
  onChildEvent(event: ChildEvent<unknown>): Effect.Effect<void, never, _Requirements | BaseServices>;

  /**
   * Handlers for the RPCs provided by the process.
   */
  rpcHandlers: Context.Context<Rpc.ToHandler<_Rpcs>>;
}

/**
 * Services that are always available to all processes.
 * Provided unconditionally by the runtime, so handlers may use them without declaring them
 * in {@link DurableProps.services}.
 */
export type BaseServices = Trace.TraceService | StorageService.StorageService;

export type ChildEvent<T> =
  | {
      readonly _tag: 'output';
      readonly pid: Process.ID;
      readonly data: T;
    }
  | {
      readonly _tag: 'exited';
      readonly pid: Process.ID;
      readonly result: Exit.Exit<void>;
    };

/**
 * Runtime context handed to a durable operation's `create`.
 */
export interface DurableContext<I, O> {
  readonly id: Process.ID;

  /**
   * Parameters assigned during process creation.
   */
  readonly params: Process.Params;

  /**
   * Complete this process with sucessful result.
   * No additional events will be pushed to the process.
   */
  succeed(): void;

  /**
   * Complete this process with an error.
   * No additional events will be pushed to the process.
   */
  fail(error: Error): void;

  /**
   * Submit output of the process.
   */
  submitOutput(output: O): void;

  /**
   * Set an alarm for the process to be woken up later. `onAlarm` runs with the process's own
   * context, not the caller's: an alarm scheduled from inside a handler does not nest under it.
   *
   * @param timeout - Optional timeout in milliseconds. If not provided, the process is woken up as soon as possible.
   */
  setAlarm(timeout?: number): Effect.Effect<void>;
}

export const DurableDefinitionTypeId = '~@dxos/operation/DurableDefinition' as const;
export type DurableDefinitionTypeId = typeof DurableDefinitionTypeId;

/**
 * Declaration of a durable operation, without its handler.
 * Created by {@link makeDurable}; {@link withDurableHandler} attaches the handler factory to produce a {@link Durable}.
 */
export interface DurableDefinition<_Input, _Output, _Requirements = never, _Rpcs extends Rpc.Any = never>
  extends Pipeable.Pipeable, DurableDefinition.Variance<_Input, _Output, _Requirements, _Rpcs> {
  /**
   * Unique identifier for the executable in the reverse DNS format.
   */
  readonly key: string;

  /**
   * Human-readable label, when provided.
   */
  readonly name?: string;

  readonly services: readonly Context.Key<any, any>[];

  /** See {@link DurableProps.optionalServices}. */
  readonly optionalServices?: readonly Context.Key<any, any>[];

  /**
   * Codecs for the process's inputs and outputs, from {@link DurableProps}. Exposed on the
   * interface so a caller that moves a value across a boundary (a remote runtime) can encode it
   * with the definition's own schema rather than assuming the value is already JSON.
   */
  readonly input: Schema.Codec<_Input, any>;
  readonly output: Schema.Codec<_Output, any>;

  /** Schemas to register with the process's database; see {@link DurableProps.types}. */
  readonly types?: readonly Type.AnyEntity[];

  /** See {@link DurableProps.resumable}. */
  readonly resumable?: boolean;

  // Runtime RPC group, stored as `any`. `RpcGroup`/`RpcClient` are invariant in their type
  // argument (and `DurableHandler.rpcHandlers` is contravariant in it), so referencing `_Rpcs` in the
  // structural fields would block `Durable<…, never>` from being assignable to `Durable.Any`.
  // The precise group is carried by the covariant `Variance` phantom and recovered at `spawn`.
  // See design spec §4.4.
  readonly rpcs: RpcGroup.RpcGroup<any>;
}

export declare namespace DurableDefinition {
  export interface Variance<_Input, _Output, _Requirements, _Rpcs> {
    readonly [DurableDefinitionTypeId]: {
      readonly _Input: Types.Contravariant<_Input>;
      readonly _Output: Types.Covariant<_Output>;
      readonly _Requirements: Types.Covariant<_Requirements>;

      // Phantom-covariant: lets `never`-RPC processes stay assignable to `Durable.Any` while
      // `spawn` still recovers the precise group from this slot. See design spec §4.4.
      readonly _Rpcs: Types.Covariant<_Rpcs>;
    };
  }

  export type Any = DurableDefinition<any, any, any, any>;

  export type Input<T extends Any> = T extends Variance<infer I, infer _O, infer _R, infer _P> ? I : never;
  export type Output<T extends Any> = T extends Variance<infer _I, infer O, infer _R, infer _P> ? O : never;
  export type Requirements<T extends Any> = T extends Variance<infer _I, infer _O, infer R, infer _P> ? R : never;
  export type Rpcs<T extends Any> =
    T extends Variance<infer _I, infer _O, infer _R, infer P extends Rpc.Any> ? P : never;

  /**
   * The handler factory {@link withDurableHandler} accepts for a definition: callbacks may be omitted and default to no-ops.
   */
  export type Create<T extends Any> = (
    ctx: DurableContext<Input<T>, Output<T>>,
  ) => Effect.Effect<
    Partial<DurableHandler<Input<T>, Output<T>, Requirements<T>, Rpcs<T>>>,
    never,
    Requirements<T> | BaseServices | Scope.Scope
  >;

  /**
   * The durable operation produced by attaching a handler to a definition.
   */
  export type WithHandler<T extends Any> = Durable<Input<T>, Output<T>, Requirements<T>, Rpcs<T>>;
}

export const DurableTypeId = '~@dxos/operation/Durable' as const;
export type DurableTypeId = typeof DurableTypeId;

/**
 * A durable operation: declaration plus a handler factory, run by a process runtime.
 * Can be instantiated multiple times to produce new process instances with separate state and handlers.
 * `create` is used to instantiate a new process.
 * Can store runtime state in scope of `create` function.
 */
export interface Durable<_Input, _Output, _Requirements = never, _Rpcs extends Rpc.Any = never>
  extends
    DurableDefinition<_Input, _Output, _Requirements, _Rpcs>,
    Durable.Variance<_Input, _Output, _Requirements, _Rpcs> {
  /**
   * Create a new instance of the process.
   */
  create(
    ctx: DurableContext<_Input, _Output>,
  ): Effect.Effect<
    DurableHandler<_Input, _Output, _Requirements, any>,
    never,
    _Requirements | BaseServices | Scope.Scope
  >;
}

export const isDurableDefinition = (value: unknown): value is DurableDefinition.Any =>
  typeof value === 'object' && value !== null && DurableDefinitionTypeId in value;

export const isDurable = (executable: unknown): executable is Durable.Any =>
  typeof executable === 'object' && executable !== null && DurableTypeId in executable;

export namespace Durable {
  export interface Variance<_Input, _Output, _Requirements, _Rpcs> {
    readonly [DurableTypeId]: {
      readonly _Input: Types.Contravariant<_Input>;
      readonly _Output: Types.Covariant<_Output>;
      readonly _Requirements: Types.Covariant<_Requirements>;
      readonly _Rpcs: Types.Covariant<_Rpcs>;
    };
  }

  export type Any = Durable<any, any, any, any>;
}

export interface DurableProps {
  /**
   * Unique identifier for the process in the reverse DNS format.
   */
  readonly key: string;

  /**
   * Human-readable label; `Process.spawn` names the process after it.
   */
  readonly name?: string;

  readonly input: Schema.Codec<any, any>;
  readonly output: Schema.Codec<any, any>;
  readonly services: readonly Context.Key<any, any>[];

  /**
   * Services the process uses when the runtime has them: it gets each one that resolves and runs without the rest,
   * so the handler reads them with `Effect.serviceOption`.
   */
  readonly optionalServices?: readonly Context.Key<any, any>[];
  readonly rpcs?: RpcGroup.RpcGroup<any>;

  /**
   * Schemas the process's own data model needs, registered with its database at spawn.
   *
   * Declared here beside `services` because a host cannot know them: it resolves a process by key
   * and has no view of the types that process queries. Unregistered, a TYPED query silently matches
   * nothing — a queue append succeeds and the read back returns empty, which reads as a lost write
   * rather than a missing schema.
   */
  readonly types?: readonly Type.AnyEntity[];

  /**
   * False when a process interrupted by a restart could only fail on resuming. Such a process is kept in
   * memory rather than persisted, unless a persisted parent waits on it. Defaults to true.
   */
  readonly resumable?: boolean;
}

/**
 * Declares a durable operation; attach its handler factory with {@link withDurableHandler}.
 *
 * @example
 * ```ts
 * const Counter = Operation.makeDurable({ key: 'example.counter', input: Schema.Number, output: Schema.Number, services: [] }).pipe(
 *   Operation.withDurableHandler((ctx) =>
 *     Effect.succeed({ onInput: (input) => Effect.sync(() => ctx.submitOutput(input + 1)) }),
 *   ),
 * );
 * ```
 */
export const makeDurable = <const Opts extends Types.NoExcessProperties<DurableProps, Opts>>(
  opts: Opts,
): DurableDefinition<
  Schema.Schema.Type<Opts['input']>,
  Schema.Schema.Type<Opts['output']>,
  Context.Service.Identifier<NonNullable<Opts['services']>[number]>,
  RpcGroup.Rpcs<Opts['rpcs']>
> => {
  assertArgument(/^[a-z0-9]([a-z0-9.\-/]*[a-z0-9])?$/i.test(opts.key), 'key', 'Invalid key');
  return {
    [DurableDefinitionTypeId]: {} as any,
    ...opts,
    rpcs: opts.rpcs ?? RpcGroup.make(),
    pipe() {
      // eslint-disable-next-line prefer-rest-params
      return Pipeable.pipeArguments(this, arguments);
    },
  };
};

/**
 * Attaches the handler factory to a durable operation definition.
 * Dual API: can be called directly or used in a pipe.
 */
export const withDurableHandler: {
  <Def extends DurableDefinition.Any>(
    create: DurableDefinition.Create<Def>,
  ): (def: Def) => DurableDefinition.WithHandler<Def>;
  <Def extends DurableDefinition.Any>(
    def: Def,
    create: DurableDefinition.Create<Def>,
  ): DurableDefinition.WithHandler<Def>;
} = Function.dual(2, <Def extends DurableDefinition.Any>(def: Def, create: DurableDefinition.Create<Def>) =>
  attachDurableHandler(def, create),
);

const attachDurableHandler = <Def extends DurableDefinition.Any>(
  def: Def,
  create: DurableDefinition.Create<Def>,
): DurableDefinition.WithHandler<Def> => ({
  ...def,
  [DurableTypeId]: {} as any,
  create: (ctx) =>
    create(ctx).pipe(
      Effect.map((partial) => ({
        onSpawn: () => Effect.void,
        onInput: () => Effect.void,
        onAlarm: () => Effect.void,
        onChildEvent: () => Effect.void,
        ...partial,
        rpcHandlers: sanitizeRpcs(def.rpcs, partial.rpcHandlers),
      })),
    ),
});

// Returns `Context.Context<any>`: the runtime handler bag is stored untyped because
// `DurableHandler.rpcHandlers` is contravariant in `_Rpcs` (see design spec §4.4); the precise
// handler contract is enforced by `withDurableHandler`'s `create` parameter, not by this internal helper.
const sanitizeRpcs = <Rpcs extends Rpc.Any>(
  defined: RpcGroup.RpcGroup<Rpcs> | undefined,
  provided: Context.Context<Rpc.ToHandler<Rpcs>> | undefined,
): Context.Context<any> => {
  // Handlers are required only when a non-empty RPC group is declared.
  const needsRpcs = defined !== undefined && defined.requests.size > 0;
  if (!needsRpcs) {
    // `Context.empty()` is `Context<never>`; `Context`'s requirement parameter is contravariant,
    // so the empty (no-handler) context needs widening to the untyped bag.
    return provided ?? (Context.empty() as Context.Context<any>);
  }
  if (!provided) {
    throw new TypeError('Durable operation declared RPCs but did not provide any handlers');
  }
  return provided;
};

//
// Script operations.
//

/**
 * Language an inline script snippet is written in.
 *
 * Carried by the snippet rather than by the runtime, because one runtime serves several: a code-mode
 * turn writes `plain` or `effect` against the same host that runs a `typescript` module.
 */
export const ScriptDialect = Schema$.Literals(['plain', 'effect', 'javascript', 'typescript']);
export type ScriptDialect = Schema$.Schema.Type<typeof ScriptDialect>;

/** Named {@link ScriptDialect} values, so a caller names one without spelling the literal. */
export const ScriptDialects = {
  /** Code-mode's plain dialect: `await`-style bindings over the workspace. */
  Plain: 'plain',
  /** Code-mode's Effect dialect: the body of an `Effect.gen` generator. */
  Effect: 'effect',
  JavaScript: 'javascript',
  TypeScript: 'typescript',
} as const satisfies Record<string, ScriptDialect>;

/** A snippet carried by the operation itself, in the dialect it is written in. */
export const InlineScript = Schema$.Struct({
  _tag: Schema$.Literal('inline'),
  code: Schema$.String,
  dialect: ScriptDialect,
});
export type InlineScript = Schema$.Schema.Type<typeof InlineScript>;

/**
 * Code held in an ECHO `Text` object, which the script editor writes. Its dialect is TypeScript,
 * which is what that editor compiles, so unlike {@link InlineScript} it is not restated.
 */
// The ref is untyped so this module stays off the `@dxos/schema` barrel, which defines `Text`.
export const ScriptRef = Schema$.Struct({
  _tag: Schema$.Literal('object'),
  text: Ref.Ref(Obj.Unknown),
});
export type ScriptRef = Schema$.Schema.Type<typeof ScriptRef>;

/** Where a script operation's code comes from: a snippet it carries, or a `Text` object it points at. */
export const ScriptSource = Schema$.Union([InlineScript, ScriptRef]);
export type ScriptSource = Schema$.Schema.Type<typeof ScriptSource>;

/** Options {@link inlineScript} takes. */
export type InlineScriptOptions = {
  /** The language the snippet is written in; TypeScript when unsaid. */
  readonly dialect?: ScriptDialect;
};

/** A snippet source. */
export const inlineScript = (code: string, options?: InlineScriptOptions): InlineScript => ({
  _tag: 'inline',
  code,
  dialect: options?.dialect ?? ScriptDialects.TypeScript,
});

/** A source pointing at a `Text` object that holds the code. */
export const scriptRef = (text: Ref.Ref<Obj.Unknown>): ScriptRef => ({ _tag: 'object', text });

export const isInlineScript = (source: ScriptSource): source is InlineScript => source._tag === 'inline';
export const isScriptRef = (source: ScriptSource): source is ScriptRef => source._tag === 'object';

/**
 * A script that could not be run: an unsupported dialect, a source that would not resolve, or a
 * runtime with no way to run scripts at all.
 *
 * A failure the SCRIPT raised is not one of these — that is a {@link ScriptResult} carrying `error`,
 * since the caller (a model writing code, a person at `dx eval`) is meant to read it and write
 * different code rather than see the call fail.
 */
export class ScriptError extends BaseError.extend('ScriptError', 'Script could not be run') {}

/** The host calls one run made: how many, and the wall time spent waiting on them. */
export const ScriptStats = Schema$.Struct({
  calls: Schema$.Number,
  callMs: Schema$.Number,
});
export type ScriptStats = Schema$.Schema.Type<typeof ScriptStats>;

/**
 * One run, as a runtime's script backend receives it.
 *
 * Every field but the source is a scalar, so the same request runs in this process, on a worker, or
 * on EDGE without being rebuilt (its schema is `ScriptRunner.Request` in `@dxos/compute-runtime`). What a request cannot carry
 * is the workspace: the bindings the code runs against are the backend's, built wherever it lives.
 */
export type ScriptRequest = {
  readonly source: ScriptSource;
  /**
   * Input handed to the script, bound under `input` by a backend whose dialect can carry it. A
   * backend that evaluates out of process builds its bindings on the far side and may not, so a
   * script that must have its input should read it from the database instead.
   */
  readonly input?: unknown;
  /** Space the script's calls default to; absent runs against the backend's own default. */
  readonly spaceId?: string;
  /** Wall-clock bound on the run, in milliseconds. */
  readonly timeoutMs?: number;
  /** Characters of printed output returned before truncation. */
  readonly maxOutput?: number;
  /** Skill tokens the caller already holds, which the script's `invoke` presents for it. */
  readonly skillTokens?: readonly string[];
};

/**
 * What a run produced: what the script printed, why it failed when it did, and the calls it made.
 *
 * This is a script operation's default `output`, so `Operation.invoke` on one answers with it.
 */
export const ScriptResult = Schema$.Struct({
  output: Schema$.String,
  /** Present exactly when the script itself failed; `output` then holds what it printed first. */
  error: Schema$.optional(Schema$.String),
  stats: Schema$.optional(ScriptStats),
});
export type ScriptResult = Schema$.Schema.Type<typeof ScriptResult>;

/**
 * What a script's body may reach: the operation invoker and the process manager of the process the
 * script is running as.
 *
 * The running script's own, not the caller's, which is what makes a script's calls and the processes
 * it spawns belong to the script's process — a script delegates work the way a handler does.
 */
export type ScriptRequirements = Service | Process.ManagerService;

/**
 * The process a script is running as, as its backend sees it.
 *
 * Passed rather than required, so a backend that evaluates code against the workspace can hand the
 * script its own process (`program.pipe(Effect.provide(runtime.context))`) while one that answers
 * through its own host — an MCP server, a remote isolate — declares `run(request)` alone and stays
 * requirement-free.
 */
export interface ScriptRuntime {
  readonly context: Context.Context<ScriptRequirements>;
}

/**
 * Runs scripts for a runtime.
 *
 * Not a client-facing API: a caller invokes a script operation like any other operation, and the
 * runtime it runs on reaches for this. Several backends implement it — in-process evaluation, a
 * worker thread that can be terminated, a workerd isolate that contains the code — which is why the
 * runtime takes it as a dependency rather than embedding one.
 */
export interface ScriptRunner {
  readonly run: (request: ScriptRequest, runtime?: ScriptRuntime) => Effect.Effect<ScriptResult, ScriptError>;
}

/**
 * The dialect a source is written in. A {@link ScriptRef} is TypeScript: its `Text` is what the script
 * editor writes, and it compiles TypeScript.
 */
export const scriptDialectOf = (source: ScriptSource): ScriptDialect =>
  isInlineScript(source) ? source.dialect : ScriptDialects.TypeScript;

/** The request that runs `operation` on `input`. */
export const scriptRequest = (
  operation: ScriptDefinition.Any,
  input?: unknown,
  options?: Omit<ScriptRequest, 'source' | 'input' | 'timeoutMs'>,
): ScriptRequest => ({
  ...options,
  source: operation.body.source,
  ...(input !== undefined ? { input } : {}),
  ...(operation.body.timeout !== undefined ? { timeoutMs: operation.body.timeout } : {}),
});

/**
 * What runs when the operation is invoked, when that is data and not code: a script. An operation with
 * a handler has no body; the runtime finds its code by the operation's key.
 */
export const ScriptBody = Schema$.Struct({
  kind: Schema$.Literal('script'),
  source: ScriptSource,
  /** Wall-clock bound on one run, in milliseconds; absent leaves the bound to the runtime. */
  timeout: Schema$.optional(Schema$.Number),
});
export type ScriptBody = Schema$.Schema.Type<typeof ScriptBody>;

export const Body = ScriptBody;
export type Body = ScriptBody;

/**
 * An operation whose body is a script, beside a {@link Definition} with a handler and a
 * {@link Durable} one.
 *
 * It is a {@link Definition} — `Operation.invoke(script, input, { on })` is the whole client API —
 * and carries no handler. The code is data, so the operation is stored, replicated and sent whole,
 * and the runtime that runs it is picked at call time.
 */
export interface ScriptDefinition<I, O> extends Definition<I, O> {
  readonly body: ScriptBody;
}

export declare namespace ScriptDefinition {
  export type Any = ScriptDefinition<any, any>;

  export type Input<T extends Any> = Definition.Input<T>;
  export type Output<T extends Any> = Definition.Output<T>;
}

/**
 * Props {@link makeScript} takes. `input` defaults to `Unknown` and `output` to {@link ScriptResult},
 * since a script answers with what it printed and no dialect returns a typed value yet.
 */
export type ScriptProps = {
  readonly meta: Signature<any, any>['meta'];
  readonly source: ScriptSource;
  readonly timeout?: number;
  readonly input?: Schema$.Codec<any, any, never, never>;
  readonly output?: Schema$.Codec<any, any, never, never>;
};

/**
 * Creates a script operation, which is invoked like any other operation.
 *
 * @example
 * ```ts
 * const result = yield* Operation.invoke(
 *   Operation.makeScript({
 *     meta: { key: DXN.make('example.hello') },
 *     source: Operation.inlineScript('yield* print("hi")', { dialect: Operation.ScriptDialects.Effect }),
 *   }),
 *   undefined,
 *   { on: 'local' },
 * );
 * ```
 */
export const makeScript = <const P extends Types.NoExcessProperties<ScriptProps, P>>(
  props: P,
): ScriptDefinition<
  P['input'] extends Schema$.Codec<any, any, any, any> ? Schema$.Schema.Type<P['input']> : unknown,
  P['output'] extends Schema$.Codec<any, any, any, any> ? Schema$.Schema.Type<P['output']> : ScriptResult
> =>
  // Boundary cast: `build` returns the erased `Definition.Any`; the body makes it a script.
  build(
    {
      meta: props.meta,
      input: props.input ?? Schema$.Unknown,
      output: props.output ?? ScriptResult,
      body: {
        kind: 'script',
        source: props.source,
        ...(props.timeout !== undefined ? { timeout: props.timeout } : {}),
      },
    },
    { id: 'random' },
  ) as any;

/**
 * Whether an operation is the script kind, which a runtime runs rather than looking up a handler for.
 *
 * Narrows a typed definition to the script kind WITH its own input and output types, so a runtime
 * that branches on it keeps the operation's codecs — without them the branch could only be reconciled
 * with a cast.
 */
export const isScript: {
  <I, O>(op: Signature<I, O>): op is ScriptDefinition<I, O>;
  <I, O, R, Rpcs extends Rpc.Any>(op: Durable<I, O, R, Rpcs> | ScriptDefinition<I, O>): op is ScriptDefinition<I, O>;
  (value: unknown): value is ScriptDefinition.Any;
} = (value: unknown): value is ScriptDefinition.Any => isDefinition(value) && value.body?.kind === 'script';

/** Whether `value` names a known {@link ScriptDialect}. */
export const isScriptDialect = (value: unknown): value is ScriptDialect =>
  typeof value === 'string' && (ScriptDialect.literals as readonly string[]).includes(value);

//
// The operation entity.
//

/** The stored form of an operation: everything about it that is data. */
const Stored = Schema$.Struct({
  name: Schema$.optional(Schema$.String),
  description: Schema$.optional(Schema$.String),
  icon: Schema$.optional(Schema$.String),
  inputSchema: Schema$.optional(JsonSchema.JsonSchema),
  outputSchema: Schema$.optional(JsonSchema.JsonSchema),
  /** Keys of the services the operation's code requires. */
  serviceKeys: Schema$.optional(Schema$.Array(Schema$.String)),
  executionMode: Schema$.optional(Schema$.Literals(['sync', 'async'])),
  body: Schema$.optional(Body),
  /** ISO date of the last deployment to EDGE. */
  updated: Schema$.optional(Schema$.String),
  /** Name a spreadsheet formula calls the operation by. */
  binding: Schema$.optional(Schema$.String),
});

/**
 * What a definition declared in code holds beyond its data: the schemas, services, types and metadata
 * exactly as written. Kept beside the entity and never stored; a definition loaded from a database has
 * none and derives the same members from its data.
 */
type Source = Pick<Signature.Any, 'input' | 'output' | 'services' | 'types' | 'meta'>;

const sources = new WeakMap<object, Source>();

// A definition restored from its JSON form is plain data, not a reactive proxy, and has no source.
const sourceOf = (definition: object): Source | undefined =>
  isProxy(definition) ? sources.get(getProxyTarget(definition)) : undefined;

const FUNCTION_META_KEY = 'org.dxos.service.function';

/** Name of the ECHO entity kind of operations, stored as `system.kind`. */
export const KIND = 'operation';

type StoredDefinition = Schema$.Schema.Type<typeof Stored> & Entity.Unknown;

/**
 * The meta-type of operations: what `Ref.Ref(...)`, `Filter.type(...)` and `Query.type(...)` take.
 * ECHO stores and hydrates its instances; every member below is derived here.
 */
export const Definition: Type.Kind<Definition.Any> = Type.makeKind<Definition.Any>(
  DXN.make('org.dxos.type.operation', '0.1.0'),
  {
    kind: KIND,
    // A declaration is a module-level value shared by every space: referencing it must not add it to one.
    refByKey: true,
    members: {
      [DefinitionTypeId]: { get: () => ({}) },
      input: {
        get: (definition: StoredDefinition) =>
          sourceOf(definition)?.input ??
          (definition.inputSchema ? JsonSchema.toEffectSchema(definition.inputSchema) : Schema$.Unknown),
      },
      output: {
        get: (definition: StoredDefinition) =>
          sourceOf(definition)?.output ??
          (definition.outputSchema ? JsonSchema.toEffectSchema(definition.outputSchema) : Schema$.Unknown),
      },
      services: {
        get: (definition: StoredDefinition) =>
          sourceOf(definition)?.services ?? (definition.serviceKeys ?? []).map((key) => Context.Service(key)),
      },
      types: { get: (definition: StoredDefinition) => sourceOf(definition)?.types ?? [] },
      meta: {
        get: (definition: StoredDefinition): Signature.Any['meta'] => {
          const source = sourceOf(definition);
          if (source) {
            return source.meta;
          }
          const meta = Entity.getMeta(definition);
          const key = meta.key ?? definition.name ?? 'unknown';
          return {
            key: DXN.tryMake(key) ?? DXN.make(key),
            version: meta.version,
            name: definition.name,
            description: definition.description,
            icon: definition.icon,
            deployedId: meta.keys.find((foreignKey) => foreignKey.source === FUNCTION_META_KEY)?.id,
            annotations: meta.annotations,
          };
        },
      },
      pipe: {
        get: (definition: object) =>
          function pipe() {
            // eslint-disable-next-line prefer-rest-params
            return Pipeable.pipeArguments(definition, arguments);
          },
      },
    },
  },
)(Stored);

/**
 * Whether a definition can be stored or sent: both of its schemas render as JSON Schema. One that
 * cannot is kept out of catalogs, so it does not take the rest of a set with it.
 */
export const isSerializable = (definition: Definition.Any): boolean =>
  definition.inputSchema !== undefined && definition.outputSchema !== undefined;

/**
 * The definitions of `operations` that can be stored or sent, for a registry or a catalog: one whose
 * schema cannot render as JSON Schema (e.g. `space.importSpace`) is dropped rather than failing the set.
 */
export const serializable = (operations: readonly Signature.Any[]): Definition.Any[] =>
  operations.map(definitionOf).filter((definition) => {
    const ok = isSerializable(definition);
    if (!ok) {
      log.verbose('operation is not serializable; excluded from the registry', { key: String(definition.meta.key) });
    }
    return ok;
  });

/** Whether `value` is a {@link Definition} entity, declared in code or loaded from a database. */
export const isDefinition = (value: unknown): value is Definition.Any =>
  Entity.isEntity(value) && value[Entity.KindId] === KIND;

/** Props {@link makeFromJsonSchema} takes: a definition as data, e.g. as EDGE lists a deployed function. */
export type JsonSchemaProps = {
  readonly key: string;
  readonly version?: string;
  readonly name?: string;
  readonly description?: string;
  readonly icon?: string;
  readonly deployedId?: string;
  readonly inputSchema?: JsonSchema.JsonSchema;
  readonly outputSchema?: JsonSchema.JsonSchema;
  readonly updated?: string;
  readonly binding?: string;
};

/**
 * Creates a definition from data alone: JSON Schemas and metadata, with no code-level schemas. Its
 * members are derived as for a definition loaded from a database.
 */
export const makeFromJsonSchema = (props: JsonSchemaProps): Definition.Any =>
  Entity.make(Definition, {
    [Entity.Meta]: {
      key: props.key,
      version: props.version,
      keys: props.deployedId ? [{ source: FUNCTION_META_KEY, id: props.deployedId }] : [],
    },
    name: props.name,
    description: props.description,
    icon: props.icon,
    inputSchema: props.inputSchema,
    outputSchema: props.outputSchema,
    executionMode: 'async',
    updated: props.updated,
    binding: props.binding,
  });

/**
 * Updates a stored definition from another, as a redeploy does: its data, and the key, version,
 * foreign keys and annotations in its meta. Foreign keys are kept when the source has none, so a
 * definition made from code does not wipe the deployment id of the one it updates.
 */
export const setFrom = (target: Definition.Any, source: Definition.Any): void => {
  Entity.update(target, (target) => {
    target.name = source.name ?? target.name;
    target.description = source.description;
    target.icon = source.icon;
    target.updated = source.updated;
    // Copied as plain JSON: the source's schema objects belong to another entity's document.
    target.inputSchema = source.inputSchema ? JSON.parse(JSON.stringify(source.inputSchema)) : undefined;
    target.outputSchema = source.outputSchema ? JSON.parse(JSON.stringify(source.outputSchema)) : undefined;
    const sourceMeta = Entity.getMeta(source);
    const targetMeta = Entity.getMeta(target);
    targetMeta.key = sourceMeta.key ?? targetMeta.key;
    targetMeta.version = sourceMeta.version;
    if (sourceMeta.keys.length > 0) {
      targetMeta.keys = JSON.parse(JSON.stringify(sourceMeta.keys));
    }
    targetMeta.annotations = sourceMeta.annotations ?? targetMeta.annotations;
  });
};

type BuildProps = Props<any, any> & { readonly body?: Body };

/**
 * Creates a definition entity. `static` derives the id from the key and version, as a module-scope
 * declaration needs (workerd forbids the RNG there); `random` is for one made at run time.
 */
const build = (props: BuildProps, options: { id: 'static' | 'random' }): Definition.Any => {
  // Stored as declared (a DXN), as the record type stored it, so `Filter.key` matches existing callers.
  const key: string = props.meta.key;
  const services = props.services ?? [];
  const definition = Entity.make(Definition, {
    [Entity.Meta]: {
      key,
      version: props.meta.version,
      keys: props.meta.deployedId ? [{ source: FUNCTION_META_KEY, id: props.meta.deployedId }] : [],
      annotations: props.meta.annotations ?? {},
    },
    id: options.id === 'static' ? EntityId.deterministic(key, props.meta.version ?? '0.0.0') : EntityId.random(),
    name: props.meta.name,
    description: props.meta.description,
    icon: props.meta.icon,
    serviceKeys: services.map((service) => service.key),
    executionMode: props.executionMode ?? 'async',
    body: props.body,
  });
  const target = getProxyTarget<object>(definition);
  sources.set(target, {
    input: props.input,
    output: props.output,
    services,
    types: props.types ?? [],
    meta: props.meta,
  });
  // The JSON Schemas are part of the stored form but cost a schema walk each, so a declaration pays for
  // them when they are read or stored, not at module load. A schema JSON Schema cannot express has none.
  for (const [name, schema] of [
    ['inputSchema', props.input],
    ['outputSchema', props.output],
  ] as const) {
    let memo: { value: JsonSchema.JsonSchema | undefined } | undefined;
    Object.defineProperty(target, name, {
      configurable: true,
      enumerable: true,
      get: () => (memo ??= { value: tryToJsonSchema(key, schema) }).value,
      set: (value: JsonSchema.JsonSchema | undefined) => {
        memo = { value };
      },
    });
  }
  return definition;
};

const tryToJsonSchema = (key: string, schema: Schema$.Top): JsonSchema.JsonSchema | undefined => {
  try {
    return JsonSchema.toJsonSchema(schema);
  } catch (error) {
    log.verbose('operation schema is not expressible as JSON Schema', { key, error: String(error) });
    return undefined;
  }
};

//
// Tool projection
//

/**
 * Constant namespace prefix elided from tool names; keys outside it (examples, third-party) keep every segment.
 */
const TOOL_NAME_KEY_PREFIX = 'org.dxos.operation.';

/**
 * Derives the model-facing tool name for an operation from its DXN key — never from `meta.name`,
 * which is display copy and must stay freely editable without renaming the tool the model calls.
 * The key's namespace segment prefixes the name, which is what removes the cross-skill collisions
 * that a bare verb produced (three skills each claimed `create`).
 *
 * The mapping is not injective: kebab-casing makes a camelCase segment and an already-hyphenated one
 * converge, so `webSearch` and `web-search` both yield `web-search`, and hyphenated segments are in
 * live keys (`plugin-crm`, `web-search`). Registry-key uniqueness therefore does not by itself
 * guarantee tool-name uniqueness. Two such keys are an authoring error, caught in the two places both
 * keys are visible at once: {@link findToolNameCollisions} over a whole set, and the tool resolver.
 *
 * @example `org.dxos.operation.markdown.create` → `markdown-create`
 * @example `org.dxos.operation.assistantToolkit.addArtifact` → `assistant-toolkit-add-artifact`
 */
export const toolName = (op: Signature.Any): string => toolNameFromKey(op.meta.key);

/**
 * {@link toolName} for a raw registry key (a DXN or bare NSID), e.g. a persisted record's meta key.
 */
export const toolNameFromKey = (key: string): string => {
  const name = deriveToolName(key);
  invariant(TOOL_NAME_REGEXP.test(name), `Invalid tool name: ${name}`);
  return name;
};

/** Shape every derived tool name must have — the model-facing identifier contract. */
const TOOL_NAME_REGEXP = /^[a-z][a-z0-9-_]*$/;

const deriveToolName = (key: string): string => {
  const nsid = DXN.isDXN(key) ? DXN.getName(key) : key;
  const stripped = nsid.startsWith(TOOL_NAME_KEY_PREFIX) ? nsid.slice(TOOL_NAME_KEY_PREFIX.length) : nsid;
  return stripped.split('.').map(kebabCase).join('-');
};

const kebabCase = (segment: string): string => segment.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();

/**
 * {@link toolNameFromKey} for a key that is not known to be well-formed — a record off the wire, whose
 * `@meta.key` is untrusted JSON. Returns undefined instead of failing, so one malformed entry costs its
 * own tool rather than every tool in the projection.
 */
export const tryToolNameFromKey = (key: string): string | undefined => {
  const name = deriveToolName(key);
  return TOOL_NAME_REGEXP.test(name) ? name : undefined;
};

/**
 * Groups a set of operations by derived tool name, returning only the names claimed more than once.
 *
 * {@link toolName} is not injective (see its note), so a set of registry-unique keys can still
 * collide. Call this wherever a complete operation set is assembled — the resolver sees keys one at a
 * time and can only catch a collision once a colliding name is actually requested.
 */
export const findToolNameCollisions = (operations: readonly Signature.Any[]): Map<string, readonly DXN.DXN[]> => {
  // Keyed by key, not by occurrence: one operation bound by two skills is the same tool, not a clash.
  const byName = new Map<string, Set<DXN.DXN>>();
  for (const op of operations) {
    const name = toolName(op);
    byName.set(name, (byName.get(name) ?? new Set()).add(op.meta.key));
  }
  return new Map([...byName].filter(([, keys]) => keys.size > 1).map(([name, keys]) => [name, [...keys]]));
};

//
// Invocation Interfaces
//

/**
 * Local invocation of an operation.
 */
export type Invoke = <I, O, E>(op: Signature<I, O>, input: I) => Effect.Effect<O, E>;

/**
 * Remote invocation of an operation.
 */
export type InvokeRemote = <I, O, E>(
  op: Signature<I, O>,
  input: I,
  options?: { timeout?: number },
) => Effect.Effect<O, E>;

/**
 * Translatable label — a plain string or an i18next-style `[key, options]` tuple.
 * Defined locally to avoid a core dependency on UI translation packages; structurally compatible with
 * the app-level `Label` type so values flow into UI toasts unchanged.
 */
export const Label = Schema.Union([
  Schema.String,
  // `Schema.mutable` mirrors the app-level `Label` (whose tuple is mutable), so decoded values are
  // assignable to UI toast `title`/`label` slots without a readonly-vs-mutable tuple mismatch.
  Schema.mutable(
    Schema.Tuple([
      Schema.String,
      Schema.Struct({
        ns: Schema.String,
        count: Schema.optional(Schema.Number),
        defaultValue: Schema.optional(Schema.String),
      }).mapFields(Struct.map(Schema.mutableKey)),
    ]),
  ),
]);
export type Label = Schema.Schema.Type<typeof Label>;

/**
 * Per-phase user notification messages for an invocation.
 * A phase is notified to the user iff its message is provided; messages are translatable {@link Label}s.
 */
export const NotifyOptions = Schema.Struct({
  /** Shown when the invocation starts. */
  start: Schema.optional(Label),
  /** Shown when the invocation succeeds. */
  success: Schema.optional(Label),
  /** Shown when the invocation fails. */
  error: Schema.optional(Label),
});
export type NotifyOptions = Schema.Schema.Type<typeof NotifyOptions>;

/**
 * Annotation that configures the process to notify the user at the given invocation phases.
 */
export const NotifyOptionsAnnotation = Annotation.make({
  id: 'org.dxos.operation.notify-options',
  schema: NotifyOptions,
});

/**
 * A serializable reference to an operation invocation — the target operation's key plus its input.
 * Describes a deferred/late-bound invocation that must survive a serialization boundary (e.g. riding
 * on a process-failure error, or persisted) where a live {@link Definition} cannot. Resolve the key
 * with `OperationHandlerSet.getHandlerByKey` and hand the result to the invoker. Carries no functions,
 * so `input` must itself be serializable.
 */
export interface SerializedInvocation {
  /** Target operation key as a URI (a DXN, e.g. `dxn:org.dxos.plugin.deck.operation.open`). */
  readonly operation: URI.URI;
  /** Input passed to the operation; must be serializable. */
  readonly input?: unknown;
}

/**
 * Builds a {@link SerializedInvocation} from a live {@link Definition} and its input — the serializable
 * counterpart to a direct `invoke`, for describing an invocation that must cross a serialization
 * boundary (e.g. a deferred toast action). Resolve it later with `OperationHandlerSet.getHandlerByKey`.
 */
export const prepare = <I, O>(operation: Signature<I, O>, input: I): SerializedInvocation => ({
  operation: operation.meta.key,
  input,
});

/**
 * Options for operation invocation.
 */
export interface InvokeOptions {
  /**
   * Space ID to provide database context for the handler.
   */
  spaceId?: Key.SpaceId;
  /**
   * Request user-facing notifications at the given invocation phases.
   */
  notify?: NotifyOptions;
  /**
   * URI of the conversation feed (queue) — today always an EID, but typed as
   * `URI.URI` to accommodate future entity-kind extensions. Narrow with `EID.parse`
   * at the point of use.
   * Passed to the process environment so nested operations can resolve HarnessService and related services.
   */
  conversation?: URI.URI;
  /**
   * Tracing metadata stamped on the process that runs the invocation.
   */
  tracing?: Trace.Meta;

  /**
   * Specifies the runtime environment for the operation.
   * By default, the operation is executed on the local runtime.
   */
  on?: 'edge' | 'local';
}

/**
 * Annotation that marks an operation as idempotent — safe to retry even if a previous execution
 * was interrupted mid-handler. When absent the operation is treated as non-idempotent, and the
 * process runtime will fail (rather than re-run) any handler that was interrupted.
 */
export const IdempotentAnnotation = Annotation.make({
  id: 'org.dxos.operation.idempotent',
  schema: Schema$.Boolean,
});

/**
 * Returns true when the operation is explicitly annotated as idempotent.
 */
export const isIdempotent = (op: Signature.Any): boolean =>
  op.meta.annotations
    ? Option.getOrElse(Annotation.getDictionary(op.meta.annotations, IdempotentAnnotation), () => false)
    : false;

/**
 * Attaches an annotation to an operation definition, returning a new definition.
 * Combinators never mutate their input — operation definitions are module-level singletons
 * shared across handler sets, skills, and the registry, so a fresh value keeps the
 * annotated definition distinct from any other reference to the original.
 *
 * Type-preserving: an annotation does not change the operation's input/output/service types, so the
 * returned definition keeps `Def` (preserving `withHandler` inference and downstream usage).
 */
export const annotate =
  <T>(annotation: Annotation.Annotation<T>, value: T) =>
  <Def extends Signature.Any>(op: Def): Def =>
    withAnnotation(op, annotation, value);

/**
 * Returns a value of the shape it is given (a definition entity, a handler-bound value, or a plain
 * signature) with one annotation set. Overloaded so the typed signature keeps the caller's `Def`.
 */
function withAnnotation<Def extends Signature.Any, T>(op: Def, annotation: Annotation.Annotation<T>, value: T): Def;
function withAnnotation<T>(op: Signature.Any, annotation: Annotation.Annotation<T>, value: T): Signature.Any {
  const annotations = { ...(op.meta.annotations ?? {}) };
  Annotation.setDictionary(annotations, annotation, value);
  const meta = { ...op.meta, annotations };
  if (isWithHandler(op)) {
    return bindHandler(rebuild(op.definition, meta), op.handler);
  }
  if (isDefinition(op)) {
    return rebuild(op, meta);
  }
  return { ...op, meta };
}

/** A new definition entity with the same members as `definition` and new metadata. */
const rebuild = (definition: Definition.Any, meta: Signature.Any['meta']): Definition.Any =>
  build(
    {
      input: definition.input,
      output: definition.output,
      meta,
      executionMode: definition.executionMode,
      types: definition.types,
      services: definition.services,
      body: definition.body,
    },
    { id: 'static' },
  );

/**
 * Marks an operation as visible on user-facing operation surfaces (trigger/automation pickers,
 * manual invocation). Absent ⇒ internal: invoked programmatically by plugins and hidden from pickers.
 *
 * Same polarity as the schema-level `Annotation.UserType`: operations are hidden by default, since most
 * are internal plugin machinery and only a minority are user-facing.
 */
export const VisibleAnnotation = Annotation.make({
  id: 'org.dxos.operation.visible',
  schema: Schema$.Boolean,
});

/**
 * The operation's effect on state: `none` is side-effect free, `write` mutates but is not
 * irreversible, `destructive` deletes or otherwise cannot be undone. Absent ⇒ unclassified, which
 * consumers treat conservatively (an MCP client badges the tool as possibly destructive).
 */
export const MutationAnnotation = Annotation.make({
  id: 'org.dxos.operation.mutation',
  schema: Schema$.Literals(['none', 'write', 'destructive']),
});

export type Mutation = Schema$.Schema.Type<typeof MutationAnnotation.schema>;

/**
 * Pipeable combinator classifying the operation's effect on state — see {@link MutationAnnotation}.
 * Apply at the definition site: `Operation.make({ ... }).pipe(Operation.mutation('none'))`.
 */
export const mutation = (value: Mutation) => annotate(MutationAnnotation, value);

/** The operation's mutation class, or undefined when unclassified. */
export const getMutation = (op: Signature.Any): Mutation | undefined =>
  op.meta.annotations
    ? Option.getOrUndefined(Annotation.getDictionary(op.meta.annotations, MutationAnnotation))
    : undefined;

/**
 * Pipeable combinator that marks an operation visible. Apply at the definition site:
 * `Operation.make({ ... }).pipe(Operation.visible)`.
 */
export const visible = annotate(VisibleAnnotation, true);

/**
 * Returns true when an operation is annotated as visible on user-facing surfaces (trigger/automation
 * pickers, manual invocation).
 */
export const isVisible = (op: Signature.Any): boolean =>
  op.meta.annotations
    ? Option.getOrElse(Annotation.getDictionary(op.meta.annotations, VisibleAnnotation), () => false)
    : false;

/**
 * Pipeable combinator that marks an operation idempotent — see {@link IdempotentAnnotation}. Apply at
 * the definition site: `Operation.make({ ... }).pipe(Operation.idempotent)`.
 */
export const idempotent = annotate(IdempotentAnnotation, true);

/**
 * What an operation requires of the process that invokes it. Present ⇒ the runtime refuses the call unless the
 * invoking process's authority admits it; absent ⇒ the operation is never checked, which is what keeps permissions
 * opt-in.
 *
 * @experimental
 */
export const RequiresAnnotation = Annotation.make({
  id: 'org.dxos.operation.requires',
  schema: Schema$.Array(Requirement.Requirement),
});

/**
 * The operation's declared requirements; empty when it declares none.
 *
 * @experimental
 */
export const getRequirements = (op: Signature.Any): readonly Requirement.Requirement[] =>
  op.meta.annotations
    ? Option.getOrElse(
        Annotation.getDictionary(op.meta.annotations, RequiresAnnotation),
        (): readonly Requirement.Requirement[] => [],
      )
    : [];

/**
 * Pipeable combinator that declares what the operation requires of the process that invokes it — see
 * {@link RequiresAnnotation}: `Operation.make({ ... }).pipe(Operation.requires(Requirement.make(SendEmail)))`.
 *
 * @experimental
 */
export const requires = (...requirements: readonly Requirement.Requirement[]) =>
  annotate(RequiresAnnotation, requirements);

/**
 * The input field a consent prompt shows before the person allows the call (the body of an email it
 * would send), so they approve what is sent and not only that something is.
 *
 * @experimental
 */
export const ConsentPreviewAnnotation = Annotation.make({
  id: 'org.dxos.operation.consentPreview',
  schema: Schema$.Struct({ field: Schema$.String, label: Schema$.String }),
});

/**
 * The text a consent prompt previews for this call, when the operation names a string field to show.
 *
 * @experimental
 */
export const getConsentPreview = (
  op: Signature.Any,
  input: unknown,
): { readonly label: string; readonly text: string } | undefined => {
  const preview = op.meta.annotations
    ? Annotation.getDictionary(op.meta.annotations, ConsentPreviewAnnotation)
    : Option.none();
  if (Option.isNone(preview) || input === null || typeof input !== 'object') {
    return undefined;
  }
  const text: unknown = Reflect.get(input, preview.value.field);
  return typeof text === 'string' && text.trim().length > 0 ? { label: preview.value.label, text } : undefined;
};

/**
 * Marks an operation the database API does entirely, so code that holds the database (the Effect dialect, MCP scripts)
 * is not offered it; the plain dialect and tool callers still are.
 */
export const HiddenInCodeModeAnnotation = Annotation.make({
  id: 'org.dxos.operation.hidden-in-code-mode',
  schema: Schema$.Literal(true),
});

/** Hides an operation from code mode: `Operation.make({ ... }).pipe(Operation.hiddenInCodeMode)`. */
export const hiddenInCodeMode = annotate(HiddenInCodeModeAnnotation, true);

/** Whether the operation carries {@link HiddenInCodeModeAnnotation}. */
export const isHiddenInCodeMode = (op: Signature.Any): boolean =>
  op.meta.annotations !== undefined &&
  Option.isSome(Annotation.getDictionary(op.meta.annotations, HiddenInCodeModeAnnotation));

/**
 * Operation service interface - provides unified access to operation invocation and scheduling.
 * This service is automatically provided to operation handlers.
 */
export interface OperationService {
  /**
   * Invoke an operation as an Effect.
   * Returns an Effect that resolves to the operation output.
   */
  invoke: <I, O>(
    op: Operation.Signature<I, O>,
    ...args: void extends I ? [input?: I, options?: InvokeOptions] : [input: I, options?: InvokeOptions]
  ) => Effect.Effect<O, NoHandlerError>;

  /**
   * Schedule an operation to run as a followup.
   * The followup is tracked and won't be cancelled when the parent operation completes.
   * Returns an Effect that completes immediately after scheduling.
   */
  schedule: <I, O>(
    op: Operation.Signature<I, O>,
    ...args: void extends I ? [input?: I, options?: InvokeOptions] : [input: I, options?: InvokeOptions]
  ) => Effect.Effect<void>;

  /**
   * Invoke an operation and return a Promise.
   * Useful for async contexts where Effect is not available.
   */
  invokePromise: <I, O>(
    op: Operation.Signature<I, O>,
    ...args: void extends I ? [input?: I, options?: InvokeOptions] : [input: I, options?: InvokeOptions]
  ) => Promise<{ data?: O; error?: Error }>;
}

/**
 * Context tag for the Operation service.
 * Operation handlers can yield this to invoke other operations or schedule followups.
 *
 * @example
 * ```ts
 * const handler = (input) => Effect.gen(function* () {
 *   // Schedule a followup (fire and forget)
 *   yield* Operation.schedule(AnalyticsOperation, { event: 'completed' });
 *
 *   // Invoke another operation
 *   return yield* Operation.invoke(OtherOperation, { data: input.data });
 * });
 * ```
 */
// TODO(dmaretskyi): Rename Operation.Invoker
export class Service extends Context.Service<Service, OperationService>()('@dxos/operation/Service') {}

//
// Namespace functions - ergonomic access to Operation.Service methods.
//

/**
 * Invoke an operation as an Effect.
 * Yields the Operation.Service internally.
 *
 * @example
 * ```ts
 * yield* Operation.invoke(MyOperation, { data: 'test' });
 * ```
 */
export const invoke = <I, O>(
  op: Operation.Signature<I, O>,
  ...args: void extends I ? [input?: I, options?: InvokeOptions] : [input: I, options?: InvokeOptions]
): Effect.Effect<O, NoHandlerError, Service> =>
  Effect.flatMap(Service, (ops) => ops.invoke(op, ...(args as [I, InvokeOptions?]))).pipe(
    Effect.withSpan('Operation.invoke'),
  );

/**
 * Schedule an operation to run as a followup.
 * Yields the Operation.Service internally.
 *
 * @example
 * ```ts
 * yield* Operation.schedule(AnalyticsOperation, { event: 'completed' });
 * yield* Operation.schedule(VoidOperation); // input optional when void
 * ```
 */
export const schedule = <I, O>(
  op: Operation.Signature<I, O>,
  ...args: void extends I ? [input?: I, options?: InvokeOptions] : [input: I, options?: InvokeOptions]
): Effect.Effect<void, never, Service> =>
  Effect.flatMap(Service, (ops) => ops.schedule(op, ...(args as [I, InvokeOptions?]))).pipe(
    Effect.withSpan('Operation.schedule'),
  );

/**
 * Call inside an operation to stop the current invocation and have the system re-run it (e.g. a capped
 * sync run with more work left). Surfaces as a {@link RunAgainError} defect; the trigger dispatcher
 * re-queues the same event FIFO to continue. A caller invoking via `Operation.invoke` directly gets the
 * defect and does not auto-continue.
 */
export const runAgain = (): Effect.Effect<never, void> => Effect.failCauseSync(() => Cause.die(new RunAgainError()));

/**
 * Provides additional invocation options to all invocations.
 */
export const withInvocationOptions = (options: InvokeOptions): Layer.Layer<Service, never, Service> =>
  Layer.effect(
    Service,
    Effect.gen(function* () {
      const service = yield* Service;
      return Service.of({
        invoke: ((op: Operation.Signature.Any, input: any, invocationOptions: InvokeOptions) =>
          service.invoke(op, input, { ...options, ...invocationOptions })) as any,
        invokePromise: ((op: Operation.Signature.Any, input: any, invocationOptions: InvokeOptions) =>
          service.invokePromise(op, input, { ...options, ...invocationOptions })) as any,
        schedule: ((op: Operation.Signature.Any, input: any, invocationOptions: InvokeOptions) =>
          service.schedule(op, input, { ...options, ...invocationOptions })) as any,
      });
    }),
  );

export {
  FunctionError,
  FunctionNotFoundError,
  InvalidOperationInputError,
  InvalidOperationOutputError,
  InvokerNotInitializedError,
  NoHandlerError,
  OperationDeniedError,
} from './errors.ts';
