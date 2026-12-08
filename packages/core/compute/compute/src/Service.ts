//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Context from 'effect/Context';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Rpc from 'effect/rpc/Rpc';
import * as RpcGroup from 'effect/rpc/RpcGroup';
import * as Schema from 'effect/Schema';
import type * as Scope from 'effect/Scope';
import * as Stream from 'effect/Stream';

import { BaseError } from '@dxos/errors';

import type { ServiceNotAvailableError } from './errors.ts';
import type * as ServiceBroker from './ServiceBroker.ts';

/** No host this consumer can reach provides the contract; `context` names the key and the unmet features. */
export class NotAvailableError extends BaseError.extend('ServiceNotAvailableError', 'No provider for the service.') {}

/** The provider failed, or the call did not survive the wire; `context` names the key and the member. */
export class CallError extends BaseError.extend('ServiceCallError', 'The service call failed.') {}

export type Failure = NotAvailableError | CallError;

/** A schema a contract carries: its values cross a wire, so it encodes and decodes with no services. */
export type Wire = Schema.Codec<unknown, unknown>;

/** One method of a contract: a payload schema, a result schema, and whether the result is a stream. */
export type MethodSpec = {
  readonly payload: Wire;
  readonly success: Wire;
  readonly stream?: boolean;
};

/** What a contract declares: methods, reactive properties and events, each with a schema. */
export type Shape = {
  readonly methods: Readonly<Record<string, MethodSpec>>;
  readonly properties: Readonly<Record<string, Wire>>;
  readonly events: Readonly<Record<string, Wire>>;
  /**
   * What each provider states about itself for a consumer to choose by, one schema per field. A
   * contract that declares it can have several providers at once.
   */
  // TODO(dmaretskyi): Open question: collapse into `properties`, with the broker reading and caching them.
  readonly metadata?: Readonly<Record<string, Wire>>;
};

type TypeOf<S> = S extends Schema.Top ? Schema.Schema.Type<S> : never;

export type Method<M extends MethodSpec> = M extends { readonly stream: true }
  ? (payload: TypeOf<M['payload']>) => Stream.Stream<TypeOf<M['success']>, Failure>
  : (payload: TypeOf<M['payload']>) => Effect.Effect<TypeOf<M['success']>, Failure>;

/** A reactive value of a service: its current value and every later one. */
export interface Property<A> {
  readonly get: Effect.Effect<A, Failure>;
  /** Emits the current value first. */
  readonly changes: Stream.Stream<A, Failure>;
}

/**
 * What a consumer holds, and what a provider implements: the same type, so a provider in the
 * consumer's host is called directly with nothing in between.
 */
export type Client<S extends Shape> = {
  readonly [K in keyof S['methods']]: Method<S['methods'][K]>;
} & {
  readonly [K in keyof S['properties']]: Property<TypeOf<S['properties'][K]>>;
} & {
  readonly [K in keyof S['events']]: Stream.Stream<TypeOf<S['events'][K]>, Failure>;
};

/** A contract with its shape erased, for registries that hold every contract behind one type. */
export interface AnyContract {
  readonly key: string;
  readonly version: string;
  readonly shape: Shape;
  /** The wire form: one rpc per method, two per property, one per event, each tag under `<key>/`. */
  readonly group: RpcGroup.RpcGroup<Rpc.Any>;
  /** The struct of the shape's metadata fields; absent when the contract declares none. */
  readonly metadata?: Wire;
  /** The key of the contract this one is an {@link instance} of; absent on a contract itself. */
  readonly contract?: string;
  /** Set on a {@link Dynamic} contract, whose clients call every method by its JSON rpc. */
  readonly dynamic?: true;
}

declare const RequirementTypeId: unique symbol;

/**
 * What an Effect requires once it yields a contract: the service with that key. It is a type only,
 * and names the key so a missing service reads as the contract that was not provided.
 */
export interface Requirement<Key extends string> {
  readonly [RequirementTypeId]: Key;
}

/**
 * A contract is also the Effect service key of its client: an Effect yields it to get the client,
 * the contract's `Requirement` then shows in the Effect's requirements, and an operation lists it in
 * `services`. A host provides it with `ServiceHost.layer`. It is always reached by RPC from another
 * host; a service that stays in its host is a plain Effect tag.
 */
export interface Contract<Key extends string, S extends Shape>
  extends AnyContract, Context.Service<Requirement<Key>, Client<S>> {
  readonly key: Key;
  readonly shape: S;
}

/** The metadata a provider of a contract states, as the contract's schemas type it. */
export type Metadata<C> = C extends { readonly shape: infer S }
  ? S extends { readonly metadata: infer Fields extends Readonly<Record<string, Wire>> }
    ? Schema.Struct.Type<Fields>
    : undefined
  : never;

/**
 * One provider of a contract that `ServiceBroker.query` found: what it states about itself, and,
 * yielded, its client — by reference in its own host and over rpc in another.
 */
export interface Instance<C extends AnyTag & AnyContract> extends Effect.Effect<
  Context.Service.Shape<C>,
  ServiceNotAvailableError,
  Scope.Scope
> {
  /** The id its provider was declared with. */
  readonly id: string;
  readonly host: string;
  readonly contract: C;
  /** `undefined` for a contract that declares none. */
  readonly metadata: Metadata<C>;
  readonly info: ServiceBroker.ServiceInfo;
}

/** An error as it crosses the wire; the classes above do not survive encoding. */
const WireError = Schema.Struct({ message: Schema.String });

type Member = 'call' | 'json' | 'get' | 'watch' | 'on';

/** The rpc tag of a contract member. A contract is identified by its key string, never by object identity. */
export const tag = (key: string, member: Member, name: string): string => `${key}/${member}/${name}`;

/**
 * The rpc that calls a method with its payload and result as JSON. The binary wire is directed by schema, so only a
 * consumer holding the contract's own schemas can call the typed rpc; one holding just the key calls this one.
 */
const jsonRpc = (key: string, name: string) =>
  Rpc.make(tag(key, 'json', name), { payload: Schema.Json, success: Schema.Json, error: WireError });

/** The prefix a host's router serves a contract under. */
export const prefix = (key: string): string => `${key}/`;

/**
 * Defines a contract. `key` is an NSID and `version` a semver of the interface.
 */
export const make = <const Key extends string, const S extends Shape>(
  key: Key,
  spec: { readonly version: string } & S,
): Contract<Key, S> => {
  const rpcs: Rpc.Any[] = [];
  for (const [name, method] of Object.entries(spec.methods)) {
    rpcs.push(
      Rpc.make(tag(key, 'call', name), {
        payload: method.payload,
        success: method.success,
        error: WireError,
        stream: method.stream === true,
      }),
      jsonRpc(key, name),
    );
  }
  for (const [name, schema] of Object.entries(spec.properties)) {
    rpcs.push(Rpc.make(tag(key, 'get', name), { success: schema, error: WireError }));
    rpcs.push(Rpc.make(tag(key, 'watch', name), { success: schema, error: WireError, stream: true }));
  }
  for (const [name, schema] of Object.entries(spec.events)) {
    rpcs.push(Rpc.make(tag(key, 'on', name), { success: schema, error: WireError, stream: true }));
  }

  // The contract's key is the service key, so one string names the contract on the wire and in a context.
  return Object.assign(Context.Service<Requirement<Key>, Client<S>>(key), {
    key,
    version: spec.version,
    shape: {
      methods: spec.methods,
      properties: spec.properties,
      events: spec.events,
      ...(spec.metadata ? { metadata: spec.metadata } : {}),
    } as S,
    group: RpcGroup.make(...rpcs),
    ...(spec.metadata ? { metadata: Schema.Struct(spec.metadata) } : {}),
  });
};

/** Separates a contract's key from an instance id; neither an NSID nor an rpc tag contains it. */
const INSTANCE_SEPARATOR = '#';

/** The key one of several providers of a contract is registered and served under. */
export const instanceKey = (key: string, id: string): string => `${key}${INSTANCE_SEPARATOR}${id}`;

/**
 * The contract one of several providers of `contract` is reached by: the same shape under a key of
 * its own, since a host builds and serves one provider per key.
 */
export const instance = <S extends Shape>(
  contract: { readonly key: string; readonly version: string; readonly shape: S },
  id: string,
): Contract<string, S> =>
  Object.assign(make<string, S>(instanceKey(contract.key, id), { version: contract.version, ...contract.shape }), {
    contract: contract.key,
  });

/** A contract as a broker lists it to a consumer holding no definition of it: methods by name, every value JSON. */
export type DynamicShape = {
  readonly methods: Readonly<
    Record<string, { readonly payload: typeof Schema.Json; readonly success: typeof Schema.Json }>
  >;
  readonly properties: Readonly<Record<never, Wire>>;
  readonly events: Readonly<Record<never, Wire>>;
  /** Read as listed: with no contract in hand there is no schema to decode a provider's metadata by. */
  readonly metadata: Readonly<Record<string, typeof Schema.Unknown>>;
};

/** A contract named only by its key, as code that discovers services at run time reaches them. */
export type Dynamic = Contract<string, DynamicShape>;

/**
 * Rebuilds a contract from what a broker lists of it, so code can call a service it was not written against. Each
 * method takes and returns JSON, which the provider decodes and encodes with its own contract's schemas, in any host.
 * A streaming method fails when called this way.
 */
export const dynamic = (listing: {
  readonly key: string;
  readonly version?: string;
  readonly methods: readonly string[];
}): Dynamic => {
  const methods = Object.fromEntries(
    listing.methods.map((name) => [name, { payload: Schema.Json, success: Schema.Json }]),
  );
  const rpcs: Rpc.Any[] = listing.methods.map((name) => jsonRpc(listing.key, name));
  return Object.assign(Context.Service<Requirement<string>, Client<DynamicShape>>(listing.key), {
    key: listing.key,
    version: listing.version ?? '0.0.0',
    shape: { methods, properties: {}, events: {}, metadata: {} },
    group: RpcGroup.make(...rpcs),
    dynamic: true as const,
  });
};

/** Whether a tag is a {@link Dynamic} contract, which a host resolves through the provider of its key. */
export const isDynamic = (tag: AnyTag): tag is Dynamic => isContract(tag) && 'dynamic' in tag && tag.dynamic === true;

/**
 * The client of `dynamic` for a provider in the same host: calls go through the same JSON handlers another host's
 * would, so a dynamic consumer sees one behaviour wherever the provider is.
 */
export const toDynamicClient = (
  dynamic: Dynamic,
  contract: AnyContract,
  implementation: Implementation,
): Client<DynamicShape> => {
  const handlers = toHandlers(contract, implementation);
  return toStub(dynamic, (rpc, payload) => handlers[rpc]?.(payload) ?? Effect.fail(toWire(`no method ${rpc}`)));
};

/**
 * Whether a provider at `provided` satisfies a consumer built against `wanted`: the same major
 * version and an equal or higher minor.
 */
export const satisfies = (provided: string, wanted: string): boolean => {
  const [providedMajor, providedMinor = 0] = provided.split('.').map(Number);
  const [wantedMajor, wantedMinor = 0] = wanted.split('.').map(Number);
  return providedMajor === wantedMajor && providedMinor >= wantedMinor;
};

//
// Provider
//

/** When a provider is built and when it is disposed. A host need not support every one. */
export type Lifecycle = 'application' | 'space' | 'process' | 'call';

/** A contract or a plain Effect tag, with its service types erased. */
export type AnyTag = Context.Key<any, any>;

/** Whether a tag is a contract, which a host serves, or a plain tag, which stays in its host. */
export const isContract = (tag: AnyTag): tag is AnyTag & AnyContract =>
  'shape' in tag && 'group' in tag && 'version' in tag;

/**
 * What a `space` or `process` lifecycle scopes a provider to; an `application` provider is built
 * with none of them.
 */
export type LifecycleScope = Pick<ServiceBroker.ResolutionContext, 'space' | 'conversation' | 'process'>;

/** What a host gives a provider when it builds it. */
export interface ProviderContext extends LifecycleScope {
  readonly hostId: string;
}

/**
 * Builds one tag for a lifecycle, from the tags it requires. The tag is a contract, which the host
 * then serves, or a plain tag, which its consumers in the same host reach with no RPC.
 */
export interface AnyProvider {
  /** Names the implementation; the tag's key unless the declaration overrides it. */
  readonly id: string;
  readonly tag: AnyTag;
  readonly lifecycle: Lifecycle;
  /** Other services and host features alike; a plain tag the host lacks leaves the provider inactive. */
  readonly requires: readonly AnyTag[];
  /**
   * Built when its lifecycle starts rather than when its tag is first asked for. A provider whose
   * point is a side effect has a tag nobody asks for, so nothing else would build it.
   */
  readonly eager: boolean;
  /** The metadata the provider states, encoded by its contract's schema so it crosses a wire. */
  readonly metadata?: unknown;
  readonly make: (context: ProviderContext) => Layer.Layer<never, never, unknown>;
}

/**
 * Declares a provider of `tag`. The layer `make` returns may require exactly the tags in `requires`.
 *
 * A contract that declares metadata can have several providers at once: each states an `id` and its
 * `metadata`, and a consumer chooses among them with `ServiceBroker.query`.
 */
export const provide = <Tag extends AnyTag, const Requires extends readonly AnyTag[] = readonly []>(
  tag: Tag,
  options: {
    readonly id?: string;
    readonly lifecycle: Lifecycle;
    readonly requires?: Requires;
    /** @see AnyProvider.eager */
    readonly eager?: boolean;
    /** What a consumer chooses this provider by; only a contract that declares metadata takes it. */
    readonly metadata?: Metadata<Tag>;
    readonly make: (
      context: ProviderContext,
    ) => Layer.Layer<Context.Service.Identifier<Tag>, never, Context.Service.Identifier<Requires[number]>>;
  },
): AnyProvider => {
  const provider = {
    id: options.id ?? tag.key,
    lifecycle: options.lifecycle,
    requires: options.requires ?? [],
    eager: options.eager ?? false,
  };
  if (!isContract(tag) || !tag.metadata || options.id === undefined) {
    return { ...provider, tag, make: options.make };
  }
  // A host builds and serves one provider per key, so each of several is keyed by its id.
  const keyed = instance(tag, options.id);
  return {
    ...provider,
    tag: keyed,
    ...(options.metadata !== undefined ? { metadata: Schema.encodeUnknownSync(tag.metadata)(options.metadata) } : {}),
    // Built under the contract's key, where the implementation is written, and handed out under its own.
    make: (context) => Layer.effect(keyed, Effect.service(tag)).pipe(Layer.provide(options.make(context))),
  };
};

/**
 * Declares a provider that exists only for what building it does: registering an rpc service,
 * subscribing to a lifecycle event. It provides an empty tag keyed `id`, and is eager.
 */
export const sideEffect = <const Requires extends readonly AnyTag[] = readonly []>(
  id: string,
  options: {
    readonly lifecycle: Lifecycle;
    readonly requires?: Requires;
    readonly make: (
      context: ProviderContext,
    ) => Layer.Layer<never, never, Context.Service.Identifier<Requires[number]>>;
  },
): AnyProvider => {
  const tag = Context.Service<Requirement<string>, void>(id);
  return {
    id,
    tag,
    lifecycle: options.lifecycle,
    requires: options.requires ?? [],
    eager: true,
    make: (context) => Layer.merge(options.make(context), Layer.succeed(tag, undefined)),
  };
};

// TODO(dmaretskyi): provideMultiple([TagA, TagB], { ... }) if one build must yield several tags.

/** Something only a host has, as the tag a provider requires and the value the host supplies for it. */
export interface Feature {
  readonly key: string;
  readonly context: Context.Context<never>;
}

/** A host feature: `tag` is what a provider lists in `requires`. */
export const feature = <I, S>(tag: Context.Key<I, S>, value: NoInfer<S>): Feature => ({
  key: tag.key,
  context: Context.make(tag, value),
});

//
// Wire
//

const toWire = (error: unknown) => ({ message: error instanceof Error ? error.message : String(error) });

/** A member of an implementation, as the wire handlers read it. */
type Implementation = Record<string, unknown>;

type WireHandler = (payload: unknown) => unknown;

const isProperty = (value: unknown): value is Property<unknown> =>
  typeof value === 'object' && value !== null && 'get' in value && 'changes' in value;

/**
 * The rpc handlers that serve `implementation` to another host, keyed by tag. The implementation
 * is typed by its contract where it is written; here it is read member by member by name.
 */
export const toHandlers = (contract: AnyContract, implementation: Implementation): Record<string, WireHandler> => {
  const handlers: Record<string, WireHandler> = {};
  for (const [name, method] of Object.entries(contract.shape.methods)) {
    const member = implementation[name];
    const invoke = (payload: unknown): unknown => (typeof member === 'function' ? member(payload) : undefined);
    handlers[tag(contract.key, 'call', name)] = (payload) => {
      const result = invoke(payload);
      if (method.stream === true) {
        return Stream.isStream(result) ? Stream.mapError(result, toWire) : Stream.fail(toWire('not a stream'));
      }
      return Effect.isEffect(result) ? Effect.mapError(result, toWire) : Effect.fail(toWire('not an effect'));
    };
    handlers[tag(contract.key, 'json', name)] = (payload) =>
      method.stream === true
        ? Effect.fail(toWire(`${name} streams its result, which a JSON call cannot carry`))
        : Effect.gen(function* () {
            const decoded = yield* Schema.decodeUnknownEffect(Schema.toCodecJson(method.payload))(payload);
            const result = invoke(decoded);
            if (!Effect.isEffect(result)) {
              return yield* Effect.fail(toWire('not an effect'));
            }
            const value = yield* result;
            return yield* Schema.encodeUnknownEffect(Schema.toCodecJson(method.success))(value);
          }).pipe(Effect.mapError(toWire));
  }
  for (const name of Object.keys(contract.shape.properties)) {
    const member = implementation[name];
    handlers[tag(contract.key, 'get', name)] = () =>
      isProperty(member) ? Effect.mapError(member.get, toWire) : Effect.fail(toWire('not a property'));
    handlers[tag(contract.key, 'watch', name)] = () =>
      isProperty(member) ? Stream.mapError(member.changes, toWire) : Stream.fail(toWire('not a property'));
  }
  for (const name of Object.keys(contract.shape.events)) {
    const member = implementation[name];
    handlers[tag(contract.key, 'on', name)] = () =>
      Stream.isStream(member) ? Stream.mapError(member, toWire) : Stream.fail(toWire('not an event'));
  }
  return handlers;
};

/** A flattened rpc client: one function over every tag of a group. */
export type WireCall = (tag: string, payload: unknown) => unknown;

/**
 * The members of a client whose provider is in another host: each one calls `call` with the member's
 * tag. `call` is the flattened rpc client of the contract's group.
 */
export const toStubMembers = (contract: AnyContract, call: WireCall): Record<string, unknown> => {
  const failure = (member: string) => (cause: unknown) =>
    new CallError({ cause, context: { key: contract.key, member } });
  const effect = (member: Member, name: string, payload: unknown): Effect.Effect<unknown, Failure> => {
    const result = call(tag(contract.key, member, name), payload);
    return Effect.isEffect(result)
      ? Effect.mapError(result as Effect.Effect<unknown, unknown>, failure(name))
      : Effect.fail(failure(name)('not an effect'));
  };
  const stream = (member: Member, name: string, payload: unknown): Stream.Stream<unknown, Failure> => {
    const result = call(tag(contract.key, member, name), payload);
    return Stream.isStream(result)
      ? Stream.mapError(result as Stream.Stream<unknown, unknown>, failure(name))
      : Stream.fail(failure(name)('not a stream'));
  };

  const client: Record<string, unknown> = {};
  for (const [name, method] of Object.entries(contract.shape.methods)) {
    client[name] =
      contract.dynamic === true
        ? (payload: unknown) => effect('json', name, payload)
        : method.stream === true
          ? (payload: unknown) => stream('call', name, payload)
          : (payload: unknown) => effect('call', name, payload);
  }
  for (const name of Object.keys(contract.shape.properties)) {
    const property: Property<unknown> = {
      get: Effect.suspend(() => effect('get', name, undefined)),
      changes: Stream.suspend(() => stream('watch', name, undefined)),
    };
    client[name] = property;
  }
  for (const name of Object.keys(contract.shape.events)) {
    client[name] = Stream.suspend(() => stream('on', name, undefined));
  }
  return client;
};

/** The client a consumer holds when the provider is in another host. */
export const toStub = <Key extends string, S extends Shape>(contract: Contract<Key, S>, call: WireCall): Client<S> =>
  // The record was built member by member from the contract's own shape, which is what `Client<S>` maps over.
  toStubMembers(contract, call) as Client<S>;
