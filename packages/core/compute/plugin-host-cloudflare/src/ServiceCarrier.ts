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
import { DXN } from '@dxos/keys';

import * as RequestContext from './RequestContext.ts';

//
// How a contract's calls cross between plugins on EDGE. Each plugin runs alone in its isolate, and the
// only path from one to another is an operation that EDGE's router sends to the bundle that implements
// its key. So a host derives one operation from each contract its plugin provides, the carrier, and a
// consumer's client calls that operation. The router, the registry's index and the invocation scope
// are the ones every operation uses.
//

type Handler = Operation.WithHandler<Operation.Definition.Any>;

/** One call of a contract: the member, and its payload as the JSON text of the member's schema. */
const Call = Schema.Struct({ member: Schema.String, payload: Schema.String });

/** A call's result as the JSON text of the member's schema; a stream's items are one array. */
const Reply = Schema.Struct({ value: Schema.String });

/** The key of the operation that carries `contract`'s calls. */
export const key = (contract: Service.AnyContract): string => `${contract.key}.call`;

/** The carrier as a consumer names it: by key alone, since the consumer does not hold the provider. */
export const definition = (contract: Service.AnyContract, services: readonly Service.AnyTag[] = []) =>
  Operation.make({
    meta: {
      // Derived from the contract's key, which is the literal to search for.
      // oxlint-disable-next-line @dxos/rules/operation-key-shape
      key: DXN.make(key(contract)),
      name: `Call ${contract.key}`,
      description: `Carries the calls of the service ${contract.key} between plugins.`,
      // A person or an agent calls the service's consumer, never the carrier.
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
 * The carrier of a provider's contract, with its handler: each call builds the provider, runs the
 * member and disposes the provider, which is the `call` lifecycle. The provider's requirements are
 * the operation's services, so the invocation supplies them as it does for any handler.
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

/** Why a provider gets no carrier on EDGE, or nothing where it gets one. */
export const unserved = (provider: Service.AnyProvider): string | undefined => {
  if (!Service.isContract(provider.tag)) {
    return 'a plain tag stays in its own plugin';
  }
  // One instance for every space and every person would be a global singleton, and no scope here outlives a call.
  return provider.lifecycle === 'call' ? undefined : `EDGE has no ${provider.lifecycle} lifecycle`;
};

/**
 * The client of a contract in a bundle: each member invokes the contract's carrier, which runs in
 * process when this bundle provides the contract and through EDGE's router when another does.
 */
const client = (contract: Service.AnyContract, operations: Operation.OperationService): Record<string, unknown> => {
  const carrier = definition(contract);
  const failure = (name: string) => (cause: unknown) =>
    new Service.CallError({ cause, context: { key: contract.key, member: name } });
  const invoke = (name: string, target: string, payload: string): Effect.Effect<string, Service.CallError> =>
    operations.invoke(carrier, { member: target, payload }).pipe(
      Effect.map((reply) => reply.value),
      // A carrier nobody implements, or a provider's failure, arrives as a defect of the nested invocation.
      Effect.catchCause((cause) => Effect.fail(failure(name)(cause))),
    );

  const members: Record<string, unknown> = {};
  for (const [name, method] of Object.entries(contract.shape.methods)) {
    const call = (payload: unknown, result: Service.Wire) =>
      encode(method.payload, payload).pipe(
        Effect.flatMap((text) => invoke(name, member.method(name), text)),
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
      get: Effect.flatMap(invoke(name, member.property(name), NOTHING), (text) => decode(schema, text)),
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
 * Gives a handler the client of each contract its operation lists in `services`. The handler yields
 * the contract as it would in any host.
 */
export const withContracts = (handler: Handler): Handler => {
  const contracts = handler.services.filter(Service.isContract);
  return contracts.length === 0
    ? handler
    : RequestContext.mapHandler(handler, (effect) =>
        Effect.flatMap(Operation.Service, (operations) =>
          contracts.reduce(
            (provided, contract) => provided.pipe(Effect.provideService(contract, client(contract, operations))),
            effect,
          ),
        ),
      );
};
