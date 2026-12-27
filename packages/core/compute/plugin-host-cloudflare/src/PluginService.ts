//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Context from 'effect/Context';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Option from 'effect/Option';
import * as Schema from 'effect/Schema';
import * as Stream from 'effect/Stream';

import * as Operation from '@dxos/compute/Operation';
import * as Service from '@dxos/compute/Service';
import * as ServiceBroker from '@dxos/compute/ServiceBroker';
import { DXN } from '@dxos/keys';
import { type PluginProtocol } from '@dxos/protocols';

import * as RequestContext from './RequestContext.ts';

//
// How a contract's calls cross between plugins on EDGE. Each plugin runs alone in its isolate. A call
// leaves the consumer's isolate through the scope's `contracts`, EDGE's service router finds the bundle
// whose catalog lists the contract, and the call enters that bundle through the `callService` verb of
// its entrypoint. Services and operations share no key space, index or verb.
//

type Handler = Operation.WithHandler<Operation.Definition.Any>;

/** One call of a contract: the member, and its payload as the JSON text of the member's schema. */
const Call = Schema.Struct({ member: Schema.String, payload: Schema.String });

/** A call's result as the JSON text of the member's schema; a stream's items are one array. */
const Reply = Schema.Struct({ value: Schema.String });

/**
 * What the host runs for one call. The host builds an invocation's context (database, trace, cancellation) around
 * an operation handler, so a call takes that form inside the bundle; nothing lists it or invokes it by key.
 */
const definition = (contract: Service.AnyContract, services: readonly Service.AnyTag[]) =>
  Operation.make({
    meta: {
      // The contract's key, which is the literal to search for.
      // oxlint-disable-next-line @dxos/rules/operation-key-shape
      key: DXN.make(contract.key),
      name: `Call ${contract.key}`,
      skipRegistry: true,
    },
    services,
    input: Call,
    output: Reply,
  });

/** A member as a call names it. A property is read once: nothing outlives an invocation to watch it. */
const member = {
  method: (name: string): string => `call/${name}`,
  property: (name: string): string => `get/${name}`,
};

/** JSON text has no form for `undefined`, which is what a method that returns nothing gives. */
const NOTHING = '';

const encode = (schema: Service.Wire, value: unknown): Effect.Effect<string, Service.CallError> =>
  value === undefined
    ? Effect.succeed(NOTHING)
    : Effect.try({
        try: () => Schema.encodeUnknownSync(Schema.fromJsonString(schema))(value),
        catch: (cause) => new Service.CallError({ cause, context: { reason: 'the value does not match its schema' } }),
      });

const decode = (schema: Service.Wire, text: string): Effect.Effect<unknown, Service.CallError> =>
  text === NOTHING
    ? Effect.succeed(undefined)
    : Effect.try({
        try: () => Schema.decodeUnknownSync(Schema.fromJsonString(schema))(text),
        catch: (cause) => new Service.CallError({ cause, context: { reason: 'the value does not match its schema' } }),
      });

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

const isProperty = (value: unknown): value is Service.Property<unknown> =>
  isRecord(value) && 'get' in value && 'changes' in value;

/** Runs one call on a provider's service, which is read member by member as the contract's shape names them. */
const serve = (
  contract: Service.AnyContract,
  service: Record<string, unknown>,
  call: Schema.Schema.Type<typeof Call>,
): Effect.Effect<string, unknown> => {
  const refuse = (reason: string) =>
    Effect.fail(new Service.CallError({ context: { key: contract.key, member: call.member, reason } }));
  for (const [name, method] of Object.entries(contract.shape.methods)) {
    if (call.member !== member.method(name)) {
      continue;
    }
    const implementation = service[name];
    if (typeof implementation !== 'function') {
      return refuse('the provider has no such method');
    }
    return Effect.flatMap(decode(method.payload, call.payload), (payload) => {
      const result: unknown = implementation(payload);
      if (method.stream === true) {
        return Stream.isStream(result)
          ? // A member is typed by its contract where the provider is written; here it is read by name.
            Effect.flatMap(Stream.runCollect(result as Stream.Stream<unknown, unknown>), (items) =>
              encode(Schema.Array(method.success), items),
            )
          : refuse('the provider returned no stream');
      }
      return Effect.isEffect(result)
        ? // As for a stream: the member's type is the contract's, which this erased call cannot name.
          Effect.flatMap(result as Effect.Effect<unknown, unknown>, (value) => encode(method.success, value))
        : refuse('the provider returned no effect');
    });
  }
  for (const [name, schema] of Object.entries(contract.shape.properties)) {
    if (call.member === member.property(name)) {
      const property = service[name];
      return isProperty(property)
        ? Effect.flatMap(property.get, (value) => encode(schema, value))
        : refuse('the provider has no such property');
    }
  }
  return refuse('the contract has no such member');
};

/**
 * Serves a provider's contract: each call builds the provider, runs the member and disposes the
 * provider, which is the `call` lifecycle. The provider's requirements are the handler's services, so
 * the invocation supplies them as it does for an operation's handler.
 */
export const handler = (provider: Service.AnyProvider, contract: Service.AnyContract): Handler =>
  definition(contract, provider.requires).pipe(
    Operation.withHandler((call) =>
      Effect.scoped(
        Effect.gen(function* () {
          const built = yield* Layer.build(provider.make({ hostId: 'edge' }));
          const service = Context.getOption(built, provider.tag);
          if (Option.isNone(service) || !isRecord(service.value)) {
            return yield* Effect.die(new Error(`The provider ${provider.id} did not provide ${contract.key}.`));
          }
          return { value: yield* serve(contract, service.value, call) };
        }),
      ),
    ),
  );

/** Why a provider is not served on EDGE, or nothing where it is. */
export const unserved = (provider: Service.AnyProvider): string | undefined => {
  if (!Service.isContract(provider.tag)) {
    return 'a plain tag stays in its own plugin';
  }
  // One instance for every space and every person would be a global singleton, and no scope here outlives a call.
  return provider.lifecycle === 'call' ? undefined : `EDGE has no ${provider.lifecycle} lifecycle`;
};

/** Where a contract's calls go from one invocation. */
export type Options = {
  /** The handlers of the contracts this bundle provides, by contract key. */
  readonly local: ReadonlyMap<string, Handler>;
  /** EDGE's service router; without it only this bundle's own contracts are reached. */
  readonly host?: PluginProtocol.ContractHost;
  readonly spaceId?: string;
  readonly conversation?: string;
  /** The calling invocation, which a call through the router names as its parent. */
  readonly pid?: string;
  readonly idSeed?: PluginProtocol.IdSeed;
  /** What each call through `host` carries from the invocation. */
  readonly context?: PluginProtocol.InvocationContext;
};

/** Sends one call of `contract`: a member and its payload out, the result's JSON text back. */
type Send = (member: string, payload: string) => Effect.Effect<string, Service.CallError>;

/**
 * A contract this bundle provides is called in process, in a fresh context of what its handler declares; any other
 * goes through EDGE's service router to the bundle that provides it.
 */
const send = (contract: Service.AnyContract, broker: ServiceBroker.ServiceBroker, options: Options): Send => {
  const failure = (member: string, cause: unknown, reason?: string) =>
    new Service.CallError({
      cause,
      context: { key: contract.key, member, ...(reason === undefined ? {} : { reason }) },
    });
  const local = options.local.get(contract.key);
  if (local !== undefined) {
    return (member, payload) =>
      // The provider's own contracts are reached the same way, through the stack.
      RequestContext.runFresh(local, { member, payload }, broker).pipe(
        Effect.flatMap((reply: unknown) =>
          isRecord(reply) && typeof reply.value === 'string'
            ? Effect.succeed(reply.value)
            : Effect.fail(failure(member, undefined, 'the provider returned no result')),
        ),
        Effect.catchCause((cause) => Effect.fail(failure(member, cause))),
      );
  }
  const host = options.host;
  if (host === undefined) {
    return (member) => Effect.fail(failure(member, undefined, 'no plugin provides the contract'));
  }
  return (member, payload) =>
    Effect.tryPromise({
      try: () =>
        host.call(contract.key, member, payload, {
          ...RequestContext.contextFor(options.context, options.spaceId, options.spaceId),
          spaceId: options.spaceId,
          conversation: options.conversation,
          parentPid: options.pid,
          idSeed: options.idSeed,
        }),
      catch: (cause) => failure(member, cause),
    }).pipe(
      Effect.flatMap((result) =>
        result.ok ? Effect.succeed(result.value) : Effect.fail(failure(member, result.error, result.error.message)),
      ),
    );
};

/** The client of a contract in a bundle: each member is one call sent by `invoke`. */
const client = (contract: Service.AnyContract, invoke: Send): Record<string, unknown> => {
  const failure = (name: string) => (cause: unknown) =>
    new Service.CallError({ cause, context: { key: contract.key, member: name } });

  const members: Record<string, unknown> = {};
  for (const [name, method] of Object.entries(contract.shape.methods)) {
    const call = (payload: unknown, result: Service.Wire) =>
      encode(method.payload, payload).pipe(
        Effect.flatMap((text) => invoke(member.method(name), text)),
        Effect.flatMap((text) => decode(result, text)),
      );
    members[name] =
      method.stream === true
        ? (payload: unknown) =>
            Stream.unwrap(
              Effect.map(call(payload, Schema.Array(method.success)), (items) =>
                Stream.fromIterable(Array.isArray(items) ? items : []),
              ),
            )
        : (payload: unknown) => call(payload, method.success);
  }
  for (const [name, schema] of Object.entries(contract.shape.properties)) {
    const property: Service.Property<unknown> = {
      get: Effect.flatMap(invoke(member.property(name), NOTHING), (text) => decode(schema, text)),
      changes: Stream.fail(failure(name)('a property is not watched across plugins on EDGE')),
    };
    members[name] = property;
  }
  for (const name of Object.keys(contract.shape.events)) {
    members[name] = Stream.fail(failure(name)('an event does not cross between plugins on EDGE'));
  }
  return members;
};

/**
 * A provider of the client of each contract `handlers` list in their `services`, which a handler yields as it would in
 * any host. Requires the stack's broker, which a contract this bundle provides runs in.
 */
export const providers = (handlers: Iterable<Handler>, options: Options): Service.AnyProvider[] => {
  const contracts = new Map<string, Service.AnyContract & Service.AnyTag>();
  for (const handler of handlers) {
    for (const tag of handler.services) {
      if (Service.isContract(tag)) {
        contracts.set(tag.key, tag);
      }
    }
  }
  return [...contracts.values()].map((contract) =>
    Service.provide(contract, {
      lifecycle: 'application',
      requires: [ServiceBroker.ServiceBroker],
      make: () =>
        Layer.effect(
          contract,
          Effect.gen(function* () {
            const broker = yield* ServiceBroker.ServiceBroker;
            return client(contract, send(contract, broker, options));
          }),
        ),
    }),
  );
};
